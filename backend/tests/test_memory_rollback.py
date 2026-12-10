import pytest
from unittest.mock import patch, MagicMock
from fastapi.testclient import TestClient
from backend.main import app
from backend.database import get_db_connection

client = TestClient(app)

def test_rollback_step_temporal_drift_protection():
    """
    测试时序漂移保护机制：
    若传入的 expected 消息与数据库尾部不一致，必须返回 409 且不得删除任何数据。
    """
    session_id = "test_drift_session"
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("INSERT OR REPLACE INTO chat_sessions (id, title) VALUES (?, ?)", (session_id, "漂移测试"))
    cursor.execute("INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'user', '第一条提问')", (session_id,))
    cursor.execute("INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'assistant', '第一条回答')", (session_id,))
    conn.commit()
    conn.close()

    # 尝试用错误的期望内容回滚
    payload = {
        "expected_user_msg": "完全不相干的提问",
        "expected_assistant_msg": "第一条回答"
    }
    resp = client.post(f"/api/chat/sessions/{session_id}/rollback_step", json=payload)
    assert resp.status_code == 409
    assert "时序已漂移" in resp.json()["detail"]

    # 验证数据库数据毫发无损
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT COUNT(*) FROM chat_messages WHERE session_id = ?", (session_id,))
    count = cursor.fetchone()[0]
    conn.close()
    assert count == 2

def test_rollback_step_success_soft_invalidates_memory_and_deletes_chroma():
    """
    测试单步回滚成功流：
    1. chat_messages 尾部一轮对话被精准删除；
    2. memory_logs 对应记录被软标记为 'rolled_back'；
    3. ChromaDB 向量切片被物理调用删除。
    """
    session_id = "test_rollback_success"
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("INSERT OR REPLACE INTO chat_sessions (id, title) VALUES (?, ?)", (session_id, "回滚测试"))
    # Turn 1
    cursor.execute("INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'user', '历史问题 1')", (session_id,))
    cursor.execute("INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'assistant', '历史回答 1')", (session_id,))
    # Turn 2 (尾部，即将被回滚)
    cursor.execute("INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'user', '需要撤回的问题 2')", (session_id,))
    cursor.execute("INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'assistant', '需要撤回的回答 2')", (session_id,))
    
    # 模拟 Turn 2 的 memory_logs
    doc_id = "chroma_doc_to_delete_999"
    cursor.execute(
        "INSERT INTO memory_logs (content, level, status, session_id, chroma_doc_id) VALUES (?, 0, 'active', ?, ?)",
        ("【对话记录】用户：需要撤回的问题 2\n媚吻锋：需要撤回的回答 2", session_id, doc_id)
    )
    mem_log_id = cursor.lastrowid
    conn.commit()
    conn.close()

    with patch("backend.services.rag_factory.get_rag_client") as mock_get_rag:
        mock_rag = MagicMock()
        mock_rag.delete_memory.return_value = True
        mock_get_rag.return_value = mock_rag

        payload = {
            "expected_user_msg": "需要撤回的问题 2",
            "expected_assistant_msg": "需要撤回的回答 2"
        }
        resp = client.post(f"/api/chat/sessions/{session_id}/rollback_step", json=payload)
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "success"
        assert data["invalidated_memory_id"] == mem_log_id
        assert data["deleted_chroma"] is True
        assert data["remaining_messages"] == 2
        mock_rag.delete_memory.assert_called_once_with(doc_id)

    # 验证 SQLite 中数据状态
    conn = get_db_connection()
    cursor = conn.cursor()
    # 1. chat_messages 仅剩下 Turn 1
    cursor.execute("SELECT role, content FROM chat_messages WHERE session_id = ? ORDER BY id ASC", (session_id,))
    msgs = cursor.fetchall()
    assert len(msgs) == 2
    assert msgs[0]["content"] == "历史问题 1"
    assert msgs[1]["content"] == "历史回答 1"

    # 2. memory_logs 软标记为 rolled_back
    cursor.execute("SELECT status FROM memory_logs WHERE id = ?", (mem_log_id,))
    status = cursor.fetchone()[0]
    assert status == "rolled_back"

    # 3. 验证 active 状态的记忆中不再包含该记录（防止被召回或压缩）
    cursor.execute("SELECT COUNT(*) FROM memory_logs WHERE id = ? AND status = 'active'", (mem_log_id,))
    assert cursor.fetchone()[0] == 0
    conn.close()

