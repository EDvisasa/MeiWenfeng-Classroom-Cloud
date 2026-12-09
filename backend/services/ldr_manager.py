"""
Mistake-driven Learning Decision Records (LDRs) & 5-stage Spaced Repetition Manager (ISSUE-72).

Responsibilities:
- Persist misconception-driven LDRs in SQLite `learning_decision_records` (source of truth).
- Deduplicate repeated misconceptions within the same course instead of creating noisy logs.
- Schedule 5-stage spaced repetition intervals: 1d -> 3d -> 7d -> 15d -> 30d -> graduated (5/5).
- Support human one-click dismiss & restore for AI misjudgments.
- Mirror a clean human-readable `LDRs/ldr_tracker.md` inside each course workspace with Git snapshots.
"""

from __future__ import annotations

import logging
import os
import re
import sqlite3
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from backend.database import get_db_connection

logger = logging.getLogger(__name__)

REVIEW_INTERVAL_DAYS = (1, 3, 7, 15, 30)
MAX_REVIEW_STAGE = len(REVIEW_INTERVAL_DAYS)  # 5 -> graduated
_DT_FMT = "%Y-%m-%d %H:%M:%S"


def _format_dt(dt: Optional[datetime]) -> Optional[str]:
    return dt.strftime(_DT_FMT) if dt is not None else None


def _normalize_text(text: str) -> str:
    """Normalizes misconception/topic strings for intra-course deduplication."""
    s = (text or "").strip().lower()
    s = re.sub(r"[\s，,。\.；;：:！!？?（）()【】\[\]《》\"'“”‘’]+", "", s)
    return s


def _ensure_ldr_columns(conn: sqlite3.Connection) -> None:
    """Idempotently ensures ISSUE-72 columns exist on learning_decision_records."""
    cursor = conn.cursor()
    extra = {
        "course_id": "TEXT DEFAULT 'default'",
        "lesson_no": "INTEGER",
        "misconception": "TEXT DEFAULT ''",
        "correction": "TEXT DEFAULT ''",
        "review_stage": "INTEGER NOT NULL DEFAULT 0",
        "next_review_at": "DATETIME",
        "last_reviewed_at": "DATETIME",
        "status": "TEXT NOT NULL DEFAULT 'active'",
    }
    for col, ddl in extra.items():
        try:
            cursor.execute(f"ALTER TABLE learning_decision_records ADD COLUMN {col} {ddl}")
        except sqlite3.OperationalError:
            pass


def _row_to_dict(row: sqlite3.Row) -> Dict[str, Any]:
    d = dict(row)
    d["review_stage"] = int(d.get("review_stage") or 0)
    d["max_stage"] = MAX_REVIEW_STAGE
    d["status"] = (d.get("status") or "active").lower()
    d["course_id"] = d.get("course_id") or "default"
    return d


