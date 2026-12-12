import json
import logging
import os
import re
from fastapi import APIRouter, HTTPException, Body
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from typing import List, Optional, Any, Dict
from backend.database import get_db_connection
from backend.services.memory_decay import check_decay_needed
from backend.services.action_registry import action_registry
from backend.services.response_pipeline import json_escape
from backend.services.model_router import get_active_model
from backend.services.prompts import SUMMARIZATION_SYSTEM_PROMPT
from openai import OpenAI

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/chat", tags=["memory", "sessions"])

class Message(BaseModel):
    role: str
    content: Optional[str] = ""
    timestamp: Optional[str] = None
    images: Optional[List[str]] = None
    turn_id: Optional[str] = None

class SessionSavePayload(BaseModel):
    id: str
    title: str
    messages: List[Message]
    course_id: Optional[str] = None


from backend.services.memory_decay import check_decay_needed

@router.get("/check_decay")
def check_decay():
    """检查是否需要进行跨级记忆压缩 (Level 1及以上)"""
    try:
        needed = check_decay_needed(phase_b_only=True)
        return {"needed": needed}
    except Exception as e:
        logger.error(f"Check decay failed: {e}")
        return {"needed": False}

@router.post("/force_decay")
def force_decay():
    """强制执行跨级记忆压缩 (Level 1及以上)"""
    try:
        handler = action_registry.get_handler("memory_decay")
        if handler:
            handler.handle({"phase_a_only": False, "phase_b_only": True}, "")
        return {"status": "success", "message": "记忆压缩已触发"}
    except Exception as e:
        logger.error(f"Force decay failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/memory/status")
def get_memory_status(session_id: Optional[str] = None):
    """获取当前记忆中枢状态、跨会话未归档计数与近期浓缩日记"""
    try:
        conn = get_db_connection()
        cursor = conn.cursor()

        # 未归档原始对话记录数 (level = 0, status = 'active')
        cursor.execute("SELECT COUNT(*) FROM memory_logs WHERE level = 0 AND status = 'active'")
        uncompacted_count = cursor.fetchone()[0]

        # 跨会话未归档对话记录数：排除当前 session_id 后仍停留在其他会话的活跃 Level 0 (Bug #73)
        cols = {row[1] for row in cursor.execute("PRAGMA table_info(memory_logs)").fetchall()}
        if session_id and "session_id" in cols:
            cursor.execute(
                "SELECT COUNT(*) FROM memory_logs WHERE level = 0 AND status = 'active' AND COALESCE(session_id, '') != ?",
                (session_id,),
            )
            cross_session_uncompacted_count = cursor.fetchone()[0]
        else:
            cross_session_uncompacted_count = uncompacted_count

        # 浓缩日记总篇数 (level >= 1)
        cursor.execute("SELECT COUNT(*) FROM memory_logs WHERE level >= 1")
        total_diaries = cursor.fetchone()[0]

        # 最新 3 篇已浓缩日记 (按时间降序)
        cursor.execute("""
            SELECT id, timestamp, summary, level 
            FROM memory_logs 
            WHERE level >= 1 
            ORDER BY timestamp DESC, id DESC 
            LIMIT 3
        """)
        recent_rows = cursor.fetchall()
        recent_diaries = []
        for row in recent_rows:
            recent_diaries.append({
                "id": row["id"],
                "timestamp": row["timestamp"],
                "summary": row["summary"] or "",
                "level": row["level"]
            })

        from backend.services.memory_decay import LEVEL0_COMPACTION_THRESHOLD
        conn.close()
        return {
            "status": "success",
            "uncompacted_count": uncompacted_count,
            "cross_session_uncompacted_count": cross_session_uncompacted_count,
            "threshold": LEVEL0_COMPACTION_THRESHOLD,
            "total_diaries": total_diaries,
            "recent_diaries": recent_diaries
        }
    except Exception as e:
        logger.error(f"Get memory status failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/memory/summarize")
@router.post("/summarize")
def summarize_memory():
    """触发记忆压缩和遗忘算法"""
    try:
        from backend.services.memory_decay import process_memory_decay
        stats = process_memory_decay()
        return {"status": "success", "message": "记忆压缩整理完成。", "stats": stats}
    except Exception as e:
        logger.error(f"Memory decay failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/command/update_persona_stream")
