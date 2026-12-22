import os
import re
import shlex
import uuid
import concurrent.futures
from typing import Dict, Any, List, Generator, Optional

# Import the registry directly
from backend.services.agent_tools import TOOL_REGISTRY

VALID_PERMISSION_MODES = ("review", "auto", "turbo")

_CHAIN_OR_REDIRECT_PATTERN = re.compile(r"(&&|\|\||;|\||>|>>|\$\(|`)")
_SAFE_AUTO_BINARIES = frozenset({
    "pytest", "python", "python3", "node", "ls", "dir", "pwd", "echo", "which", "where",
})
_SAFE_AUTO_GIT_SUBCMDS = frozenset({"status", "diff", "log", "show"})


def normalize_permission_mode(mode: Optional[str]) -> str:
    raw = str(mode or "review").strip().lower()
    return raw if raw in VALID_PERMISSION_MODES else "review"


def is_safe_auto_bash_command(command: str) -> bool:
    """Auto 模式下允许免弹窗自动放行的安全只读/测试命令白名单。"""
    cmd = (command or "").strip()
    if not cmd or _CHAIN_OR_REDIRECT_PATTERN.search(cmd):
        return False

    try:
        tokens = shlex.split(cmd, posix=True)
    except ValueError:
        return False
    if not tokens:
        return False

    base = os.path.basename(tokens[0]).lower()
    if base.endswith(".exe"):
        base = base[:-4]

    if base in _SAFE_AUTO_BINARIES:
        # Guard against inline destructive python -c / node -e
        if base in ("python", "python3") and any(t in ("-c", "-m") for t in tokens[1:]):
            # Allow `python -m pytest ...` and `python -m unittest ...`
            if "-m" in tokens[1:]:
                m_idx = tokens.index("-m")
                mod = tokens[m_idx + 1].lower() if m_idx + 1 < len(tokens) else ""
                return mod in ("pytest", "unittest")
            return False
        if base == "node" and any(t in ("-e", "--eval") for t in tokens[1:]):
            return False
        return True

    if base == "git" and len(tokens) >= 2:
        sub = tokens[1].lower()
        if sub in _SAFE_AUTO_GIT_SUBCMDS:
            return True
        if sub == "branch" and not any(t in ("-d", "-D", "--delete", "-m", "-M") for t in tokens[2:]):
            return True
        return False

    if base == "npm" and len(tokens) >= 2 and tokens[1].lower() in ("test", "run"):
        if tokens[1].lower() == "test":
            return True
        return len(tokens) >= 3 and tokens[2].lower() in ("test", "build", "lint")

    if base == "npx" and len(tokens) >= 2 and tokens[1].lower() in ("vitest", "jest", "tsc"):
        return True

    return False


def should_require_approval(
    tool_name: str,
    tool_obj: Any,
    param: Optional[Dict[str, Any]],
    permission_mode: Optional[str] = "review",
) -> bool:
    """根据三档权限决定工具是否需要 HITL 人工弹窗审核。"""
    if tool_obj and getattr(tool_obj, "is_safe", True):
        return False

    mode = normalize_permission_mode(permission_mode)
    if mode == "turbo":
        return False
    if mode == "auto" and tool_name == "execute_bash":
        cmd = (param or {}).get("command", "")
        if is_safe_auto_bash_command(cmd):
            return False
    return True


