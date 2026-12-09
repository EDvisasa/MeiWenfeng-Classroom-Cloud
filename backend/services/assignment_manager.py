"""
Cross-discipline Negotiated Homework / Assignment Manager (PLAN-05 / ISSUE-73).

Responsibilities:
- Manage `course_assignments` lifecycle (`assigned` -> `submitted` -> `revision_needed` / `verified` / `cancelled`).
- Create starter draft files inside `Sandbox/lesson_XX/` upon user-confirmed assignment creation.
- Track per-course pending backlog (1-2 soft reminder; >= 3 backlog guardrail encouraging negotiation/completion).
- On verification (`status='verified'`), automatically summarize progress, requirements, mentor feedback,
  and sandbox draft path back into the assignment's ORIGINAL `Lessons/XX_topic.md` `AI_MANAGED` block
  without modifying `USER_OWNED`, while recording `WorkspaceGitTracker` snapshots.
"""

from __future__ import annotations

import logging
import os
import re
import sqlite3
from datetime import datetime
from typing import Any, Dict, List, Optional

from backend.database import get_db_connection

logger = logging.getLogger(__name__)

PENDING_STATUSES = ("assigned", "submitted", "revision_needed")
VALID_STATUSES = ("assigned", "submitted", "revision_needed", "verified", "cancelled")
BACKLOG_BLOCK_THRESHOLD = 3


