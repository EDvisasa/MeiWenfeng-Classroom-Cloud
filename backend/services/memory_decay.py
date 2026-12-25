import json
import logging
import re
import sqlite3
from typing import List, Dict, Any, Optional, Tuple
from backend.database import get_db_connection
from backend.services.memory_search_engine import strip_tool_xml_tags
from backend.services.model_router import get_active_model
from backend.services.rag_factory import get_rag_client
from openai import OpenAI
import os

import threading

logger = logging.getLogger(__name__)

# ISSUE-98: 工具调用英文名 -> 简洁中文纪要映射（用于过滤日记本中的英文工具长串）
_TOOL_CN_LABELS = {
    "read_file": "查阅工作区文档",
    "replace_file_content": "修改沙盒代码",
    "write_file": "写入沙盒文件",
    "list_dir": "查看目录结构",
    "grep_search": "检索代码内容",
    "execute_bash": "执行终端命令",
    "web_search": "联网检索资料",
    "read_url_content": "阅读网页内容",
    "get_memory_calendar": "查阅记忆日程",
    "get_memory_timeline": "回溯记忆时间线",
    "search_memory": "检索历史记忆",
    "expand_memory": "展开历史记忆详情",
    "call_openclaw_agent": "联络教务助手",
}

_CALL_TOOL_BLOCK_RE = re.compile(
    r'<call_tool\b[^>]*\bname=["\']([^"\']+)["\'][^>]*>[\s\S]*?</call_tool>',
    re.IGNORECASE,
)
_TOOL_OUTPUT_BLOCK_RE = re.compile(
    r'<(?:tool_output|tool_result|tool_batch)\b[^>]*>[\s\S]*?</(?:tool_output|tool_result|tool_batch)>',
    re.IGNORECASE,
)
_INLINE_TOOL_NAME_RE = re.compile(
    r'\b(' + '|'.join(re.escape(k) for k in _TOOL_CN_LABELS.keys()) + r')\b'
)


def sanitize_diary_source_text(text: str) -> str:
    """过滤聊天记录中的英文工具调用标签与长串，保留简洁中文行为梗概供日记浓缩使用。"""
    if not text:
        return ""
    cleaned = _CALL_TOOL_BLOCK_RE.sub(
        lambda m: f"（{_TOOL_CN_LABELS.get(m.group(1).strip(), '调用辅助工具')}）",
        text,
    )
    cleaned = _TOOL_OUTPUT_BLOCK_RE.sub("", cleaned)
    cleaned = strip_tool_xml_tags(cleaned)
    cleaned = _INLINE_TOOL_NAME_RE.sub(
        lambda m: _TOOL_CN_LABELS.get(m.group(1), m.group(1)),
        cleaned,
    )
    cleaned = re.sub(r'\n{3,}', '\n\n', cleaned)
    return cleaned.strip()

# Global lock to prevent concurrent decay processes
_decay_lock = threading.Lock()

# Level 0 即时归档触发阈值 (对话轮数)
LEVEL0_COMPACTION_THRESHOLD = 10

