import sqlite3
import pytest

from backend.database import init_db
from backend.services.session_store import (
    PROTECTED_TRIO_SESSION_ID,
    SessionStore,
    SessionStoreError,
)


def _make_isolated_store(tmp_path, monkeypatch, fake_rag=None):
    db_file = tmp_path / "session_store_test.db"
    monkeypatch.setattr("backend.database.DB_PATH", str(db_file))
    init_db()

    def _conn():
        conn = sqlite3.connect(str(db_file))
        conn.row_factory = sqlite3.Row
        return conn

    return SessionStore(
        db_conn_factory=_conn,
        rag_client_factory=(lambda: fake_rag) if fake_rag is not None else None,
    ), _conn


def test_session_store_save_list_and_protected_trio_session(tmp_path, monkeypatch):
    store, _ = _make_isolated_store(tmp_path, monkeypatch)

    store.save_session(
        session_id="sess_1",
        title="Test Session",
        messages=[
            {"role": "user", "content": "Hello", "timestamp": "2026-12-22 10:00:00"},
            {"role": "assistant", "content": "Hi there", "timestamp": "2026-12-22 10:00:05"},
        ],
        course_id="course_math",
    )

    sessions = store.list_sessions()
    assert sessions[0]["id"] == PROTECTED_TRIO_SESSION_ID
    sess1 = next(s for s in sessions if s["id"] == "sess_1")
    assert sess1["course_id"] == "course_math"
    assert len(sess1["messages"]) == 2

    with pytest.raises(SessionStoreError) as exc_info:
        store.delete_session(PROTECTED_TRIO_SESSION_ID)
    assert exc_info.value.status_code == 403


def test_session_store_memory_status_cross_session_count(tmp_path, monkeypatch):
    store, conn_fn = _make_isolated_store(tmp_path, monkeypatch)

    conn = conn_fn()
    conn.execute(
        "INSERT INTO memory_logs (content, level, status, session_id) VALUES (?, 0, 'active', ?)",
        ("turn in sess A", "sess_A"),
    )
    conn.execute(
        "INSERT INTO memory_logs (content, level, status, session_id) VALUES (?, 0, 'active', ?)",
        ("turn in sess B", "sess_B"),
    )
    conn.execute(
        "INSERT INTO memory_logs (content, level, status, summary, session_id) VALUES (?, 1, 'active', ?, ?)",
        ("diary body", "diary summary", "sess_A"),
    )
    conn.commit()
    conn.close()

    status_a = store.get_memory_status(session_id="sess_A")
    assert status_a["uncompacted_count"] == 2
    assert status_a["cross_session_uncompacted_count"] == 1
    assert status_a["total_diaries"] == 1


def test_session_store_delete_and_rollback_drift_guard(tmp_path, monkeypatch):
    deleted_docs = []

    class _FakeRag:
        def delete_memory(self, doc_id):
            deleted_docs.append(doc_id)
            return True

    store, conn_fn = _make_isolated_store(tmp_path, monkeypatch, fake_rag=_FakeRag())

    store.save_session(
        session_id="sess_rb",
        title="Rollback Session",
        messages=[
            {"role": "user", "content": "Q1"},
            {"role": "assistant", "content": "A1"},
        ],
    )

    # 409 drift guard
    with pytest.raises(SessionStoreError) as exc_info:
        store.rollback_last_turn("sess_rb", expected_assistant_msg="WRONG")
    assert exc_info.value.status_code == 409

    # Valid LIFO rollback
    res = store.rollback_last_turn("sess_rb", expected_user_msg="Q1", expected_assistant_msg="A1")
    assert res["status"] == "success"
    assert res["remaining_messages"] == 0

    # 400 when empty
    with pytest.raises(SessionStoreError) as empty_exc:
        store.rollback_last_turn("sess_rb")
    assert empty_exc.value.status_code == 400

    # Delete session invalidates memory & deletes chroma doc
    conn = conn_fn()
    conn.execute(
        "INSERT INTO memory_logs (content, level, status, session_id, chroma_doc_id) VALUES (?, 0, 'active', ?, ?)",
        ("orphan mem", "sess_rb", "doc_123"),
    )
    conn.commit()
    conn.close()

    del_res = store.delete_session("sess_rb")
    assert del_res["invalidated_memory_count"] == 1
    assert del_res["deleted_chroma_count"] == 1
    assert deleted_docs == ["doc_123"]


def test_rename_session_and_trio_protection(tmp_path, monkeypatch):
    store, _ = _make_isolated_store(tmp_path, monkeypatch)
    store.save_session("sess_r1", "旧标题", [{"role": "user", "content": "hi"}])

    res = store.rename_session("sess_r1", "  新标题：滴天髓复盘  ")
    assert res["status"] == "success"
    assert res["title"] == "新标题：滴天髓复盘"

    sessions = store.list_sessions()
    target = next(s for s in sessions if s["id"] == "sess_r1")
    assert target["title"] == "新标题：滴天髓复盘"

    with pytest.raises(SessionStoreError) as empty_exc:
        store.rename_session("sess_r1", "   ")
    assert empty_exc.value.status_code == 400

    with pytest.raises(SessionStoreError) as trio_exc:
        store.rename_session(PROTECTED_TRIO_SESSION_ID, "试图改名")
    assert trio_exc.value.status_code == 403


def test_auto_title_session_llm_and_fallback(tmp_path, monkeypatch):
    store, _ = _make_isolated_store(tmp_path, monkeypatch)
    store.save_session("sess_auto_1", "新对话", [{"role": "user", "content": "帮我讲解一下八字排盘里的月柱起法"}])

    res = store.auto_title_session(
        "sess_auto_1",
        "帮我讲解一下八字排盘里的月柱起法",
        "月柱由节气与年干推算而来...",
        llm_fn=lambda text, prompt: "<think>思考中</think>\n《八字月柱排盘入门》",
    )
    assert res["status"] == "success"
    assert res["source"] == "llm"
    assert res["title"] == "八字月柱排盘入门"

    # Fallback when LLM raises
    store.save_session("sess_auto_2", "新对话", [{"role": "user", "content": "今天晚上想复习一下线性代数特征值"}])

    def _boom(text, prompt):
        raise RuntimeError("offline")

    fb = store.auto_title_session("sess_auto_2", "今天晚上想复习一下线性代数特征值", llm_fn=_boom)
    assert fb["source"] == "fallback"
    assert fb["title"] == "今天晚上想复习一下线性代数特征值"

    with pytest.raises(SessionStoreError) as trio_exc:
        store.auto_title_session(PROTECTED_TRIO_SESSION_ID, "hello")
    assert trio_exc.value.status_code == 403
