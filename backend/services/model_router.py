import os
import json
import logging
import re
import xml.etree.ElementTree as ET
from typing import Generator, List, Dict, Any, Protocol, Optional
from openai import OpenAI
from backend.database import get_db_connection
from backend.services.agent_executor import LLMClientProtocol, AgentExecutor, OpenAILLMClient


logger = logging.getLogger(__name__)

def get_active_model() -> Dict:
    """从数据库获取当前激活的模型配置"""
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute(
        "SELECT id, name, protocol, base_url, api_key, selected_model_id, max_context_tokens, "
        "COALESCE(supports_vision, 1) AS supports_vision, "
        "COALESCE(supports_video, 0) AS supports_video, "
        "COALESCE(reasoning_effort, 'auto') AS reasoning_effort FROM model_config WHERE is_active = 1 LIMIT 1"
    )
    row = cursor.fetchone()
    conn.close()

    if row:
        item = dict(row)
        from backend.services.attachment_service import is_video_capable_model_name
        if not item.get("supports_video") and is_video_capable_model_name(item.get("name", ""), item.get("selected_model_id") or ""):
            item["supports_video"] = 1
        return item

    # 如果没有激活的，则默认使用 DeepSeek (在线)
    return {
        "id": 1,
        "name": "DeepSeek (在线)",
        "protocol": "openai",
        "base_url": "https://api.deepseek.com/v1",
        "api_key": os.getenv("DEEPSEEK_API_KEY", ""),
        "selected_model_id": "deepseek-chat",
        "reasoning_effort": "auto",
    }

def update_model_key_if_empty(model_id: int, new_key: str):
    """如果数据库中对应的 API key 为空，用新 key 更新"""
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("UPDATE model_config SET api_key = ? WHERE id = ? AND (api_key = '' OR api_key IS NULL)", (new_key, model_id))
    conn.commit()
    conn.close()

def stream_chat(
    messages: List[Dict[str, str]],
    system_prompt: str,
    max_tokens: int = 8192,
    stream_controller: Optional[Any] = None,
    permission_mode: str = "review",
) -> Generator[str, None, None]:
    """
    流式对话接口路由器。
    通过标准 OpenAI 兼容协议直连云端或本地推理端点（经 http_client.py 自动绕过本地代理）。
    """
    model_info = get_active_model()
    base_url = model_info["base_url"]
    api_key = model_info["api_key"] or "no-key-required"
    model_name = model_info["name"]
    selected_model_id = model_info.get("selected_model_id")

    # 优先采用用户在配置界面选择的子模型 ID
    if selected_model_id:
        model_id_api = selected_model_id
    else:
        # 降级：给个安全的默认值
        model_id_api = "deepseek-chat" if "deepseek" in model_name.lower() else "gpt-4o-mini"

    # Avoid IPv6 connection issues on Windows with httpx by mapping localhost to 127.0.0.1
    safe_base_url = base_url.replace("://localhost:", "://127.0.0.1:")

    from backend.services.context_manager import assemble_messages, should_preserve_thinking_history
    formatted_messages = assemble_messages(
        messages,
        system_prompt,
        preserve_thinking=should_preserve_thinking_history(safe_base_url),
    )

    logger.info(f"Routing chat directly via OpenAI-compatible client for: {model_name} (URL: {base_url}, ID: {model_id_api})")

    try:

        reasoning_effort = (model_info.get("reasoning_effort") or "auto").strip().lower()
        llm_client = OpenAILLMClient(
            api_key=api_key,
            base_url=safe_base_url,
            model_id=model_id_api,
            reasoning_effort=reasoning_effort,
        )
        executor = AgentExecutor(llm_client=llm_client, permission_mode=permission_mode)

        yield from executor.run(formatted_messages, max_tokens=max_tokens, stream_controller=stream_controller)

    except Exception as e:
        logger.error(f"Error during stream chat for {model_name}: {e}", exc_info=True)
        yield {"type": "text", "text": f"[后端错误] 无法连接到大模型 {model_name} API。错误详情: {str(e)}"}
