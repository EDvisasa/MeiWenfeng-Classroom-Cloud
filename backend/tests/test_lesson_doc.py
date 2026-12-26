import os
from unittest.mock import patch

from backend.curator.lesson_doc import (
    AI_MANAGED_END,
    AI_MANAGED_START,
    USER_OWNED_END,
    USER_OWNED_START,
    upsert_lesson_document,
)
from backend.services.course_manager import (
    activate_lesson,
    append_to_syllabus,
    ensure_active_lesson,
    reset_active_course_id,
)
from backend.services.materials_manager import MaterialsManager


def test_lesson_doc_preserves_user_owned_block_and_survives_deleted_markers(tmp_path):
    """Behavior (ISSUE-71): AI updates only AI_MANAGED block, preserving USER_OWNED byte-for-byte even if markers were removed."""
    materials = str(tmp_path / "materials")

    # 1. Initial lazy creation writes both AI_MANAGED (with key points) and USER_OWNED sections
    file_path = upsert_lesson_document(
        course_id="ditiansui_bazi",
        lesson_no=1,
        topic="版本源流与注疏体系",
        phase="第一阶段",
        key_points="京图原注;任铁樵阐微;徐乐吾补注",
        reference_files=["References/01_第一阶_版本源流.md"],
        materials_root=materials,
    )
    assert os.path.exists(file_path)
    initial_text = open(file_path, "r", encoding="utf-8").read()
    assert AI_MANAGED_START in initial_text and AI_MANAGED_END in initial_text
    assert USER_OWNED_START in initial_text and USER_OWNED_END in initial_text
    assert "京图原注" in initial_text
    assert "References/01_第一阶_版本源流.md" in initial_text

    # 2. User edits USER_OWNED section with personal summary & mermaid knowledge graph
    user_summary = "\n## 3. 我的知识总结与知识框图\n```mermaid\ngraph TD\n  A[京图原注] --> B[任氏阐微]\n```\n这是我自己的批注笔记，绝不能被改。\n"
    updated_by_user = (
        initial_text.split(USER_OWNED_START)[0]
        + USER_OWNED_START
        + user_summary
        + USER_OWNED_END
        + "\n"
    )
    with open(file_path, "w", encoding="utf-8") as f:
        f.write(updated_by_user)

    # 3. AI refreshes AI_MANAGED block -> USER_OWNED remains byte-for-byte identical
    upsert_lesson_document(
        course_id="ditiansui_bazi",
        lesson_no=1,
        topic="版本源流与注疏体系",
        phase="第一阶段",
        key_points="京图原注;任铁樵阐微;徐乐吾补注;四层文本剥离法",
        reference_files=["References/01_第一阶_版本源流.md", "References/01_第一阶_通神论.md"],
        assignment_summary="已完成 · 四层文本对比表（草稿目录：Sandbox/lesson_01/）",
        materials_root=materials,
    )
    refreshed = open(file_path, "r", encoding="utf-8").read()
    assert "四层文本剥离法" in refreshed
    assert "四层文本对比表" in refreshed
    user_slice = refreshed.split(USER_OWNED_START, 1)[1].split(USER_OWNED_END, 1)[0]
    assert user_slice == user_summary

    # 4. If user accidentally deletes HTML comment markers, AI refresh still preserves user content without data loss
    with open(file_path, "w", encoding="utf-8") as f:
        f.write("# 我自己手写的无锚点笔记\n\n核心体会：先看原文再看任氏注。\n")

    upsert_lesson_document(
        course_id="ditiansui_bazi",
        lesson_no=1,
        topic="版本源流与注疏体系",
        phase="第一阶段",
        key_points="京图原注;任铁樵阐微",
        materials_root=materials,
    )
    recovered = open(file_path, "r", encoding="utf-8").read()
    assert AI_MANAGED_START in recovered
    assert "核心体会：先看原文再看任氏注。" in recovered.split(USER_OWNED_START, 1)[1]


def test_lesson_file_is_lazily_created_only_when_lesson_starts(mock_db_path, tmp_path):
    """Behavior (ISSUE-71): Planning stores key_points in DB without flooding Lessons/ with empty files; starting a lesson creates only its file."""
    test_materials = str(tmp_path / "materials")
    os.makedirs(test_materials, exist_ok=True)
    course_id = "lazy_doc_course"

    with patch("backend.services.course_manager.DB_PATH", mock_db_path), \
         patch.object(MaterialsManager, "_get_base_materials_dir", return_value=test_materials):
        reset_active_course_id()
        MaterialsManager.create_course(course_id, "懒生成测试")
        append_to_syllabus("第一阶段", "第一讲主题", course_id=course_id, lesson_no=1, key_points="概念A;概念B")
        append_to_syllabus("第一阶段", "第二讲主题", course_id=course_id, lesson_no=2, key_points="概念C;概念D")

        lessons_dir = os.path.join(test_materials, "courses", course_id, "Lessons")
        # Before starting any lesson, no individual lesson files exist
        lesson_files_before = [f for f in os.listdir(lessons_dir) if f != "syllabus.md"]
        assert lesson_files_before == []

        # Starting lesson 1 lazily creates ONLY lesson 01 file with its key_points
        active = ensure_active_lesson(course_id)
        assert active is not None and active["lesson_no"] == 1
        lesson_files_after_l1 = sorted(f for f in os.listdir(lessons_dir) if f != "syllabus.md")
        assert len(lesson_files_after_l1) == 1
        assert lesson_files_after_l1[0].startswith("01_")
        content_l1 = open(os.path.join(lessons_dir, lesson_files_after_l1[0]), "r", encoding="utf-8").read()
        assert "概念A" in content_l1 and "概念B" in content_l1

        # Clicking/switching to lesson 2 lazily creates lesson 02 file without touching lesson 01
        activate_lesson(course_id=course_id, lesson_no=2)
        lesson_files_after_l2 = sorted(f for f in os.listdir(lessons_dir) if f != "syllabus.md")
        assert len(lesson_files_after_l2) == 2
        assert any(f.startswith("02_") for f in lesson_files_after_l2)
        reset_active_course_id()


def test_update_user_owned_section_shifts_h2_headings_under_section_3(tmp_path):
    """Appending a summary draft with ## / ### headings must nest under ## 3. 我的知识总结与知识框图 without altering code fences."""
    from backend.curator.lesson_doc import update_user_owned_section

    materials_root = str(tmp_path / "materials")
    draft = (
        "## 课时二总账：八字排盘的四条来路\n\n"
        "### 一、四柱分工\n"
        "- 年柱立春换年\n\n"
        "```python\n"
        "# this comment inside code fence must stay unchanged\n"
        "x = 1\n"
        "```"
    )

    path = update_user_owned_section(
        course_id="bazi_demo",
        lesson_no=2,
        topic="八字排盘基础",
        user_markdown=draft,
        materials_root=materials_root,
    )
    content = open(path, "r", encoding="utf-8").read()

    assert "## 3. 我的知识总结与知识框图" in content
    assert "### 课时二总账：八字排盘的四条来路" in content
    assert "#### 一、四柱分工" in content
    assert "\n## 课时二总账：八字排盘的四条来路" not in content
    assert "# this comment inside code fence must stay unchanged" in content
