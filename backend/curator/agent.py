"""
Multi-Turn Streaming Academic Curator Agent Runner (Bug #69).

Responsibilities:
- Runs a multi-turn OpenAI native tool-calling loop over `CuratorToolset` (8 isolated academic tools).
- Streams real-time SSE-ready events (`run_start`, `status`, `thinking`, `tool_start`, `tool_output`,
  `tool_end`, `text`, `error`, `run_done`) so the workbench displays live thinking & tool cards.
- Supports immediate user cancellation via `request_curator_stop(run_token)`.
- Guaranteed finalizer on completion, mid-run error, or user stop:
  keeps completed edits, cleans/reindexes ChromaDB, commits workspace Git snapshot, and logs
  `curator_runs` (`completed` / `partial` / `failed` / `aborted`) with explicit error diagnostics.

Physical isolation invariant: zero references to mentor conversational/persona tables or modules.
"""

from __future__ import annotations

import copy
import json
import logging
import re
import threading
import uuid
from typing import Any, Callable, Dict, Generator, List, Optional

from backend.curator import rag_reindexer
from backend.curator.git_tracker import WorkspaceGitTracker
from backend.curator.prompts import CURATOR_AGENT_SYSTEM_PROMPT, CURATOR_ORGANIZE_DEFAULT_TASK
from backend.curator.service import WorkspaceCurator
from backend.curator.tools import CuratorToolset
from backend.services.glossary_manager import GlossaryManager
from backend.services.materials_manager import MaterialsManager

logger = logging.getLogger(__name__)

StreamCaller = Callable[
    [List[Dict[str, Any]], List[Dict[str, Any]], threading.Event],
    Generator[Dict[str, Any], None, None],
]

_STOP_LOCK = threading.Lock()
_ACTIVE_STOP_EVENTS: Dict[str, threading.Event] = {}
_LATEST_RUN_TOKEN: Optional[str] = None


def register_curator_stop_event(run_token: str, stop_event: threading.Event) -> None:
    global _LATEST_RUN_TOKEN
    with _STOP_LOCK:
        _ACTIVE_STOP_EVENTS[run_token] = stop_event
        _LATEST_RUN_TOKEN = run_token


def unregister_curator_stop_event(run_token: str) -> None:
    global _LATEST_RUN_TOKEN
    with _STOP_LOCK:
        _ACTIVE_STOP_EVENTS.pop(run_token, None)
        if _LATEST_RUN_TOKEN == run_token:
            _LATEST_RUN_TOKEN = next(reversed(_ACTIVE_STOP_EVENTS), None)


def request_curator_stop(run_token: Optional[str] = None) -> bool:
    """Signals an active Curator Agent stream to halt gracefully at the next chunk/step boundary."""
    with _STOP_LOCK:
        if run_token and run_token in _ACTIVE_STOP_EVENTS:
            _ACTIVE_STOP_EVENTS[run_token].set()
            return True
        if not run_token and _LATEST_RUN_TOKEN and _LATEST_RUN_TOKEN in _ACTIVE_STOP_EVENTS:
            _ACTIVE_STOP_EVENTS[_LATEST_RUN_TOKEN].set()
            return True
        stopped_any = False
        for ev in _ACTIVE_STOP_EVENTS.values():
            ev.set()
            stopped_any = True
        return stopped_any


def _extract_inline_think_chunks(raw_text: str, state: Dict[str, bool]) -> List[Dict[str, str]]:
    """Splits streamed content chunks that contain inline `<think>...</think>` tags cleanly."""
    out: List[Dict[str, str]] = []
    buf = state.get("pending", "") + raw_text
    state["pending"] = ""

    while buf:
        if state["in_think"]:
            end_idx = buf.find("</think>")
            if end_idx != -1:
                if end_idx > 0:
                    out.append({"type": "thinking", "text": buf[:end_idx]})
                state["in_think"] = False
                buf = buf[end_idx + len("</think>") :]
            else:
                # Hold back possible partial closing tag at tail
                keep = min(len(buf), len("</think>") - 1)
                if len(buf) > keep and "<" in buf[-keep:]:
                    emit_part = buf[:-keep]
                    state["pending"] = buf[-keep:]
                    if emit_part:
                        out.append({"type": "thinking", "text": emit_part})
                else:
                    out.append({"type": "thinking", "text": buf})
                break
        else:
            start_idx = buf.find("<think>")
            if start_idx != -1:
                if start_idx > 0:
                    out.append({"type": "text", "text": buf[:start_idx]})
                state["in_think"] = True
                buf = buf[start_idx + len("<think>") :]
            else:
                keep = min(len(buf), len("<think>") - 1)
                if len(buf) > keep and "<" in buf[-keep:]:
                    emit_part = buf[:-keep]
                    state["pending"] = buf[-keep:]
                    if emit_part:
                        out.append({"type": "text", "text": emit_part})
                else:
                    out.append({"type": "text", "text": buf})
                break
    return out


