import pytest
import os
from unittest.mock import patch, MagicMock

from backend.services.chroma_client import ChromaRAGClient
from backend.services.course_manager import set_active_course_id, reset_active_course_id


def test_chroma_sync_and_retrieve_course_isolation(tmp_path):
    """Verify ChromaRAGClient tags chunks with course_id and filters retrieval by course_id."""
    client = ChromaRAGClient()

    # Mock collection
    mock_collection = MagicMock()
    mock_collection.count.return_value = 10

    # Store upserted documents and metadatas
    stored_docs = []
    stored_metas = []

    def mock_upsert(documents, ids, metadatas):
        stored_docs.extend(documents)
        stored_metas.extend(metadatas)

    mock_collection.upsert.side_effect = mock_upsert

    def mock_query(query_texts, n_results, include, where=None):
        # Filter documents based on where clause
        filtered = []
        for doc, meta in zip(stored_docs, stored_metas):
            cid = meta.get("course_id")
            if where:
                if "$or" in where:
                    allowed = [cond["course_id"] for cond in where["$or"] if "course_id" in cond]
                    if cid in allowed:
                        filtered.append(doc)
                elif where.get("course_id"):
                    if cid == where["course_id"]:
                        filtered.append(doc)
            else:
                filtered.append(doc)
        return {"documents": [filtered], "distances": [[0.3] * len(filtered)]}

    mock_collection.query.side_effect = mock_query

    with patch.object(client, "_get_collection", return_value=mock_collection):
        # 1. Sync files for Course A: fluid_mechanics
        client.sync_knowledge(
            {"navier_stokes.md": "Navier-Stokes equations describe fluid motion and viscosity."},
            course_id="fluid_mechanics"
        )

        # 2. Sync files for Course B: quantum_physics
        client.sync_knowledge(
            {"schrodinger.md": "Schrodinger equation describes quantum wave function evolution."},
            course_id="quantum_physics"
        )

        # 3. Sync files for default course
        client.sync_knowledge(
            {"common_math.md": "Linear algebra vectors and matrix transformations."},
            course_id="default"
        )

        # 4. Verify metadatas have course_id
        cids = [m["course_id"] for m in stored_metas]
        assert "fluid_mechanics" in cids
        assert "quantum_physics" in cids
        assert "default" in cids

        # 5. Retrieve for Course A: should get fluid and default, NEVER quantum
        results_a = client.retrieve("equation", course_id="fluid_mechanics")
        combined_a = " ".join(results_a)
        assert "Navier-Stokes" in combined_a
        assert "Schrodinger" not in combined_a

        # 6. Retrieve for Course B: should get quantum and default, NEVER fluid
        results_b = client.retrieve("equation", course_id="quantum_physics")
        combined_b = " ".join(results_b)
        assert "Schrodinger" in combined_b
        assert "Navier-Stokes" not in combined_b


def test_context_manager_passes_active_course_to_rag(tmp_path):
    """Verify context_manager passes active_course_id to rag_client.retrieve."""
    from backend.services.context_manager import build_base_system_prompt

    set_active_course_id("robotics_motion")

    with patch("backend.services.rag_factory.get_rag_client") as mock_get_rag:
        mock_rag = MagicMock()
        mock_rag.retrieve.return_value = ["Robotics inverse kinematics chunk"]
        mock_rag.retrieve_memory.return_value = []
        mock_get_rag.return_value = mock_rag

        system_prompt, _, _ = build_base_system_prompt("Tell me about kinematics")

        assert mock_rag.retrieve.called
        # Verify course_id was passed
        kwargs = mock_rag.retrieve.call_args[1]
        assert kwargs.get("course_id") == "robotics_motion"

    reset_active_course_id()


