"""
SessionStore 深模块：集中封装会话持久化、跨会话未归档状态统计、会话删除与 LIFO 单步回滚事务。

将原本散落在 FastAPI 路由层（routers/memory.py）的 SQLite / ChromaDB / TurnFeedbackService
跨库操作收拢到统一接缝之后，使接口本身成为纯 Python 可测表面（The interface is the test surface）。
"""
from __future__ import annotations

import json
import logging
from typing import Any, Callable, Dict, List, Optional

from backend.database import get_db_connection

logger = logging.getLogger(__name__)

PROTECTED_TRIO_SESSION_ID = "openclaw_trio_chat"
PROTECTED_TRIO_SESSION_TITLE = "小白有话说..."


class SessionStoreError(Exception):
    """领域异常：携带 HTTP 语义状态码，供薄路由适配器统一映射。"""

    def __init__(self, detail: str, status_code: int = 400):
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


class SessionStore:
    """高内聚会话与记忆状态深模块。"""

    def __init__(
        self,
        db_conn_factory: Optional[Callable[[], Any]] = None,
        rag_client_factory: Optional[Callable[[], Any]] = None,
    ):
        self._db_conn_factory = db_conn_factory
        self._rag_client_factory = rag_client_factory

    def _connect(self):
        factory = self._db_conn_factory or get_db_connection
        return factory()

    def _get_rag_client(self):
        if self._rag_client_factory is not None:
            return self._rag_client_factory()
        from backend.services.rag_factory import get_rag_client
        return get_rag_client()

    def get_memory_status(self, session_id: Optional[str] = None) -> Dict[str, Any]:
        """获取当前记忆中枢状态、跨会话未归档计数与近期浓缩日记。"""
        from backend.services.memory_decay import LEVEL0_COMPACTION_THRESHOLD

        conn = self._connect()
        try:
            cursor = conn.cursor()

            cursor.execute("SELECT COUNT(*) FROM memory_logs WHERE level = 0 AND status = 'active'")
            uncompacted_count = cursor.fetchone()[0]

            cols = {row[1] for row in cursor.execute("PRAGMA table_info(memory_logs)").fetchall()}
            if session_id and "session_id" in cols:
                cursor.execute(
                    "SELECT COUNT(*) FROM memory_logs WHERE level = 0 AND status = 'active' AND COALESCE(session_id, '') != ?",
                    (session_id,),
                )
                cross_session_uncompacted_count = cursor.fetchone()[0]
            else:
                cross_session_uncompacted_count = uncompacted_count

            cursor.execute("SELECT COUNT(*) FROM memory_logs WHERE level >= 1")
            total_diaries = cursor.fetchone()[0]

            cursor.execute(
                """
                SELECT id, timestamp, summary, level
                FROM memory_logs
                WHERE level >= 1
                ORDER BY timestamp DESC, id DESC
                LIMIT 3
                """
            )
            recent_diaries = [
                {
                    "id": row["id"],
                    "timestamp": row["timestamp"],
                    "summary": row["summary"] or "",
                    "level": row["level"],
                }
                for row in cursor.fetchall()
            ]
        finally:
            conn.close()

        return {
            "status": "success",
            "uncompacted_count": uncompacted_count,
            "cross_session_uncompacted_count": cross_session_uncompacted_count,
            "threshold": LEVEL0_COMPACTION_THRESHOLD,
            "total_diaries": total_diaries,
            "recent_diaries": recent_diaries,
        }

    def list_sessions(self) -> List[Dict[str, Any]]:
        """获取全部历史会话及消息，确保 openclaw_trio_chat 常驻置顶并合并点赞/撤回态。"""
        from backend.services.turn_feedback import TurnFeedbackService

        conn = self._connect()
        try:
            cursor = conn.cursor()

            cursor.execute("SELECT id FROM chat_sessions WHERE id = ?", (PROTECTED_TRIO_SESSION_ID,))
            if not cursor.fetchone():
                cursor.execute(
                    "INSERT INTO chat_sessions (id, title, updated_at) VALUES (?, ?, datetime('now'))",
                    (PROTECTED_TRIO_SESSION_ID, PROTECTED_TRIO_SESSION_TITLE),
                )
                conn.commit()

            cursor.execute("SELECT id, title, updated_at, course_id FROM chat_sessions ORDER BY updated_at DESC")
            raw_sessions = [dict(row) for row in cursor.fetchall()]

            trio_sess = None
            other_sessions = []
            for s in raw_sessions:
                if "course_id" not in s or not s["course_id"]:
                    s["course_id"] = "default"
                if s["id"] == PROTECTED_TRIO_SESSION_ID:
                    s["title"] = PROTECTED_TRIO_SESSION_TITLE
                    trio_sess = s
                else:
                    other_sessions.append(s)

            sessions = ([trio_sess] if trio_sess else []) + other_sessions

            msg_cols = {r[1] for r in cursor.execute("PRAGMA table_info(chat_messages)").fetchall()}
            has_turn_id = "turn_id" in msg_cols

            all_turn_ids: List[str] = []
            for sess in sessions:
                select_sql = (
                    "SELECT role, content, timestamp, images, turn_id FROM chat_messages WHERE session_id = ? ORDER BY id ASC"
                    if has_turn_id
                    else "SELECT role, content, timestamp, images FROM chat_messages WHERE session_id = ? ORDER BY id ASC"
                )
                cursor.execute(select_sql, (sess["id"],))
                sess_messages = []
                for row in cursor.fetchall():
                    msg_dict: Dict[str, Any] = {
                        "role": row["role"],
                        "content": row["content"],
                        "timestamp": row["timestamp"],
                    }
                    if has_turn_id and row["turn_id"]:
                        msg_dict["turn_id"] = row["turn_id"]
                        all_turn_ids.append(row["turn_id"])
                    raw_images = row["images"]
                    if raw_images:
                        try:
                            msg_dict["images"] = json.loads(raw_images)
                        except Exception:
                            msg_dict["images"] = []
                    else:
                        msg_dict["images"] = []
                    sess_messages.append(msg_dict)
                sess["messages"] = sess_messages
        finally:
            conn.close()

        if all_turn_ids:
            fb_map = TurnFeedbackService.get_feedback_map_for_turn_ids(all_turn_ids)
            for sess in sessions:
                for m in sess["messages"]:
                    tid = m.get("turn_id")
                    if tid and tid in fb_map:
                        m["is_liked"] = fb_map[tid]["is_liked"]
                        m["is_rolled_back"] = fb_map[tid]["is_rolled_back"]

        return sessions

    def save_session(
        self,
        session_id: str,
        title: str,
        messages: List[Dict[str, Any]],
        course_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """保存或覆盖更新指定会话及其关联消息。"""
        conn = self._connect()
        try:
            cursor = conn.cursor()

            existing_course_id = "default"
            cursor.execute("SELECT course_id FROM chat_sessions WHERE id = ?", (session_id,))
            row = cursor.fetchone()
            if row and row["course_id"]:
                existing_course_id = row["course_id"]
            cid = course_id or existing_course_id

            cursor.execute(
                "INSERT OR REPLACE INTO chat_sessions (id, title, updated_at, course_id) VALUES (?, ?, datetime('now'), ?)",
                (session_id, title, cid),
            )
            cursor.execute("DELETE FROM chat_messages WHERE session_id = ?", (session_id,))

            msg_cols = {r[1] for r in cursor.execute("PRAGMA table_info(chat_messages)").fetchall()}
            if "turn_id" not in msg_cols:
                try:
                    cursor.execute("ALTER TABLE chat_messages ADD COLUMN turn_id TEXT DEFAULT ''")
                except Exception:
                    pass

            for msg in messages:
                role = msg["role"]
                content = msg.get("content", "")
                images = msg.get("images")
                timestamp = msg.get("timestamp")
                tid_val = str(msg.get("turn_id") or "").strip()
                images_json = json.dumps(images, ensure_ascii=False) if images else None
                if timestamp:
                    cursor.execute(
                        "INSERT INTO chat_messages (session_id, role, content, images, timestamp, turn_id) VALUES (?, ?, ?, ?, ?, ?)",
                        (session_id, role, content, images_json, timestamp, tid_val),
                    )
                else:
                    cursor.execute(
                        "INSERT INTO chat_messages (session_id, role, content, images, turn_id) VALUES (?, ?, ?, ?, ?)",
                        (session_id, role, content, images_json, tid_val),
                    )

            conn.commit()
        finally:
            conn.close()

        return {"status": "success", "session_id": session_id}

    def update_session_course(self, session_id: str, course_id: str = "default") -> Dict[str, Any]:
        """更新会话关联的 course_id 并同步激活该课题。"""
        from backend.services.course_manager import set_active_course_id

        conn = self._connect()
        try:
            cursor = conn.cursor()
            cursor.execute("UPDATE chat_sessions SET course_id = ? WHERE id = ?", (course_id, session_id))
            conn.commit()
        finally:
            conn.close()

        set_active_course_id(course_id)
        return {"status": "success", "session_id": session_id, "course_id": course_id}

    def rename_session(self, session_id: str, title: str) -> Dict[str, Any]:
        """重命名指定历史会话标题（保留原 updated_at 排序，永久保护三人专属会话）。"""
        if session_id == PROTECTED_TRIO_SESSION_ID:
            raise SessionStoreError("【小白有话说...】为永久专属三人会话，标题不可修改。", status_code=403)

        clean_title = (title or "").strip()[:80]
        if not clean_title:
            raise SessionStoreError("会话标题不能为空。", status_code=400)

        conn = self._connect()
        try:
            cursor = conn.cursor()
            cursor.execute("SELECT id FROM chat_sessions WHERE id = ?", (session_id,))
            if not cursor.fetchone():
                raise SessionStoreError("目标会话不存在。", status_code=404)
            cursor.execute("UPDATE chat_sessions SET title = ? WHERE id = ?", (clean_title, session_id))
            conn.commit()
        finally:
            conn.close()

        return {"status": "success", "session_id": session_id, "title": clean_title}

    def auto_title_session(
        self,
        session_id: str,
        user_message: str,
        assistant_reply: str = "",
        llm_fn: Optional[Callable[[str, str], str]] = None,
    ) -> Dict[str, Any]:
        """根据首轮消息自动提炼简洁会话标题并持久化（失败时优雅降级为首句截断）。"""
        import re

        if session_id == PROTECTED_TRIO_SESSION_ID:
            raise SessionStoreError("【小白有话说...】为永久专属三人会话，标题不可修改。", status_code=403)

        raw_user = re.sub(r"\s+", " ", (user_message or "")).strip()
        if not raw_user:
            raise SessionStoreError("首条用户消息不能为空。", status_code=400)

        fallback_title = raw_user[:16] + ("..." if len(raw_user) > 16 else "")
        prompt = (
            "请根据以下首轮对话提炼一个简短中文会话标题（4至12个字）。"
            "只输出标题本身，不要包含引号、冒号、序号、前缀或任何解释。"
        )
        snippet = f"用户：{raw_user[:300]}"
        if assistant_reply:
            clean_reply = re.sub(r"<think>[\s\S]*?</think>", "", assistant_reply, flags=re.IGNORECASE)
            clean_reply = re.sub(r"<[^>]+>", " ", clean_reply)
            clean_reply = re.sub(r"\s+", " ", clean_reply).strip()
            if clean_reply:
                snippet += f"\n助手：{clean_reply[:240]}"

        generated = ""
        source = "fallback"
        try:
            caller = llm_fn
            if caller is None:
                from backend.services.memory_decay import generate_summary
                caller = generate_summary
            raw_out = caller(snippet, prompt) or ""
            cleaned = re.sub(r"<think>[\s\S]*?</think>", "", raw_out, flags=re.IGNORECASE)
            cleaned = cleaned.strip().splitlines()[0] if cleaned.strip() else ""
            cleaned = re.sub(r"^(标题|会话标题|Title)\s*[:：]\s*", "", cleaned, flags=re.IGNORECASE)
            cleaned = cleaned.strip(" \"'“”‘’《》【】[]。，,.;；!！?？")
            if cleaned:
                generated = cleaned[:20]
                source = "llm"
        except Exception as exc:
            logger.warning(f"auto_title_session fallback for {session_id}: {exc}")

        final_title = generated or fallback_title
        self.rename_session(session_id, final_title)
        return {
            "status": "success",
            "session_id": session_id,
            "title": final_title,
            "source": source,
        }

    def delete_session(self, session_id: str) -> Dict[str, Any]:
        """删除指定会话及其消息，并同步作废关联记忆与清理向量切片（永久保护三人会话）。"""
        if session_id == PROTECTED_TRIO_SESSION_ID:
            raise SessionStoreError("【小白有话说...】为永久专属三人会话，禁止删除。", status_code=403)

        conn = self._connect()
        try:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT id, chroma_doc_id FROM memory_logs WHERE session_id = ? AND COALESCE(status, 'active') != 'rolled_back'",
                (session_id,),
            )
            mem_rows = cursor.fetchall()
            mem_ids = [r["id"] for r in mem_rows]
            chroma_doc_ids = [r["chroma_doc_id"] for r in mem_rows if r["chroma_doc_id"]]

            if mem_ids:
                placeholders = ",".join("?" for _ in mem_ids)
                cursor.execute(f"UPDATE memory_logs SET status = 'rolled_back' WHERE id IN ({placeholders})", mem_ids)

            deleted_chroma_count = 0
            if chroma_doc_ids:
                try:
                    rag_client = self._get_rag_client()
                    for cid in chroma_doc_ids:
                        if rag_client.delete_memory(cid):
                            deleted_chroma_count += 1
                except Exception as rag_err:
                    logger.error(f"Failed to delete Chroma memories for session {session_id}: {rag_err}")

            cursor.execute("DELETE FROM chat_messages WHERE session_id = ?", (session_id,))
            cursor.execute("DELETE FROM chat_sessions WHERE id = ?", (session_id,))
            conn.commit()
        finally:
            conn.close()

        return {
            "status": "success",
            "session_id": session_id,
            "invalidated_memory_count": len(mem_ids),
            "deleted_chroma_count": deleted_chroma_count,
        }

    def rollback_last_turn(
        self,
        session_id: str,
        expected_user_msg: Optional[str] = None,
        expected_assistant_msg: Optional[str] = None,
        turn_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        LIFO 单步回滚指定会话最末一轮：
        1. 时序漂移校验（不符抛出 409 SessionStoreError）；
        2. 删除 chat_messages 最末轮条目并先行提交释放写锁；
        3. 优先通过 TurnFeedbackService.ensure_turn_rolled_back 联动撤回单轮全量副作用，
           无回执历史消息则兜底软标 memory_logs='rolled_back' 并删除 Chroma 切片。
        """
        from backend.services.turn_feedback import TurnFeedbackService

        conn = self._connect()
        try:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT id, role, content, turn_id FROM chat_messages WHERE session_id = ? ORDER BY id DESC LIMIT 20",
                (session_id,),
            )
            recent_rows = cursor.fetchall()
            if not recent_rows:
                raise SessionStoreError("会话中已无可回滚的消息", status_code=400)

            idx = 0
            while idx < len(recent_rows) and recent_rows[idx]["role"] in ("system_info", "system_action", "system_hint"):
                idx += 1

            if idx >= len(recent_rows):
                ids_to_delete = [r["id"] for r in recent_rows]
                actual_assistant = None
                actual_user = None
            elif recent_rows[idx]["role"] == "assistant":
                actual_assistant = recent_rows[idx]
                ids_to_delete = [r["id"] for r in recent_rows[:idx + 1]]

                u_idx = idx + 1
                while u_idx < len(recent_rows) and recent_rows[u_idx]["role"] in ("system_info", "system_action", "system_hint"):
                    ids_to_delete.append(recent_rows[u_idx]["id"])
                    u_idx += 1

                if u_idx < len(recent_rows) and recent_rows[u_idx]["role"] == "user":
                    actual_user = recent_rows[u_idx]
                    ids_to_delete.append(actual_user["id"])
                else:
                    actual_user = None
            else:
                actual_assistant = None
                actual_user = recent_rows[idx]
                ids_to_delete = [r["id"] for r in recent_rows[:idx + 1]]

            if expected_assistant_msg is not None:
                if not actual_assistant or expected_assistant_msg.strip() != actual_assistant["content"].strip():
                    raise SessionStoreError(
                        "时序已漂移：期望助手回复与数据库最末条记录不符，中止回滚以防损坏历史记录。",
                        status_code=409,
                    )
            if expected_user_msg is not None:
                if not actual_user or expected_user_msg.strip() != actual_user["content"].strip():
                    raise SessionStoreError(
                        "时序已漂移：期望用户提问与数据库最末条记录不符，中止回滚以防损坏历史记录。",
                        status_code=409,
                    )

            resolved_turn_id = ""
            if actual_assistant and "turn_id" in actual_assistant.keys() and actual_assistant["turn_id"]:
                resolved_turn_id = str(actual_assistant["turn_id"]).strip()
            elif turn_id:
                resolved_turn_id = str(turn_id).strip()

            matched_mem_row = None
            if actual_user:
                user_snippet = actual_user["content"][:40]
                cursor.execute(
                    "SELECT id, chroma_doc_id, content FROM memory_logs WHERE session_id = ? AND COALESCE(status, 'active') IN ('active', 'compressed') AND content LIKE ? ORDER BY id DESC LIMIT 1",
                    (session_id, f"%用户：{user_snippet}%"),
                )
                matched_mem_row = cursor.fetchone()
                if not matched_mem_row:
                    cursor.execute(
                        "SELECT id, chroma_doc_id, content FROM memory_logs WHERE session_id = ? AND COALESCE(status, 'active') IN ('active', 'compressed') ORDER BY id DESC LIMIT 1",
                        (session_id,),
                    )
                    candidate_row = cursor.fetchone()
                    if candidate_row and (
                        user_snippet in candidate_row["content"]
                        or (actual_assistant and actual_assistant["content"][:30] in candidate_row["content"])
                    ):
                        matched_mem_row = candidate_row

            placeholders = ",".join("?" for _ in ids_to_delete)
            cursor.execute(f"DELETE FROM chat_messages WHERE id IN ({placeholders})", ids_to_delete)
            conn.commit()
            cursor.execute("SELECT COUNT(*) FROM chat_messages WHERE session_id = ?", (session_id,))
            remaining_count = cursor.fetchone()[0]
        finally:
            conn.close()

        if not resolved_turn_id and matched_mem_row:
            resolved_turn_id = TurnFeedbackService.find_turn_id_by_memory_log_id(matched_mem_row["id"]) or ""

        invalidated_mem_id = None
        deleted_chroma = False
        rolled_back_turn_id = None

        receipt = TurnFeedbackService.ensure_turn_rolled_back(resolved_turn_id) if resolved_turn_id else None
        if receipt:
            rolled_back_turn_id = receipt["turn_id"]
            invalidated_mem_id = receipt.get("memory_log_id") or (matched_mem_row["id"] if matched_mem_row else None)
            deleted_chroma = bool(receipt.get("chroma_doc_id"))
        elif matched_mem_row:
            invalidated_mem_id = matched_mem_row["id"]
            conn2 = self._connect()
            try:
                conn2.execute("UPDATE memory_logs SET status = 'rolled_back' WHERE id = ?", (invalidated_mem_id,))
                conn2.commit()
            finally:
                conn2.close()

            chroma_doc_id = matched_mem_row["chroma_doc_id"]
            if chroma_doc_id:
                try:
                    rag_client = self._get_rag_client()
                    deleted_chroma = bool(rag_client.delete_memory(chroma_doc_id))
                except Exception as e:
                    logger.error(f"Failed to delete Chroma memory for doc_id {chroma_doc_id}: {e}")

        return {
            "status": "success",
            "session_id": session_id,
            "rolled_back_ids": ids_to_delete,
            "rolled_back_turn_id": rolled_back_turn_id,
            "invalidated_memory_id": invalidated_mem_id,
            "deleted_chroma": deleted_chroma,
            "remaining_messages": remaining_count,
        }


session_store = SessionStore()
