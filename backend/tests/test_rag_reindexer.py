from unittest.mock import MagicMock, patch

from backend.curator.rag_reindexer import (
    reindex_course_references,
    remove_course_file,
    sync_course_file,
)


def test_rag_reindexer_syncs_references_skips_sandbox_and_prunes_stale(tmp_path):
    """Behavior: CourseRagReindexer indexes References/*.md with course_id + relative paths, ignores Sandbox drafts, and removes deleted files."""
    materials = tmp_path / "materials"
    course_dir = materials / "courses" / "ditiansui_bazi"
    refs_dir = course_dir / "References"
    sandbox_dir = course_dir / "Sandbox"
    refs_dir.mkdir(parents=True)
    sandbox_dir.mkdir(parents=True)

    (refs_dir / "README.md").write_text("# Privacy notice", encoding="utf-8")
    (refs_dir / "01_tiandao.md").write_text("# 天道\n欲识三元万法宗。", encoding="utf-8")
    (sandbox_dir / "draft_exercise.md").write_text("# 草稿练习", encoding="utf-8")

    mock_rag = MagicMock()
    mock_rag.sync_knowledge.return_value = {"status": "success", "message": "ok"}
    mock_rag.delete_knowledge_source.return_value = 2

    with patch("backend.curator.rag_reindexer.get_rag_client", return_value=mock_rag):
        # 1. Single-file sync normalizes slashes and forwards course_id
        res_single = sync_course_file("References\\01_tiandao.md", "天道内容", course_id="ditiansui_bazi")
        assert res_single["status"] == "success"
        mock_rag.sync_knowledge.assert_called_once_with(
            {"References/01_tiandao.md": "天道内容"},
            dataset_name="Classroom_Knowledge",
            course_id="ditiansui_bazi",
        )

        # 2. Single-file removal delegates with normalized relative path + course_id
        removed = remove_course_file("References\\old_note.md", course_id="ditiansui_bazi")
        assert removed == 2
        mock_rag.delete_knowledge_source.assert_called_once_with(
            "References/old_note.md",
            dataset_name="Classroom_Knowledge",
            course_id="ditiansui_bazi",
        )

        # 3. Full course References reindex only indexes real References/*.md (never Sandbox/ or README.md)
        mock_rag.sync_knowledge.reset_mock()
        summary = reindex_course_references(course_id="ditiansui_bazi", materials_root=str(materials))
        assert summary["status"] == "success"
        assert summary["indexed_files"] == ["References/01_tiandao.md"]
        mock_rag.sync_knowledge.assert_called_once()
        synced_map = mock_rag.sync_knowledge.call_args[0][0]
        assert list(synced_map.keys()) == ["References/01_tiandao.md"]
        assert mock_rag.sync_knowledge.call_args[1]["course_id"] == "ditiansui_bazi"
