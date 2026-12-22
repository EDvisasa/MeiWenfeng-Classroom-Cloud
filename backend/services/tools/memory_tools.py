"""[Memory] Four atomic active-memory funnel tools (calendar / timeline / search / expand)."""
from backend.services.tools.base import AgentTool

_MEMORY_SHARED_DATE_PROPS = {
    "date_range": {
        "type": "string",
        "description": "Optional date filter: 'YYYY-MM-DD', 'YYYY-MM', 'YYYY' (year, e.g. '2026'), 'recent_7d', 'recent_30d', or 'all' (full history). Omit all date params when querying the whole archive.",
    },
    "start_date": {
        "type": "string",
        "description": "Optional inclusive start date ('YYYY-MM-DD').",
    },
    "end_date": {
        "type": "string",
        "description": "Optional inclusive end date ('YYYY-MM-DD').",
    },
}

_MEMORY_TARGET_PROP = {
    "type": "string",
    "enum": ["all", "journals", "conversations"],
    "description": "Source filter: 'journals' (daily summaries), 'conversations' (past chat turns), or 'all'. Default is 'all'.",
}

_MEMORY_ORDER_PROP = {
    "type": "string",
    "enum": ["newest", "oldest"],
    "description": "Sort/selection direction when truncated: 'newest' (default, latest first) or 'oldest' (chronologically earliest first).",
}

_MEMORY_LIMIT_PROP = {
    "type": "integer",
    "description": "Maximum preview hits to return. Default 5, hard ceiling 15.",
}


class GetMemoryCalendarTool(AgentTool):
    name = "get_memory_calendar"
    description = (
        "[Memory] List active dates with daily conversation segment counts, "
        "session titles, and diary counts (not stored on disk; [Memory] is the ONLY tool category for chat/journal history). "
        "Start here to map date spans or find earliest/latest history: omit all date params or pass date_range='YYYY' (e.g. '2026') or 'all'; "
        "set order='oldest' to inspect earliest active days first, or target='conversations'/'journals' so diaries do not mask conversation dates."
    )
    is_safe = True
    parameters_schema = {
        "type": "object",
        "properties": {
            **_MEMORY_SHARED_DATE_PROPS,
            "target": _MEMORY_TARGET_PROP,
            "order": _MEMORY_ORDER_PROP,
            "limit": {
                "type": "integer",
                "description": "Maximum active dates to list. Default 15, hard ceiling 31.",
            },
        },
    }

    def execute(self, params: dict) -> str:
        from backend.services.memory_search_engine import MemorySearchEngine

        p = params or {}
        return MemorySearchEngine().calendar(
            start_date=p.get("start_date"),
            end_date=p.get("end_date"),
            date_range=p.get("date_range"),
            target=(p.get("target") or "all").strip().lower(),
            order=(p.get("order") or "newest").strip().lower(),
            limit=p.get("limit"),
        )


class GetMemoryTimelineTool(AgentTool):
    name = "get_memory_timeline"
    description = (
        "[Memory] Browse past dialogues and diaries chronologically by date or date range "
        "(not stored on disk). Omit dates or pass date_range='YYYY'/'all' for macro spans, "
        "and set order='oldest' to start from the earliest records. Returns concise previews with record IDs, or active dates if empty."
    )
    is_safe = True
    parameters_schema = {
        "type": "object",
        "properties": {
            **_MEMORY_SHARED_DATE_PROPS,
            "target": _MEMORY_TARGET_PROP,
            "order": _MEMORY_ORDER_PROP,
            "limit": _MEMORY_LIMIT_PROP,
        },
    }

    def execute(self, params: dict) -> str:
        from backend.services.memory_search_engine import MemorySearchEngine

        p = params or {}
        return MemorySearchEngine().timeline(
            date_range=p.get("date_range"),
            start_date=p.get("start_date"),
            end_date=p.get("end_date"),
            target=(p.get("target") or "all").strip().lower(),
            order=(p.get("order") or "newest").strip().lower(),
            limit=p.get("limit"),
        )


class SearchMemoryTool(AgentTool):
    name = "search_memory"
    description = (
        "[Memory] Search past dialogues, shared promises, and diaries by specific keyword or phrase "
        "(not stored on disk). Best when looking up exact terms; for date spans or earliest history, "
        "use get_memory_calendar or get_memory_timeline first. Returns concise previews and record IDs."
    )
    is_safe = True
    parameters_schema = {
        "type": "object",
        "properties": {
            "query": {
                "type": "string",
                "description": "Keywords or exact phrase to search.",
            },
            "target": _MEMORY_TARGET_PROP,
            **_MEMORY_SHARED_DATE_PROPS,
            "limit": _MEMORY_LIMIT_PROP,
        },
        "required": ["query"],
    }

    def execute(self, params: dict) -> str:
        from backend.services.memory_search_engine import MemorySearchEngine

        p = params or {}
        return MemorySearchEngine().search(
            query=(p.get("query") or ""),
            target=(p.get("target") or "all").strip().lower(),
            date_range=p.get("date_range"),
            start_date=p.get("start_date"),
            end_date=p.get("end_date"),
            limit=p.get("limit"),
        )


class ExpandMemoryTool(AgentTool):
    name = "expand_memory"
    description = (
        "[Memory] Read full diary entry or surrounding conversation turns for a specific record_id "
        "found by search_memory or get_memory_timeline (not stored on disk)."
    )
    is_safe = True
    parameters_schema = {
        "type": "object",
        "properties": {
            "source_type": {
                "type": "string",
                "enum": ["journal", "conversation"],
                "description": "Record source type: 'journal' or 'conversation'.",
            },
            "record_id": {
                "type": "integer",
                "description": "Target record ID from search_memory or get_memory_timeline preview.",
            },
            "context_turns": {
                "type": "integer",
                "description": "For conversations: messages before and after record_id in the same session. Default 4, max 8.",
            },
        },
        "required": ["source_type", "record_id"],
    }

    def execute(self, params: dict) -> str:
        from backend.services.memory_search_engine import MemorySearchEngine

        p = params or {}
        return MemorySearchEngine().expand(
            source_type=(p.get("source_type") or "").strip().lower(),
            record_id=p.get("record_id"),
            context_turns=p.get("context_turns"),
        )