# 定义延时降级配置
DECAY_CONFIGS = [
    {"level": 1, "threshold": "-2 days", "next_level": 2, "prompt": "请将以下几天的纪要高度浓缩。客观记录这期间的核心突破与转折点。\n请严格遵循第三方客观视角，不得加入情绪化语言、主观推测或过度升华。\n务必严格按照以下4个字段格式输出：\n【时间跨度】：{time_span}\n【面向对象】：（列出参与这段时间事件的所有人物/实体）\n【详细纪要】：（客观记录这几天的核心事件经过与转折点，不超过200字）\n【学情洞察】：（提炼这段时间总体的认知成长方向和下一步学习目标。若无则填“无”）"},
    {"level": 2, "threshold": "-7 days", "next_level": 3, "prompt": "请将以下近期的阶段总结提炼为长期记忆。客观记录最核心的事件节点。\n请严格遵循第三方客观视角，不得加入情绪化语言、主观推测或过度升华。\n务必严格按照以下4个字段格式输出：\n【时间跨度】：{time_span}\n【面向对象】：（列出参与这段时间事件的所有人物/实体）\n【详细纪要】：（客观记录这期间最重大的事件和根本性的转变，不超过300字）\n【学情洞察】：（提炼重大的心境或认知突破。若无则填“无”）"},
    {"level": 3, "threshold": "-30 days", "next_level": 4, "prompt": "请将过去一个月的阶段总结提炼为长期学习档案。\n请严格遵循第三方客观视角，不得加入情绪化语言、主观推测或过度升华。\n务必严格按照以下4个字段格式输出：\n【时间跨度】：{time_span}\n【面向对象】：（列出参与这段时间事件的所有核心人物/实体）\n【详细纪要】：（客观记录这期间最核心的阶段性成果与学习轨迹，不超过400字）\n【学情洞察】：（提炼核心的认知跃迁与长远学习挑战。若无则填“无”）"},
    {"level": 4, "threshold": "-365 days", "next_level": 5, "prompt": "请将过去一整年的学习档案提炼为年度终极总结。\n请严格遵循第三方客观视角，不得加入情绪化语言、主观推测或过度升华。\n务必严格按照以下4个字段格式输出：\n【时间跨度】：{time_span}\n【面向对象】：（列出年度核心互动人物/实体）\n【详细纪要】：（客观记录这一整年的终极学习成果、核心转折点与能力沉淀，不超过500字）\n【学情洞察】：（提炼用户在这一年中的根本性认知升级与未来的终极学习方向。若无则填“无”）"}
]

def generate_summary(text: str, prompt: str) -> str:
    """调用大模型生成总结，包含防截断重试和完整性校验"""
    model_info = get_active_model()
    protocol = model_info["protocol"]
    base_url = model_info["base_url"]
    api_key = model_info["api_key"]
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
    is_local = "localhost" in base_url or "127.0.0.1" in base_url or "0.0.0.0" in base_url

    # 仅当远程外部模型且数据库未保存 api_key 时，才尝试从环境变量读取兜底 key
    if not is_local and not api_key:
        if "deepseek" in model_name.lower():
            api_key = os.getenv("DEEPSEEK_API_KEY") or os.getenv("AIRP_MODEL_API_KEY") or ""
        else:
            api_key = os.getenv("AIRP_MODEL_API_KEY") or os.getenv("DEEPSEEK_API_KEY") or ""

    if not is_local and not api_key:
        logger.warning("No API Key configured, cannot summarize memory.")
        return ""
        
    prompt += (
        "\n\n约束要求（仅作生成规范，严禁照抄进输出正文）："
        "严格只输出上述 4 个字段，绝不新增第 5 个字段；"
        "请直接输出纯文本总结，不要包含 Markdown 符号；"
        "严禁保留英文工具函数名、XML 标签或代码参数原串（涉及查阅文档、检索记忆、修改沙盒等一律用自然简洁的中文概括）；"
        "整段文字必须以完整的中文句号“。”结尾。"
    )

    from backend.services.http_client import create_openai_client

    client = create_openai_client(
        api_key=api_key or "no-key-required",
        base_url=base_url,
        openai_cls=OpenAI,
    )
    
    for attempt in range(3):
        try:
            response = client.chat.completions.create(
                model=model_id_api,
                messages=[
                    {"role": "system", "content": prompt},
                    {"role": "user", "content": text}
                ],
                stream=False,
                temperature=0.5
            )
            content = response.choices[0].message.content.strip()
            
            # 完整性校验：是否以标点符号结尾
            if content and content[-1] in ('。', '！', '？', '.', '!', '?', '”', '"', '）', ')'):
                import time
                time.sleep(2) # 正常的防御性休眠
                return content
            else:
                logger.warning(f"Summary incomplete or truncated (Attempt {attempt+1}/3): {content}")
                
        except Exception as e:
            logger.error(f"Failed to generate summary (Attempt {attempt+1}/3): {e}")
            
        import time
        time.sleep(3) # 失败后休眠再重试

    logger.error("All retries failed or resulted in truncated text. Aborting summary generation.")
    return ""

