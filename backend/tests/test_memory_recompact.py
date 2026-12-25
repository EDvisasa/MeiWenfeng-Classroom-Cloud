import json
import sqlite3
import pytest
from fastapi.testclient import TestClient

from backend.main import app
from backend.services import memory_decay


def _create_isolated_db(db_path):
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE memory_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            content TEXT,
            summary TEXT,
            level INTEGER DEFAULT 0,
            status TEXT DEFAULT 'active',
            session_id TEXT DEFAULT NULL,
            chroma_doc_id TEXT DEFAULT NULL,
            source_ids TEXT DEFAULT NULL
        )
        """
    )
    conn.commit()
    return conn


def test_recompact_preview_exact_lineage_does_not_mutate_db(tmp_path, monkeypatch):
    db_file = tmp_path / "test_recompact.db"
    conn = _create_isolated_db(db_file)
    conn.execute(
        "INSERT INTO memory_logs (id, timestamp, content, summary, level, status) VALUES (1, '2026-12-25 20:00:00', '【对话】讨论傅里叶变换', '', 0, 'compressed')"
    )
    conn.execute(
        "INSERT INTO memory_logs (id, timestamp, content, summary, level, status) VALUES (2, '2026-12-25 20:10:00', '【对话】推导欧拉公式', '', 0, 'compressed')"
    )
    conn.execute(
        "INSERT INTO memory_logs (id, timestamp, content, summary, level, status, source_ids) "
        "VALUES (10, '2026-12-25 20:15:00', '', '【时间跨度】：2026-12-25 20:00 ~ 2026-12-25 20:10\n【详细纪要】：旧版摘要。', 1, 'active', ?)",
        (json.dumps([1, 2]),),
    )
    conn.commit()
    conn.close()

    def _get_conn():
        c = sqlite3.connect(str(db_file))
        c.row_factory = sqlite3.Row
        return c

    monkeypatch.setattr(memory_decay, "get_db_connection", _get_conn)
    captured = {}

    def _fake_generate(text, prompt):
        captured["text"] = text
        captured["prompt"] = prompt
        return "【时间跨度】：2026-12-25 20:00 ~ 2026-12-25 20:10\n【详细纪要】：重点保留了傅里叶变换与欧拉公式推导。"

    monkeypatch.setattr(memory_decay, "generate_summary", _fake_generate)

    client = TestClient(app)
    res = client.post("/api/chat/memory/10/recompact/preview", json={"instruction": "重点保留数学推导"})
    assert res.status_code == 200
    data = res.json()
    assert data["lineage_mode"] == "exact"
    assert data["source_count"] == 2
    assert "重点保留数学推导" in captured["prompt"]
    assert "傅里叶变换" in captured["text"]
    assert "重点保留了傅里叶变换" in data["candidate_summary"]

    # Confirm DB was NOT modified during preview
    c = _get_conn()
    row = c.execute("SELECT summary FROM memory_logs WHERE id = 10").fetchone()
    c.close()
    assert "旧版摘要。" in row["summary"]


def test_recompact_preview_historical_time_span_fallback_and_apply_sync(tmp_path, monkeypatch):
    db_file = tmp_path / "test_recompact_hist.db"
    conn = _create_isolated_db(db_file)
    conn.execute(
        "INSERT INTO memory_logs (id, timestamp, content, summary, level, status) VALUES (1, '2026-12-20 19:12:00', '讨论热力学第一定律', '', 0, 'compressed')"
    )
    conn.execute(
        "INSERT INTO memory_logs (id, timestamp, content, summary, level, status) VALUES (2, '2026-12-20 19:35:00', '讨论熵增原理', '', 0, 'compressed')"
    )
    # Historical L1 without source_ids
    conn.execute(
        "INSERT INTO memory_logs (id, timestamp, content, summary, level, status, source_ids) "
        "VALUES (20, '2026-12-20 19:40:00', '', '【时间跨度】：2026-12-20 19:12 ~ 2026-12-20 19:35\n【详细纪要】：历史旧摘要。', 1, 'active', NULL)"
    )
    conn.commit()
    conn.close()

    def _get_conn():
        c = sqlite3.connect(str(db_file))
        c.row_factory = sqlite3.Row
        return c

    monkeypatch.setattr(memory_decay, "get_db_connection", _get_conn)
    monkeypatch.setattr(
        memory_decay,
        "generate_summary",
        lambda text, prompt: "【时间跨度】：2026-12-20 19:12 ~ 2026-12-20 19:35\n【详细纪要】：新历史摘要。",
    )

    synced = {}
    import backend.curator.rag_reindexer as rag_reindexer
    monkeypatch.setattr(
        rag_reindexer,
        "call_sync_knowledge",
        lambda client, docs, dataset_name="Memory_Knowledge", course_id="default": synced.update(docs),
    )

    client = TestClient(app)
    res_prev = client.post("/api/chat/memory/20/recompact/preview", json={})
    assert res_prev.status_code == 200
    assert res_prev.json()["lineage_mode"] == "time_span"
    assert res_prev.json()["source_count"] == 2

    res_apply = client.put("/api/chat/memory/20", json={"summary": "【时间跨度】：2026-12-20 19:12 ~ 2026-12-20 19:35\n【详细纪要】：手动微调版。"})
    assert res_apply.status_code == 200

    c = _get_conn()
    row = c.execute("SELECT summary FROM memory_logs WHERE id = 20").fetchone()
    c.close()
    assert "手动微调版。" in row["summary"]
    assert "Memory_Level_1_20.md" in synced
    assert "手动微调版。" in synced["Memory_Level_1_20.md"]


def test_historical_same_day_merged_l1_recovers_earlier_morning_l0s(tmp_path, monkeypatch):
    """历史同日合并的 L1 日记，即使旧【时间跨度】只写了晚间批次，重压时也必须找回早间已压缩 L0，绝不丢上下文。"""
    db_file = tmp_path / "test_recompact_sameday.db"
    conn = _create_isolated_db(db_file)
    # 早间已压缩 L0
    conn.execute(
        "INSERT INTO memory_logs (id, timestamp, content, summary, level, status) "
        "VALUES (1, '2026-12-22 10:05:00', '早间讨论拉普拉斯变换', '', 0, 'compressed')"
    )
    # 晚间已压缩 L0
    conn.execute(
        "INSERT INTO memory_logs (id, timestamp, content, summary, level, status) "
        "VALUES (2, '2026-12-22 21:10:00', '晚间讨论零极点稳定性', '', 0, 'compressed')"
    )
    # 历史同日合并 L1（无 source_ids，且旧【时间跨度】只覆盖晚间 21:00~21:10）
    conn.execute(
        "INSERT INTO memory_logs (id, timestamp, content, summary, level, status, source_ids) "
        "VALUES (30, '2026-12-22 21:15:00', '', '【时间跨度】：2026-12-22 21:00 ~ 2026-12-22 21:10\n【详细纪要】：合并旧摘要。', 1, 'active', NULL)"
    )
    conn.commit()
    conn.close()

    def _get_conn():
        c = sqlite3.connect(str(db_file))
        c.row_factory = sqlite3.Row
        return c

    monkeypatch.setattr(memory_decay, "get_db_connection", _get_conn)
    captured = {}

    def _fake_generate(text, prompt):
        captured["text"] = text
        return "【时间跨度】：2026-12-22 10:05 ~ 2026-12-22 21:10\n【详细纪要】：完整涵盖早晚两次讨论。"

    monkeypatch.setattr(memory_decay, "generate_summary", _fake_generate)

    client = TestClient(app)
    res = client.post("/api/chat/memory/30/recompact/preview", json={})
    assert res.status_code == 200
    data = res.json()
    assert data["source_count"] == 2
    assert "拉普拉斯变换" in captured["text"]
    assert "零极点稳定性" in captured["text"]

