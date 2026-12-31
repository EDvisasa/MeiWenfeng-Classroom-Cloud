from unittest.mock import patch
from backend.services.stream_parser import StreamParser
from backend.services.response_pipeline import ResponsePipeline


def test_stream_parser_excludes_thinking_from_full_content():
    """ISSUE-106: thinking (reasoning_content) must still be yielded for UI, but NEVER concatenated into full_content."""
    parser = StreamParser()

    e1 = parser.process_chunk({"type": "thinking", "text": "Let me inspect the workspace with dir."})
    e2 = parser.process_chunk({"type": "text", "text": "我来帮你查一下。"})

    assert e1 == {"type": "thinking", "text": "Let me inspect the workspace with dir."}
    assert e2 == {"type": "text", "text": "我来帮你查一下。"}
    assert "Let me inspect" not in parser.get_full_content()
    assert "Let me inspect" not in parser.get_clean_content()
    assert parser.get_clean_content() == "我来帮你查一下。"
    # Reasoning is tracked separately for tool-loop assistant_msg.reasoning_content
    assert parser.get_full_reasoning() == "Let me inspect the workspace with dir."


def test_response_pipeline_isolates_pre_tool_text_from_memory_logs(tmp_path):
    """ISSUE-106: intermediate narration emitted before tool calls must NOT leak into L0 memory_logs."""
    import sqlite3

    db_file = str(tmp_path / "test_mem.db")
    conn = sqlite3.connect(db_file)
    conn.execute(
        """
        CREATE TABLE memory_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            content TEXT,
            summary TEXT,
            level INTEGER,
            status TEXT,
            session_id TEXT,
            chroma_doc_id TEXT,
            timestamp TEXT
        )
        """
    )
    conn.commit()
    conn.close()

    def _get_test_conn():
        c = sqlite3.connect(db_file)
        c.row_factory = sqlite3.Row
        return c

    def _fake_stream():
        yield {"type": "thinking", "text": "Checking files..."}
        yield {"type": "text", "text": "I couldn't find any files. Let me run dir."}
        yield {"type": "tool_start", "tool_name": "execute_bash", "command": "dir"}
        yield {"type": "tool_end", "tool_name": "execute_bash", "output": "02_lesson.md"}
        yield {"type": "thinking", "text": "Now I see the file. Format: concise Chinese."}
        yield {"type": "text", "text": "看过了，两处空缺填得又准又稳！"}

    saved_rag_texts = []

    class _FakeRag:
        def save_memory(self, user_msg, ai_msg, level=0, session_id=None):
            saved_rag_texts.append(ai_msg)
            return "doc_test_1"

    pipeline = ResponsePipeline(session_id="sess_issue106", auto_summarize=False)
    pipeline.original_user_msg = "宝宝，我改好了，你看看对不对"

    with patch("backend.services.response_pipeline.get_db_connection", side_effect=_get_test_conn), \
         patch("backend.services.response_pipeline.get_rag_client", return_value=_FakeRag()), \
         patch("backend.database.DB_PATH", db_file):
        list(pipeline.process_stream(_fake_stream()))

    check_conn = sqlite3.connect(db_file)
    row = check_conn.execute("SELECT content FROM memory_logs LIMIT 1").fetchone()
    check_conn.close()

    assert row is not None
    content = row[0]
    assert "看过了，两处空缺填得又准又稳！" in content
    assert "I couldn't find any files" not in content
    assert "Checking files" not in content
    assert saved_rag_texts == ["看过了，两处空缺填得又准又稳！"]