from backend.services.action_registry import SideEffectHandler, action_registry

class MemoryDecayHandler(SideEffectHandler):
    """
    Side effect handler for triggering memory decay.
    """
    def handle(self, attrs: Dict[str, Any], content: str) -> None:
        phase_a_only = attrs.get("phase_a_only", False)
        phase_b_only = attrs.get("phase_b_only", False)
        process_memory_decay(phase_a_only=phase_a_only, phase_b_only=phase_b_only)

# Register the handler
action_registry.register("memory_decay", MemoryDecayHandler())

def check_decay_needed(phase_b_only=True) -> bool:
    """检查是否需要进行记忆衰减压缩"""
    import datetime
    import re
    conn = get_db_connection()
    cursor = conn.cursor()
    try:
        if not phase_b_only:
            cursor.execute("SELECT COUNT(*) FROM memory_logs WHERE level = 0 AND status = 'active'")
            if cursor.fetchone()[0] >= LEVEL0_COMPACTION_THRESHOLD:
                return True

        for config in DECAY_CONFIGS:
            level = config["level"]
            threshold_str = config["threshold"]

            match = re.search(r'\d+', threshold_str)
            if not match: continue
            threshold_days = int(match.group())

            cursor.execute("SELECT timestamp FROM memory_logs WHERE level = ? AND status = 'active' ORDER BY timestamp ASC LIMIT 1", (level,))
            oldest = cursor.fetchone()
            if oldest:
                oldest_time = datetime.datetime.strptime(oldest["timestamp"], "%Y-%m-%d %H:%M:%S")
                window_end = oldest_time + datetime.timedelta(days=threshold_days)
                if window_end < datetime.datetime.now():
                    return True
        return False
    finally:
        conn.close()