def test_chroma_preserves_relative_path_source_file_without_cross_dir_overwrite():
    """Behavior (Bug #59 / ISSUE-70): Same-named files in different subdirs must NOT overwrite each other, and delete_knowledge_source removes only the targeted path."""
    client = ChromaRAGClient()

    # In-memory fake collection honoring get(where), upsert, delete
    store = {}

    def _matches(meta, where):
        if not where:
            return True
        if "$and" in where:
            return all(_matches(meta, cond) for cond in where["$and"])
        if "$or" in where:
            return any(_matches(meta, cond) for cond in where["$or"])
        return all(meta.get(k) == v for k, v in where.items())

    mock_col = MagicMock()

    def _get(where=None, include=None):
        ids, metas, docs = [], [], []
        for doc_id, (doc, meta) in store.items():
            if _matches(meta, where):
                ids.append(doc_id)
                docs.append(doc)
                metas.append(meta)
        return {"ids": ids, "documents": docs, "metadatas": metas}

    def _upsert(documents, ids, metadatas):
        for doc_id, doc, meta in zip(ids, documents, metadatas):
            store[doc_id] = (doc, meta)

    def _delete(ids):
        for doc_id in ids:
            store.pop(doc_id, None)

    mock_col.get.side_effect = _get
    mock_col.upsert.side_effect = _upsert
    mock_col.delete.side_effect = _delete

    with patch.object(client, "_get_collection", return_value=mock_col):
        client.sync_knowledge(
            {"References/README.md": "References handbook for Bazi canonical texts."},
            course_id="ditiansui_bazi",
        )
        client.sync_knowledge(
            {"Lessons/README.md": "Lessons syllabus guide for Bazi stage one."},
            course_id="ditiansui_bazi",
        )

        # Both files must coexist with distinct relative source_file keys
        metas_now = [m for _, m in store.values()]
        source_files = {m["source_file"] for m in metas_now}
        assert source_files == {"References/README.md", "Lessons/README.md"}

        # Re-syncing with course_id prefix canonicalizes to the same relative key (idempotent update, no duplicates)
        client.sync_knowledge(
            {"ditiansui_bazi/References/README.md": "Updated references handbook for Bazi."},
            course_id="ditiansui_bazi",
        )
        docs_by_source = {m["source_file"]: d for d, m in store.values()}
        assert set(docs_by_source.keys()) == {"References/README.md", "Lessons/README.md"}
        assert "Updated references handbook" in docs_by_source["References/README.md"]

        # Deleting only References/README.md leaves Lessons/README.md untouched
        deleted_count = client.delete_knowledge_source("References/README.md", course_id="ditiansui_bazi")
        assert deleted_count >= 1
        remaining_sources = {m["source_file"] for _, m in store.values()}
        assert remaining_sources == {"Lessons/README.md"}


def test_explainer_handler_auto_syncs_written_reference_to_rag_with_course_id(tmp_path):
    """Behavior (Bug #59 / ISSUE-70): <explainer> persists References/*.md AND automatically syncs into course-scoped RAG."""
    from backend.services.materials_manager import MaterialsManager
    from backend.services.side_effects import ExplainerHandler

    test_materials = str(tmp_path / "materials")
    os.makedirs(test_materials, exist_ok=True)
    mock_rag = MagicMock()
    mock_rag.sync_knowledge.return_value = {"status": "success"}

    with patch.object(MaterialsManager, "_get_base_materials_dir", return_value=test_materials), \
         patch("backend.curator.rag_reindexer.get_rag_client", return_value=mock_rag):
        set_active_course_id("ditiansui_bazi")
        try:
            handler = ExplainerHandler()
            handler.handle({"title": "tiandao_note"}, "# 天道篇\n欲识三元万法宗，先观帝载与神功。")
        finally:
            reset_active_course_id()

    expected_file = os.path.join(test_materials, "courses", "ditiansui_bazi", "References", "tiandao_note.md")
    assert os.path.exists(expected_file)
    mock_rag.sync_knowledge.assert_called_once()
    files_arg = mock_rag.sync_knowledge.call_args[0][0]
    assert "References/tiandao_note.md" in files_arg
    assert "欲识三元万法宗" in files_arg["References/tiandao_note.md"]
    assert mock_rag.sync_knowledge.call_args[1]["dataset_name"] == "Classroom_Knowledge"
    assert mock_rag.sync_knowledge.call_args[1]["course_id"] == "ditiansui_bazi"


