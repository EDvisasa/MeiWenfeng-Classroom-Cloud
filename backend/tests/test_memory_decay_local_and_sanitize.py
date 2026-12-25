from datetime import datetime
from backend.services.memory_decay import sanitize_diary_source_text


def test_sanitize_diary_source_text_filters_english_tool_calls():
    raw = (
        '【对话记录 (2026-12-25 23:45)】\n'
        '用户：帮我看看今天的笔记\n'
        '媚吻锋：<call_tool name="read_file"><path>data/materials/daily/default/Sandbox/a.py</path></call_tool>'
        '<tool_output>very long raw stdout...</tool_output>'
        '随后我用 search_memory 和 replace_file_content 完成了核对。'
    )
    cleaned = sanitize_diary_source_text(raw)
    assert "<call_tool" not in cleaned
    assert "<tool_output" not in cleaned
    assert "very long raw stdout" not in cleaned
    assert "read_file" not in cleaned
    assert "search_memory" not in cleaned
    assert "replace_file_content" not in cleaned
    assert "查阅工作区文档" in cleaned
    assert "检索历史记忆" in cleaned
    assert "修改沙盒代码" in cleaned


def test_local_timestamp_format_matches_system_clock():
    local_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    assert len(local_str) == 19
    assert local_str[4] == "-" and local_str[13] == ":"