def process_memory_decay(phase_a_only=False, phase_b_only=False) -> Dict[str, Any]:
    """
    检查 memory_logs 表，实现：
    1. 即时归档 (Level 0 -> Level 1): 合并今日所有的 Level 0 对话，生成或更新今日的 Level 1 日记。
    2. 被动延时降级 (Level 1->2, 2->3, 3->4, 4->5)
    """
    if not _decay_lock.acquire(blocking=False):
        logger.info("Memory decay process is already running. Skipping this trigger.")
        return {"processed": 0, "levels": {}, "skipped": True}

    try:
        conn = get_db_connection()
        cursor = conn.cursor()

        stats = {"processed": 0, "levels": {}, "inserted": 0, "updated": 0, "failed": 0}

        # ==========================
        # Phase A: 即时归档 (Level 0 -> 1)
        # ==========================
        level0_rows = []
        if not phase_b_only:
            cursor.execute("SELECT id, content, timestamp FROM memory_logs WHERE level = 0 AND status = 'active' ORDER BY timestamp ASC")
            level0_rows = cursor.fetchall()

        if level0_rows:
            import datetime
            local_now = datetime.datetime.now()
            local_today = local_now.strftime("%Y-%m-%d")
            local_ts = local_now.strftime("%Y-%m-%d %H:%M:%S")

            # 检查今天（按本机本地日期）是否已经有 Level 1 的日记
            cursor.execute(
                "SELECT id, summary, source_ids, level, timestamp FROM memory_logs WHERE level = 1 AND status = 'active' AND date(timestamp) = ?",
                (local_today,),
            )
            today_level1 = cursor.fetchone()

            combined_text = ""
            if today_level1:
                combined_text += f"【今日旧日记】\n{sanitize_diary_source_text(today_level1['summary'])}\n---\n"

            combined_text += "【新聊天记录】\n"
            combined_text += "\n---\n".join(
                cleaned for r in level0_rows if (cleaned := sanitize_diary_source_text(r["content"]))
            )

            start_time = level0_rows[0]["timestamp"][:16]
            end_time = level0_rows[-1]["timestamp"][:16]
            if today_level1 and today_level1["summary"]:
                m_old = _TIME_SPAN_RE.search(str(today_level1["summary"]))
                if m_old:
                    old_start = m_old.group(1).strip()
                    if old_start < start_time:
                        start_time = old_start
            time_span = f"{start_time} ~ {end_time}"

            prompt = f"""请将以下【今日旧日记】（如果有）和【新聊天记录】合并浓缩为全新的纪要。
请严格遵循第三方客观视角，不得加入情绪化语言、主观推测或过度升华。
务必严格按照以下4个字段格式输出：
【时间跨度】：{time_span}
【面向对象】：（列出参与本次事件或探讨的所有人物/实体）
【详细纪要】：（客观记录事件经过与讨论的核心内容，不超过200字，不得出现英文工具调用长串）
【学情洞察】：（仅提炼用户在本次探讨中暴露的知识盲区、易错点或下一步学习方向。若无则填“无”）"""
            new_summary = generate_summary(combined_text, prompt)

            if new_summary:
                # 标记 Level 0 为已压缩
                l0_ids = [r["id"] for r in level0_rows]
                cursor.execute(f"UPDATE memory_logs SET status = 'compressed' WHERE id IN ({','.join(['?']*len(l0_ids))})", l0_ids)

                if today_level1:
                    # 合并既有与新增 source_ids；若旧今日日记尚未记录 source_ids，则自动回填当日已压缩 L0
                    existing_ids: List[int] = []
                    try:
                        raw_existing = today_level1["source_ids"]
                        if raw_existing:
                            parsed_ids = json.loads(raw_existing)
                            if isinstance(parsed_ids, list):
                                existing_ids = [int(x) for x in parsed_ids if str(x).isdigit()]
                    except Exception:
                        existing_ids = []
                    if not existing_ids:
                        backfilled_rows, _ = resolve_memory_sources(cursor, today_level1)
                        existing_ids = [int(r["id"]) for r in backfilled_rows]
                    merged_ids = sorted(set(existing_ids + [int(x) for x in l0_ids]))
                    cursor.execute(
                        "UPDATE memory_logs SET summary = ?, timestamp = ?, source_ids = ? WHERE id = ?",
                        (new_summary, local_ts, json.dumps(merged_ids), today_level1["id"]),
                    )
                    l1_id = today_level1["id"]
                    stats["updated"] += 1
                else:
                    # 插入新日记（显式写入本机本地时钟与 source_ids 血缘）
                    cursor.execute(
                        "INSERT INTO memory_logs (content, summary, level, status, timestamp, source_ids) VALUES ('', ?, 1, 'active', ?, ?)",
                        (new_summary, local_ts, json.dumps([int(x) for x in l0_ids])),
                    )
                    l1_id = cursor.lastrowid
                    stats["inserted"] += 1

                conn.commit()

                # 同步到 RAGFlow 或 当前后端
                date_str = local_ts
                sync_text = f"【记录时间：{date_str}】\n{new_summary}"
                filename = f"Memory_Level_1_{l1_id}.md"
                from backend.curator.rag_reindexer import call_sync_knowledge

                rag_client = get_rag_client()
                call_sync_knowledge(rag_client, {filename: sync_text}, dataset_name="Memory_Knowledge", course_id="default")

                stats["processed"] += len(level0_rows)
                stats["levels"][0] = len(level0_rows)
            else:
                logger.error("Phase A summary generation failed (empty response).")
                stats["failed"] += 1

        # ==========================
        # Phase B: 被动延时降级 (Level N -> N+1)
        # 修复了时间窗口压缩 Bug，确保能够按时间块聚合日志
        # ==========================
        import datetime
        import re

        configs_to_run = DECAY_CONFIGS if not phase_a_only else []
        for config in configs_to_run:
            level = config["level"]
            threshold_str = config["threshold"]
            next_level = config["next_level"]
            prompt = config["prompt"]

            # 从 threshold 中提取天数（例如 "-2 days" -> 2）
            match = re.search(r'\d+', threshold_str)
            if not match:
                continue
            threshold_days = int(match.group())

            # 寻找该层级最老的一条活跃日志
            cursor.execute("SELECT timestamp FROM memory_logs WHERE level = ? AND status = 'active' ORDER BY timestamp ASC LIMIT 1", (level,))
            oldest = cursor.fetchone()

            if not oldest:
                continue

            oldest_time = datetime.datetime.strptime(oldest["timestamp"], "%Y-%m-%d %H:%M:%S")
            window_end = oldest_time + datetime.timedelta(days=threshold_days)
            current_time = datetime.datetime.now()

            # 只有当整个时间窗口（如 2 天、7 天）完全成为过去时，才进行打包压缩
            if window_end < current_time:
                cursor.execute("""
                    SELECT id, summary, timestamp FROM memory_logs
                    WHERE level = ? AND status = 'active' AND timestamp <= ?
                    ORDER BY timestamp ASC
                """, (level, window_end.strftime("%Y-%m-%d %H:%M:%S")))

                rows = cursor.fetchall()
                if not rows:
                    continue

                start_time = rows[0]["timestamp"][:16]
                end_time = rows[-1]["timestamp"][:16]
                time_span = f"{start_time} ~ {end_time}"

                dynamic_prompt = prompt.replace("{time_span}", time_span)

                combined_text = "\n---\n".join([sanitize_diary_source_text(r["summary"]) for r in rows])
                new_summary = generate_summary(combined_text, dynamic_prompt)

                if new_summary:
                    old_ids = [r["id"] for r in rows]
                    cursor.execute(f"UPDATE memory_logs SET status = 'compressed' WHERE id IN ({','.join(['?']*len(old_ids))})", old_ids)

                    date_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                    cursor.execute("""
                        INSERT INTO memory_logs (content, summary, level, status, timestamp, source_ids)
                        VALUES ('', ?, ?, 'active', ?, ?)
                    """, (new_summary, next_level, date_str, json.dumps([int(x) for x in old_ids])))
                    new_id = cursor.lastrowid
                    stats["inserted"] += 1

                    conn.commit()

                    filename = f"Memory_Level_{next_level}_{new_id}.md"
                    sync_text = f"【记录时间：{date_str}】\n{new_summary}"
                    from backend.curator.rag_reindexer import call_sync_knowledge

                    rag_client = get_rag_client()
                    call_sync_knowledge(rag_client, {filename: sync_text}, dataset_name="Memory_Knowledge", course_id="default")

                    stats["processed"] += len(rows)
                    stats["levels"][level] = len(rows)
                else:
                    logger.error(f"Phase B summary generation failed for level {level} -> {next_level}.")
                    stats["failed"] += 1

        conn.close()
        if stats.get("failed", 0) > 0:
            raise RuntimeError("大模型 API 调用生成记忆纪要失败，请检查大模型配置及 Token 余额后重试。")
        return stats
    finally:
        _decay_lock.release()