def test_rollback_empty_session():
    """
    当会话中无可回滚消息时，返回 400 友好报错。
    """
    session_id = "empty_session"
    resp = client.post(f"/api/chat/sessions/{session_id}/rollback_step", json={})
    assert resp.status_code == 400
    assert "无" in resp.json()["detail"]

def test_pipeline_e2e_memory_logging_and_rollback():
    """
    测试 ResponsePipeline 生成副作用、写入 session_id/chroma_doc_id，
    并随后被 rollback_step 成功级联回滚的端到端闭环。
    """
    from backend.services.response_pipeline import ResponsePipeline
    session_id = "sess_pipeline_e2e"

    with patch("backend.services.response_pipeline.get_rag_client") as mock_get_rag:
        mock_rag = MagicMock()
        mock_rag.save_memory.return_value = "chroma_doc_e2e_777"
        mock_rag.delete_memory.return_value = True
        mock_get_rag.return_value = mock_rag

        pipeline = ResponsePipeline(session_id=session_id)
        pipeline.original_user_msg = "端到端提问测试"

        def dummy_stream():
            yield "端到端"
            yield "回答内容"

        # 消费流以触发副作用保存
        list(pipeline.process_stream(dummy_stream()))

        # 验证 memory_logs 确实记录了 session_id 和 chroma_doc_id
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT id, session_id, chroma_doc_id, status FROM memory_logs WHERE session_id = ?", (session_id,))
        row = cursor.fetchone()
        assert row is not None
        mem_id = row["id"]
        assert row["session_id"] == session_id
        assert row["chroma_doc_id"] == "chroma_doc_e2e_777"
        assert row["status"] == "active"

        # 模拟该条消息在 chat_messages 中的存在
        cursor.execute("INSERT OR REPLACE INTO chat_sessions (id, title) VALUES (?, ?)", (session_id, "E2E测试"))
        cursor.execute("INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'user', '端到端提问测试')", (session_id,))
        cursor.execute("INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'assistant', '端到端回答内容')", (session_id,))
        conn.commit()
        conn.close()

        # 调用回滚接口
        with patch("backend.services.rag_factory.get_rag_client", return_value=mock_rag):
            resp = client.post(f"/api/chat/sessions/{session_id}/rollback_step", json={
                "expected_user_msg": "端到端提问测试",
                "expected_assistant_msg": "端到端回答内容"
            })
            assert resp.status_code == 200
            data = resp.json()
            assert data["invalidated_memory_id"] == mem_id
            assert data["deleted_chroma"] is True
            mock_rag.delete_memory.assert_called_once_with("chroma_doc_e2e_777")

        # 再次核对 memory_logs 状态
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT status FROM memory_logs WHERE id = ?", (mem_id,))
        assert cursor.fetchone()[0] == "rolled_back"
        conn.close()

