import os
import pytest
from backend.services.sandbox_vfs import SandboxVFS, SandboxVFSError

def test_sandbox_vfs_safe_write_read_list(tmp_path):
    """Test standard write, read, and list operations within SandboxVFS."""
    vfs = SandboxVFS(sandbox_root=str(tmp_path))
    
    # Write file
    safe_path = vfs.write_file("sub/hello.txt", "Hello VFS!")
    assert os.path.exists(safe_path)
    
    # Read file
    content = vfs.read_file("sub/hello.txt")
    assert content == "Hello VFS!"
    
    # List files
    files = vfs.list_files()
    assert "sub/hello.txt" in files


def test_sandbox_vfs_blocks_traversal_attempts(tmp_path):
    """Test that SandboxVFS raises SandboxVFSError on any path traversal attempt."""
    vfs = SandboxVFS(sandbox_root=str(tmp_path))
    
    with pytest.raises(SandboxVFSError, match="GUARDRAIL BLOCKED"):
        vfs.resolve_safe_path("../../etc/passwd")
        
    with pytest.raises(SandboxVFSError, match="GUARDRAIL BLOCKED"):
        vfs.write_file("../secret.txt", "hacked")

    with pytest.raises(SandboxVFSError, match="GUARDRAIL BLOCKED"):
        vfs.read_file("sub/../../boot.ini")


def test_sandbox_vfs_read_nonexistent_file(tmp_path):
    """Test reading a nonexistent file inside sandbox raises FileNotFoundError."""
    vfs = SandboxVFS(sandbox_root=str(tmp_path))
    with pytest.raises(FileNotFoundError):
        vfs.read_file("nonexistent.txt")


def test_sandbox_vfs_follows_active_course_isolation(mock_db_path, tmp_path, monkeypatch):
    """TDD [ISSUE-73 / Bug #63]: Default SandboxVFS dynamically isolates to active_course_id's Sandbox/."""
    from backend.services.materials_manager import MaterialsManager
    from backend.services.course_manager import create_course, set_active_course_id

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))
    create_course("course_alpha", "Alpha")
    create_course("course_beta", "Beta")

    vfs = SandboxVFS()  # dynamic mode (no fixed sandbox_root)

    set_active_course_id("course_alpha")
    p_alpha = vfs.write_file("lesson_01/work.py", "print('alpha')")
    assert os.path.normcase(str(tmp_path / "courses" / "course_alpha" / "Sandbox")) in os.path.normcase(p_alpha)
    assert vfs.read_file("lesson_01/work.py") == "print('alpha')"
    assert "lesson_01/work.py" in vfs.list_files()

    # Switching course isolates SandboxVFS completely
    set_active_course_id("course_beta")
    assert vfs.list_files() == []
    with pytest.raises(FileNotFoundError):
        vfs.read_file("lesson_01/work.py")