_TIME_SPAN_RE = re.compile(
    r'【时间跨度】\s*[:：]?\s*(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})\s*[~～\-—至]+\s*(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})'
)


def resolve_memory_sources(cursor: sqlite3.Cursor, target_row: sqlite3.Row) -> Tuple[List[sqlite3.Row], str]:
    """
    解析某条 L1/L2+ 浓缩日记对应的下级源记录：
    1. 优先使用精确血缘列 `source_ids`；
    2. 历史旧日记若无 `source_ids`，则解析 `【时间跨度】` 反查 `level - 1` 源记录。
    """
    target_level = int(target_row["level"] or 0)
    raw_source_ids = None
    try:
        raw_source_ids = target_row["source_ids"]
    except (KeyError, IndexError):
        raw_source_ids = None

    if raw_source_ids:
        try:
            ids = json.loads(raw_source_ids)
            clean_ids = [int(x) for x in ids if str(x).isdigit()]
            if clean_ids:
                placeholders = ",".join(["?"] * len(clean_ids))
                cursor.execute(
                    f"SELECT id, content, summary, timestamp FROM memory_logs "
                    f"WHERE id IN ({placeholders}) AND status != 'rolled_back' "
                    f"ORDER BY timestamp ASC, id ASC",
                    clean_ids,
                )
                rows = cursor.fetchall()
                if rows:
                    return rows, "exact"
        except Exception as e:
            logger.warning(f"Failed to parse source_ids for memory log {target_row['id']}: {e}")

    summary_text = str(target_row["summary"] or "")
    target_ts_min = str(target_row["timestamp"] or "").replace("T", " ")[:16]
    m = _TIME_SPAN_RE.search(summary_text)
    if m and target_level >= 1:
        start_min = m.group(1).strip()
        end_min = m.group(2).strip()
        # 放宽上界到 max(end_min, target_ts_min)，防止 L1 落盘时间戳比末条 L0 晚几分钟被误裁
        upper_min = max(end_min, target_ts_min) if target_ts_min else end_min

        # 对于历史 L1 同日合并日记：旧逻辑曾把【时间跨度】覆盖为当天最后一批次，
        # 因此若当日在当前 L1 之前没有其他 L1，应自动涵盖当日更早的已压缩 L0（绝不遗漏早间上下文）
        lower_min = start_min
        if target_level == 1 and target_ts_min and len(target_ts_min) >= 10:
            target_day = target_ts_min[:10]
            cursor.execute(
                "SELECT MAX(substr(replace(timestamp, 'T', ' '), 1, 16)) AS prev_ts "
                "FROM memory_logs WHERE level = 1 AND status != 'rolled_back' "
                "AND id != ? AND substr(replace(timestamp, 'T', ' '), 1, 10) = ? "
                "AND substr(replace(timestamp, 'T', ' '), 1, 16) < ?",
                (target_row["id"], target_day, target_ts_min),
            )
            prev_row = cursor.fetchone()
            prev_ts = prev_row["prev_ts"] if prev_row and prev_row["prev_ts"] else None
            if prev_ts:
                lower_min = min(start_min, prev_ts)
            else:
                lower_min = min(start_min, f"{target_day} 00:00")

        cursor.execute(
            "SELECT id, content, summary, timestamp FROM memory_logs "
            "WHERE level = ? AND status != 'rolled_back' "
            "AND substr(replace(timestamp, 'T', ' '), 1, 16) >= ? "
            "AND substr(replace(timestamp, 'T', ' '), 1, 16) <= ? "
            "ORDER BY timestamp ASC, id ASC",
            (target_level - 1, lower_min, upper_min),
        )
        rows = cursor.fetchall()
        if rows:
            return rows, "time_span"

    return [], "none"