def test_rollback_step_with_interspersed_system_info_and_multiple_turns():
    """
    测试当消息队列中夹杂 system_info（如检索提示）时，
    单次回滚能穿透删除整轮（User+System+Asst），
    且精准只软标记失效当前轮次的 memory_logs，绝不波及上一轮记忆！
    """
    session_id = "sess_sys_info_isolation"
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("INSERT OR REPLACE INTO chat_sessions (id, title) VALUES (?, ?)", (session_id, "隔离测试"))

    # Turn 1
    cursor.execute("INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'user', '第一轮用户提问')", (session_id,))
    cursor.execute("INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'system_info', '🔍 成功检索并加载：4 个讲义片段')", (session_id,))
    cursor.execute("INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'assistant', '第一轮助手回答')", (session_id,))
    cursor.execute(
        "INSERT INTO memory_logs (content, level, status, session_id, chroma_doc_id) VALUES (?, 0, 'active', ?, ?)",
        ("【对话记录】\n用户：第一轮用户提问\n媚吻锋：第一轮助手回答", session_id, "doc_turn_1")
    )
    turn1_mem_id = cursor.lastrowid

    # Turn 2 (尾部，即将被回滚)
    cursor.execute("INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'user', '第二轮待回滚用户提问')", (session_id,))
    cursor.execute("INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'system_info', '🔍 成功检索并加载：7 个长期记忆')", (session_id,))
    cursor.execute("INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'assistant', '第二轮待回滚助手回答')", (session_id,))
    cursor.execute(
        "INSERT INTO memory_logs (content, level, status, session_id, chroma_doc_id) VALUES (?, 0, 'active', ?, ?)",
        ("【对话记录】\n用户：第二轮待回滚用户提问\n媚吻锋：第二轮待回滚助手回答", session_id, "doc_turn_2")
    )
    turn2_mem_id = cursor.lastrowid
    conn.commit()
    conn.close()

    with patch("backend.services.rag_factory.get_rag_client") as mock_get_rag:
        mock_rag = MagicMock()
        mock_rag.delete_memory.return_value = True
        mock_get_rag.return_value = mock_rag

        resp = client.post(f"/api/chat/sessions/{session_id}/rollback_step", json={
            "expected_user_msg": "第二轮待回滚用户提问",
            "expected_assistant_msg": "第二轮待回滚助手回答"
        })
        assert resp.status_code == 200
        data = resp.json()
        assert data["invalidated_memory_id"] == turn2_mem_id
        assert data["remaining_messages"] == 3
        mock_rag.delete_memory.assert_called_once_with("doc_turn_2")

    conn = get_db_connection()
    cursor = conn.cursor()
    # 验证 Turn 1 记忆依然完好且 active
    cursor.execute("SELECT status FROM memory_logs WHERE id = ?", (turn1_mem_id,))
    assert cursor.fetchone()[0] == "active"

    # 验证 Turn 2 记忆被软失效为 rolled_back
    cursor.execute("SELECT status FROM memory_logs WHERE id = ?", (turn2_mem_id,))
    assert cursor.fetchone()[0] == "rolled_back"

    # 验证剩余消息仅剩 Turn 1 的 3 条消息
    cursor.execute("SELECT role, content FROM chat_messages WHERE session_id = ? ORDER BY id ASC", (session_id,))
    remaining = cursor.fetchall()
    assert len(remaining) == 3
    assert remaining[0]["role"] == "user"
    assert remaining[0]["content"] == "第一轮用户提问"
    assert remaining[1]["role"] == "system_info"
    assert remaining[2]["role"] == "assistant"
    assert remaining[2]["content"] == "第一轮助手回答"
    conn.close()


def test_rollback_step_handles_already_compressed_memory():
    """若该轮在回滚前已被浓缩为 compressed，撤回时仍必须软标记为 rolled_back 并清理 Chroma 向量。"""
    session_id = "sess_compressed_rollback"
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("INSERT OR REPLACE INTO chat_sessions (id, title) VALUES (?, ?)", (session_id, "已浓缩回滚"))
    cursor.execute("INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'user', '已浓缩的问题')", (session_id,))
    cursor.execute("INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'assistant', '已浓缩的回答')", (session_id,))
    cursor.execute(
        "INSERT INTO memory_logs (content, level, status, session_id, chroma_doc_id) VALUES (?, 0, 'compressed', ?, ?)",
        ("【对话记录】\n用户：已浓缩的问题\n媚吻锋：已浓缩的回答", session_id, "doc_compressed_1"),
    )
    mem_id = cursor.lastrowid
    conn.commit()
    conn.close()

    with patch("backend.services.rag_factory.get_rag_client") as mock_get_rag:
        mock_rag = MagicMock()
        mock_rag.delete_memory.return_value = True
        mock_get_rag.return_value = mock_rag

        resp = client.post(
            f"/api/chat/sessions/{session_id}/rollback_step",
            json={"expected_user_msg": "已浓缩的问题", "expected_assistant_msg": "已浓缩的回答"},
        )
        assert resp.status_code == 200
        assert resp.json()["invalidated_memory_id"] == mem_id
        assert resp.json()["deleted_chroma"] is True
        mock_rag.delete_memory.assert_called_once_with("doc_compressed_1")

    conn = get_db_connection()
    status = conn.execute("SELECT status FROM memory_logs WHERE id = ?", (mem_id,)).fetchone()[0]
    conn.close()
    assert status == "rolled_back"