def _resolve_curator_model_info(model_config_id: Optional[int] = None) -> Dict[str, Any]:
    """Resolves either an explicitly bound curator model_config row or falls back to the global active model."""
    from backend.services.model_router import get_active_model
    if model_config_id is not None:
        try:
            from backend.database import get_db_connection
            conn = get_db_connection()
            try:
                row = conn.execute(
                    "SELECT * FROM model_config WHERE id = ?",
                    (int(model_config_id),),
                ).fetchone()
                if row:
                    return dict(row)
            finally:
                conn.close()
        except Exception as exc:
            logger.warning(f"Failed to load explicit curator model_config_id={model_config_id}, falling back: {exc}")
    return get_active_model()


def _default_stream_caller(
    messages: List[Dict[str, Any]],
    tools: List[Dict[str, Any]],
    stop_event: threading.Event,
    model_config_id: Optional[int] = None,
) -> Generator[Dict[str, Any], None, None]:
    """Streams one turn from the bound curator model (or active model) via create_openai_client."""
    from openai import OpenAI
    from backend.services.http_client import create_openai_client, is_local_or_private_host
    from backend.services.agent_executor import (
        build_reasoning_request_params,
        create_completion_with_reasoning_fallback,
    )

    model_info = _resolve_curator_model_info(model_config_id)
    base_url = model_info.get("base_url")
    api_key = model_info.get("api_key") or "sk-local-gateway"
    model_id = model_info.get("selected_model_id") or "deepseek-chat"
    reasoning_effort = (model_info.get("reasoning_effort") or "auto").strip().lower()
    if not base_url:
        raise RuntimeError("未找到可用的激活模型配置（base_url 为空）")

    client = create_openai_client(
        api_key=api_key,
        base_url=base_url,
        timeout=120.0,
        openai_cls=OpenAI,
    )

    call_kwargs: Dict[str, Any] = {
        "model": model_id,
        "messages": messages,
        "tools": tools,
        "stream": True,
    }
    # Let local servers (e.g. Strata MODEL_CARD_SAMPLING) manage official temperature;
    # keep low temperature=0.2 for cloud models where no card sampling applies.
    if not is_local_or_private_host(base_url):
        call_kwargs["temperature"] = 0.2
    call_kwargs.update(
        build_reasoning_request_params(reasoning_effort, base_url=base_url, model_id=model_id)
    )

    response = create_completion_with_reasoning_fallback(
        client,
        call_kwargs,
        base_url=base_url,
        model_id=model_id,
    )
    think_state: Dict[str, Any] = {"in_think": False, "pending": ""}
    try:
        for chunk in response:
            if stop_event.is_set():
                break
            choices = getattr(chunk, "choices", None) or []
            if not choices:
                continue
            delta = getattr(choices[0], "delta", None)
            if not delta:
                continue

            # 1. Native reasoning_content / reasoning field
            reasoning = getattr(delta, "reasoning_content", None) or getattr(delta, "reasoning", None)
            if reasoning:
                yield {"type": "thinking", "text": str(reasoning)}

            # 2. Content text (also parses inline <think>...</think>)
            content = getattr(delta, "content", None)
            if content:
                for piece in _extract_inline_think_chunks(str(content), think_state):
                    yield piece

            # 3. Native tool calls chunks
            raw_tcs = getattr(delta, "tool_calls", None)
            if raw_tcs:
                serialized = []
                for tc in raw_tcs:
                    fn = getattr(tc, "function", None)
                    serialized.append(
                        {
                            "index": getattr(tc, "index", 0),
                            "id": getattr(tc, "id", "") or "",
                            "function": {
                                "name": (getattr(fn, "name", "") or "") if fn else "",
                                "arguments": (getattr(fn, "arguments", "") or "") if fn else "",
                            },
                        }
                    )
                yield {"type": "tool_calls_chunk", "tool_calls": serialized}

        # Flush any buffered tail text
        if think_state.get("pending"):
            yield {
                "type": "thinking" if think_state["in_think"] else "text",
                "text": think_state["pending"],
            }
    finally:
        try:
            response.close()
        except Exception:
            pass