def preview_recompact_memory(log_id: int, instruction: str = "") -> Dict[str, Any]:
    """
    ISSUE-100: 基于溯源到的下级源记录重新生成单条 L1/L2+ 浓缩日记候选文本。
    仅返回预览结果，绝对不修改 SQLite 或 Chroma 向量库。
    """
    conn = get_db_connection()
    try:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, content, summary, level, status, timestamp, source_ids "
            "FROM memory_logs WHERE id = ?",
            (log_id,),
        )
        target = cursor.fetchone()
        if not target:
            raise LookupError(f"未找到编号为 {log_id} 的记忆记录。")
        target_level = int(target["level"] or 0)
        if target_level < 1:
            raise ValueError("仅支持对 L1 及以上浓缩日记执行重新压缩。")

        source_rows, lineage_mode = resolve_memory_sources(cursor, target)
        if not source_rows:
            raise ValueError("未找到该条日记对应的下级原始记录，无法重新压缩（可直接点击编辑图标手动修改）。")

        start_time = str(source_rows[0]["timestamp"] or "")[:16]
        end_time = str(source_rows[-1]["timestamp"] or "")[:16]
        time_span = f"{start_time} ~ {end_time}"

        if target_level == 1:
            parts = [
                cleaned
                for r in source_rows
                if (cleaned := sanitize_diary_source_text(r["content"] or r["summary"] or ""))
            ]
            combined_text = "【原始聊天记录】\n" + "\n---\n".join(parts)
            prompt = f"""请将以下【原始聊天记录】重新浓缩为高质量的客观纪要。
请严格遵循第三方客观视角，不得加入情绪化语言、主观推测或过度升华。
务必严格按照以下4个字段格式输出：
【时间跨度】：{time_span}
【面向对象】：（列出参与本次事件或探讨的所有人物/实体）
【详细纪要】：（客观记录事件经过与讨论的核心内容，不超过200字，不得出现英文工具调用长串）
【学情洞察】：（仅提炼用户在本次探讨中暴露的知识盲区、易错点或下一步学习方向。若无则填“无”）"""
        else:
            parts = [
                cleaned
                for r in source_rows
                if (cleaned := sanitize_diary_source_text(r["summary"] or r["content"] or ""))
            ]
            combined_text = "\n---\n".join(parts)
            cfg = next((c for c in DECAY_CONFIGS if c["next_level"] == target_level), DECAY_CONFIGS[0])
            prompt = cfg["prompt"].replace("{time_span}", time_span)

        clean_instruction = (instruction or "").strip()
        if clean_instruction:
            prompt += f"\n\n【用户额外整理要求（高优先级遵循）】：{clean_instruction}"

        candidate = generate_summary(combined_text, prompt)
        if not candidate:
            raise RuntimeError("大模型重新压缩失败（返回为空），请检查模型配置后重试。")

        return {
            "status": "success",
            "id": int(target["id"]),
            "level": target_level,
            "original_summary": str(target["summary"] or ""),
            "candidate_summary": candidate,
            "source_count": len(source_rows),
            "lineage_mode": lineage_mode,
        }
    finally:
        conn.close()