def test_delete_session_cascades_memory_invalidation_and_chroma_cleanup():
    """删除整个会话时，同步将关联的 active/compressed memory_logs 标记为 rolled_back 并批量清理 Chroma 向量。"""
    session_id = "sess_full_delete_1"
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("INSERT OR REPLACE INTO chat_sessions (id, title) VALUES (?, ?)", (session_id, "整会话删除"))
    cursor.execute("INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'user', '会话消息A')", (session_id,))
    cursor.execute(
        "INSERT INTO memory_logs (content, level, status, session_id, chroma_doc_id) VALUES (?, 0, 'active', ?, ?)",
        ("记忆A", session_id, "doc_sess_a"),
    )
    mem_a = cursor.lastrowid
    cursor.execute(
        "INSERT INTO memory_logs (content, level, status, session_id, chroma_doc_id) VALUES (?, 0, 'compressed', ?, ?)",
        ("记忆B", session_id, "doc_sess_b"),
    )
    mem_b = cursor.lastrowid
    conn.commit()
    conn.close()

    with patch("backend.services.rag_factory.get_rag_client") as mock_get_rag:
        mock_rag = MagicMock()
        mock_rag.delete_memory.return_value = True
        mock_get_rag.return_value = mock_rag

        resp = client.delete(f"/api/chat/sessions/{session_id}")
        assert resp.status_code == 200
        data = resp.json()
        assert data["invalidated_memory_count"] == 2
        assert data["deleted_chroma_count"] == 2
        assert mock_rag.delete_memory.call_count == 2
        mock_rag.delete_memory.assert_any_call("doc_sess_a")
        mock_rag.delete_memory.assert_any_call("doc_sess_b")

    conn = get_db_connection()
    statuses = [
        r[0]
        for r in conn.execute("SELECT status FROM memory_logs WHERE id IN (?, ?) ORDER BY id", (mem_a, mem_b)).fetchall()
    ]
    msg_cnt = conn.execute("SELECT COUNT(*) FROM chat_messages WHERE session_id = ?", (session_id,)).fetchone()[0]
    conn.close()
    assert statuses == ["rolled_back", "rolled_back"]
    assert msg_cnt == 0


