from backend.services.protocol_tags import (
    CANONICAL_TOOL_NAMES,
    strip_for_diary,
    strip_for_memory,
    strip_for_title,
    strip_tool_calls,
)


def test_strip_for_memory_removes_internal_and_tool_tags():
    raw = (
        "<think>secret plan</think>\n"
        "正经回答内容\n"
        "<call_tool name=\"read_file\">{\"path\":\"a.md\"}</call_tool>\n"
        "<monologue>内心独白</monologue>\n"
        "<property_update affection_delta=\"+1\" />"
    )
    assert strip_for_memory(raw) == "正经回答内容"


def test_strip_for_diary_replaces_tool_calls_with_chinese_labels():
    raw = (
        "我先查一下：<call_tool name=\"read_file\">{\"path\":\"a.md\"}</call_tool>\n"
        "<tool_output>raw dump</tool_output>\n"
        "随后调用 search_memory 核对。"
    )
    cleaned = strip_for_diary(raw)
    assert "查阅工作区文档" in cleaned
    assert "检索历史记忆" in cleaned
    assert "read_file" not in cleaned
    assert "raw dump" not in cleaned


def test_strip_tool_calls_and_strip_for_title():
    assert strip_tool_calls("前置 <tool_batch></tool_batch> 后置") == "前置  后置"
    assert strip_for_title("<think>abc</think> <b>你好世界</b> <monologue>hi</monologue>") == "你好世界"
    assert {"read_file", "search_memory", "execute_bash", "call_openclaw_agent"}.issubset(CANONICAL_TOOL_NAMES)
