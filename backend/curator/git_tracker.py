import os
import subprocess
from typing import Dict, List, Optional


class WorkspaceGitError(RuntimeError):
    """Raised when an isolated workspace git operation fails."""


class WorkspaceGitTracker:
    """Manages an independent local git repository strictly inside a course materials workspace."""

    def __init__(self, workspace_dir: str):
        self.workspace_dir = os.path.abspath(workspace_dir)
        self.git_dir = os.path.join(self.workspace_dir, ".git")

    def _base_env(self, pin_git_dir: bool = True) -> Dict[str, str]:
        env = dict(os.environ)
        # Prevent git from ever walking upward to the host source repository.
        env["GIT_CEILING_DIRECTORIES"] = os.path.dirname(self.workspace_dir)
        if pin_git_dir:
            env["GIT_DIR"] = self.git_dir
            env["GIT_WORK_TREE"] = self.workspace_dir
        else:
            env.pop("GIT_DIR", None)
            env.pop("GIT_WORK_TREE", None)
        return env

    def _run_git(
        self,
        args: List[str],
        *,
        pin_git_dir: bool = True,
        check: bool = True,
    ) -> subprocess.CompletedProcess:
        cmd = ["git", "-c", "core.quotepath=false", *args]
        proc = subprocess.run(
            cmd,
            cwd=self.workspace_dir,
            env=self._base_env(pin_git_dir=pin_git_dir),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        if check and proc.returncode != 0:
            detail = (proc.stderr or proc.stdout or "").strip()
            raise WorkspaceGitError(f"git {' '.join(args)} failed: {detail}")
        return proc

    def ensure_repo(self) -> bool:
        """Initializes an isolated .git repository inside workspace_dir if not present."""
        from backend.services.materials_manager import MaterialsManager
        MaterialsManager._check_mutation_safety("git_ensure_repo", self.workspace_dir)
        os.makedirs(self.workspace_dir, exist_ok=True)
        if not os.path.isdir(self.git_dir):
            self._run_git(["init"], pin_git_dir=False)
        self._run_git(["config", "user.name", "CurriculumCurator"])
        self._run_git(["config", "user.email", "curator@local.classroom"])
        self._run_git(["config", "core.quotepath", "false"])
        return True

    def _has_staged_changes(self) -> bool:
        # Check against HEAD if HEAD exists, otherwise check if index has any entries.
        head_ok = self._run_git(["rev-parse", "--verify", "HEAD"], check=False).returncode == 0
        if not head_ok:
            ls_res = self._run_git(["ls-files", "--cached"], check=False)
            return bool((ls_res.stdout or "").strip())
        diff_res = self._run_git(["diff", "--cached", "--quiet"], check=False)
        return diff_res.returncode == 1

    def commit_changes(self, message: str, paths: Optional[List[str]] = None) -> Optional[str]:
        """Stages changes inside workspace_dir and commits if dirty; returns commit SHA or None."""
        self.ensure_repo()
        if paths:
            self._run_git(["add", "-A", "--", *paths])
        else:
            self._run_git(["add", "-A"])

        if not self._has_staged_changes():
            return None

        self._run_git(["commit", "-m", message])
        sha = self._run_git(["rev-parse", "HEAD"]).stdout.strip()
        return sha or None

    def list_commits(self, limit: int = 20) -> List[Dict[str, str]]:
        """Lists recent commits in reverse-chronological order."""
        self.ensure_repo()
        head_ok = self._run_git(["rev-parse", "--verify", "HEAD"], check=False).returncode == 0
        if not head_ok:
            return []
        fmt = "%H%x1f%aI%x1f%s"
        res = self._run_git(["log", f"-n{int(limit)}", f"--format={fmt}"])
        commits: List[Dict[str, str]] = []
        for line in (res.stdout or "").splitlines():
            parts = line.split("\x1f", 2)
            if len(parts) == 3:
                commits.append({"hash": parts[0], "timestamp": parts[1], "message": parts[2]})
        return commits

    def get_diff(self, commit_hash: str) -> str:
        """Returns unified diff for a specific commit."""
        self.ensure_repo()
        res = self._run_git(["show", "--format=", "--stat", "--patch", commit_hash])
        return res.stdout or ""

    def rollback_to(self, commit_hash: str) -> Optional[str]:
        """Restores tracked workspace files to target commit_hash and records a new linear rollback commit."""
        self.ensure_repo()
        target_sha = self._run_git(["rev-parse", "--verify", f"{commit_hash}^{{commit}}"]).stdout.strip()
        # Reset index and working tree to exact snapshot of target commit while preserving HEAD history.
        self._run_git(["read-tree", "--reset", "-u", target_sha])
        return self.commit_changes(f"Rollback workspace to {target_sha[:8]}")