def _parse_xml_curator_tool_calls(full_text: str, valid_names: set) -> List[Dict[str, Any]]:
    """Fallback parser if a local model emits `<call_tool name="...">...</call_tool>` XML."""
    results: List[Dict[str, Any]] = []
    if not full_text or "<call_tool" not in full_text:
        return results
    for match in re.finditer(r'<call_tool\s+name="([^"]+)">([\s\S]*?)</call_tool>', full_text):
        name = match.group(1).strip()
        if name not in valid_names:
            continue
        raw_payload = match.group(2).strip()
        try:
            parsed_args = json.loads(raw_payload) if raw_payload else {}
            if not isinstance(parsed_args, dict):
                parsed_args = {}
        except Exception:
            parsed_args = {}
        call_id = f"call_xml_{uuid.uuid4().hex[:12]}"
        results.append(
            {
                "id": call_id,
                "name": name,
                "arguments": parsed_args,
                "raw_payload": {
                    "id": call_id,
                    "type": "function",
                    "function": {"name": name, "arguments": json.dumps(parsed_args, ensure_ascii=False)},
                },
            }
        )
    return results


class CuratorAgentRunner:
    """Multi-turn streaming orchestrator for Bai Tizi (白提子) academic workspace operations."""

    @classmethod
    def run_stream(
        cls,
        course_id: str,
        mode: str = "organize",
        instruction: Optional[str] = None,
        max_iterations: int = 12,
        stream_caller: Optional[StreamCaller] = None,
        stop_event: Optional[threading.Event] = None,
        history: Optional[List[Dict[str, str]]] = None,
        model_config_id: Optional[int] = None,
        images: Optional[List[str]] = None,
        attachments: Optional[List[Dict[str, Any]]] = None,
    ) -> Generator[Dict[str, Any], None, None]:
        cid = course_id or "default"
        run_token = f"cur_{uuid.uuid4().hex[:12]}"
        active_stop = stop_event or threading.Event()
        register_curator_stop_event(run_token, active_stop)

        clean_mode = (mode or "organize").strip().lower()
        clean_instruction = (instruction or "").strip()
        user_task = clean_instruction or CURATOR_ORGANIZE_DEFAULT_TASK

        yield {"type": "run_start", "run_token": run_token, "course_id": cid, "mode": clean_mode}

        toolset = CuratorToolset(course_id=cid)
        tool_schemas = toolset.get_openai_tool_schemas()
        valid_tool_names = {s["function"]["name"] for s in tool_schemas}

        # Snapshot pre-state for guaranteed linear rollback
        yield {"type": "status", "text": "正在创建整理前工作区 Git 快照..."}
        GlossaryManager.mirror_to_json(cid)
        tracker = WorkspaceGitTracker(toolset.course_dir)
        git_before = WorkspaceCurator._ensure_baseline_commit(tracker, label=clean_mode)

        messages: List[Dict[str, Any]] = [
            {"role": "system", "content": CURATOR_AGENT_SYSTEM_PROMPT},
        ]
        # 注入近期独立教务对话上下文（仅限 curator_messages，物理隔离主导师记忆）
        if history:
            for item in history[-10:]:
                h_role = str(item.get("role") or "").strip().lower()
                h_content = str(item.get("content") or "").strip()
                if h_role in ("user", "assistant") and h_content:
                    messages.append({"role": h_role, "content": h_content[:2000]})

        user_text = f"[Course ID: {cid}]\n{user_task}"
        valid_images = [img for img in (images or []) if isinstance(img, str) and img.strip()][:4]
        valid_attachments = [a for a in (attachments or []) if isinstance(a, dict)][:6]

        from backend.services.attachment_service import (
            build_multimodal_message_content,
            is_video_capable_model_name,
        )
        from backend.services.model_router import get_active_model

        target_model_info: Dict[str, Any] = {}
        if model_config_id is not None:
            try:
                conn = get_db_connection()
                row = conn.execute(
                    "SELECT name, selected_model_id, COALESCE(supports_video, 0) AS supports_video FROM model_config WHERE id = ?",
                    (model_config_id,),
                ).fetchone()
                conn.close()
                if row:
                    target_model_info = dict(row)
            except Exception:
                target_model_info = {}
        if not target_model_info:
            target_model_info = get_active_model() or {}

        supports_video = bool(
            target_model_info.get("supports_video")
            or is_video_capable_model_name(
                target_model_info.get("name", ""),
                target_model_info.get("selected_model_id") or "",
            )
        )

        try:
            user_content: Any = build_multimodal_message_content(
                user_text,
                images=valid_images,
                attachments=valid_attachments,
                is_latest_user_turn=True,
                supports_video=supports_video,
            )
        except ValueError as ve:
            yield {"type": "error", "text": str(ve)}
            yield {"type": "run_done", "run": None, "error": str(ve)}
            unregister_curator_stop_event(run_token)
            return

        messages.append({"role": "user", "content": user_content})

        if stream_caller is not None:
            caller = stream_caller
        elif model_config_id is not None:
            caller = lambda msgs, tls, se: _default_stream_caller(msgs, tls, se, model_config_id=model_config_id)
        else:
            caller = _default_stream_caller
        final_text_parts: List[str] = []
        error_detail: Optional[str] = None
        aborted = False
        step_counter = 0

        try:
            for iteration in range(1, max(1, int(max_iterations)) + 1):
                if active_stop.is_set():
                    aborted = True
                    break

                turn_text = ""
                turn_reasoning = ""
                tc_acc: Dict[int, Dict[str, Any]] = {}

                for chunk in caller(messages, tool_schemas, active_stop):
                    if active_stop.is_set():
                        aborted = True
                        break
                    ctype = chunk.get("type", "text")
                    if ctype == "thinking":
                        txt = chunk.get("text") or ""
                        if txt:
                            turn_reasoning += txt
                            yield {"type": "thinking", "text": txt, "iteration": iteration}
                    elif ctype == "text":
                        txt = chunk.get("text") or ""
                        if txt:
                            turn_text += txt
                            yield {"type": "text", "text": txt, "iteration": iteration}
                    elif ctype == "tool_calls_chunk":
                        for tc in chunk.get("tool_calls") or []:
                            idx = int(tc.get("index", 0))
                            if idx not in tc_acc:
                                tc_acc[idx] = {
                                    "id": tc.get("id") or "",
                                    "type": "function",
                                    "function": {"name": "", "arguments": ""},
                                }
                            if tc.get("id") and not tc_acc[idx]["id"]:
                                tc_acc[idx]["id"] = tc["id"]
                            fn = tc.get("function") or {}
                            if fn.get("name"):
                                tc_acc[idx]["function"]["name"] += fn["name"]
                            if fn.get("arguments"):
                                tc_acc[idx]["function"]["arguments"] += fn["arguments"]

                if aborted:
                    break

                parsed_tools: List[Dict[str, Any]] = []
                for idx, tc in sorted(tc_acc.items()):
                    if not tc["id"]:
                        tc["id"] = f"call_{uuid.uuid4().hex[:12]}"
                    fn_name = tc["function"]["name"].strip()
                    raw_args = tc["function"]["arguments"]
                    try:
                        args_obj = json.loads(raw_args) if raw_args and raw_args.strip() else {}
                        if not isinstance(args_obj, dict):
                            args_obj = {}
                    except Exception:
                        args_obj = {}
                    parsed_tools.append(
                        {
                            "id": tc["id"],
                            "name": fn_name,
                            "arguments": args_obj,
                            "raw_payload": {
                                "id": tc["id"],
                                "type": "function",
                                "function": {
                                    "name": fn_name,
                                    "arguments": json.dumps(args_obj, ensure_ascii=False),
                                },
                            },
                        }
                    )

                if not parsed_tools:
                    parsed_tools = _parse_xml_curator_tool_calls(turn_text, valid_tool_names)

                if not parsed_tools:
                    if turn_text.strip():
                        final_text_parts.append(turn_text.strip())
                    break

                # Append assistant message with tool_calls
                assistant_msg: Dict[str, Any] = {
                    "role": "assistant",
                    "content": turn_text.strip(),
                    "tool_calls": [copy.deepcopy(t["raw_payload"]) for t in parsed_tools],
                }
                # Preserve reasoning_content independently across curator tool hops
                if turn_reasoning.strip():
                    assistant_msg["reasoning_content"] = turn_reasoning
                messages.append(assistant_msg)

                # Execute each tool sequentially with live SSE visibility
                for t in parsed_tools:
                    if active_stop.is_set():
                        aborted = True
                        break
                    step_counter += 1
                    t_name = t["name"]
                    t_args = t["arguments"]
                    yield {
                        "type": "tool_start",
                        "step": step_counter,
                        "tool_name": t_name,
                        "arguments": t_args,
                    }
                    res = toolset.execute_tool(t_name, t_args)
                    yield {
                        "type": "tool_output",
                        "step": step_counter,
                        "tool_name": t_name,
                        "ok": res["ok"],
                        "summary": res["summary"],
                        "output": res["output"],
                    }
                    yield {
                        "type": "tool_end",
                        "step": step_counter,
                        "tool_name": t_name,
                        "ok": res["ok"],
                    }
                    messages.append(
                        {
                            "role": "tool",
                            "tool_call_id": t["id"],
                            "content": res["output"],
                        }
                    )

                if aborted:
                    break
        except Exception as exc:
            error_detail = f"{type(exc).__name__}: {exc}"
            logger.warning(f"Curator agent run failed (course={cid}): {error_detail}")
            yield {"type": "error", "text": error_detail}
        finally:
            unregister_curator_stop_event(run_token)

        # Guaranteed Finalizer: keep completed edits -> clean/reindex ChromaDB -> Git commit -> curator_runs log
        rag_reindexed = 0
        if toolset.deleted_reference_files or toolset.needs_rag_reindex:
            yield {"type": "status", "text": "正在同步清理并重刷课程知识向量索引..."}
            for del_rel in toolset.deleted_reference_files:
                try:
                    rag_reindexer.remove_course_file(del_rel, course_id=cid)
                except Exception as exc:
                    logger.warning(f"Failed removing deleted ref {del_rel} from RAG: {exc}")
            try:
                rag_reindexer.reindex_course_references(cid)
                rag_reindexed = 1
            except Exception as exc:
                logger.warning(f"Failed reindexing references for {cid}: {exc}")

        if toolset.affected_files:
            yield {"type": "status", "text": "正在提交工作区 Git 快照..."}
            git_after = tracker.commit_changes(
                f"curator({clean_mode}): {cid} ({len(toolset.affected_files)} files)"
            ) or git_before
        else:
            git_after = git_before

        if error_detail:
            run_status = "partial" if toolset.affected_files else "failed"
            summary = (
                f"已完成 {len(toolset.affected_files)} 项改动后中止（原因：{error_detail}）"
                if toolset.affected_files
                else f"整理执行失败：{error_detail}"
            )
        elif aborted:
            run_status = "partial" if toolset.affected_files else "aborted"
            summary = (
                f"已按指令停止，保留并提交前序 {len(toolset.affected_files)} 项改动"
                if toolset.affected_files
                else "已按用户指令停止，未产生文件改动"
            )
        else:
            run_status = "completed"
            raw_summary = "\n".join(final_text_parts).strip()
            first_line = raw_summary.splitlines()[0].strip() if raw_summary else ""
            summary = (
                first_line[:180]
                if first_line
                else (
                    f"完成多轮教务整理，共更新 {len(toolset.affected_files)} 项文件"
                    if toolset.affected_files
                    else "已完成检查，当前工作区无需额外改动"
                )
            )

        action_label = "settings" if clean_mode == "settings" else ("organize" if clean_mode == "organize" else "custom")
        run_record = WorkspaceCurator._insert_run(
            course_id=cid,
            action=action_label,
            summary=summary,
            git_before=git_before,
            git_after=git_after,
            affected_files=toolset.affected_files,
            rag_reindexed=rag_reindexed,
            status=run_status,
        )
        yield {"type": "run_done", "run": run_record, "error": error_detail}
