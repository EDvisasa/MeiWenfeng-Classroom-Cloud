import os
from typing import List, Optional


class SandboxVFSError(PermissionError):
    """Raised when an operation violates sandbox path boundary guardrails."""
    pass


class SandboxVFS:
    """
    Deep module providing unified, boundary-enforced VFS operations inside the workspace Sandbox.
    Single Source of Truth (SSOT) for physical directory traversal prevention via os.path.commonpath.

    When initialized with `sandbox_root=None`, dynamically isolates into the active course's `Sandbox/`
    via MaterialsManager + course_manager (Bug #63 / ISSUE-73).
    """

    def __init__(self, sandbox_root: Optional[str] = None, course_id: Optional[str] = None):
        self._fixed_root: Optional[str] = os.path.realpath(sandbox_root) if sandbox_root is not None else None
        self._fixed_course_id: Optional[str] = course_id
        if self._fixed_root is not None:
            os.makedirs(self._fixed_root, exist_ok=True)

    @property
    def sandbox_root(self) -> str:
        return self._resolve_root()

    def _resolve_root(self, course_id: Optional[str] = None) -> str:
        if self._fixed_root is not None and course_id is None:
            os.makedirs(self._fixed_root, exist_ok=True)
            return self._fixed_root
        try:
            from backend.services.course_manager import get_active_course_id
            from backend.services.materials_manager import MaterialsManager

            cid = course_id if course_id is not None else (self._fixed_course_id or get_active_course_id())
            course_dir = MaterialsManager._get_materials_dir(cid)
            root = os.path.realpath(os.path.join(course_dir, "Sandbox"))
        except Exception:
            project_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
            root = os.path.realpath(os.path.join(project_root, "data", "materials", "daily", "default", "Sandbox"))
        os.makedirs(root, exist_ok=True)
        return root

    def resolve_safe_path(self, relative_path: str, course_id: Optional[str] = None) -> str:
        """
        Resolve relative_path securely against sandbox_root.
        Raises SandboxVFSError if the resolved path attempts to traverse outside sandbox_root.
        """
        if not relative_path or not relative_path.strip():
            raise SandboxVFSError("Invalid empty path provided to SandboxVFS.")

        root = self._resolve_root(course_id=course_id)
        clean_rel = relative_path.lstrip("/\\")
        target_path = os.path.realpath(os.path.join(root, clean_rel))

        common = os.path.commonpath([root, target_path])
        if common != root:
            raise SandboxVFSError(f"GUARDRAIL BLOCKED: Access violation outside sandbox root ({relative_path})")

        return target_path

    def read_file(self, relative_path: str, encoding: str = "utf-8", course_id: Optional[str] = None) -> str:
        safe_path = self.resolve_safe_path(relative_path, course_id=course_id)
        if not os.path.exists(safe_path) or not os.path.isfile(safe_path):
            raise FileNotFoundError(f"File not found in sandbox: {relative_path}")
        with open(safe_path, "r", encoding=encoding, errors="replace") as f:
            return f.read()

    def write_file(self, relative_path: str, content: str, encoding: str = "utf-8", course_id: Optional[str] = None) -> str:
        safe_path = self.resolve_safe_path(relative_path, course_id=course_id)
        parent_dir = os.path.dirname(safe_path)
        os.makedirs(parent_dir, exist_ok=True)
        with open(safe_path, "w", encoding=encoding) as f:
            f.write(content)
        return safe_path

    def list_files(self, course_id: Optional[str] = None) -> List[str]:
        root = self._resolve_root(course_id=course_id)
        result = []
        for walk_root, _, files in os.walk(root):
            for file in files:
                full_path = os.path.join(walk_root, file)
                rel_path = os.path.relpath(full_path, root)
                result.append(rel_path.replace("\\", "/"))
        return sorted(result)


# Global singleton instance for system-wide reuse (dynamically follows active_course_id)
sandbox_vfs = SandboxVFS()