def test_rollback_step_cascades_turn_side_effects_idempotently_and_lifo(tmp_path, monkeypatch):
    """
    TDD [Bug #67]: 编辑并重新发送 (rollback_step) 联动 turn_side_effects：
    1. 撤回对应轮次的 References/ 文件（Git 回滚 + RAG 向量清理/重刷）、glossary、LDR、assignment，并恢复最新轮好感/进度快照；
    2. 对已经点过 👎 (is_rolled_back=1) 的轮次严格幂等，绝不反向误恢复；
    3. 连续 LIFO 回滚多轮时，逐轮识别当前最新未回滚轮次并正确回退快照；
    4. 删除历史会话 (DELETE /sessions/{id}) 不动 References/ 与 glossary（遵循职责隔离边界）。
    """
    import os
    from backend.curator.git_tracker import WorkspaceGitTracker
    from backend.services.materials_manager import MaterialsManager
    from backend.services.turn_feedback import TurnFeedbackService

    iso_materials = str(tmp_path / "materials")
    os.makedirs(iso_materials, exist_ok=True)
    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: iso_materials))

    cid = "bug67_course"
    MaterialsManager.create_course(cid, "Bug67 联动回滚课")
    course_dir = MaterialsManager._get_materials_dir(cid)
    refs_dir = os.path.join(course_dir, "References")
    os.makedirs(refs_dir, exist_ok=True)

    # Seed baseline file before Turn 1
    base_ref = os.path.join(refs_dir, "00_base.md")
    with open(base_ref, "w", encoding="utf-8") as f:
        f.write("# Base Note\n")
    tracker = WorkspaceGitTracker(course_dir)
    sha_before_t1 = tracker.commit_changes("Before Turn 1")

    # Turn 1 writes a ref file & changes affection 50 -> 51
    t1_ref = os.path.join(refs_dir, "01_turn1_note.md")
    with open(t1_ref, "w", encoding="utf-8") as f:
        f.write("# Turn 1 Note\n")
    sha_after_t1 = tracker.commit_changes("After Turn 1")

    # Turn 2 writes another ref file & changes affection 51 -> 52 & advances lesson 1 -> completed
    t2_ref = os.path.join(refs_dir, "02_turn2_note.md")
    with open(t2_ref, "w", encoding="utf-8") as f:
        f.write("# Turn 2 Note\n")
    sha_after_t2 = tracker.commit_changes("After Turn 2")

    session_id = "sess_bug67_cascade"
    conn = get_db_connection()
    cur = conn.cursor()
    cur.execute("INSERT OR REPLACE INTO chat_sessions (id, title, course_id) VALUES (?, ?, ?)", (session_id, "Bug67测试", cid))
    cur.execute("INSERT OR REPLACE INTO affection (id, value, social_status, social_skills, refractory_period) VALUES (1, 52, 50, 50, 0)")
    cur.execute(
        "INSERT INTO course_progress (course_id, lesson_no, topic, status) VALUES (?, 1, '第一讲', 'completed')",
        (cid,),
    )
    prog_id = cur.lastrowid

    # Seed glossary, assignment, memory_logs for Turn 2
    cur.execute(
        "INSERT INTO glossary (course_id, term, definition, scope, status) VALUES (?, ?, ?, 'local', 'active')",
        (cid, "回滚术语B67", "仅在Turn2产生的术语"),
    )
    gloss_id = cur.lastrowid
    cur.execute(
        "INSERT INTO course_assignments (course_id, lesson_no, title, requirements, sandbox_dir, entry_file, status) VALUES (?, 1, '作业B67', '要求', 'Sandbox/lesson_01', 'Sandbox/lesson_01/a.md', 'assigned')",
        (cid,),
    )
    hw_id = cur.lastrowid

    cur.execute(
        "INSERT INTO memory_logs (content, level, status, session_id, chroma_doc_id) VALUES (?, 0, 'active', ?, ?)",
        ("【对话记录】用户：问题1\n媚吻锋：回答1", session_id, "doc_b67_t1"),
    )
    mem_t1 = cur.lastrowid
    cur.execute(
        "INSERT INTO memory_logs (content, level, status, session_id, chroma_doc_id) VALUES (?, 0, 'active', ?, ?)",
        ("【对话记录】用户：问题2\n媚吻锋：回答2", session_id, "doc_b67_t2"),
    )
    mem_t2 = cur.lastrowid

    # Seed Turn 3 already manually rolled back via thumbs-down (is_rolled_back = 1)
    cur.execute(
        "INSERT INTO glossary (course_id, term, definition, scope, status) VALUES (?, ?, ?, 'local', 'rolled_back')",
        (cid, "已撤回术语B67", "此前已点踩撤回"),
    )
    gloss_t3 = cur.lastrowid
    cur.execute(
        "INSERT INTO memory_logs (content, level, status, session_id, chroma_doc_id) VALUES (?, 0, 'rolled_back', ?, ?)",
        ("【对话记录】用户：问题3\n媚吻锋：回答3", session_id, "doc_b67_t3"),
    )
    mem_t3 = cur.lastrowid

    cur.execute("INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'user', '问题1')", (session_id,))
    cur.execute("INSERT INTO chat_messages (session_id, role, content, turn_id) VALUES (?, 'assistant', '回答1', 'turn_b67_1')", (session_id,))
    cur.execute("INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'user', '问题2')", (session_id,))
    cur.execute("INSERT INTO chat_messages (session_id, role, content, turn_id) VALUES (?, 'assistant', '回答2', 'turn_b67_2')", (session_id,))
    cur.execute("INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'user', '问题3')", (session_id,))
    cur.execute("INSERT INTO chat_messages (session_id, role, content, turn_id) VALUES (?, 'assistant', '回答3', 'turn_b67_3')", (session_id,))
    conn.commit()
    conn.close()

    from backend.services.ldr_manager import LDRManager
    ldr_rec = LDRManager.record_misconception(
        course_id=cid,
        topic="第一讲",
        misconception="误区B67",
        correction="正解",
        lesson_no=1,
    )
    ldr_id = ldr_rec["id"]

    TurnFeedbackService.record_turn_receipt(
        turn_id="turn_b67_1",
        session_id=session_id,
        course_id=cid,
        memory_log_id=mem_t1,
        chroma_doc_id="doc_b67_t1",
        git_commit_before=sha_before_t1,
        git_commit_after=sha_after_t1,
        affected_files=["References/01_turn1_note.md"],
        affection_snapshot={"value": 50, "social_status": 50, "social_skills": 50, "refractory_period": 0},
    )
    TurnFeedbackService.record_turn_receipt(
        turn_id="turn_b67_2",
        session_id=session_id,
        course_id=cid,
        memory_log_id=mem_t2,
        chroma_doc_id="doc_b67_t2",
        git_commit_before=sha_after_t1,
        git_commit_after=sha_after_t2,
        affected_files=["References/02_turn2_note.md"],
        glossary_ids=[gloss_id],
        ldr_ids=[ldr_id],
        assignment_ids=[hw_id],
        affection_snapshot={"value": 51, "social_status": 50, "social_skills": 50, "refractory_period": 0},
        progress_snapshot=[{"id": prog_id, "status": "active"}],
    )
    TurnFeedbackService.record_turn_receipt(
        turn_id="turn_b67_3",
        session_id=session_id,
        course_id=cid,
        memory_log_id=mem_t3,
        chroma_doc_id="doc_b67_t3",
        glossary_ids=[gloss_t3],
    )
    # Mark Turn 3 as already rolled back via prior thumbs-down
    conn = get_db_connection()
    conn.execute("UPDATE turn_side_effects SET is_rolled_back = 1 WHERE turn_id = 'turn_b67_3'")
    conn.commit()
    conn.close()

    mock_rag = MagicMock()
    mock_rag.delete_memory.return_value = True
    mock_rag.delete_knowledge_source.return_value = 1
    mock_rag.sync_knowledge.return_value = {"status": "success"}

    with patch("backend.services.rag_factory.get_rag_client", return_value=mock_rag), \
         patch("backend.services.turn_feedback.get_rag_client", return_value=mock_rag), \
         patch("backend.curator.rag_reindexer.get_rag_client", return_value=mock_rag):
        # Step A: Rollback Turn 3 (already rolled_back=1) -> must stay rolled_back (NO accidental restore!)
        r3 = client.post(
            f"/api/chat/sessions/{session_id}/rollback_step",
            json={"expected_user_msg": "问题3", "expected_assistant_msg": "回答3", "turn_id": "turn_b67_3"},
        )
        assert r3.status_code == 200, r3.text
        assert TurnFeedbackService.get_turn_receipt("turn_b67_3")["is_rolled_back"] == 1
        conn = get_db_connection()
        assert conn.execute("SELECT status FROM glossary WHERE id = ?", (gloss_t3,)).fetchone()[0] == "rolled_back"
        conn.close()

        # Step B: Rollback Turn 2 -> cascades References/02_turn2_note.md, glossary, LDR, assignment, affection->51, progress->active
        r2 = client.post(
            f"/api/chat/sessions/{session_id}/rollback_step",
            json={"expected_user_msg": "问题2", "expected_assistant_msg": "回答2"},
        )
        assert r2.status_code == 200, r2.text
        d2 = r2.json()
        assert d2.get("rolled_back_turn_id") == "turn_b67_2"
        assert d2["invalidated_memory_id"] == mem_t2
        assert not os.path.exists(t2_ref)
        assert os.path.exists(t1_ref)
        mock_rag.delete_memory.assert_called_once_with("doc_b67_t2")

        conn = get_db_connection()
        assert conn.execute("SELECT status FROM glossary WHERE id = ?", (gloss_id,)).fetchone()[0] == "rolled_back"
        assert conn.execute("SELECT status FROM learning_decision_records WHERE id = ?", (ldr_id,)).fetchone()[0] == "rolled_back"
        assert conn.execute("SELECT status FROM course_assignments WHERE id = ?", (hw_id,)).fetchone()[0] == "rolled_back"
        assert conn.execute("SELECT value FROM affection WHERE id = 1").fetchone()[0] == 51
        assert conn.execute("SELECT status FROM course_progress WHERE id = ?", (prog_id,)).fetchone()[0] == "active"
        conn.close()

        # Step C: LIFO Rollback Turn 1 -> recognizes Turn 1 as new latest active turn, removes 01_turn1_note.md and restores affection->50
        r1 = client.post(
            f"/api/chat/sessions/{session_id}/rollback_step",
            json={"expected_user_msg": "问题1", "expected_assistant_msg": "回答1"},
        )
        assert r1.status_code == 200, r1.text
        assert r1.json().get("rolled_back_turn_id") == "turn_b67_1"
        assert not os.path.exists(t1_ref)
        assert os.path.exists(base_ref)
        conn = get_db_connection()
        assert conn.execute("SELECT value FROM affection WHERE id = 1").fetchone()[0] == 50
        conn.close()