def update_persona_stream():
    """同步提炼人设的 SSE 流接口"""
    def generator():
        yield f"data: {json_escape('[系统更新] 正在检测本地角色卡源目录...')}\n\n"
        # 优先从环境变量读取原版人设文件夹路径，默认指向 data/persona/original 避免泄露隐私路径
        base_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        external_dir = os.getenv("PERSONA_SOURCE_DIR", os.path.join(base_root, "data", "persona", "original"))
        latest_file = None
        try:
            if os.path.exists(external_dir):
                files = os.listdir(external_dir)
                card_files = []
                pattern = re.compile(r"媚吻锋人物性格卡片V(\d+(?:\.\d+)?).*?\.txt")
                for f in files:
                    match = pattern.match(f)
                    if match:
                        try:
                            version = float(match.group(1))
                            card_files.append((version, f))
                        except ValueError:
                            pass
                if card_files:
                    card_files.sort(key=lambda x: x[0], reverse=True)
                    latest_file = os.path.join(external_dir, card_files[0][1])
        except Exception as e:
            yield f"data: {json_escape(f'[系统更新] 检测源目录失败: {e}')}\n\n"
        if not latest_file:
            yield f"data: {json_escape(f'[系统更新] 错误：在目录 {external_dir} 中未找到匹配的原版人设卡片，更新终止。')}\n\n"
            return
        yield f"data: {json_escape(f'[系统更新] 发现最新原版人设：{os.path.basename(latest_file)}，正在读取并写入本地缓存...')}\n\n"
        try:
            with open(latest_file, "r", encoding="utf-8") as f:
                full_persona = f.read()
            services_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "services")
            local_original_path = os.path.join(services_dir, "mei_wenfeng_persona.txt")
            with open(local_original_path, "w", encoding="utf-8") as f:
                f.write(full_persona)
            yield f"data: {json_escape('[系统更新] 原版人设本地缓存更新成功！')}\n\n"
        except Exception as e:
            yield f"data: {json_escape(f'[系统更新] 更新原版人设缓存失败: {e}')}\n\n"
            return
        yield f"data: {json_escape('[系统更新] 正在通过大语言模型提炼生成精简人设...')}\n\n"
        try:
            model_info = get_active_model()
            api_key = model_info["api_key"]
            base_url = model_info["base_url"]
            model_name = model_info["name"]
            selected_model_id = model_info.get("selected_model_id")
            if selected_model_id:
                model_id_api = selected_model_id
            else:
                model_id_api = os.getenv("AIRP_MODEL_NAME", "gpt-4o-mini")
                if "qwen" in model_name.lower(): model_id_api = "qwen3.6-35b"
                elif "gemma" in model_name.lower(): model_id_api = "gemma-9b"
                elif "deepseek" in model_name.lower(): model_id_api = "deepseek-chat"
            from backend.services.http_client import create_openai_client
            client = create_openai_client(
                api_key=api_key or "no-key-required",
                base_url=base_url,
                openai_cls=OpenAI,
            )
            response = client.chat.completions.create(
                model=model_id_api,
                messages=[
                    {"role": "system", "content": SUMMARIZATION_SYSTEM_PROMPT},
                    {"role": "user", "content": "请提炼以下全量人设卡内容：\n\n" + full_persona}
                ],
                stream=False,
                temperature=0.3
            )
            simplified_persona = response.choices[0].message.content.strip()
            local_simplified_path = os.path.join(services_dir, "mei_wenfeng_persona_simplified.txt")
            with open(local_simplified_path, "w", encoding="utf-8") as f:
                f.write(simplified_persona)
            yield f"data: {json_escape('[系统更新] 精简人设本地缓存生成成功！')}\n\n"
            # 优先从环境变量读取精简人设同步输出目录，默认指向 data/persona/simplified
            base_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
            external_simplified_dir = os.getenv("PERSONA_SIMPLIFIED_OUTPUT_DIR", os.path.join(base_root, "data", "persona", "simplified"))
            if not os.path.exists(external_simplified_dir):
                try:
                    os.makedirs(external_simplified_dir, exist_ok=True)
                except Exception:
                    pass
            if os.path.exists(external_simplified_dir):
                external_simplified_path = os.path.join(external_simplified_dir, "当前精简人设.md")
                header_warning = "> ⚠️ **注意**：本文件为 AI 自动生成的精简缓存。请勿手动修改此文件。如需更新，请对 AI 发送【更新人设】指令，AI 将自动从数据源提取最新卡片并重写此文件。\n\n"
                with open(external_simplified_path, "w", encoding="utf-8") as f:
                    f.write(header_warning + simplified_persona)
                yield f"data: {json_escape('[系统更新] 精简人设已成功同步写入外部 当前精简人设.md。')}\n\n"
        except Exception as e:
            yield f"data: {json_escape(f'[系统更新] 生成精简人设失败: {e}')}\n\n"
            return
    return StreamingResponse(generator(), media_type="text/event-stream")

