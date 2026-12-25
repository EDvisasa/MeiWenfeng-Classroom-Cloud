import json
import logging
import os
import re
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Body, HTTPException
from fastapi.responses import StreamingResponse
from openai import OpenAI
from pydantic import BaseModel

from backend.database import get_db_connection
from backend.services.action_registry import action_registry
from backend.services.memory_decay import check_decay_needed
from backend.services.model_router import get_active_model
from backend.services.prompts import SUMMARIZATION_SYSTEM_PROMPT
from backend.services.response_pipeline import json_escape
from backend.services.session_store import SessionStore, SessionStoreError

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


class RollbackStepPayload(BaseModel):
    expected_user_msg: Optional[str] = None
    expected_assistant_msg: Optional[str] = None
    turn_id: Optional[str] = None


class RecompactPreviewPayload(BaseModel):
    instruction: Optional[str] = ""


class MemorySummaryUpdatePayload(BaseModel):
    summary: str


def _store() -> SessionStore:
    """Thin HTTP adapter seam: honors monkeypatches on routers.memory.get_db_connection."""
    return SessionStore(db_conn_factory=get_db_connection)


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
        return _store().get_memory_status(session_id=session_id)
    except SessionStoreError as e:
        raise HTTPException(status_code=e.status_code, detail=e.detail)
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


@router.post("/memory/{log_id}/recompact/preview")
def preview_recompact_diary(log_id: int, payload: RecompactPreviewPayload = None):
    """ISSUE-100: 预览单条浓缩日记重新压缩结果（不写库、不改向量）"""
    try:
        from backend.services.memory_decay import preview_recompact_memory
        instruction = (payload.instruction if payload else "") or ""
        return preview_recompact_memory(log_id=log_id, instruction=instruction)
    except LookupError as le:
        raise HTTPException(status_code=404, detail=str(le))
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        logger.error(f"Recompact preview failed for log {log_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/memory/{log_id}")
def update_diary_summary(log_id: int, payload: MemorySummaryUpdatePayload):
    """ISSUE-100: 采纳重压缩候选或保存手动编辑的浓缩日记正文，并同步覆写 Chroma 向量库"""
    try:
        from backend.services.memory_decay import apply_memory_summary_update
        return apply_memory_summary_update(log_id=log_id, new_summary=payload.summary)
    except LookupError as le:
        raise HTTPException(status_code=404, detail=str(le))
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        logger.error(f"Update memory summary failed for log {log_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/command/update_persona_stream")
def update_persona_stream():
    """同步提炼人设的 SSE 流接口"""
    def generator():
        yield f"data: {json_escape('[系统更新] 正在检测本地角色卡源目录...')}\n\n"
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
                if "qwen" in model_name.lower():
                    model_id_api = "qwen3.6-35b"
                elif "gemma" in model_name.lower():
                    model_id_api = "gemma-9b"
                elif "deepseek" in model_name.lower():
                    model_id_api = "deepseek-chat"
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
                    {"role": "user", "content": "请提炼以下全量人设卡内容：\n\n" + full_persona},
                ],
                stream=False,
                temperature=0.3,
            )
            simplified_persona = response.choices[0].message.content.strip()
            local_simplified_path = os.path.join(services_dir, "mei_wenfeng_persona_simplified.txt")
            with open(local_simplified_path, "w", encoding="utf-8") as f:
                f.write(simplified_persona)
            yield f"data: {json_escape('[系统更新] 精简人设本地缓存生成成功！')}\n\n"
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
        return _store().list_sessions()
    except SessionStoreError as e:
        raise HTTPException(status_code=e.status_code, detail=e.detail)
    except Exception as e:
        logger.error(f"Failed to fetch sessions: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/sessions/save")
def save_session(payload: SessionSavePayload):
    """保存或更新会话及其所有关联消息"""
    try:
        serialized_messages = [
            {
                "role": msg.role,
                "content": msg.content,
                "timestamp": msg.timestamp,
                "images": msg.images,
                "turn_id": msg.turn_id,
            }
            for msg in payload.messages
        ]
        return _store().save_session(
            session_id=payload.id,
            title=payload.title,
            messages=serialized_messages,
            course_id=payload.course_id,
        )
    except SessionStoreError as e:
        raise HTTPException(status_code=e.status_code, detail=e.detail)
    except Exception as e:
        logger.error(f"Failed to save session: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/sessions/{session_id}/course")
def update_session_course(session_id: str, payload: dict):
    """更新会话关联的 course_id 并激活该课题"""
    course_id = payload.get("course_id", "default")
    try:
        return _store().update_session_course(session_id=session_id, course_id=course_id)
    except SessionStoreError as e:
        raise HTTPException(status_code=e.status_code, detail=e.detail)
    except Exception as e:
        logger.error(f"Failed to update session course: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.patch("/sessions/{session_id}/title")
def rename_session_title(session_id: str, payload: dict):
    """重命名指定历史会话标题（不改动 updated_at 排序）"""
    title = payload.get("title", "")
    try:
        return _store().rename_session(session_id=session_id, title=title)
    except SessionStoreError as e:
        raise HTTPException(status_code=e.status_code, detail=e.detail)
    except Exception as e:
        logger.error(f"Failed to rename session {session_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/sessions/{session_id}/auto_title")
def auto_title_session(session_id: str, payload: dict):
    """根据首轮对话自动生成并持久化简洁会话标题"""
    user_message = payload.get("user_message", "")
    assistant_reply = payload.get("assistant_reply", "")
    try:
        return _store().auto_title_session(
            session_id=session_id,
            user_message=user_message,
            assistant_reply=assistant_reply,
        )
    except SessionStoreError as e:
        raise HTTPException(status_code=e.status_code, detail=e.detail)
    except Exception as e:
        logger.error(f"Failed to auto-title session {session_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/sessions/{session_id}")
def delete_session(session_id: str):
    """删除指定的聊天会话及其消息，并同步作废关联记忆与清理向量切片"""
    try:
        return _store().delete_session(session_id)
    except SessionStoreError as e:
        raise HTTPException(status_code=e.status_code, detail=e.detail)
    except Exception as e:
        logger.error(f"Failed to delete session {session_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/sessions/{session_id}/rollback_step")
def rollback_session_step(session_id: str, payload: Optional[RollbackStepPayload] = None):
    """单步回滚指定会话的最末一轮对话 (LIFO) 并联动撤回单轮副作用。"""
    try:
        return _store().rollback_last_turn(
            session_id=session_id,
            expected_user_msg=payload.expected_user_msg if payload else None,
            expected_assistant_msg=payload.expected_assistant_msg if payload else None,
            turn_id=payload.turn_id if payload else None,
        )
    except SessionStoreError as e:
        raise HTTPException(status_code=e.status_code, detail=e.detail)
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
