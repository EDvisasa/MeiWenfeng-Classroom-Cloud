import os
import tempfile
import pytest
from backend.services.agent_tools import ReadFileTool, BashTool, TOOL_REGISTRY, PENDING_APPROVALS

def test_read_file_tool_reads_file_content():
    """Test that ReadFileTool can successfully read a standard file."""
    tool = ReadFileTool()
    
    with tempfile.NamedTemporaryFile(mode='w', delete=False, encoding='utf-8') as f:
        f.write("Hello, World!\nThis is a test file.")
        temp_path = f.name
        
    try:
        result = tool.execute({"path": temp_path})
        assert "Hello, World!" in result
        assert "This is a test file." in result
    finally:
        os.unlink(temp_path)

def test_read_file_tool_respects_line_boundaries():
    """Test that ReadFileTool respects start_line and end_line parameters."""
    tool = ReadFileTool()
    
    with tempfile.NamedTemporaryFile(mode='w', delete=False, encoding='utf-8') as f:
        for i in range(1, 11): # 10 lines
            f.write(f"Line {i}\n")
        temp_path = f.name
        
    try:
        result = tool.execute({
            "path": temp_path,
            "start_line": "3",
            "end_line": "6"
        })
        
        # Verify correct lines
        assert "Line 3" in result
        assert "Line 6" in result
        
        # Verify excluded lines
        assert "Line 2" not in result
        assert "Line 7" not in result
    finally:
        os.unlink(temp_path)

def test_read_file_tool_handles_missing_file():
    """Test that ReadFileTool returns an appropriate error for missing files."""
    tool = ReadFileTool()
    result = tool.execute({"path": "/path/does/not/exist/12345.txt"})
    assert "[Error] File not found:" in result

def test_read_file_tool_truncates_large_files():
    """Test that ReadFileTool truncates files larger than 800 lines."""
    tool = ReadFileTool()
    
    with tempfile.NamedTemporaryFile(mode='w', delete=False, encoding='utf-8') as f:
        for i in range(1000):
            f.write(f"Line {i}\n")
        temp_path = f.name
        
    try:
        result = tool.execute({"path": temp_path})
        # Check that it contains line 0 and line 799
        assert "Line 0" in result
        assert "Line 799" in result
        # Check that it DOES NOT contain line 800
        assert "Line 800" not in result
        # Check the warning is appended
        assert "[Warning: Output truncated" in result
    finally:
        os.unlink(temp_path)

def test_bash_tool_executes_commands():
    """Test that BashTool can execute basic commands and capture output."""
    tool = BashTool()
    # Use a safe, cross-platform-ish command or specific to windows since environment is known
    result = tool.execute({"command": "echo Hello from bash"})
    assert "Hello from bash" in result

def test_bash_tool_truncates_large_output_lines():
    """Test that BashTool truncates output when lines exceed MAX_OUTPUT_LINES (Bug #16)."""
    tool = BashTool()
    cmd = 'python -c "for i in range(300): print(f\'test_line_{i}\')"'
    result = tool.execute({"command": cmd})
    assert "test_line_0" in result
    assert "test_line_199" in result
    assert "test_line_200" not in result
    assert "[Warning: Output truncated at 200 lines" in result

def test_bash_tool_truncates_large_output_chars():
    """Test that BashTool truncates output when characters exceed MAX_OUTPUT_CHARS (Bug #16)."""
    tool = BashTool()
    cmd = 'python -c "print(\'X\' * 50000)"'
    result = tool.execute({"command": cmd})
    assert "[Warning: Output truncated" in result
    assert len(result) < 35000


def test_tool_registry_contains_expected_tools():
    """Verify that tools are properly registered and retrievable."""
    assert "read_file" in TOOL_REGISTRY
    assert "execute_bash" in TOOL_REGISTRY
    assert "replace_file_content" in TOOL_REGISTRY
    assert isinstance(TOOL_REGISTRY["read_file"], ReadFileTool)
    assert isinstance(TOOL_REGISTRY["execute_bash"], BashTool)

from backend.services.agent_tools import ReplaceFileContentTool

def test_replace_file_content_tool_success(tmp_path):
    """Test that ReplaceFileContentTool successfully replaces content inside the sandbox."""
    tool = ReplaceFileContentTool()
    
    # Mock the sandbox directory dynamically to the tmp_path for testing
    # We will override the execute method's sandbox_dir calculation just for this test
    # A cleaner way is to patch the os.path.dirname in the tool, but we can also just use the real sandbox dir
    
    # Actually, since the sandbox is hardcoded to project_root/data/materials/Sandbox,
    # let's create a temporary file in the REAL data/materials/Sandbox to test it safely.
    project_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    sandbox_dir = os.path.abspath(os.path.join(project_root, "data", "materials", "Sandbox"))
    os.makedirs(sandbox_dir, exist_ok=True)
    
    test_file = os.path.join(sandbox_dir, "test_temp_replace.py")
    with open(test_file, "w", encoding="utf-8") as f:
        f.write("def func():\n    return 'old'\n")
        
    try:
        result = tool.execute({
            "path": test_file,
            "old_content": "return 'old'",
            "new_content": "return 'new'"
        })
        
        assert "[Success]" in result
        with open(test_file, "r", encoding="utf-8") as f:
            content = f.read()
        assert "return 'new'" in content
        assert "return 'old'" not in content
    finally:
        if os.path.exists(test_file):
            os.remove(test_file)