def test_prepare_command_and_rag_router_forward_course_id_and_relative_key(tmp_path):
    """Behavior (Bug #59 / ISSUE-70): /prepare and /api/chat/sync_knowledge + /files/sync forward course_id and preserve relative path keys."""
    import asyncio
    from types import SimpleNamespace
    from fastapi.testclient import TestClient
    from backend.main import app
    from backend.services.materials_manager import MaterialsManager
    from backend.services.slash_handler import handle_slash_command

    test_materials = tmp_path / "materials"
    ref_file = test_materials / "courses" / "ditiansui_bazi" / "References" / "01_tiandao.md"
    ref_file.parent.mkdir(parents=True)
    ref_file.write_text("# 天道\n内容测试", encoding="utf-8")

    mock_rag = MagicMock()
    mock_rag.sync_knowledge.return_value = {"status": "success", "message": "ok"}

    with patch.object(MaterialsManager, "_get_base_materials_dir", return_value=str(test_materials)), \
         patch("backend.services.slash_handler.get_rag_client", return_value=mock_rag), \
         patch("backend.routers.rag.get_rag_client", return_value=mock_rag):
        set_active_course_id("ditiansui_bazi")
        try:
            # 1. /prepare slash command
            payload = SimpleNamespace(
                current_file_path=str(ref_file),
                persona_type="simplified",
                session_id="sess_prep",
                atmosphere_mode="study",
            )
            resp = handle_slash_command("/prepare", payload, "/prepare", [])

            async def _drain():
                return [chunk async for chunk in resp.body_iterator]

            asyncio.run(_drain())
            assert mock_rag.sync_knowledge.called
            prep_files = mock_rag.sync_knowledge.call_args[0][0]
            prep_kwargs = mock_rag.sync_knowledge.call_args[1]
            assert "References/01_tiandao.md" in prep_files
            assert prep_kwargs.get("course_id") == "ditiansui_bazi"

            # 2. POST /api/chat/sync_knowledge
            client = TestClient(app)
            mock_rag.sync_knowledge.reset_mock()
            r1 = client.post(
                "/api/chat/sync_knowledge",
                json={"files": {"References/01_tiandao.md": "hello"}, "course_id": "navier_stokes"},
            )
            assert r1.status_code == 200
            assert mock_rag.sync_knowledge.call_args[1].get("course_id") == "navier_stokes"

            # 3. POST /api/chat/files/sync (falls back to active course when omitted)
            mock_rag.sync_knowledge.reset_mock()
            r2 = client.post(
                "/api/chat/files/sync",
                json={"file_path": str(ref_file), "dataset_name": "Classroom_Knowledge"},
            )
            assert r2.status_code == 200
            assert "References/01_tiandao.md" in mock_rag.sync_knowledge.call_args[0][0]
            assert mock_rag.sync_knowledge.call_args[1].get("course_id") == "ditiansui_bazi"
        finally:
            reset_active_course_id()


def test_memory_decay_passes_explicit_default_course_id():
    """Behavior (Bug #59 / ISSUE-70): Memory decay syncs Memory_Knowledge with explicit course_id='default' so retrieve never skips it."""
    from backend.database import get_db_connection
    from backend.services.memory_decay import process_memory_decay

    conn = get_db_connection()
    for i in range(10):
        conn.execute(
            "INSERT INTO memory_logs (content, level, status, timestamp) VALUES (?, 0, 'active', datetime('now', '-1 minute'))",
            (f"Msg {i}",),
        )
    conn.commit()
    conn.close()

    mock_rag = MagicMock()
    mock_rag.sync_knowledge.return_value = {"status": "success"}

    with patch("backend.services.memory_decay.generate_summary", return_value="测试日记摘要"), \
         patch("backend.services.memory_decay.get_rag_client", return_value=mock_rag):
        process_memory_decay(phase_a_only=True)

    assert mock_rag.sync_knowledge.called
    assert mock_rag.sync_knowledge.call_args[1].get("dataset_name") == "Memory_Knowledge"
    assert mock_rag.sync_knowledge.call_args[1].get("course_id") == "default"




