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

    @staticmethod
    def _classify_commit_source(message: str) -> str:
        msg = (message or "").strip().lower()
        if msg.startswith("rollback"):
            return "rollback"
        if msg.startswith("save ") or msg.startswith("delete ") or msg.startswith("manual ") or msg.startswith("lesson:"):
            return "manual"
        return "curator"

    def list_commits_with_files(self, limit: int = 20) -> List[Dict[str, object]]:
        """Read-only commit timeline with source tag, file change status (A/M/D/R), and line stats."""
        if not os.path.isdir(self.git_dir):
            return []
        head_ok = self._run_git(["rev-parse", "--verify", "HEAD"], check=False).returncode == 0
        if not head_ok:
            return []
        lim = max(1, min(int(limit), 50))
        fmt = "__COMMIT__%x1f%H%x1f%aI%x1f%s"
        res = self._run_git(["log", f"-n{lim}", f"--format={fmt}", "--name-status"], check=False)
        if res.returncode != 0:
            return []

        # Also collect per-commit per-file additions/deletions via --numstat
        num_res = self._run_git(["log", f"-n{lim}", f"--format={fmt}", "--numstat"], check=False)
        stats_by_commit: Dict[str, Dict[str, Dict[str, int]]] = {}
        cur_sha = ""
        if num_res.returncode == 0:
            for raw_line in (num_res.stdout or "").splitlines():
                line = raw_line.strip()
                if not line:
                    continue
                if line.startswith("__COMMIT__\x1f"):
                    parts = line.split("\x1f", 3)
                    cur_sha = parts[1] if len(parts) >= 2 else ""
                    if cur_sha:
                        stats_by_commit.setdefault(cur_sha, {})
                elif cur_sha and "\t" in raw_line:
                    cols = raw_line.split("\t")
                    if len(cols) >= 3:
                        add_s, del_s, fpath = cols[0].strip(), cols[1].strip(), cols[-1].strip()
                        adds = int(add_s) if add_s.isdigit() else 0
                        dels = int(del_s) if del_s.isdigit() else 0
                        stats_by_commit[cur_sha][fpath] = {"additions": adds, "deletions": dels}

        commits: List[Dict[str, object]] = []
        current: Optional[Dict[str, object]] = None
        for raw_line in (res.stdout or "").splitlines():
            line = raw_line.strip()
            if not line:
                continue
            if line.startswith("__COMMIT__\x1f"):
                parts = line.split("\x1f", 3)
                if len(parts) == 4:
                    current = {
                        "hash": parts[1],
                        "short_hash": parts[1][:7],
                        "timestamp": parts[2],
                        "message": parts[3],
                        "source": self._classify_commit_source(parts[3]),
                        "total_additions": 0,
                        "total_deletions": 0,
                        "files": [],
                    }
                    commits.append(current)
            elif current is not None and "\t" in raw_line:
                cols = raw_line.split("\t")
                status = (cols[0] or "M").strip()[:1].upper()
                path = cols[-1].strip()
                if path:
                    st = stats_by_commit.get(str(current["hash"]), {}).get(path, {})
                    adds = int(st.get("additions", 0))
                    dels = int(st.get("deletions", 0))
                    current["total_additions"] = int(current["total_additions"]) + adds
                    current["total_deletions"] = int(current["total_deletions"]) + dels
                    current["files"].append({
                        "status": status,
                        "path": path,
                        "additions": adds,
                        "deletions": dels,
                    })
        return commits

    def get_diff_readonly(self, commit_hash: str) -> str:
        """Read-only unified diff for a specific commit without mutating or initializing repo."""
        if not os.path.isdir(self.git_dir):
            return ""
        res = self._run_git(["show", "--format=", "--stat", "--patch", commit_hash], check=False)
        return res.stdout or "" if res.returncode == 0 else ""

    def get_file_diff_readonly(self, commit_hash: str, rel_path: str) -> Dict[str, str]:
        """Returns single-file unified diff + old_content + new_content for Side-by-Side / Unified visualization."""
        clean_path = (rel_path or "").replace("\\", "/").lstrip("/")
        if not clean_path or not os.path.isdir(self.git_dir):
            return {"path": clean_path, "diff": "", "old_content": "", "new_content": ""}

        diff_res = self._run_git(["show", "--format=", "--patch", commit_hash, "--", clean_path], check=False)
        diff_text = diff_res.stdout or "" if diff_res.returncode == 0 else ""

        old_res = self._run_git(["show", f"{commit_hash}^:{clean_path}"], check=False)
        old_content = old_res.stdout if old_res.returncode == 0 else ""

        new_res = self._run_git(["show", f"{commit_hash}:{clean_path}"], check=False)
        new_content = new_res.stdout if new_res.returncode == 0 else ""

        return {
            "path": clean_path,
            "diff": diff_text,
            "old_content": old_content or "",
            "new_content": new_content or "",
        }

    def rollback_file_to(self, commit_hash: str, rel_path: str) -> Optional[str]:
        """Restores a single file to its snapshot in commit_hash (or deletes if absent there) via linear commit."""
        self.ensure_repo()
        clean_path = (rel_path or "").replace("\\", "/").lstrip("/")
        if not clean_path or ".." in clean_path.split("/"):
            raise WorkspaceGitError(f"Invalid relative path: {rel_path}")
        target_sha = self._run_git(["rev-parse", "--verify", f"{commit_hash}^{{commit}}"]).stdout.strip()
        abs_path = os.path.abspath(os.path.join(self.workspace_dir, clean_path))
        if not abs_path.startswith(self.workspace_dir):
            raise WorkspaceGitError("Path escapes workspace")

        show_res = self._run_git(["show", f"{target_sha}:{clean_path}"], check=False)
        if show_res.returncode == 0:
            os.makedirs(os.path.dirname(abs_path), exist_ok=True)
            with open(abs_path, "w", encoding="utf-8") as f:
                f.write(show_res.stdout or "")
        else:
            if os.path.exists(abs_path):
                os.remove(abs_path)

        return self.commit_changes(f"Rollback file {clean_path} to {target_sha[:8]}", paths=[clean_path])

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