def _ensure_assignments_table(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS course_assignments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            course_id TEXT NOT NULL DEFAULT 'default',
            lesson_no INTEGER NOT NULL DEFAULT 1,
            title TEXT NOT NULL,
            requirements TEXT DEFAULT '',
            sandbox_dir TEXT NOT NULL,
            entry_file TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'assigned',
            feedback_summary TEXT DEFAULT '',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
        """
    )


def _normalize_entry_file(lesson_no: int, raw_entry_file: Optional[str], title: str) -> tuple[str, str]:
    """Resolves a safe `(sandbox_dir, entry_file)` pair strictly under `Sandbox/lesson_XX/`."""
    from backend.services.materials_manager import MaterialsManager

    sandbox_dir = f"Sandbox/lesson_{int(lesson_no):02d}"
    if raw_entry_file and raw_entry_file.strip():
        cleaned = raw_entry_file.strip().replace("\\", "/").lstrip("/")
        if cleaned.startswith("Sandbox/"):
            cleaned = cleaned[len("Sandbox/"):]
        if ".." in cleaned.split("/"):
            raise ValueError("Forbidden: Directory traversal attempt in entry_file")
        if "/" in cleaned:
            # Keep under lesson_XX if already prefixed with lesson_XX/, otherwise place basename under lesson_XX/
            if cleaned.startswith(f"lesson_{int(lesson_no):02d}/"):
                rel_under_sandbox = cleaned
            else:
                rel_under_sandbox = f"lesson_{int(lesson_no):02d}/{os.path.basename(cleaned)}"
        else:
            rel_under_sandbox = f"lesson_{int(lesson_no):02d}/{cleaned}"
    else:
        slug = re.sub(r'[\\/:*?"<>|\r\n\s]+', "_", (title or "homework").strip()).strip("_")[:32] or "homework"
        rel_under_sandbox = f"lesson_{int(lesson_no):02d}/{slug}.md"

    ext = os.path.splitext(rel_under_sandbox)[1].lower()
    if not ext:
        rel_under_sandbox += ".md"
        ext = ".md"
    if ext not in MaterialsManager.SANDBOX_EDITABLE_EXTS:
        raise ValueError(f"Forbidden: File type '{ext}' not allowed in Sandbox")

    return sandbox_dir, f"Sandbox/{rel_under_sandbox}"


def _build_starter_content(entry_file: str, lesson_no: int, title: str, requirements: str) -> str:
    ext = os.path.splitext(entry_file)[1].lower()
    req_text = (requirements or "按课堂协商要求完成本次综合实战任务。").strip()
    if ext in (".md", ".txt"):
        return (
            f"# 课时 {int(lesson_no):02d} 综合实战作业：{title}\n\n"
            f"## 作业要求\n{req_text}\n\n"
            f"## 我的作答 / 推演记录\n\n"
        )
    if ext in (".py", ".yaml", ".yml"):
        req_lines = "\n".join(f"# {line}" for line in req_text.splitlines())
        return f"# 课时 {int(lesson_no):02d} 综合实战作业：{title}\n# 作业要求：\n{req_lines}\n\n"
    if ext in (".js", ".jsx", ".ts", ".tsx", ".c", ".cpp", ".cc", ".h", ".hpp", ".java", ".go", ".rs", ".css"):
        req_lines = "\n".join(f"// {line}" for line in req_text.splitlines())
        return f"// 课时 {int(lesson_no):02d} 综合实战作业：{title}\n// 作业要求：\n{req_lines}\n\n"
    if ext == ".sql":
        req_lines = "\n".join(f"-- {line}" for line in req_text.splitlines())
        return f"-- 课时 {int(lesson_no):02d} 综合实战作业：{title}\n{req_lines}\n\n"
    if ext == ".html":
        return f"<!-- 课时 {int(lesson_no):02d} 综合实战作业：{title}\n{req_text}\n-->\n"
    if ext == ".json":
        return "{\n  \"assignment\": \"" + title.replace('"', '\\"') + "\"\n}\n"
    return f"# {title}\n{req_text}\n"


def _row_to_dict(row: sqlite3.Row) -> Dict[str, Any]:
    d = dict(row)
    d["lesson_no"] = int(d.get("lesson_no") or 1)
    d["status"] = (d.get("status") or "assigned").lower()
    d["course_id"] = d.get("course_id") or "default"
    return d


class AssignmentManager:
    """Manages course_assignments persistence, sandbox starter drafts, backlog checks, and lesson writeback."""

    @classmethod
    def _course_scope_sql(cls, course_id: str) -> tuple[str, tuple]:
        cid = course_id or "default"
        if cid == "default":
            return "(course_id = 'default' OR course_id IS NULL OR course_id = '')", ()
        return "course_id = ?", (cid,)

    @classmethod
    def get_by_id(cls, assignment_id: int) -> Optional[Dict[str, Any]]:
        conn = get_db_connection()
        try:
            _ensure_assignments_table(conn)
            row = conn.execute(
                "SELECT * FROM course_assignments WHERE id = ?",
                (int(assignment_id),),
            ).fetchone()
            return _row_to_dict(row) if row else None
        finally:
            conn.close()

    @classmethod
    def list_assignments(cls, course_id: str, only_pending: bool = False) -> List[Dict[str, Any]]:
        cid = course_id or "default"
        conn = get_db_connection()
        try:
            _ensure_assignments_table(conn)
            scope_sql, scope_params = cls._course_scope_sql(cid)
            pending_sql = "AND status IN ('assigned', 'submitted', 'revision_needed') " if only_pending else ""
            rows = conn.execute(
                f"SELECT * FROM course_assignments WHERE {scope_sql} {pending_sql}"
                f"ORDER BY CASE status "
                f"WHEN 'revision_needed' THEN 0 WHEN 'assigned' THEN 1 WHEN 'submitted' THEN 2 "
                f"WHEN 'verified' THEN 3 ELSE 4 END ASC, lesson_no ASC, id ASC",
                scope_params,
            ).fetchall()
            return [_row_to_dict(r) for r in rows]
        finally:
            conn.close()

    @classmethod
    def get_pending_summary(cls, course_id: str) -> Dict[str, Any]:
        items = cls.list_assignments(course_id, only_pending=True)
        return {
            "items": items,
            "count": len(items),
            "threshold": BACKLOG_BLOCK_THRESHOLD,
            "is_blocked": len(items) >= BACKLOG_BLOCK_THRESHOLD,
        }

    @classmethod
    def create_assignment(
        cls,
        course_id: str,
        lesson_no: int,
        title: str,
        requirements: str = "",
        entry_file: Optional[str] = None,
        initial_content: Optional[str] = None,
    ) -> Dict[str, Any]:
        from backend.services.materials_manager import MaterialsManager
        from backend.curator.git_tracker import WorkspaceGitTracker

        cid = course_id or "default"
        lno = int(lesson_no or 1)
        clean_title = (title or "").strip() or f"课时 {lno} 综合实战作业"
        clean_req = (requirements or "").strip()

        sandbox_dir, safe_entry_rel = _normalize_entry_file(lno, entry_file, clean_title)

        # Create starter file on disk if absent (never overwrite student's existing draft!)
        safe_abs = MaterialsManager._get_safe_path(safe_entry_rel, course_id=cid, require_md=True)
        os.makedirs(os.path.dirname(safe_abs), exist_ok=True)
        if not os.path.exists(safe_abs):
            starter = initial_content if initial_content is not None else _build_starter_content(
                safe_entry_rel, lno, clean_title, clean_req
            )
            with open(safe_abs, "w", encoding="utf-8") as f:
                f.write(starter)
            try:
                course_dir = MaterialsManager._get_materials_dir(cid)
                WorkspaceGitTracker(course_dir).commit_changes(f"homework: create starter {safe_entry_rel}")
            except Exception as ge:
                logger.debug(f"WorkspaceGitTracker commit skipped on create_assignment: {ge}")

        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        conn = get_db_connection()
        try:
            _ensure_assignments_table(conn)
            cursor = conn.cursor()
            cursor.execute(
                "INSERT INTO course_assignments "
                "(course_id, lesson_no, title, requirements, sandbox_dir, entry_file, status, feedback_summary, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, ?, ?, 'assigned', '', ?, ?)",
                (cid, lno, clean_title, clean_req, sandbox_dir, safe_entry_rel, now_str, now_str),
            )
            row_id = cursor.lastrowid
            conn.commit()
            row = conn.execute("SELECT * FROM course_assignments WHERE id = ?", (row_id,)).fetchone()
            return _row_to_dict(row)
        finally:
            conn.close()

    @classmethod
    def submit_assignment(cls, assignment_id: int) -> Optional[Dict[str, Any]]:
        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        conn = get_db_connection()
        try:
            _ensure_assignments_table(conn)
            row = conn.execute("SELECT * FROM course_assignments WHERE id = ?", (int(assignment_id),)).fetchone()
            if not row:
                return None
            conn.execute(
                "UPDATE course_assignments SET status = 'submitted', updated_at = ? WHERE id = ?",
                (now_str, int(assignment_id)),
            )
            conn.commit()
            updated = conn.execute("SELECT * FROM course_assignments WHERE id = ?", (int(assignment_id),)).fetchone()
            return _row_to_dict(updated)
        finally:
            conn.close()

    @classmethod
    def update_assignment(
        cls,
        assignment_id: int,
        requirements: Optional[str] = None,
        title: Optional[str] = None,
        status: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        conn = get_db_connection()
        try:
            _ensure_assignments_table(conn)
            row = conn.execute("SELECT * FROM course_assignments WHERE id = ?", (int(assignment_id),)).fetchone()
            if not row:
                return None
            new_title = (title.strip() if title is not None and title.strip() else row["title"])
            new_req = (requirements.strip() if requirements is not None else row["requirements"])
            new_status = row["status"]
            if status is not None and status.strip().lower() in VALID_STATUSES:
                new_status = status.strip().lower()
            conn.execute(
                "UPDATE course_assignments SET title = ?, requirements = ?, status = ?, updated_at = ? WHERE id = ?",
                (new_title, new_req, new_status, now_str, int(assignment_id)),
            )
            conn.commit()
            updated = conn.execute("SELECT * FROM course_assignments WHERE id = ?", (int(assignment_id),)).fetchone()
            return _row_to_dict(updated)
        finally:
            conn.close()

    @classmethod
    def cancel_assignment(cls, assignment_id: int) -> Optional[Dict[str, Any]]:
        return cls.update_assignment(assignment_id, status="cancelled")

    @classmethod
    def grade_assignment(
        cls,
        assignment_id: int,
        status: str,
        feedback_summary: str = "",
    ) -> Optional[Dict[str, Any]]:
        clean_status = (status or "").strip().lower()
        if clean_status not in ("verified", "revision_needed"):
            raise ValueError("status must be 'verified' or 'revision_needed'")

        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        conn = get_db_connection()
        try:
            _ensure_assignments_table(conn)
            row = conn.execute("SELECT * FROM course_assignments WHERE id = ?", (int(assignment_id),)).fetchone()
            if not row:
                return None
            conn.execute(
                "UPDATE course_assignments SET status = ?, feedback_summary = ?, updated_at = ? WHERE id = ?",
                (clean_status, (feedback_summary or "").strip(), now_str, int(assignment_id)),
            )
            conn.commit()
            updated = conn.execute("SELECT * FROM course_assignments WHERE id = ?", (int(assignment_id),)).fetchone()
            result = _row_to_dict(updated)
        finally:
            conn.close()

        if clean_status == "verified":
            try:
                cls._sync_verified_assignments_to_lesson_doc(result["course_id"], result["lesson_no"])
            except Exception as exc:
                logger.error(f"Failed syncing verified homework #{assignment_id} to lesson doc: {exc}")

        return result

    @classmethod
    def _sync_verified_assignments_to_lesson_doc(cls, course_id: str, lesson_no: int) -> None:
        """Summarizes all verified assignments for (course_id, lesson_no) into Lessons/XX.md AI_MANAGED block."""
        from backend.curator.lesson_doc import upsert_lesson_document
        from backend.curator.git_tracker import WorkspaceGitTracker
        from backend.services.materials_manager import MaterialsManager

        cid = course_id or "default"
        lno = int(lesson_no or 1)
        conn = get_db_connection()
        try:
            _ensure_assignments_table(conn)
            scope_sql, scope_params = cls._course_scope_sql(cid)
            verified_rows = conn.execute(
                f"SELECT * FROM course_assignments WHERE {scope_sql} AND lesson_no = ? AND status = 'verified' ORDER BY id ASC",
                (*scope_params, lno),
            ).fetchall()

            # Lookup exact original lesson metadata from course_progress
            lp_row = None
            try:
                lp_row = conn.execute(
                    f"SELECT phase, topic, key_points FROM course_progress WHERE {scope_sql} AND lesson_no = ? LIMIT 1",
                    (*scope_params, lno),
                ).fetchone()
            except sqlite3.OperationalError:
                lp_row = None
        finally:
            conn.close()

        if not verified_rows:
            return

        phase = (lp_row["phase"] if lp_row and lp_row["phase"] else "")
        topic = (lp_row["topic"] if lp_row and lp_row["topic"] else f"课时 {lno}")
        key_points = (lp_row["key_points"] if lp_row and lp_row["key_points"] else "")

        lines: List[str] = []
        for hw in verified_rows:
            lines.append(f"- **[{hw['title']}]**（状态：已通过验收 | 演练草稿：`{hw['entry_file']}`）")
            if hw["requirements"]:
                compact_req = "；".join(line.strip() for line in hw["requirements"].splitlines() if line.strip())
                lines.append(f"  - **作业项点**：{compact_req}")
            if hw["feedback_summary"]:
                lines.append(f"  - **导师评语概括**：{hw['feedback_summary']}")

        upsert_lesson_document(
            course_id=cid,
            lesson_no=lno,
            topic=topic,
            phase=phase,
            key_points=key_points,
            assignment_summary="\n".join(lines),
        )
        try:
            course_dir = MaterialsManager._get_materials_dir(cid)
            WorkspaceGitTracker(course_dir).commit_changes(f"homework: archive verified lesson {lno:02d} summary")
        except Exception as ge:
            logger.debug(f"WorkspaceGitTracker commit skipped after lesson homework writeback: {ge}")
