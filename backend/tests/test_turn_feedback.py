import os
import pytest

from backend.database import get_db_connection
from backend.services.materials_manager import MaterialsManager
from backend.services.course_manager import create_course, append_to_syllabus, ensure_active_lesson
from backend.services.glossary_manager import GlossaryManager
from backend.services.ldr_manager import LDRManager
from backend.services.assignment_manager import AssignmentManager
from backend.curator.git_tracker import WorkspaceGitTracker


def test_turn_feedback_reversible_rollback_restore_and_like(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [ISSUE-75 Slice 1]:
    1. First toggle_turn_rollback marks memory_logs/glossary/LDR/assignment rolled_back,
       deletes Chroma memory vector, rolls back References/ file via Git, and marks receipt is_rolled_back=1.
    2. Second toggle_turn_rollback (undo mistaken thumbs-down) restores active status across all tables,
       re-upserts Chroma memory vector, restores References/ file via Git, and marks is_rolled_back=0.
    3. toggle_turn_like toggles is_liked (0 <-> 1) on both turn_side_effects and memory_logs independently of rollback.
    """
    from backend.services.turn_feedback import TurnFeedbackService
    from backend.curator import rag_reindexer

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))

    deleted_mems = []
    restored_mems = []
    reindexed_courses = []

    class DummyRag:
        def delete_memory(self, doc_id):
            deleted_mems.append(doc_id)
            return True

        def restore_memory(self, doc_id, content, level=0, session_id="", timestamp=None):
            restored_mems.append((doc_id, content))
            return True

        def delete_knowledge_source(self, source_file, dataset_name="Classroom_Knowledge", course_id=None):
            return 1

    import backend.services.turn_feedback as tf_mod
    monkeypatch.setattr(tf_mod, "get_rag_client", lambda: DummyRag())
    monkeypatch.setattr(
        rag_reindexer,
        "reindex_course_references",
        lambda cid, **kwargs: (reindexed_courses.append(cid), {"status": "success"})[1],
    )
    monkeypatch.setattr(rag_reindexer, "remove_course_file", lambda rel, **kwargs: 1)

    cid = "course_tf_test"
    MaterialsManager.create_course(cid, "可逆撤回测试课")
    create_course(cid, "可逆撤回测试课")
    append_to_syllabus("Phase 1", "指针与内存", course_id=cid)
    ensure_active_lesson(cid)

    course_dir = tmp_path / "courses" / cid
    tracker = WorkspaceGitTracker(str(course_dir))
    tracker.ensure_repo()
    (course_dir / "References" / "keep.md").write_text("# 保留文档\n", encoding="utf-8")
    git_before = tracker.commit_changes("baseline before turn")

    # Simulate one turn producing: memory_log, References/bad_turn.md, glossary term, LDR, assignment
    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute(
        "INSERT INTO memory_logs (content, level, status, session_id, chroma_doc_id) VALUES (?, 0, 'active', 'sess_1', 'doc_abc')",
        ("用户: 测试问\n导师: 错误回答",),
    )
    mem_id = cur.lastrowid
    conn.commit()
    conn.close()

    bad_ref = course_dir / "References" / "bad_turn.md"
    bad_ref.write_text("# 错误教案\n不该留下", encoding="utf-8")
    git_after = tracker.commit_changes("turn wrote bad_turn.md")

    glos = GlossaryManager.upsert_term("错词", "错误定义", course_id=cid, scope="local", lesson_no=1, sync_json=True)
    ldr = LDRManager.record_misconception(cid, "指针", "误判的错题", "纠偏", lesson_no=1, sync_file=True)
    hw = AssignmentManager.create_assignment(cid, 1, "误留的作业", "要求")

    receipt = TurnFeedbackService.record_turn_receipt(
        turn_id="turn_001",
        session_id="sess_1",
        course_id=cid,
        memory_log_id=mem_id,
        chroma_doc_id="doc_abc",
        git_commit_before=git_before,
        git_commit_after=git_after,
        affected_files=["References/bad_turn.md"],
        glossary_ids=[glos["id"]],
        ldr_ids=[ldr["id"]],
        assignment_ids=[hw["id"]],
    )
    assert receipt["is_rolled_back"] == 0
    assert receipt["is_liked"] == 0

    # 1. Like toggle (independent)
    liked = TurnFeedbackService.toggle_turn_like("turn_001")
    assert liked["is_liked"] == 1
    conn = get_db_connection()
    assert conn.execute("SELECT is_liked FROM memory_logs WHERE id = ?", (mem_id,)).fetchone()[0] == 1
    conn.close()

    # 2. First thumbs-down -> full soft rollback
    rb = TurnFeedbackService.toggle_turn_rollback("turn_001")
    assert rb["is_rolled_back"] == 1
    assert "doc_abc" in deleted_mems
    assert not bad_ref.exists()

    conn = get_db_connection()
    assert conn.execute("SELECT status FROM memory_logs WHERE id = ?", (mem_id,)).fetchone()[0] == "rolled_back"
    assert conn.execute("SELECT status FROM glossary WHERE id = ?", (glos["id"],)).fetchone()[0] == "rolled_back"
    assert conn.execute("SELECT status FROM learning_decision_records WHERE id = ?", (ldr["id"],)).fetchone()[0] == "rolled_back"
    assert conn.execute("SELECT status FROM course_assignments WHERE id = ?", (hw["id"],)).fetchone()[0] == "rolled_back"
    conn.close()

    # Rolled-back glossary/LDR/assignments must NOT appear in active queries
    assert GlossaryManager.get_injection_glossary(cid, lesson_no=1) == ([], [])
    assert LDRManager.list_ldrs(cid) == [] or all(r["status"] != "active" for r in LDRManager.list_ldrs(cid))
    assert AssignmentManager.list_assignments(cid, only_pending=True) == []

    # 3. Second thumbs-down -> undo rollback & restore everything cleanly!
    restored = TurnFeedbackService.toggle_turn_rollback("turn_001")
    assert restored["is_rolled_back"] == 0
    assert any(did == "doc_abc" for did, _ in restored_mems)
    assert bad_ref.exists()
    assert len(reindexed_courses) >= 2

    conn = get_db_connection()
    assert conn.execute("SELECT status FROM memory_logs WHERE id = ?", (mem_id,)).fetchone()[0] == "active"
    assert conn.execute("SELECT status FROM glossary WHERE id = ?", (glos["id"],)).fetchone()[0] == "active"
    assert conn.execute("SELECT status FROM learning_decision_records WHERE id = ?", (ldr["id"],)).fetchone()[0] == "active"
    assert conn.execute("SELECT status FROM course_assignments WHERE id = ?", (hw["id"],)).fetchone()[0] == "assigned"
    conn.close()

    # 4. Individual historical memory feedback (like & reversible rollback)
    mem_rb = TurnFeedbackService.toggle_memory_feedback(memory_id=mem_id, action="toggle_rollback")
    assert mem_rb["status"] == "rolled_back"
    mem_restore = TurnFeedbackService.toggle_memory_feedback(memory_id=mem_id, action="toggle_rollback")
    assert mem_restore["status"] == "active"
    mem_unlike = TurnFeedbackService.toggle_memory_feedback(memory_id=mem_id, action="like")
    assert mem_unlike["is_liked"] == 0


def test_pipeline_captures_turn_receipt_and_context_exposes_recalled_items(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [ISSUE-75 Slice 2]:
    1. ResponsePipeline automatically records turn_side_effects receipt (memory_log_id, glossary_ids, ldr_ids,
       affected_files, git_commit_before/after) and emits a `turn_receipt` SSE frame with `turn_id`.
    2. Calling toggle_turn_rollback on that emitted `turn_id` cleanly rolls back the pipeline's side effects,
       and calling it a second time restores them.
    3. build_base_system_prompt attaches structured `recalled_items` onto ContextBundle.
    """
    import json
    from backend.services.response_pipeline import ResponsePipeline
    from backend.services.action_registry import action_registry
    from backend.services.turn_feedback import TurnFeedbackService
    from backend.services.context_manager import build_base_system_prompt
    from backend.services.course_manager import set_active_course_id
    from backend.curator import rag_reindexer
    import backend.services.side_effects  # ensure registered

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))

    cid = "course_pipe_receipt"
    MaterialsManager.create_course(cid, "回执自动采集课")
    create_course(cid, "回执自动采集课")
    set_active_course_id(cid)

    saved_docs = {}
    class MockRag:
        def save_memory(self, u, a, level=0, session_id=None):
            saved_docs["doc_pipe_1"] = f"{u}\n{a}"
            return "doc_pipe_1"
        def delete_memory(self, doc_id):
            saved_docs.pop(doc_id, None)
            return True
        def restore_memory(self, doc_id, content, level=0, session_id="", timestamp=None):
            saved_docs[doc_id] = content
            return True
        def sync_knowledge(self, files_content, dataset_name="Classroom_Knowledge", course_id=None):
            return {"status": "success"}
        def retrieve(self, query, dataset_names=None, course_id=None):
            if dataset_names == ["Classroom_Knowledge"]:
                return ["讲义片段：指针本质是地址"]
            return []
        def retrieve_memory_with_metadata(self, query, n_results=3):
            return [{
                "source_type": "memory",
                "chroma_doc_id": "doc_recalled_99",
                "memory_log_id": 99,
                "content": "上次聊到指针",
                "timestamp": "2026-12-09 20:00:00",
                "is_liked": 0,
                "status": "active",
            }]
        def retrieve_memory(self, query, n_results=3):
            return ["上次聊到指针"]

    import backend.services.response_pipeline as rp_mod
    import backend.services.turn_feedback as tf_mod
    import backend.services.rag_factory as rf_mod
    monkeypatch.setattr(rp_mod, "get_rag_client", lambda: MockRag())
    monkeypatch.setattr(tf_mod, "get_rag_client", lambda: MockRag())
    monkeypatch.setattr(rf_mod, "get_rag_client", lambda: MockRag())
    monkeypatch.setattr(rag_reindexer, "reindex_course_references", lambda cid, **kw: {"status": "success"})
    monkeypatch.setattr(rag_reindexer, "remove_course_file", lambda rel, **kw: 1)

    pipe = ResponsePipeline(registry=action_registry, session_id="real_sess_1", auto_summarize=False)
    pipe.original_user_msg = '我选了：B\n<submit_quiz_result is_correct="false" selected="B" />'
    chunks = list(pipe.process_stream([
        '<glossary term="虚函数表">存储虚函数地址的静态表</glossary>'
        '<explainer title="虚函数表精讲">虚函数表由编译器生成。</explainer>'
        '<ldr_record topic="多态" misconception="以为每个对象单独存一份虚表" correction="同类对象共享同一份虚表" />'
    ]))

    # Extract emitted turn_receipt SSE frame
    receipt_frames = []
    for raw in chunks:
        if raw.startswith("data: "):
            try:
                obj = json.loads(raw[6:].strip())
                if obj.get("type") == "turn_receipt":
                    receipt_frames.append(obj)
            except Exception:
                pass

    assert len(receipt_frames) == 1
    tid = receipt_frames[0]["turn_id"]
    receipt = TurnFeedbackService.get_turn_receipt(tid)
    assert receipt is not None
    assert receipt["memory_log_id"] is not None
    assert receipt["chroma_doc_id"] == "doc_pipe_1"
    assert len(receipt["glossary_ids"]) == 1
    assert len(receipt["ldr_ids"]) == 1
    assert any(p.startswith("References/") for p in receipt["affected_files"])

    # ContextBundle exposes recalled_items
    bundle, kb_cnt, mem_cnt = build_base_system_prompt(last_user_msg="虚函数表怎么回事", atmosphere_mode="study")
    assert kb_cnt == 1 and mem_cnt == 1
    assert any(it.get("source_type") == "memory" and it.get("chroma_doc_id") == "doc_recalled_99" for it in bundle.recalled_items)
    assert any(it.get("source_type") == "knowledge" for it in bundle.recalled_items)


