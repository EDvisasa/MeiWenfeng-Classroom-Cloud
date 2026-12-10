"""
Per-Turn Side-Effect Receipts, Reversible Rollback/Restore & Memory Feedback Service (PLAN-05 / ISSUE-75).

Responsibilities:
- Persist structured `turn_side_effects` receipts after each assistant turn.
- Support thumbs-up (`like`) toggling `is_liked` on both `turn_side_effects` and `memory_logs` (independent of rollback).
- Support reversible thumbs-down (`toggle_rollback`):
  - First click: soft-marks turn's `memory_logs`, `glossary`, `learning_decision_records`, `course_assignments`
    as `'rolled_back'`, removes `chroma_doc_id` from ChromaDB, linearly rolls back turn-written files via
    `WorkspaceGitTracker` + reindexes ChromaDB, and restores `affection`/`course_progress` snapshots if no conflict.
  - Second click (undo mistaken thumbs-down): restores all soft-rolled-back records to `'active'`/`'assigned'`,
    re-upserts ChromaDB memory vector, restores turn-written files via Git + reindexes ChromaDB.
- Support direct per-memory feedback (`like` / `toggle_rollback`) from the clickable Recalled Memory Bubble modal.
"""

from __future__ import annotations

import json
import logging
import os
import sqlite3
from datetime import datetime
from typing import Any, Dict, List, Optional

from backend.database import get_db_connection
from backend.services.rag_factory import get_rag_client

_ORIG_GET_RAG_CLIENT = get_rag_client
logger = logging.getLogger(__name__)


def _resolve_rag_client() -> Any:
    """Resolve RAG client while honoring monkeypatches on either turn_feedback or rag_factory."""
    from backend.services import rag_factory as _rf

    if get_rag_client is not _ORIG_GET_RAG_CLIENT:
        return get_rag_client()
    return _rf.get_rag_client()


