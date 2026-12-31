import logging
import json
from fastapi import APIRouter, HTTPException, UploadFile, File
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from typing import List, Dict, Any, Optional

from backend.database import get_db_connection
from backend.services.character_state import CharacterStateManager, CharacterStateError
from backend.services.model_router import stream_chat, get_active_model
from backend.services.attachment_service import (
    save_uploaded_attachment,
    build_multimodal_message_content,
    order_multimodal_media_first,
    is_video_capable_model_name,
)
from backend.services.memory_decay import check_decay_needed, process_memory_decay
from backend.services.prompts import get_system_prompt
from backend.services.rag_factory import get_rag_client
from backend.services.slash_handler import handle_slash_command
from backend.services.response_pipeline import ResponsePipeline, json_escape
from backend.services.action_registry import action_registry
from backend.services.stream_registry import stream_registry
import tiktoken

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/chat", tags=["chat"])

class Message(BaseModel):
    role: str
    content: Optional[Any] = ""
    timestamp: Optional[str] = None
    images: Optional[List[str]] = None
    attachments: Optional[List[Dict[str, Any]]] = None

class ChatRequest(BaseModel):
    session_id: Optional[str] = None
    messages: List[Message]
    persona_type: Optional[str] = "simplified"
    atmosphere_mode: Optional[str] = "daily"
    current_file_path: Optional[str] = ""
    cursor_line: Optional[int] = 0
    selection_start_line: Optional[int] = 0
    selection_end_line: Optional[int] = 0
    selected_text: Optional[str] = ""
    custom_max_tokens: Optional[int] = 8192
    auto_summarize: Optional[bool] = True
    dry_run: Optional[bool] = False
    permission_mode: Optional[str] = "review"

def _build_full_system_prompt(payload: ChatRequest, original_last_user_msg: str):
    from backend.services.context_manager import build_base_system_prompt
    return build_base_system_prompt(
        last_user_msg=original_last_user_msg,
        current_file_path=payload.current_file_path,
        cursor_line=payload.cursor_line or 0,
        selection_start_line=payload.selection_start_line or 0,
        selection_end_line=payload.selection_end_line or 0,
        selected_text=payload.selected_text or "",
        persona_type=payload.persona_type or "default",
        atmosphere_mode=payload.atmosphere_mode or "daily",
        session_id=payload.session_id,
    )

@router.post("/system_context")
def get_system_context(payload: ChatRequest):
    """前端调用以获取当前状态下隐藏上下文（系统设定、RAG、好感度等）所占用的准确 Token 数"""
    raw_last = next((m.content for m in reversed(payload.messages) if m.role == "user"), "")
    if isinstance(raw_last, list):
        last_user_msg = " ".join(item.get("text", "") for item in raw_last if isinstance(item, dict) and item.get("type") == "text")
    elif isinstance(raw_last, str):
        last_user_msg = raw_last
    else:
        last_user_msg = str(raw_last or "")

    system_prompt, _, _ = _build_full_system_prompt(payload, last_user_msg)
    from backend.services.context_manager import assemble_messages
    
    formatted_messages = [{"role": m.role, "content": m.content, "timestamp": m.timestamp, "images": m.images} for m in payload.messages]
    assembled = assemble_messages(formatted_messages, system_prompt)
    preview_parts = []
    for m in assembled:
        body = m['content'] if isinstance(m['content'], str) else json.dumps(m['content'], ensure_ascii=False)
        rc = m.get("reasoning_content")
        if rc:
            preview_parts.append(f"[{m['role'].upper()}]\n<reasoning_content>\n{rc}\n</reasoning_content>\n{body}")
        else:
            preview_parts.append(f"[{m['role'].upper()}]\n{body}")
    full_preview_prompt = "\n\n--- [Message Boundary] ---\n\n".join(preview_parts)
    
    try:
        encoding = tiktoken.get_encoding("cl100k_base")
        tokens = len(encoding.encode(full_preview_prompt))
    except Exception as e:
        logger.error(f"tiktoken fallback: {e}")
        tokens = len(full_preview_prompt) // 4
        
    return {"status": "success", "baseSystemTokens": tokens, "system_prompt": full_preview_prompt}