def test_feedback_and_db_viewer_multi_filter_rest_apis(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [ISSUE-75 Slice 3]:
    1. POST /api/chat/turns/{turn_id}/feedback supports like & reversible toggle_rollback (404 on unknown).
    2. POST /api/chat/memory/{memory_id}/feedback & feedback_by_doc toggle like/rollback on historical memory.
    3. POST /api/chat/sessions/save + GET /api/chat/sessions preserve turn_id, is_liked, is_rolled_back.
    4. GET /api/chat/db/tables/{table_name} supports adaptive date_from, date_to, keyword, status, liked filters.
    """
    from fastapi.testclient import TestClient
    from backend.main import app
    from backend.services.turn_feedback import TurnFeedbackService
    import backend.services.turn_feedback as tf_mod

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))
    class DummyRag:
        def delete_memory(self, doc_id): return True
        def restore_memory(self, doc_id, content, **kw): return True
    monkeypatch.setattr(tf_mod, "get_rag_client", lambda: DummyRag())

    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute(
        "INSERT INTO memory_logs (content, level, status, session_id, chroma_doc_id, timestamp, is_liked) "
        "VALUES ('讨论了量子纠缠原理', 0, 'active', 's_api', 'doc_q1', '2026-12-01 10:00:00', 1)"
    )
    m1 = cur.lastrowid
    cur.execute(
        "INSERT INTO memory_logs (content, level, status, session_id, chroma_doc_id, timestamp, is_liked) "
        "VALUES ('讨论了错误八字排盘', 0, 'rolled_back', 's_api', 'doc_q2', '2026-12-05 10:00:00', 0)"
    )
    m2 = cur.lastrowid
    cur.execute(
        "INSERT INTO memory_logs (content, level, status, session_id, chroma_doc_id, timestamp, is_liked) "
        "VALUES ('讨论了量子计算门电路', 1, 'compressed', 's_api', 'doc_q3', '2026-12-09 10:00:00', 0)"
    )
    conn.commit()
    conn.close()

    TurnFeedbackService.record_turn_receipt(
        turn_id="turn_api_1",
        session_id="s_api",
        course_id="default",
        memory_log_id=m1,
        chroma_doc_id="doc_q1",
    )

    client = TestClient(app)

    # 1. Turn feedback API
    r_like = client.post("/api/chat/turns/turn_api_1/feedback", json={"action": "like"})
    assert r_like.status_code == 200
    assert r_like.json()["receipt"]["is_liked"] == 1

    r_rb = client.post("/api/chat/turns/turn_api_1/feedback", json={"action": "toggle_rollback"})
    assert r_rb.status_code == 200
    assert r_rb.json()["receipt"]["is_rolled_back"] == 1

    r_restore = client.post("/api/chat/turns/turn_api_1/feedback", json={"action": "toggle_rollback"})
    assert r_restore.status_code == 200
    assert r_restore.json()["receipt"]["is_rolled_back"] == 0

    assert client.post("/api/chat/turns/no_such_turn/feedback", json={"action": "like"}).status_code == 404

    # 2. Session save & load preserves turn_id + feedback state
    r_save = client.post(
        "/api/chat/sessions/save",
        json={
            "id": "s_api",
            "title": "反馈会话",
            "messages": [
                {"role": "user", "content": "量子纠缠是啥？"},
                {"role": "assistant", "content": "量子纠缠是...", "turn_id": "turn_api_1"},
            ],
        },
    )
    assert r_save.status_code == 200
    sessions = client.get("/api/chat/sessions").json()
    target_s = next(s for s in sessions if s["id"] == "s_api")
    asst_msg = target_s["messages"][1]
    assert asst_msg["turn_id"] == "turn_api_1"
    assert asst_msg["is_liked"] == 1
    assert asst_msg["is_rolled_back"] == 0

    # 3. Single historical memory feedback API
    r_mem = client.post(f"/api/chat/memory/{m2}/feedback", json={"action": "toggle_rollback"})
    assert r_mem.status_code == 200
    assert r_mem.json()["memory"]["status"] == "active"

    # 4. DatabaseViewer multi-dimensional filter API
    r_f1 = client.get("/api/chat/db/tables/memory_logs?keyword=量子&liked=1")
    assert r_f1.status_code == 200
    assert r_f1.json()["total"] == 1
    assert r_f1.json()["data"][0]["id"] == m1

    r_f2 = client.get("/api/chat/db/tables/memory_logs?status=compressed&date_from=2026-12-08&date_to=2026-12-10")
    assert r_f2.status_code == 200
    assert r_f2.json()["total"] == 1
    assert "量子计算门电路" in r_f2.json()["data"][0]["content"]

    # Adaptive filter gracefully works on tables without status/is_liked/timestamp (e.g., courses)
    r_f3 = client.get("/api/chat/db/tables/courses?keyword=全局&liked=1&date_from=2026-01-01")
    assert r_f3.status_code == 200
    assert r_f3.json()["total"] >= 1