def _ensure_feedback_schema(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS turn_side_effects (
            turn_id TEXT PRIMARY KEY,
            session_id TEXT DEFAULT '',
            course_id TEXT NOT NULL DEFAULT 'default',
            memory_log_id INTEGER,
            chroma_doc_id TEXT DEFAULT '',
            git_commit_before TEXT DEFAULT '',
            git_commit_after TEXT DEFAULT '',
            affected_files TEXT DEFAULT '[]',
            glossary_ids TEXT DEFAULT '[]',
            ldr_ids TEXT DEFAULT '[]',
            assignment_ids TEXT DEFAULT '[]',
            affection_snapshot TEXT DEFAULT '{}',
            progress_snapshot TEXT DEFAULT '[]',
            is_liked INTEGER NOT NULL DEFAULT 0,
            is_rolled_back INTEGER NOT NULL DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    for ddl in (
        "ALTER TABLE memory_logs ADD COLUMN is_liked INTEGER NOT NULL DEFAULT 0",
        "ALTER TABLE chat_messages ADD COLUMN turn_id TEXT DEFAULT ''",
    ):
        try:
            conn.execute(ddl)
        except sqlite3.OperationalError:
            pass


def _parse_json(raw: Any, default: Any) -> Any:
    if raw is None:
        return default
    if isinstance(raw, (list, dict)):
        return raw
    try:
        return json.loads(raw)
    except Exception:
        return default


def _receipt_to_dict(row: sqlite3.Row) -> Dict[str, Any]:
    d = dict(row)
    d["affected_files"] = _parse_json(d.get("affected_files"), [])
    d["glossary_ids"] = _parse_json(d.get("glossary_ids"), [])
    d["ldr_ids"] = _parse_json(d.get("ldr_ids"), [])
    d["assignment_ids"] = _parse_json(d.get("assignment_ids"), [])
    d["affection_snapshot"] = _parse_json(d.get("affection_snapshot"), {})
    d["progress_snapshot"] = _parse_json(d.get("progress_snapshot"), [])
    d["is_liked"] = int(d.get("is_liked") or 0)
    d["is_rolled_back"] = int(d.get("is_rolled_back") or 0)
    return d


class TurnFeedbackService:
    """Manages turn-level and individual memory-level 👍/👎 feedback and reversible side-effect rollback."""

    @classmethod
    def record_turn_receipt(
        cls,
        turn_id: str,
        session_id: str = "",
        course_id: str = "default",
        memory_log_id: Optional[int] = None,
        chroma_doc_id: str = "",
        git_commit_before: str = "",
        git_commit_after: str = "",
        affected_files: Optional[List[str]] = None,
        glossary_ids: Optional[List[int]] = None,
        ldr_ids: Optional[List[int]] = None,
        assignment_ids: Optional[List[int]] = None,
        affection_snapshot: Optional[Dict[str, Any]] = None,
        progress_snapshot: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        conn = get_db_connection()
        try:
            _ensure_feedback_schema(conn)
            conn.execute(
                """
                INSERT OR REPLACE INTO turn_side_effects
                (turn_id, session_id, course_id, memory_log_id, chroma_doc_id,
                 git_commit_before, git_commit_after, affected_files, glossary_ids,
                 ldr_ids, assignment_ids, affection_snapshot, progress_snapshot,
                 is_liked, is_rolled_back, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)
                """,
                (
                    turn_id,
                    session_id or "",
                    course_id or "default",
                    memory_log_id,
                    chroma_doc_id or "",
                    git_commit_before or "",
                    git_commit_after or "",
                    json.dumps(list(affected_files or []), ensure_ascii=False),
                    json.dumps([int(x) for x in (glossary_ids or []) if x is not None]),
                    json.dumps([int(x) for x in (ldr_ids or []) if x is not None]),
                    json.dumps([int(x) for x in (assignment_ids or []) if x is not None]),
                    json.dumps(affection_snapshot or {}, ensure_ascii=False),
                    json.dumps(progress_snapshot or [], ensure_ascii=False),
                    now_str,
                    now_str,
                ),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM turn_side_effects WHERE turn_id = ?", (turn_id,)).fetchone()
            return _receipt_to_dict(row)
        finally:
            conn.close()

    @classmethod
    def get_turn_receipt(cls, turn_id: str) -> Optional[Dict[str, Any]]:
        conn = get_db_connection()
        try:
            _ensure_feedback_schema(conn)
            row = conn.execute("SELECT * FROM turn_side_effects WHERE turn_id = ?", (turn_id,)).fetchone()
            return _receipt_to_dict(row) if row else None
        finally:
            conn.close()

    @classmethod
    def find_turn_id_by_memory_log_id(cls, memory_log_id: Optional[int]) -> Optional[str]:
        if not memory_log_id:
            return None
        conn = get_db_connection()
        try:
            _ensure_feedback_schema(conn)
            row = conn.execute(
                "SELECT turn_id FROM turn_side_effects WHERE memory_log_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1",
                (int(memory_log_id),),
            ).fetchone()
            return row["turn_id"] if row else None
        finally:
            conn.close()

    @classmethod
    def ensure_turn_rolled_back(cls, turn_id: str) -> Optional[Dict[str, Any]]:
        """Idempotent one-way rollback for edit-and-resend: rolls back ONLY when currently active (is_rolled_back == 0)."""
        if not turn_id:
            return None
        receipt = cls.get_turn_receipt(turn_id)
        if not receipt:
            return None
        if receipt["is_rolled_back"] == 1:
            return receipt
        return cls.toggle_turn_rollback(turn_id)

    @classmethod
    def get_feedback_map_for_turn_ids(cls, turn_ids: List[str]) -> Dict[str, Dict[str, int]]:
        valid = [t for t in turn_ids if t]
        if not valid:
            return {}
        conn = get_db_connection()
        try:
            _ensure_feedback_schema(conn)
            placeholders = ",".join("?" for _ in valid)
            rows = conn.execute(
                f"SELECT turn_id, is_liked, is_rolled_back FROM turn_side_effects WHERE turn_id IN ({placeholders})",
                valid,
            ).fetchall()
            return {
                r["turn_id"]: {
                    "is_liked": int(r["is_liked"] or 0),
                    "is_rolled_back": int(r["is_rolled_back"] or 0),
                }
                for r in rows
            }
        finally:
            conn.close()

    @classmethod
    def toggle_turn_like(cls, turn_id: str) -> Optional[Dict[str, Any]]:
        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        conn = get_db_connection()
        try:
            _ensure_feedback_schema(conn)
            row = conn.execute("SELECT * FROM turn_side_effects WHERE turn_id = ?", (turn_id,)).fetchone()
            if not row:
                return None
            new_liked = 0 if int(row["is_liked"] or 0) == 1 else 1
            conn.execute(
                "UPDATE turn_side_effects SET is_liked = ?, updated_at = ? WHERE turn_id = ?",
                (new_liked, now_str, turn_id),
            )
            if row["memory_log_id"]:
                conn.execute(
                    "UPDATE memory_logs SET is_liked = ? WHERE id = ?",
                    (new_liked, row["memory_log_id"]),
                )
            conn.commit()
            updated = conn.execute("SELECT * FROM turn_side_effects WHERE turn_id = ?", (turn_id,)).fetchone()
            return _receipt_to_dict(updated)
        finally:
            conn.close()

    @classmethod
    def toggle_turn_rollback(cls, turn_id: str) -> Optional[Dict[str, Any]]:
        """Toggles reversible soft-rollback <-> full restore for a turn's recorded side effects."""
        from backend.curator.git_tracker import WorkspaceGitTracker
        from backend.curator import rag_reindexer
        from backend.services.materials_manager import MaterialsManager
        from backend.services.glossary_manager import GlossaryManager
        from backend.services.ldr_manager import LDRManager

        receipt = cls.get_turn_receipt(turn_id)
        if not receipt:
            return None

        target_rollback = (receipt["is_rolled_back"] == 0)
        cid = receipt["course_id"] or "default"
        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

        conn = get_db_connection()
        mem_row = None
        is_latest_turn = False
        try:
            _ensure_feedback_schema(conn)
            if receipt.get("memory_log_id"):
                mem_row = conn.execute(
                    "SELECT id, content, level, session_id, chroma_doc_id, timestamp FROM memory_logs WHERE id = ?",
                    (receipt["memory_log_id"],),
                ).fetchone()

            latest_row = conn.execute(
                "SELECT turn_id FROM turn_side_effects WHERE session_id = ? AND is_rolled_back = 0 ORDER BY created_at DESC, rowid DESC LIMIT 1",
                (receipt["session_id"],),
            ).fetchone()
            is_latest_turn = bool(latest_row and latest_row["turn_id"] == turn_id)

            # 1. memory_logs status
            if receipt.get("memory_log_id"):
                conn.execute(
                    "UPDATE memory_logs SET status = ? WHERE id = ?",
                    ("rolled_back" if target_rollback else "active", receipt["memory_log_id"]),
                )

            # 2. glossary_ids status
            if receipt["glossary_ids"]:
                ph = ",".join("?" for _ in receipt["glossary_ids"])
                conn.execute(
                    f"UPDATE glossary SET status = ? WHERE id IN ({ph})",
                    ("rolled_back" if target_rollback else "active", *receipt["glossary_ids"]),
                )

            # 3. ldr_ids status
            if receipt["ldr_ids"]:
                ph = ",".join("?" for _ in receipt["ldr_ids"])
                conn.execute(
                    f"UPDATE learning_decision_records SET status = ? WHERE id IN ({ph})",
                    ("rolled_back" if target_rollback else "active", *receipt["ldr_ids"]),
                )

            # 4. assignment_ids status
            if receipt["assignment_ids"]:
                ph = ",".join("?" for _ in receipt["assignment_ids"])
                conn.execute(
                    f"UPDATE course_assignments SET status = ?, updated_at = ? WHERE id IN ({ph})",
                    ("rolled_back" if target_rollback else "assigned", now_str, *receipt["assignment_ids"]),
                )

            # 5. Non-conflicting affection & progress snapshot restore on rollback (only when latest turn)
            if target_rollback and is_latest_turn:
                aff = receipt.get("affection_snapshot") or {}
                if aff and "value" in aff:
                    conn.execute(
                        "UPDATE affection SET value = ?, social_status = ?, social_skills = ?, refractory_period = ? WHERE id = 1",
                        (
                            int(aff.get("value", 50)),
                            int(aff.get("social_status", 50)),
                            int(aff.get("social_skills", 50)),
                            int(aff.get("refractory_period", 0)),
                        ),
                    )
                for p_item in (receipt.get("progress_snapshot") or []):
                    if isinstance(p_item, dict) and p_item.get("id") and p_item.get("status"):
                        conn.execute(
                            "UPDATE course_progress SET status = ? WHERE id = ?",
                            (p_item["status"], int(p_item["id"])),
                        )

            conn.execute(
                "UPDATE turn_side_effects SET is_rolled_back = ?, updated_at = ? WHERE turn_id = ?",
                (1 if target_rollback else 0, now_str, turn_id),
            )
            conn.commit()
        finally:
            conn.close()

        # 6. ChromaDB conversation_memory sync
        rag_client = _resolve_rag_client()
        doc_id = receipt.get("chroma_doc_id") or (mem_row["chroma_doc_id"] if mem_row else "")
        if doc_id:
            try:
                if target_rollback:
                    rag_client.delete_memory(doc_id)
                elif mem_row and mem_row["content"]:
                    restore_fn = getattr(rag_client, "restore_memory", None)
                    if callable(restore_fn):
                        restore_fn(
                            doc_id,
                            mem_row["content"],
                            level=int(mem_row["level"] or 0),
                            session_id=mem_row["session_id"] or "",
                            timestamp=mem_row["timestamp"] or None,
                        )
            except Exception as ce:
                logger.warning(f"Chroma memory toggle failed for doc_id={doc_id}: {ce}")

        # 7. Workspace Git rollback / restore for turn-written References files + Chroma reindex
        target_sha = receipt.get("git_commit_before") if target_rollback else receipt.get("git_commit_after")
        if receipt["affected_files"] and target_sha:
            try:
                course_dir = MaterialsManager._get_materials_dir(cid)
                WorkspaceGitTracker(course_dir).rollback_to(target_sha)
                if target_rollback:
                    for rel in receipt["affected_files"]:
                        if rel.startswith("References/"):
                            try:
                                rag_reindexer.remove_course_file(rel, course_id=cid)
                            except Exception:
                                pass
                rag_reindexer.reindex_course_references(cid)
            except Exception as ge:
                logger.warning(f"Git/RAG rollback toggle skipped for turn={turn_id}: {ge}")

        # 8. Refresh mirrored Settings/glossary.json & LDRs/ldr_tracker.md if touched
        if receipt["glossary_ids"]:
            try:
                GlossaryManager.mirror_to_json(cid)
            except Exception:
                pass
        if receipt["ldr_ids"]:
            try:
                LDRManager.mirror_to_markdown(cid, commit_git=False)
            except Exception:
                pass

        return cls.get_turn_receipt(turn_id)

    @classmethod
    def toggle_memory_feedback(
        cls,
        memory_id: Optional[int] = None,
        chroma_doc_id: Optional[str] = None,
        action: str = "like",
    ) -> Optional[Dict[str, Any]]:
        """Handles direct 👍 like or 👎 reversible rollback on a single historical memory_logs entry."""
        clean_action = (action or "").strip().lower()
        if clean_action not in ("like", "toggle_rollback"):
            raise ValueError("action must be 'like' or 'toggle_rollback'")

        conn = get_db_connection()
        row = None
        try:
            _ensure_feedback_schema(conn)
            if memory_id is not None:
                row = conn.execute("SELECT * FROM memory_logs WHERE id = ?", (int(memory_id),)).fetchone()
            elif chroma_doc_id:
                row = conn.execute("SELECT * FROM memory_logs WHERE chroma_doc_id = ? LIMIT 1", (chroma_doc_id,)).fetchone()
            if not row:
                return None

            mid = int(row["id"])
            doc_id = row["chroma_doc_id"] or chroma_doc_id or ""
            if clean_action == "like":
                new_liked = 0 if int(row["is_liked"] or 0) == 1 else 1
                conn.execute("UPDATE memory_logs SET is_liked = ? WHERE id = ?", (new_liked, mid))
                conn.execute("UPDATE turn_side_effects SET is_liked = ? WHERE memory_log_id = ?", (new_liked, mid))
                conn.commit()
                updated = conn.execute("SELECT * FROM memory_logs WHERE id = ?", (mid,)).fetchone()
                return dict(updated)

            # toggle_rollback
            currently_rb = (row["status"] or "active").lower() == "rolled_back"
            new_status = "active" if currently_rb else "rolled_back"
            conn.execute("UPDATE memory_logs SET status = ? WHERE id = ?", (new_status, mid))
            conn.execute(
                "UPDATE turn_side_effects SET is_rolled_back = ? WHERE memory_log_id = ?",
                (0 if currently_rb else 1, mid),
            )
            conn.commit()
            updated = conn.execute("SELECT * FROM memory_logs WHERE id = ?", (mid,)).fetchone()
            result = dict(updated)
        finally:
            conn.close()

        if doc_id:
            try:
                rag_client = get_rag_client()
                if result["status"] == "rolled_back":
                    rag_client.delete_memory(doc_id)
                elif result.get("content"):
                    restore_fn = getattr(rag_client, "restore_memory", None)
                    if callable(restore_fn):
                        restore_fn(
                            doc_id,
                            result["content"],
                            level=int(result.get("level") or 0),
                            session_id=result.get("session_id") or "",
                            timestamp=result.get("timestamp") or None,
                        )
            except Exception as ce:
                logger.warning(f"Chroma sync failed on single memory feedback id={mid}: {ce}")

        return result