class LDRManager:
    """Manages mistake-driven Learning Decision Records and spaced repetition scheduling."""

    @classmethod
    def _course_scope_sql(cls, course_id: str) -> tuple[str, tuple]:
        cid = course_id or "default"
        if cid == "default":
            return "(course_id = 'default' OR course_id IS NULL OR course_id = '')", ()
        return "course_id = ?", (cid,)

    @classmethod
    def get_by_id(cls, ldr_id: int) -> Optional[Dict[str, Any]]:
        conn = get_db_connection()
        try:
            _ensure_ldr_columns(conn)
            row = conn.execute(
                "SELECT * FROM learning_decision_records WHERE id = ?",
                (int(ldr_id),),
            ).fetchone()
            return _row_to_dict(row) if row else None
        finally:
            conn.close()

    @classmethod
    def record_misconception(
        cls,
        course_id: str,
        topic: str,
        misconception: str,
        correction: str,
        evidence: str = "",
        lesson_no: Optional[int] = None,
        now: Optional[datetime] = None,
        sync_file: bool = True,
    ) -> Dict[str, Any]:
        """Records a mistake-driven LDR or merges/refreshes an identical active misconception."""
        cid = course_id or "default"
        clean_topic = (topic or "").strip() or "课堂易错点"
        clean_misconception = (misconception or "").strip()
        clean_correction = (correction or "").strip()
        clean_evidence = (evidence or "").strip()
        if not clean_misconception:
            raise ValueError("misconception must not be empty")

        now_dt = now or datetime.now()
        next_at = _format_dt(now_dt + timedelta(days=REVIEW_INTERVAL_DAYS[0]))
        norm_mis = _normalize_text(clean_misconception)

        conn = get_db_connection()
        deduplicated = False
        try:
            _ensure_ldr_columns(conn)
            scope_sql, scope_params = cls._course_scope_sql(cid)
            cursor = conn.cursor()
            cursor.execute(
                f"SELECT * FROM learning_decision_records "
                f"WHERE {scope_sql} AND COALESCE(status, 'active') = 'active' "
                f"ORDER BY id ASC",
                scope_params,
            )
            matched_row = None
            for row in cursor.fetchall():
                if _normalize_text(row["misconception"]) == norm_mis:
                    matched_row = row
                    break

            if matched_row is not None:
                deduplicated = True
                prev_stage = int(matched_row["review_stage"] or 0)
                new_stage = max(0, prev_stage - 1)
                merged_correction = clean_correction or (matched_row["correction"] or "")
                merged_evidence = clean_evidence or (matched_row["evidence"] or "")
                merged_lno = lesson_no if lesson_no is not None else matched_row["lesson_no"]
                cursor.execute(
                    "UPDATE learning_decision_records "
                    "SET topic = ?, misconception = ?, correction = ?, implications = ?, "
                    "evidence = ?, lesson_no = ?, review_stage = ?, next_review_at = ?, status = 'active' "
                    "WHERE id = ?",
                    (
                        clean_topic,
                        clean_misconception,
                        merged_correction,
                        merged_correction,
                        merged_evidence,
                        merged_lno,
                        new_stage,
                        next_at,
                        matched_row["id"],
                    ),
                )
                row_id = matched_row["id"]
            else:
                cursor.execute(
                    "INSERT INTO learning_decision_records "
                    "(course_id, lesson_no, topic, misconception, correction, evidence, implications, "
                    "review_stage, next_review_at, status, created_at) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 'active', ?)",
                    (
                        cid,
                        lesson_no,
                        clean_topic,
                        clean_misconception,
                        clean_correction,
                        clean_evidence,
                        clean_correction,
                        next_at,
                        _format_dt(now_dt),
                    ),
                )
                row_id = cursor.lastrowid

            conn.commit()
            saved = conn.execute(
                "SELECT * FROM learning_decision_records WHERE id = ?",
                (row_id,),
            ).fetchone()
            result = _row_to_dict(saved)
            result["deduplicated"] = deduplicated
        finally:
            conn.close()

        if sync_file:
            try:
                cls.mirror_to_markdown(cid, commit_git=True)
            except Exception as exc:
                logger.debug(f"Failed to mirror LDR tracker for course={cid}: {exc}")

        return result

    @classmethod
    def record_review_outcome(
        cls,
        ldr_id: int,
        passed: bool,
        now: Optional[datetime] = None,
        sync_file: bool = True,
    ) -> Optional[Dict[str, Any]]:
        """Advances or regresses an active LDR on review outcome; graduates at stage 5."""
        now_dt = now or datetime.now()
        conn = get_db_connection()
        course_id = "default"
        try:
            _ensure_ldr_columns(conn)
            row = conn.execute(
                "SELECT * FROM learning_decision_records WHERE id = ?",
                (int(ldr_id),),
            ).fetchone()
            if not row:
                return None

            status = (row["status"] or "active").lower()
            if status in ("dismissed", "archived"):
                return _row_to_dict(row)

            course_id = row["course_id"] or "default"
            current_stage = int(row["review_stage"] or 0)

            if passed:
                new_stage = min(MAX_REVIEW_STAGE, current_stage + 1)
                if new_stage >= MAX_REVIEW_STAGE:
                    new_status = "graduated"
                    next_at = None
                else:
                    new_status = "active"
                    next_at = _format_dt(now_dt + timedelta(days=REVIEW_INTERVAL_DAYS[new_stage]))
            else:
                new_stage = max(0, current_stage - 1)
                new_status = "active"
                next_at = _format_dt(now_dt + timedelta(days=REVIEW_INTERVAL_DAYS[0]))

            conn.execute(
                "UPDATE learning_decision_records "
                "SET review_stage = ?, status = ?, next_review_at = ?, last_reviewed_at = ? "
                "WHERE id = ?",
                (new_stage, new_status, next_at, _format_dt(now_dt), int(ldr_id)),
            )
            conn.commit()
            updated = conn.execute(
                "SELECT * FROM learning_decision_records WHERE id = ?",
                (int(ldr_id),),
            ).fetchone()
            result = _row_to_dict(updated)
        finally:
            conn.close()

        if sync_file:
            try:
                cls.mirror_to_markdown(course_id, commit_git=True)
            except Exception as exc:
                logger.debug(f"Failed to mirror LDR tracker after review: {exc}")

        return result

    @classmethod
    def dismiss_ldr(cls, ldr_id: int, sync_file: bool = True) -> Optional[Dict[str, Any]]:
        """Marks an AI-misjudged LDR as dismissed so it never enters review scheduling again."""
        conn = get_db_connection()
        course_id = "default"
        try:
            _ensure_ldr_columns(conn)
            row = conn.execute(
                "SELECT * FROM learning_decision_records WHERE id = ?",
                (int(ldr_id),),
            ).fetchone()
            if not row:
                return None
            course_id = row["course_id"] or "default"
            conn.execute(
                "UPDATE learning_decision_records SET status = 'dismissed', next_review_at = NULL WHERE id = ?",
                (int(ldr_id),),
            )
            conn.commit()
            updated = conn.execute(
                "SELECT * FROM learning_decision_records WHERE id = ?",
                (int(ldr_id),),
            ).fetchone()
            result = _row_to_dict(updated)
        finally:
            conn.close()

        if sync_file:
            try:
                cls.mirror_to_markdown(course_id, commit_git=True)
            except Exception as exc:
                logger.debug(f"Failed to mirror LDR tracker after dismiss: {exc}")

        return result

    @classmethod
    def restore_ldr(
        cls,
        ldr_id: int,
        now: Optional[datetime] = None,
        sync_file: bool = True,
    ) -> Optional[Dict[str, Any]]:
        """Restores a dismissed LDR back to active review scheduling."""
        now_dt = now or datetime.now()
        conn = get_db_connection()
        course_id = "default"
        try:
            _ensure_ldr_columns(conn)
            row = conn.execute(
                "SELECT * FROM learning_decision_records WHERE id = ?",
                (int(ldr_id),),
            ).fetchone()
            if not row:
                return None
            course_id = row["course_id"] or "default"
            stage = int(row["review_stage"] or 0)
            if stage >= MAX_REVIEW_STAGE:
                new_status = "graduated"
                next_at = None
            else:
                new_status = "active"
                days = REVIEW_INTERVAL_DAYS[min(stage, MAX_REVIEW_STAGE - 1)]
                next_at = _format_dt(now_dt + timedelta(days=days))

            conn.execute(
                "UPDATE learning_decision_records SET status = ?, next_review_at = ? WHERE id = ?",
                (new_status, next_at, int(ldr_id)),
            )
            conn.commit()
            updated = conn.execute(
                "SELECT * FROM learning_decision_records WHERE id = ?",
                (int(ldr_id),),
            ).fetchone()
            result = _row_to_dict(updated)
        finally:
            conn.close()

        if sync_file:
            try:
                cls.mirror_to_markdown(course_id, commit_git=True)
            except Exception as exc:
                logger.debug(f"Failed to mirror LDR tracker after restore: {exc}")

        return result

    @classmethod
    def get_due_ldr(
        cls,
        course_id: str,
        now: Optional[datetime] = None,
    ) -> Optional[Dict[str, Any]]:
        """Returns at most 1 due active misconception LDR for the given course."""
        cid = course_id or "default"
        now_str = _format_dt(now or datetime.now())
        conn = get_db_connection()
        try:
            _ensure_ldr_columns(conn)
            scope_sql, scope_params = cls._course_scope_sql(cid)
            row = conn.execute(
                f"SELECT * FROM learning_decision_records "
                f"WHERE {scope_sql} "
                f"AND LOWER(COALESCE(status, 'active')) = 'active' "
                f"AND COALESCE(TRIM(misconception), '') != '' "
                f"AND next_review_at IS NOT NULL "
                f"AND next_review_at <= ? "
                f"ORDER BY next_review_at ASC, id ASC LIMIT 1",
                (*scope_params, now_str),
            ).fetchone()
            return _row_to_dict(row) if row else None
        finally:
            conn.close()

    @classmethod
    def list_ldrs(
        cls,
        course_id: str,
        include_archived: bool = False,
    ) -> List[Dict[str, Any]]:
        """Lists course LDRs ordered by active -> graduated -> dismissed."""
        cid = course_id or "default"
        conn = get_db_connection()
        try:
            _ensure_ldr_columns(conn)
            scope_sql, scope_params = cls._course_scope_sql(cid)
            archive_filter = "" if include_archived else "AND LOWER(COALESCE(status, 'active')) != 'archived' "
            rows = conn.execute(
                f"SELECT * FROM learning_decision_records "
                f"WHERE {scope_sql} {archive_filter}"
                f"AND COALESCE(TRIM(misconception), '') != '' "
                f"ORDER BY "
                f"CASE LOWER(COALESCE(status, 'active')) "
                f"WHEN 'active' THEN 0 WHEN 'graduated' THEN 1 WHEN 'dismissed' THEN 2 ELSE 3 END ASC, "
                f"COALESCE(next_review_at, '9999-12-31 23:59:59') ASC, id DESC",
                scope_params,
            ).fetchall()
            return [_row_to_dict(r) for r in rows]
        finally:
            conn.close()

    @classmethod
    def mirror_to_markdown(cls, course_id: str, commit_git: bool = True) -> str:
        """Writes readable LDRs/ldr_tracker.md mirror and records a WorkspaceGitTracker snapshot."""
        from backend.services.materials_manager import MaterialsManager
        from backend.curator.git_tracker import WorkspaceGitTracker

        cid = course_id or "default"
        records = cls.list_ldrs(cid, include_archived=False)
        base_dir = MaterialsManager._get_materials_dir(cid)
        ldrs_dir = os.path.join(base_dir, "LDRs")
        os.makedirs(ldrs_dir, exist_ok=True)
        out_path = os.path.join(ldrs_dir, "ldr_tracker.md")

        active = [r for r in records if r["status"] == "active"]
        graduated = [r for r in records if r["status"] == "graduated"]
        dismissed = [r for r in records if r["status"] == "dismissed"]

        lines: List[str] = [
            f"# 易错点与间隔复习追踪 (LDR Tracker) — `{cid}`",
            "",
            "> 本文件由系统基于 SQLite `learning_decision_records` 自动镜像生成，间隔阶梯：`1d → 3d → 7d → 15d → 30d`（满 5 阶自动毕业）。",
            "",
            f"## 活跃复习中 ({len(active)})",
            "",
        ]
        if active:
            for r in active:
                lesson_tag = f"课时 {r['lesson_no']} · " if r.get("lesson_no") else ""
                lines.append(
                    f"- **[#{r['id']}] {lesson_tag}{r['topic']}** (`{r['review_stage']}/{MAX_REVIEW_STAGE}`, 下次复习: `{r.get('next_review_at') or '-'}`)"
                )
                lines.append(f"  - **易错点**: {r['misconception']}")
                if r.get("correction"):
                    lines.append(f"  - **纠偏要点**: {r['correction']}")
        else:
            lines.append("- *(暂无活跃易错点)*")

        lines.extend(["", f"## 已毕业掌握 ({len(graduated)})", ""])
        if graduated:
            for r in graduated:
                lines.append(f"- **[#{r['id']}] {r['topic']}** (`5/5 已毕业`) — {r['misconception']}")
        else:
            lines.append("- *(暂无已毕业记录)*")

        lines.extend(["", f"## 已取消/忽略 ({len(dismissed)})", ""])
        if dismissed:
            for r in dismissed:
                lines.append(f"- ~~**[#{r['id']}] {r['topic']}** — {r['misconception']}~~")
        else:
            lines.append("- *(暂无已取消记录)*")

        lines.append("")
        with open(out_path, "w", encoding="utf-8") as f:
            f.write("\n".join(lines))

        if commit_git:
            try:
                WorkspaceGitTracker(base_dir).commit_changes("ldr: sync LDRs/ldr_tracker.md")
            except Exception as ge:
                logger.debug(f"WorkspaceGitTracker commit skipped for LDR tracker: {ge}")

        return out_path