def apply_memory_summary_update(log_id: int, new_summary: str) -> Dict[str, Any]:
    """
    ISSUE-100: 采纳重压缩候选结果或保存手动编辑后的日记正文，
    同步更新 SQLite `memory_logs.summary` 并覆写 Chroma 向量库中的 `Memory_Level_{level}_{id}.md`。
    """
    clean_summary = (new_summary or "").strip()
    if not clean_summary:
        raise ValueError("日记内容不能为空。")

    conn = get_db_connection()
    try:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, level, timestamp FROM memory_logs WHERE id = ?",
            (log_id,),
        )
        row = cursor.fetchone()
        if not row:
            raise LookupError(f"未找到编号为 {log_id} 的记忆记录。")
        level = int(row["level"] or 0)
        if level < 1:
            raise ValueError("仅支持更新 L1 及以上浓缩日记正文。")

        cursor.execute(
            "UPDATE memory_logs SET summary = ? WHERE id = ?",
            (clean_summary, log_id),
        )
        conn.commit()
        ts = str(row["timestamp"] or "")
    finally:
        conn.close()

    # 同步覆写 Chroma 向量索引，防止 RAG 检索继续返回旧版本内容
    try:
        from backend.curator.rag_reindexer import call_sync_knowledge

        filename = f"Memory_Level_{level}_{log_id}.md"
        sync_text = f"【记录时间：{ts}】\n{clean_summary}"
        rag_client = get_rag_client()
        call_sync_knowledge(
            rag_client,
            {filename: sync_text},
            dataset_name="Memory_Knowledge",
            course_id="default",
        )
    except Exception as e:
        logger.warning(f"Failed to resync Chroma vector for updated memory log {log_id}: {e}")

    return {
        "status": "success",
        "id": int(log_id),
        "level": level,
        "summary": clean_summary,
        "timestamp": ts,
    }
