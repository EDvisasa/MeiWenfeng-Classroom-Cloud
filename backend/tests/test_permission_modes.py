from backend.services.agent_tools import BashTool, TOOL_REGISTRY
from backend.services.tool_engine import (
    ToolExecutionEngine,
    is_safe_auto_bash_command,
    normalize_permission_mode,
    should_require_approval,
)


def test_permission_mode_normalization():
    assert normalize_permission_mode("review") == "review"
    assert normalize_permission_mode("AUTO") == "auto"
    assert normalize_permission_mode("turbo") == "turbo"
    assert normalize_permission_mode("invalid") == "review"
    assert normalize_permission_mode(None) == "review"


def test_auto_mode_allows_safe_readonly_and_test_commands_only():
    bash_tool = TOOL_REGISTRY["execute_bash"]

    # Safe commands auto-approved under Auto, still require approval under Review
    for safe_cmd in [
        "pytest backend/tests/test_session_store.py -q",
        "python -m pytest -q",
        "git status",
        "git diff",
        "npm test",
        "npx vitest run",
        "dir",
    ]:
        assert is_safe_auto_bash_command(safe_cmd) is True
        assert should_require_approval("execute_bash", bash_tool, {"command": safe_cmd}, "auto") is False
        assert should_require_approval("execute_bash", bash_tool, {"command": safe_cmd}, "review") is True

    # Chained, redirected, or mutating commands MUST still require approval under Auto
    for risky_cmd in [
        "pytest && rm -rf /tmp/x",
        "echo hi > out.txt",
        "python -c \"import os; os.remove('a')\"",
        "git branch -D main",
        "curl -X POST http://example.com",
    ]:
        assert is_safe_auto_bash_command(risky_cmd) is False
        assert should_require_approval("execute_bash", bash_tool, {"command": risky_cmd}, "auto") is True


def test_turbo_skips_hitl_approval_but_physical_guardrails_still_block_destructive_commands():
    engine = ToolExecutionEngine(permission_mode="turbo")
    events = list(
        engine.execute_tools(
            [{"id": "call_1", "name": "execute_bash", "param": {"command": "rm -rf ./data"}}]
        )
    )

    # No approval_id emitted in tool_start because Turbo skips HITL popup
    start_evt = next(e for e in events if e["type"] == "tool_start")
    assert "approval_id" not in start_evt

    # Physical floor guardrail MUST still block destructive command
    out_evt = next(e for e in events if e["type"] == "tool_output")
    assert "GUARDRAIL BLOCKED" in out_evt["text"]

    # Also verify Windows del /s and pip install are blocked directly
    bash = BashTool()
    assert "GUARDRAIL BLOCKED" in bash.execute({"command": "del /f /s /q C:\\temp\\foo"})
    assert "GUARDRAIL BLOCKED" in bash.execute({"command": "pip install evil-pkg"})
    assert "GUARDRAIL BLOCKED" in bash.execute({"command": "git reset --hard HEAD~1"})