@router.post("/attachments/upload")
async def upload_chat_attachment(file: UploadFile = File(...)):
    """统一附件上传与解析端点（支持图片、视频、PDF、Word、Excel、文本/代码）"""
    try:
        raw_bytes = await file.read()
        info = save_uploaded_attachment(
            filename=file.filename or "attachment",
            raw_bytes=raw_bytes,
            content_type=file.content_type or "",
        )
        return {"status": "success", "attachment": info}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        logger.error(f"Attachment upload failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"附件处理失败: {str(e)}")


def _order_multimodal_images_first(items: List[Any]) -> List[Any]:
    """确保多模态 content 数组中所有 image_url / video_url 块排在最前面，text 等文本块排在最后面"""
    return order_multimodal_media_first(items)


def _attach_file_into_last_user_msg(
    file_path: str,
    token: str,
    keep_token_on_image: bool,
    last_user_msg: str,
    cleaned_messages: List[Dict[str, Any]],
) -> str:
    """将 @file（图片或文本文件）注入到最后一条 user 消息，确保图片始终位于文本之前"""
    import base64
    import os

    ext = file_path.lower().split('.')[-1]
    basename = os.path.basename(file_path)

    if ext in ['png', 'jpg', 'jpeg', 'webp', 'gif']:
        with open(file_path, "rb") as f:
            img_data = base64.b64encode(f.read()).decode('utf-8')
        mime_type = "image/jpeg" if ext in ['jpg', 'jpeg'] else f"image/{ext}"
        replacement_tag = f'<image_attached filename="{basename}"/>'
        text_rep = f"{token} {replacement_tag}" if keep_token_on_image else replacement_tag
        img_item = {"type": "image_url", "image_url": {"url": f"data:{mime_type};base64,{img_data}"}}

        last_user_msg = last_user_msg.replace(token, text_rep)
        for msg in reversed(cleaned_messages):
            if msg["role"] == "user":
                if isinstance(msg["content"], str):
                    msg["content"] = [
                        img_item,
                        {"type": "text", "text": msg["content"].replace(token, text_rep)},
                    ]
                else:
                    for item in msg["content"]:
                        if isinstance(item, dict) and item.get("type") == "text":
                            item["text"] = item["text"].replace(token, text_rep)
                    msg["content"] = _order_multimodal_images_first([img_item] + list(msg["content"]))
                break
        return last_user_msg

    # 文本文件处理
    with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
        file_content = f.read(20000)
        if f.read(1):
            file_content += "\n\n...[文件内容过大，已自动截断。如果您需要分析全部文本，请主动调用 `grep_search` 或 `read_file` 工具继续探索。]"

    file_info = f'\n\n<file_content filename="{basename}">\n{file_content}\n</file_content>\n'
    text_rep = f"{token} {file_info}"
    last_user_msg = last_user_msg.replace(token, text_rep)
    for msg in reversed(cleaned_messages):
        if msg["role"] == "user":
            if isinstance(msg["content"], str):
                msg["content"] = msg["content"].replace(token, text_rep)
            else:
                for item in msg["content"]:
                    if isinstance(item, dict) and item.get("type") == "text":
                        item["text"] = item["text"].replace(token, text_rep)
            break
    return last_user_msg


@router.post("/send")
def send_message(payload: ChatRequest):
    """发送对话消息，返回流式 EventSource"""
    # 提取最后一条用户消息
    raw_last = next((m.content for m in reversed(payload.messages) if m.role == "user"), "")
    if isinstance(raw_last, list):
        last_user_msg = " ".join(item.get("text", "") for item in raw_last if isinstance(item, dict) and item.get("type") == "text")
    elif isinstance(raw_last, str):
        last_user_msg = raw_last
    else:
        last_user_msg = str(raw_last or "")
    original_last_user_msg = last_user_msg

    # 1. 转换消息格式并注入用户上传的图片 / 视频 / 文档附件 (统一多模态管线)
    active_model_info = get_active_model() or {}
    supports_video = bool(
        active_model_info.get("supports_video")
        or is_video_capable_model_name(
            active_model_info.get("name", ""),
            active_model_info.get("selected_model_id") or "",
        )
    )
    formatted_messages = [
        {
            "role": msg.role,
            "role_original": msg.role,
            "content": msg.content,
            "timestamp": msg.timestamp,
            "images": msg.images,
            "attachments": msg.attachments,
        }
        for msg in payload.messages
    ]
    last_user_idx = -1
    for idx in range(len(formatted_messages) - 1, -1, -1):
        if formatted_messages[idx]["role"] == "user":
            last_user_idx = idx
            break

    cleaned_messages = []
    for idx, m in enumerate(formatted_messages):
        try:
            item_content = build_multimodal_message_content(
                m["content"],
                images=m.get("images"),
                attachments=m.get("attachments"),
                is_latest_user_turn=(idx == last_user_idx),
                supports_video=supports_video,
            )
        except ValueError as ve:
            raise HTTPException(status_code=400, detail=str(ve))

        cleaned_messages.append({"role": m["role"], "content": item_content, "timestamp": m.get("timestamp")})

    # 2. 检查是否处于 mission_draft 阻塞状态 (Hard Block)
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM mission_draft WHERE is_active = 1 LIMIT 1")
        draft = cursor.fetchone()
        conn.close()
    except Exception as e:
        logger.error(f"Failed to check mission_draft: {e}")
        draft = None

    clean_msg = last_user_msg.strip()
    clean_msg_lower = clean_msg.lower()

    if draft and clean_msg_lower == "/cancel_mission":
        return handle_slash_command(clean_msg, payload, last_user_msg, cleaned_messages)

    if draft and not clean_msg_lower.startswith("/cancel_mission"):
        from backend.services.slash_handler import handle_mission_interrogation
        return handle_mission_interrogation(
            last_user_msg,
            cleaned_messages,
            payload.persona_type,
            dict(draft),
            session_id=payload.session_id,
            atmosphere_mode=payload.atmosphere_mode or "daily",
        )

    # 3. 拦截斜杠指令或特殊的测验提交
    if clean_msg.startswith('/') or clean_msg in ("/update_persona", "update_persona", "更新人设", "/更新人设"):
        return handle_slash_command(clean_msg, payload, last_user_msg, cleaned_messages)
        
    if "<submit_quiz_result" in clean_msg:
        # 拦截测验提交，将其映射为一个隐式的 slash command，以确保系统提示词注入
        return handle_slash_command("/lesson_continue", payload, last_user_msg, cleaned_messages)

    import os
    import re

    # 处理 @current_file
    if "@current_file" in last_user_msg and payload.current_file_path:
        try:
            if os.path.exists(payload.current_file_path) and os.path.isfile(payload.current_file_path):
                last_user_msg = _attach_file_into_last_user_msg(
                    file_path=payload.current_file_path,
                    token="@current_file",
                    keep_token_on_image=True,
                    last_user_msg=last_user_msg,
                    cleaned_messages=cleaned_messages,
                )
        except Exception as e:
            logger.error(f"Failed to read current file: {e}")

    # 处理任意绝对路径，例如 @D:\...\file.txt 或 @/Users/.../file.txt
    path_matches = list(re.finditer(r'@([^\s<>"]+)', last_user_msg))
    for match in path_matches:
        full_match = match.group(0)
        file_path = match.group(1)

        resolved_path = None
        if os.path.exists(file_path) and os.path.isfile(file_path):
            resolved_path = file_path
        elif payload.current_file_path and not os.path.isabs(file_path):
            # Try to resolve relative path by searching upwards from current_file_path
            curr_dir = os.path.dirname(payload.current_file_path)
            while curr_dir and curr_dir != os.path.dirname(curr_dir):
                candidate = os.path.join(curr_dir, file_path)
                if os.path.exists(candidate) and os.path.isfile(candidate):
                    resolved_path = candidate
                    break
                curr_dir = os.path.dirname(curr_dir)

        if resolved_path:
            try:
                last_user_msg = _attach_file_into_last_user_msg(
                    file_path=resolved_path,
                    token=full_match,
                    keep_token_on_image=False,
                    last_user_msg=last_user_msg,
                    cleaned_messages=cleaned_messages,
                )
            except Exception as e:
                logger.error(f"Failed to read mentioned file {resolved_path}: {e}")

    system_prompt, kb_count, mem_count = _build_full_system_prompt(payload, original_last_user_msg)

    # 4. 前置上下文防爆检测与 Auto-Compact 触发
    from backend.services.compact_service import check_and_auto_compact
    
    # 动态获取当前激活模型的 max_context_tokens (上下文窗口上限)
    active_model = get_active_model()
    context_window_limit = active_model.get("max_context_tokens") or 8192
    
    auto_compacted, final_messages_for_llm, auto_compact_hint = check_and_auto_compact(
        messages=cleaned_messages,
        session_id=payload.session_id,
        custom_max_tokens=context_window_limit,
        threshold_ratio=0.8,
        keep_recent_turns=10
    )

    session_id = payload.session_id or "default"
    controller = stream_registry.acquire(session_id)

    pipeline = ResponsePipeline(
        registry=action_registry,
        session_id=payload.session_id,
        auto_summarize=payload.auto_summarize,
        dry_run=bool(getattr(payload, "dry_run", False))
    )
    pipeline.original_user_msg = original_last_user_msg

    def event_generator():
        try:
            # 推送 Auto-Compact 防爆提示 (如果触发)
            if auto_compact_hint:
                yield f"data: {json.dumps(auto_compact_hint, ensure_ascii=False)}\n\n"

            if kb_count > 0 or mem_count > 0:
                parts = []
                if kb_count > 0: parts.append(f"{kb_count} 个讲义片段")
                if mem_count > 0: parts.append(f"{mem_count} 个长期记忆")
                hint_text = f"成功检索并加载：{' 和 '.join(parts)}"
                recalled_items = getattr(system_prompt, "recalled_items", []) or []
                yield f"data: {json.dumps({'type': 'system_hint', 'hint_kind': 'memory_recall', 'text': hint_text, 'recalled_items': recalled_items}, ensure_ascii=False)}\n\n"

            content_stream = stream_chat(
                final_messages_for_llm,
                system_prompt,
                max_tokens=payload.custom_max_tokens,
                stream_controller=controller,
                permission_mode=payload.permission_mode or "review",
            )
            yield from pipeline.process_stream(content_stream)
        except GeneratorExit:
            logger.info(f"Client disconnected for session {session_id}, aborting active stream.")
            controller.abort()
            raise
        except Exception as e:
            import traceback
            with open("debug_error.log", "a", encoding="utf-8") as f:
                f.write(f"CRASH CAUGHT: {type(e).__name__}: {str(e)}\n")
                traceback.print_exc(file=f)
            yield f"data: {json_escape('[后端报错] 聊天流异常: ' + str(e))}\n\n"
        finally:
            stream_registry.release(session_id, controller)

    return StreamingResponse(event_generator(), media_type="text/event-stream")

class StopRequest(BaseModel):
    session_id: str

@router.post("/stop")
def stop_chat_generation(payload: StopRequest):
    """显式中断指定 session 的活动模型推理流"""
    stopped = stream_registry.abort(payload.session_id)
    return {
        "status": "stopped" if stopped else "idle",
        "session_id": payload.session_id
    }

class ToolApprovalRequest(BaseModel):
    approval_id: str
    action: str  # "approve" or "reject"

@router.post("/approve_tool")
async def approve_tool(request: ToolApprovalRequest):
    from backend.services.agent_tools import PENDING_APPROVALS
    if request.approval_id not in PENDING_APPROVALS:
        return {"status": "error", "message": "Approval ID not found or already processed."}
    
    if request.action not in ["approve", "reject"]:
        return {"status": "error", "message": "Invalid action."}
        
    PENDING_APPROVALS[request.approval_id] = request.action
    return {"status": "success", "message": f"Tool execution {request.action}d."}


@router.get("/greeting")
def get_greeting(
    affection: Optional[int] = None,
    force_reunion: Optional[str] = None
):
    """
    获取基于物理时段、好感阶段、久别重逢状态与 61KB 原版生活行为的笛卡尔积开场白 (ADR-010)。
    支持前端新建会话时秒级调用，完全告别单一写死纯文本。
    """
    from backend.services.greeting_service import GreetingService
    return GreetingService.generate_greeting(affection=affection, force_reunion=force_reunion)

