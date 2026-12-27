"""
ProtocolTagSanitizer (ISSUE-110)
--------------------------------
Single canonical in-process module owning all internal protocol XML tags,
known tool names, and intent-based text sanitization interfaces used across:
- stream_parser
- response_pipeline
- memory_search_engine
- memory_decay
- session_store
- context_manager
"""

import re
from typing import Optional

CANONICAL_TOOL_NAMES = frozenset({
    "read_file",
    "grep_search",
    "execute_bash",
    "replace_file_content",
    "create_file",
    "write_file",
    "list_dir",
    "web_search",
    "read_url_content",
    "call_openclaw_agent",
    "search_memory",
    "get_memory_timeline",
    "get_memory_calendar",
    "expand_memory",
})

TOOL_CN_LABELS = {
    "read_file": "查阅工作区文档",
    "replace_file_content": "修改沙盒代码",
    "write_file": "写入沙盒文件",
    "create_file": "创建沙盒文件",
    "list_dir": "查看目录结构",
    "grep_search": "检索代码内容",
    "execute_bash": "执行终端命令",
    "web_search": "联网检索资料",
    "read_url_content": "阅读网页内容",
    "get_memory_calendar": "查阅记忆日程",
    "get_memory_timeline": "回溯记忆时间线",
    "search_memory": "检索历史记忆",
    "expand_memory": "展开历史记忆详情",
    "call_openclaw_agent": "联络教务助手",
}

STRIP_INTERNAL_TAGS_RE = re.compile(
    r"<(?:think|thought|inner_thought|monologue)\b[^>]*/>"
    r"|<(think|thought|inner_thought|monologue)\b[^>]*(?<!/)>[\s\S]*?(?:</\1>|$)"
    r"|<(property_update|finalize_mission|new_course|reset_pending_syllabus|memory_decay|system_pass|ldr_record|ldr_review|assign_homework|update_homework|grade_homework)\b[^>]*>(?:[\s\S]*?</\2>)?"
    r"|</(?:think|thought|inner_thought|monologue|property_update|finalize_mission|new_course|reset_pending_syllabus|memory_decay|system_pass|ldr_record|ldr_review|assign_homework|update_homework|grade_homework)\s*>",
    re.IGNORECASE,
)

TOOL_XML_TAGS_RE = re.compile(
    r"<tool_batch\b[^>]*/>|<tool_batch\b[^>]*(?<!/)>[\s\S]*?(?:</tool_batch>|$)"
    r"|<tool_call\b[^>]*/>|<tool_call\b[^>]*(?<!/)>[\s\S]*?(?:</tool_call>|$)"
    r"|<call_tool\b[^>]*/>|<call_tool\b[^>]*(?<!/)>[\s\S]*?(?:</call_tool>|$)"
    r"|<execute_bash\b[^>]*/>|<execute_bash\b[^>]*(?<!/)>[\s\S]*?(?:</execute_bash>|$)"
    r"|<function(?:=|\b)[^>]*/>|<function(?:=|\b)[^>]*(?<!/)>[\s\S]*?(?:</function>|$)"
    r"|</(?:tool_batch|tool_call|call_tool|execute_bash|function)\s*>",
    re.IGNORECASE,
)

_CALL_TOOL_BLOCK_RE = re.compile(
    r'<call_tool\b[^>]*\bname=["\']([^"\']+)["\'][^>]*>[\s\S]*?</call_tool>',
    re.IGNORECASE,
)

_TOOL_OUTPUT_BLOCK_RE = re.compile(
    r'<(?:tool_output|tool_result|tool_batch)\b[^>]*>[\s\S]*?</(?:tool_output|tool_result|tool_batch)>',
    re.IGNORECASE,
)

_INLINE_TOOL_NAME_RE = re.compile(
    r"\b(" + "|".join(re.escape(k) for k in TOOL_CN_LABELS.keys()) + r")\b"
)


def normalize_stripped_whitespace(text: str) -> str:
    """Collapse trailing horizontal spaces and excessive blank lines left after tag stripping."""
    cleaned = re.sub(r"[ \t]+\n", "\n", text)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def strip_tool_calls(text: Optional[str]) -> str:
    """Remove tool-wrapper XML tags and empty shells (e.g., <tool_batch> </tool_batch>)."""
    if not text:
        return ""
    return normalize_stripped_whitespace(TOOL_XML_TAGS_RE.sub("", text))


def strip_for_memory(text: Optional[str]) -> str:
    """Remove internal reasoning, state, and tool-wrapper tags before persisting or surfacing memory."""
    if not text:
        return ""
    cleaned = STRIP_INTERNAL_TAGS_RE.sub("", text)
    cleaned = TOOL_XML_TAGS_RE.sub("", cleaned)
    return normalize_stripped_whitespace(cleaned)


def strip_for_diary(text: Optional[str]) -> str:
    """Sanitize raw chat turns for L1/L2+ diary compaction, replacing English tool calls with concise Chinese labels."""
    if not text:
        return ""
    cleaned = _CALL_TOOL_BLOCK_RE.sub(
        lambda m: f"（{TOOL_CN_LABELS.get(m.group(1).strip(), '调用辅助工具')}）",
        text,
    )
    cleaned = _TOOL_OUTPUT_BLOCK_RE.sub("", cleaned)
    cleaned = strip_tool_calls(cleaned)
    cleaned = _INLINE_TOOL_NAME_RE.sub(
        lambda m: TOOL_CN_LABELS.get(m.group(1), m.group(1)),
        cleaned,
    )
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def strip_for_title(text: Optional[str]) -> str:
    """Strip internal reasoning and residual XML tags for compact session title generation."""
    if not text:
        return ""
    cleaned = strip_for_memory(text)
    cleaned = re.sub(r"<[^>]+>", " ", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()