@router.get("/sessions")
def get_sessions():
    """获取所有历史会话及其消息（确保 openclaw_trio_chat 始终置顶并存在）"""
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        
        # 确保 openclaw_trio_chat 会话在数据库中常驻
        cursor.execute("SELECT id FROM chat_sessions WHERE id = 'openclaw_trio_chat'")
        if not cursor.fetchone():
            cursor.execute(
                "INSERT INTO chat_sessions (id, title, updated_at) VALUES ('openclaw_trio_chat', '小白有话说...', datetime('now'))"
            )
            conn.commit()

        # 获取所有会话，按最后更新时间降序排列
        cursor.execute("SELECT id, title, updated_at, course_id FROM chat_sessions ORDER BY updated_at DESC")
        raw_sessions = [dict(row) for row in cursor.fetchall()]
        
        # 将 openclaw_trio_chat 强制固定在第一位
        trio_sess = None
        other_sessions = []
        for s in raw_sessions:
            if "course_id" not in s or not s["course_id"]:
                s["course_id"] = "default"
            if s["id"] == "openclaw_trio_chat":
                s["title"] = "小白有话说..."
                trio_sess = s
            else:
                other_sessions.append(s)
        
        sessions = ([trio_sess] if trio_sess else []) + other_sessions

        from backend.services.turn_feedback import TurnFeedbackService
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
                msg_dict = {
                    "role": row["role"],
                    "content": row["content"],
                    "timestamp": row["timestamp"]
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
    except Exception as e:
        logger.error(f"Failed to fetch sessions: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/sessions/save")
def save_session(payload: SessionSavePayload):
    """保存或更新会话及其所有关联消息"""
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        
        # 1. 插入或覆盖更新会话
        existing_course_id = "default"
        cursor.execute("SELECT course_id FROM chat_sessions WHERE id = ?", (payload.id,))
        row = cursor.fetchone()
        if row and row["course_id"]:
            existing_course_id = row["course_id"]
        cid = payload.course_id or existing_course_id

        cursor.execute(
            "INSERT OR REPLACE INTO chat_sessions (id, title, updated_at, course_id) VALUES (?, ?, datetime('now'), ?)",
            (payload.id, payload.title, cid)
        )
        
        # 2. 删除原有的消息
        cursor.execute("DELETE FROM chat_messages WHERE session_id = ?", (payload.id,))
        
        # 3. 批量插入新消息
        msg_cols = {r[1] for r in cursor.execute("PRAGMA table_info(chat_messages)").fetchall()}
        if "turn_id" not in msg_cols:
            try:
                cursor.execute("ALTER TABLE chat_messages ADD COLUMN turn_id TEXT DEFAULT ''")
            except Exception:
                pass
        for msg in payload.messages:
            images_json = json.dumps(msg.images, ensure_ascii=False) if msg.images else None
            tid_val = (msg.turn_id or "").strip()
            if msg.timestamp:
                cursor.execute(
                    "INSERT INTO chat_messages (session_id, role, content, images, timestamp, turn_id) VALUES (?, ?, ?, ?, ?, ?)",
                    (payload.id, msg.role, msg.content, images_json, msg.timestamp, tid_val)
                )
            else:
                cursor.execute(
                    "INSERT INTO chat_messages (session_id, role, content, images, turn_id) VALUES (?, ?, ?, ?, ?)",
                    (payload.id, msg.role, msg.content, images_json, tid_val)
                )
            
        conn.commit()
        conn.close()
        return {"status": "success", "session_id": payload.id}
    except Exception as e:
        logger.error(f"Failed to save session: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/sessions/{session_id}/course")
def update_session_course(session_id: str, payload: dict):
    """更新会话关联的 course_id 并激活该课题"""
    course_id = payload.get("course_id", "default")
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("UPDATE chat_sessions SET course_id = ? WHERE id = ?", (course_id, session_id))
        conn.commit()
        conn.close()
        from backend.services.course_manager import set_active_course_id
        set_active_course_id(course_id)
        return {"status": "success", "session_id": session_id, "course_id": course_id}
    except Exception as e:
        logger.error(f"Failed to update session course: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.delete("/sessions/{session_id}")
def delete_session(session_id: str):
    """删除指定的聊天会话及其消息，并同步作废关联记忆与清理向量切片（openclaw_trio_chat 永久保护不予删除）"""
    if session_id == "openclaw_trio_chat":
        raise HTTPException(status_code=403, detail="【小白有话说...】为永久专属三人会话，禁止删除。")

    try:
        conn = get_db_connection()
        cursor = conn.cursor()

        # 1. 收集并作废该会话产生的所有未回滚记忆及对应 Chroma 向量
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
                from backend.services.rag_factory import get_rag_client
                rag_client = get_rag_client()
                for cid in chroma_doc_ids:
                    if rag_client.delete_memory(cid):
                        deleted_chroma_count += 1
            except Exception as rag_err:
                logger.error(f"Failed to delete Chroma memories for session {session_id}: {rag_err}")

        # 2. 删除会话和消息
        cursor.execute("DELETE FROM chat_messages WHERE session_id = ?", (session_id,))
        cursor.execute("DELETE FROM chat_sessions WHERE id = ?", (session_id,))
        conn.commit()
        conn.close()
        return {
            "status": "success",
            "session_id": session_id,
            "invalidated_memory_count": len(mem_ids),
            "deleted_chroma_count": deleted_chroma_count,
        }
    except Exception as e:
        logger.error(f"Failed to delete session {session_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))

class RollbackStepPayload(BaseModel):
    expected_user_msg: Optional[str] = None
    expected_assistant_msg: Optional[str] = None
    turn_id: Optional[str] = None

@router.post("/sessions/{session_id}/rollback_step")
def rollback_session_step(session_id: str, payload: Optional[RollbackStepPayload] = None):
    """
    单步回滚指定会话的最末一轮对话 (LIFO)。
    1. 时序自检：核对数据库中该会话最末轮消息与前端期望内容，若漂移则返回 409 Conflict，防止误删；
    2. 对话表回滚：删除最末一轮消息（用户消息与助手回复）；
    3. 联动单轮副作用回执 (turn_side_effects, Bug #67)：若本轮存在回执，则幂等单向撤回记忆、Chroma 切片、
       References/ 文档（Git 回滚与课程知识向量重刷）、glossary、LDRs、作业单及最新轮好感/进度快照；
    4. 旧轮次兜底：若无回执记录，退化为软标记 memory_logs='rolled_back' 并硬删对应 Chroma 记忆切片。
    """
    try:
        conn = get_db_connection()
        cursor = conn.cursor()

        cursor.execute(
            "SELECT id, role, content, turn_id FROM chat_messages WHERE session_id = ? ORDER BY id DESC LIMIT 20",
            (session_id,)
        )
        recent_rows = cursor.fetchall()
        if not recent_rows:
            conn.close()
            raise HTTPException(status_code=400, detail="会话中已无可回滚的消息")

        # 逆序解析最末一轮（穿透跳过 system_info 等辅助消息）
        idx = 0
        while idx < len(recent_rows) and recent_rows[idx]["role"] in ("system_info", "system_action", "system_hint"):
            idx += 1

        if idx >= len(recent_rows):
            # 仅剩系统辅助消息，直接清理
            ids_to_delete = [r["id"] for r in recent_rows]
            actual_assistant = None
            actual_user = None
        elif recent_rows[idx]["role"] == "assistant":
            actual_assistant = recent_rows[idx]
            ids_to_delete = [r["id"] for r in recent_rows[:idx + 1]]

            # 寻找该助手回复对应的用户消息（穿透中间的 system_info，如搜索检索提示）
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
            # 最末一条是用户消息
            actual_assistant = None
            actual_user = recent_rows[idx]
            ids_to_delete = [r["id"] for r in recent_rows[:idx + 1]]

        # 校验时序漂移断言
        if payload and payload.expected_assistant_msg is not None:
            if not actual_assistant or payload.expected_assistant_msg.strip() != actual_assistant["content"].strip():
                conn.close()
                raise HTTPException(
                    status_code=409,
                    detail="时序已漂移：期望助手回复与数据库最末条记录不符，中止回滚以防损坏历史记录。"
                )
        if payload and payload.expected_user_msg is not None:
            if not actual_user or payload.expected_user_msg.strip() != actual_user["content"].strip():
                conn.close()
                raise HTTPException(
                    status_code=409,
                    detail="时序已漂移：期望用户提问与数据库最末条记录不符，中止回滚以防损坏历史记录。"
                )

        # 解析本轮关联的 turn_id（优先 chat_messages.turn_id，其次前端透传，最后按匹配到的 memory_log_id 反查）
        resolved_turn_id = ""
        if actual_assistant and "turn_id" in actual_assistant.keys() and actual_assistant["turn_id"]:
            resolved_turn_id = str(actual_assistant["turn_id"]).strip()
        elif payload and payload.turn_id:
            resolved_turn_id = str(payload.turn_id).strip()

        # 兜底定位本轮 memory_logs（用于无 turn_id 的旧历史消息或反查 turn_side_effects）
        matched_mem_row = None
        if actual_user:
            user_snippet = actual_user["content"][:40]
            cursor.execute(
                "SELECT id, chroma_doc_id, content FROM memory_logs WHERE session_id = ? AND COALESCE(status, 'active') IN ('active', 'compressed') AND content LIKE ? ORDER BY id DESC LIMIT 1",
                (session_id, f"%用户：{user_snippet}%")
            )
            matched_mem_row = cursor.fetchone()
            if not matched_mem_row:
                cursor.execute(
                    "SELECT id, chroma_doc_id, content FROM memory_logs WHERE session_id = ? AND COALESCE(status, 'active') IN ('active', 'compressed') ORDER BY id DESC LIMIT 1",
                    (session_id,)
                )
                candidate_row = cursor.fetchone()
                if candidate_row and (user_snippet in candidate_row["content"] or (actual_assistant and actual_assistant["content"][:30] in candidate_row["content"])):
                    matched_mem_row = candidate_row

        # 删除 chat_messages 中的最末轮条目并先提交关闭连接，避免跨连接写锁冲突
        placeholders = ",".join("?" for _ in ids_to_delete)
        cursor.execute(f"DELETE FROM chat_messages WHERE id IN ({placeholders})", ids_to_delete)
        conn.commit()
        cursor.execute("SELECT COUNT(*) FROM chat_messages WHERE session_id = ?", (session_id,))
        remaining_count = cursor.fetchone()[0]
        conn.close()

        from backend.services.turn_feedback import TurnFeedbackService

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
            conn2 = get_db_connection()
            try:
                conn2.execute("UPDATE memory_logs SET status = 'rolled_back' WHERE id = ?", (invalidated_mem_id,))
                conn2.commit()
            finally:
                conn2.close()

            chroma_doc_id = matched_mem_row["chroma_doc_id"]
            if chroma_doc_id:
                try:
                    from backend.services.rag_factory import get_rag_client
                    rag_client = get_rag_client()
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
            "remaining_messages": remaining_count
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Rollback step failed for session {session_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/turns/{turn_id}/feedback")
def submit_turn_feedback(turn_id: str, payload: Dict[str, Any] = Body(...)):
    """单轮消息级 👍 收藏或 👎 可逆撤回/恢复接口 (PLAN-05 / ISSUE-75)。"""
    from backend.services.turn_feedback import TurnFeedbackService

    action = str(payload.get("action") or "").strip().lower()
    if action == "like":
        receipt = TurnFeedbackService.toggle_turn_like(turn_id)
    elif action == "toggle_rollback":
        receipt = TurnFeedbackService.toggle_turn_rollback(turn_id)
    else:
        raise HTTPException(status_code=400, detail="Invalid action; expected 'like' or 'toggle_rollback'")

    if not receipt:
        raise HTTPException(status_code=404, detail="Turn receipt not found")
    return {"status": "success", "receipt": receipt}


@router.post("/memory/{memory_id}/feedback")
def submit_memory_feedback(memory_id: int, payload: Dict[str, Any] = Body(...)):
    """召回记忆气泡内对单条历史记忆执行 👍 收藏或 👎 可逆撤回 (PLAN-05 / ISSUE-75)。"""
    from backend.services.turn_feedback import TurnFeedbackService

    action = str(payload.get("action") or "").strip().lower()
    if action not in ("like", "toggle_rollback"):
        raise HTTPException(status_code=400, detail="Invalid action; expected 'like' or 'toggle_rollback'")

    updated = TurnFeedbackService.toggle_memory_feedback(memory_id=memory_id, action=action)
    if not updated:
        raise HTTPException(status_code=404, detail="Memory record not found")
    return {"status": "success", "memory": updated}


@router.post("/memory/feedback_by_doc")
def submit_memory_feedback_by_doc(payload: Dict[str, Any] = Body(...)):
    """按 chroma_doc_id 兜底定位历史记忆并执行 👍 收藏或 👎 可逆撤回。"""
    from backend.services.turn_feedback import TurnFeedbackService

    doc_id = str(payload.get("chroma_doc_id") or "").strip()
    action = str(payload.get("action") or "").strip().lower()
    if not doc_id or action not in ("like", "toggle_rollback"):
        raise HTTPException(status_code=400, detail="Missing chroma_doc_id or invalid action")

    updated = TurnFeedbackService.toggle_memory_feedback(chroma_doc_id=doc_id, action=action)
    if not updated:
        raise HTTPException(status_code=404, detail="Memory record not found")
    return {"status": "success", "memory": updated}