def test_sandbox_write_tools_block_outside_and_prefix_bypass():
    """Verify ReplaceFileContentTool and CreateFileTool block writes outside Sandbox and prefix bypasses."""
    from backend.services.agent_tools import CreateFileTool
    project_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    hacked_sandbox_dir = os.path.abspath(os.path.join(project_root, "data", "materials", "Sandbox_hacked"))

    replace_tool = ReplaceFileContentTool()
    for path in (os.path.abspath(__file__), os.path.join(hacked_sandbox_dir, "test.py")):
        result = replace_tool.execute({"path": path, "old_content": "old", "new_content": "new"})
        assert "GUARDRAIL BLOCKED: Sandbox boundary violation" in result

    create_tool = CreateFileTool()
    hacked_file = os.path.join(project_root, "backend", "test_hacked_create.py")
    assert "GUARDRAIL BLOCKED: Sandbox boundary violation" in create_tool.execute({"path": hacked_file, "content": "hacked"})

from backend.services.agent_tools import CreateFileTool

def test_create_file_tool_success(tmp_path):
    """Test that CreateFileTool successfully creates a file inside the sandbox."""
    tool = CreateFileTool()
    
    project_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    sandbox_dir = os.path.abspath(os.path.join(project_root, "data", "materials", "Sandbox"))
    os.makedirs(sandbox_dir, exist_ok=True)
    
    test_file = os.path.join(sandbox_dir, "test_new_create.py")
    if os.path.exists(test_file):
        os.remove(test_file)
        
    try:
        result = tool.execute({
            "path": test_file,
            "content": "print('hello world')"
        })
        
        assert "[Success]" in result
        with open(test_file, "r", encoding="utf-8") as f:
            content = f.read()
        assert content == "print('hello world')"
    finally:
        if os.path.exists(test_file):
            os.remove(test_file)

def test_bash_tool_approval_timeout():
    """Test that BashTool times out after approval_timeout without user intervention and cleans up PENDING_APPROVALS."""
    tool = BashTool()
    tool.approval_timeout = 0.1  # Fast timeout for testing
    
    approval_id = "test-timeout-id"
    result = tool.execute({"command": "echo hi", "approval_id": approval_id})
    
    assert result == "[Error] Command approval timed out after 60 seconds."
    assert approval_id not in PENDING_APPROVALS


def test_read_and_grep_tools_resolve_relative_paths_inside_active_course_sandbox_and_block_traversal(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [ISSUE-73 / Bug #63]:
    1. ReadFileTool and GrepSearchTool resolve relative paths inside active course's Sandbox/ (or course workspace).
    2. Relative path traversal (`../..`) is blocked with GUARDRAIL BLOCKED.
    """
    from backend.services.materials_manager import MaterialsManager
    from backend.services.course_manager import create_course, set_active_course_id
    from backend.services.agent_tools import GrepSearchTool

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))
    create_course("course_hw_iso", "作业隔离测试")
    set_active_course_id("course_hw_iso")

    sandbox_file = tmp_path / "courses" / "course_hw_iso" / "Sandbox" / "lesson_01" / "notes.md"
    sandbox_file.parent.mkdir(parents=True, exist_ok=True)
    sandbox_file.write_text("# 作业笔记\n核心关键词: ALPHA_TOKEN_42\n", encoding="utf-8")

    reader = ReadFileTool()
    out_rel = reader.execute({"path": "lesson_01/notes.md"})
    assert "ALPHA_TOKEN_42" in out_rel

    out_prefixed = reader.execute({"path": "Sandbox/lesson_01/notes.md"})
    assert "ALPHA_TOKEN_42" in out_prefixed

    out_escape = reader.execute({"path": "../../secret.txt"})
    assert "GUARDRAIL BLOCKED" in out_escape

    grepper = GrepSearchTool()
    grep_out = grepper.execute({"dir_path": "lesson_01", "query": "ALPHA_TOKEN_42"})
    assert "ALPHA_TOKEN_42" in grep_out

    grep_escape = grepper.execute({"dir_path": "../../", "query": "secret"})
    assert "GUARDRAIL BLOCKED" in grep_escape