class ToolExecutionEngine:
    """Executes agent tools safely and concurrently, yielding events for the frontend."""

    def __init__(self, permission_mode: str = "review"):
        self.permission_mode = normalize_permission_mode(permission_mode)
    
    def _format_command_str(self, t_name: str, t_param: dict) -> str:
        if t_name == "read_file":
            path = t_param.get("path", "")
            start_line = t_param.get("start_line", "")
            end_line = t_param.get("end_line", "")
            if start_line and end_line:
                return f"{path} (Lines {start_line}-{end_line})"
            elif start_line:
                return f"{path} (From line {start_line})"
            else:
                return path
        elif t_name == "grep_search":
            return f"Search '{t_param.get('query', '')}' in {t_param.get('dir_path', '')}"
        elif t_name == "web_search":
            return f"Web Search: '{t_param.get('query', '')}'"
        elif t_name == "read_url_content":
            url = t_param.get("url", "")
            start_line = t_param.get("start_line", "")
            if start_line:
                return f"Browser: {url} (Line {start_line}+)"
            return f"Browser: {url}"
        elif t_name == "execute_bash":
            return t_param.get("command", "")
        elif t_name in ("search_memory", "get_memory_timeline", "get_memory_calendar"):
            target = str(t_param.get("target") or "all").strip().lower()
            order = str(t_param.get("order") or "newest").strip().lower()
            qualifiers = [q for q in (
                target if target in ("journals", "conversations") else "",
                "oldest" if (t_name != "search_memory" and order == "oldest") else "",
            ) if q]
            suffix = f" ({', '.join(qualifiers)})" if qualifiers else ""
            if t_name == "search_memory":
                return f"Remembering{suffix}: '{t_param.get('query', '')}'"
            sd = t_param.get("start_date")
            ed = t_param.get("end_date")
            scope = f"{sd or '...'}..{ed or '...'}" if (sd or ed) else (t_param.get("date_range") or "all")
            prefix = "Remembering calendar" if t_name == "get_memory_calendar" else "Remembering timeline"
            return f"{prefix}{suffix}: {scope}"
        elif t_name == "expand_memory":
            return f"Remembering detail: {t_param.get('source_type', '')}#{t_param.get('record_id', '')}"
        else:
            args = []
            for k, v in t_param.items():
                if k != "approval_id":
                    args.append(f"{k}={v}")
            return f"{t_name}({', '.join(args)})"
            
    @staticmethod
    def _sanitize_tool_output(output: Any, max_chars: int = 40000) -> str:
        s = str(output)
        if len(s) > max_chars:
            return s[:max_chars] + f"\n\n[Warning: Tool output exceeded global safety ceiling ({max_chars} chars) and was truncated to prevent HTTP 413 / context overflow.]"
        return s

    def execute_tools(self, tools_to_run: List[Dict[str, Any]]) -> Generator[Dict[str, Any], None, None]:
        """
        Executes a batch of tools.
        Yields UI events (tool_start, tool_output, tool_end).
        The final yielded item is always {"type": "tool_results", "results": [...]}
        """
        safe_tools = []
        unsafe_tools = []
        
        # Enforce Tool_Registry matching and format command_str
        for t in tools_to_run:
            name = t["name"]
            tool_obj = TOOL_REGISTRY.get(name)
            t["command_str"] = self._format_command_str(name, t["param"])

            # Respect 3-tier permission_mode (review / auto / turbo); physical guardrails always run inside BashTool
            if not should_require_approval(name, tool_obj, t.get("param"), self.permission_mode):
                safe_tools.append(t)
            else:
                unsafe_tools.append(t)
                
        final_results = []
        
        def run_tool(t):
            if t["name"] in TOOL_REGISTRY:
                return TOOL_REGISTRY[t["name"]].execute(t["param"])
            return f"[Error] Unknown tool: {t['name']}"

        # 1. Execute Safe Tools concurrently
        if safe_tools:
            results = [None] * len(safe_tools)
            with concurrent.futures.ThreadPoolExecutor(max_workers=min(10, len(safe_tools))) as executor:
                future_to_tool = {executor.submit(run_tool, t): idx for idx, t in enumerate(safe_tools)}
                for future in concurrent.futures.as_completed(future_to_tool):
                    idx = future_to_tool[future]
                    try:
                        results[idx] = future.result()
                    except Exception as exc:
                        results[idx] = f"[Error] Exception executing tool: {exc}"

            for idx, (t, output) in enumerate(zip(safe_tools, results)):
                yield {"type": "tool_start", "tool_name": t["name"], "command": t["command_str"]}
                yield {"type": "tool_output", "text": str(output)}
                yield {"type": "tool_end"}
                
                final_results.append({
                    "role": "tool",
                    "tool_call_id": t["id"],
                    "name": t["name"],
                    "content": self._sanitize_tool_output(output)
                })

        # 2. Execute Unsafe Tools sequentially
        if unsafe_tools:
            for t in unsafe_tools:
                approval_id = uuid.uuid4().hex
                if "param" not in t or not isinstance(t["param"], dict):
                    t["param"] = {}
                t["param"]["approval_id"] = approval_id
                
                yield {"type": "tool_start", "tool_name": t["name"], "command": t["command_str"], "approval_id": approval_id}
                
                try:
                    output = run_tool(t)
                except Exception as exc:
                    output = f"[Error] Exception executing unsafe tool: {exc}"
                    
                yield {"type": "tool_output", "text": str(output)}
                yield {"type": "tool_end"}
                
                final_results.append({
                    "role": "tool",
                    "tool_call_id": t["id"],
                    "name": t["name"],
                    "content": self._sanitize_tool_output(output)
                })
                
        yield {"type": "tool_results", "results": final_results}
