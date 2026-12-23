"""
Independent Academic Curator REST & SSE Router (PLAN-05 / ISSUE-74 & Bug #69).

Exposes:
- POST /api/curator/run/stream  (Multi-turn SSE streaming Curator Agent)
- POST /api/curator/stop        (Graceful stop for active Curator Agent run)
- POST /api/curator/organize    (Legacy sync organize endpoint)
- POST /api/curator/settings    (Legacy sync settings endpoint)
- GET  /api/curator/runs
- GET  /api/curator/runs/{run_id}/diff
- POST /api/curator/rollback
"""

import json
import re
from typing import Any, Dict, Optional
from fastapi import APIRouter, Body, HTTPException
from fastapi.responses import StreamingResponse

from backend.curator import rag_reindexer
from backend.curator.agent import CuratorAgentRunner, request_curator_stop
from backend.curator.git_tracker import WorkspaceGitError, WorkspaceGitTracker
from backend.curator.service import WorkspaceCurator
from backend.database import get_db_connection
from backend.services.glossary_manager import GlossaryManager
from backend.services.materials_manager import MaterialsManager
from backend.services.mission_manager import MissionManager

router = APIRouter(prefix="/api/curator", tags=["curator"])
_GIT_SHA_RE = re.compile(r"^[0-9a-fA-F]{6,40}$")


def _load_curator_chat(course_id: str, limit: int = 40):
    conn = get_db_connection()
    try:
        rows = conn.execute(
            """
            SELECT id, course_id, role, content, metadata, created_at
            FROM curator_messages
            WHERE course_id = ?
            ORDER BY id DESC
            LIMIT ?
            """,
            (course_id, max(1, min(int(limit), 100))),
        ).fetchall()
        out = []
        for r in reversed(rows):
            try:
                meta = json.loads(r["metadata"] or "{}")
            except Exception:
                meta = {}
            out.append({
                "id": r["id"],
                "course_id": r["course_id"],
                "role": r["role"],
                "content": r["content"],
                "metadata": meta,
                "created_at": r["created_at"],
            })
        return out
    finally:
        conn.close()


def _append_curator_chat(course_id: str, role: str, content: str, metadata: Optional[Dict[str, Any]] = None) -> None:
    conn = get_db_connection()
    try:
        conn.execute(
            "INSERT INTO curator_messages (course_id, role, content, metadata) VALUES (?, ?, ?, ?)",
            (course_id, role, content or "", json.dumps(metadata or {}, ensure_ascii=False)),
        )
        conn.commit()
    finally:
        conn.close()


def _sync_after_workspace_rollback(course_id: str) -> None:
    """After linear git rollback, keep SQLite Settings/Glossary and ChromaDB aligned with disk."""
    try:
        MissionManager.sync_from_file(course_id)
    except Exception:
        pass
    try:
        GlossaryManager.sync_from_json(course_id)
    except Exception:
        pass
    try:
        rag_reindexer.reindex_course_materials(course_id)
    except Exception:
        pass


def _resolve_target_course_id(explicit_course_id: Optional[str]) -> str:
    if explicit_course_id and explicit_course_id.strip():
        return explicit_course_id.strip()
    from backend.services.course_manager import get_active_course_id, get_selected_course_id, is_in_lesson
    return get_active_course_id() if is_in_lesson() else get_selected_course_id()


@router.post("/run/stream")
def stream_curator_agent(payload: Dict[str, Any] = Body(default={})):
    """启动多轮流式教务整理 Agent（白提子），通过 SSE 实时推送思考链、工具调用卡片与最终运行日志。"""
    course_id = _resolve_target_course_id(payload.get("course_id"))
    mode = str(payload.get("mode") or "organize").strip().lower()
    instruction = str(payload.get("instruction") or "").strip() or None
    max_iterations = int(payload.get("max_iterations") or 12)
    max_iterations = max(1, min(max_iterations, 24))
    persist_chat = bool(payload.get("persist_chat", True))
    raw_model_id = payload.get("model_config_id")
    model_config_id = int(raw_model_id) if raw_model_id is not None and str(raw_model_id).strip().isdigit() else None
    raw_images = payload.get("images")
    images = [str(x) for x in raw_images if isinstance(x, str) and x.strip()][:4] if isinstance(raw_images, list) else []
    raw_attachments = payload.get("attachments")
    attachments = [x for x in raw_attachments if isinstance(x, dict)][:6] if isinstance(raw_attachments, list) else []

    recent_history = _load_curator_chat(course_id, limit=10) if persist_chat else []
    attachment_names = [str(a.get("name") or "").strip() for a in attachments if a.get("name")]
    if instruction:
        user_display = instruction
    elif attachment_names:
        user_display = f"请分析并整理以下附件：{', '.join(attachment_names)}"
    elif images:
        user_display = "请分析并整理这些图片内容"
    else:
        user_display = "一键整理当前课题教案、术语表与目录索引" if mode == "organize" else mode
    if persist_chat:
        try:
            _append_curator_chat(
                course_id,
                "user",
                user_display,
                {
                    "mode": mode,
                    "image_count": len(images),
                    "attachment_names": attachment_names,
                },
            )
        except Exception:
            pass

    def event_generator():
        text_chunks = []
        final_run = None
        err_text = None
        try:
            for event in CuratorAgentRunner.run_stream(
                course_id=course_id,
                mode=mode,
                instruction=instruction,
                max_iterations=max_iterations,
                history=recent_history,
                model_config_id=model_config_id,
                images=images,
                attachments=attachments,
            ):
                if event.get("type") == "text" and event.get("text"):
                    text_chunks.append(str(event["text"]))
                elif event.get("type") == "run_done":
                    final_run = event.get("run")
                    if event.get("error"):
                        err_text = str(event.get("error"))
                elif event.get("type") == "error" and event.get("text"):
                    err_text = str(event.get("text"))
                yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
        except Exception as exc:
            err_text = f"{type(exc).__name__}: {exc}"
            err_evt = {"type": "error", "text": err_text}
            yield f"data: {json.dumps(err_evt, ensure_ascii=False)}\n\n"
        finally:
            if persist_chat:
                try:
                    reply_body = "".join(text_chunks).strip()
                    if not reply_body and final_run:
                        reply_body = str(final_run.get("summary") or "教务整理已完成")
                    if not reply_body and err_text:
                        reply_body = f"执行异常：{err_text}"
                    meta = {
                        "mode": mode,
                        "status": (final_run or {}).get("status") or ("failed" if err_text else "completed"),
                        "git_commit_after": (final_run or {}).get("git_commit_after") or "",
                        "git_commit_before": (final_run or {}).get("git_commit_before") or "",
                        "affected_files": (final_run or {}).get("affected_files") or [],
                        "run_id": (final_run or {}).get("id"),
                    }
                    if reply_body or meta["affected_files"]:
                        _append_curator_chat(course_id, "assistant", reply_body, meta)
                except Exception:
                    pass
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/chat")
def get_curator_chat_history(course_id: Optional[str] = None, limit: int = 40):
    """查询指定课题的独立教务多轮对话记录 (ISSUE-89)。"""
    target_course = _resolve_target_course_id(course_id)
    return {"course_id": target_course, "messages": _load_curator_chat(target_course, limit=limit)}


@router.delete("/chat")
def clear_curator_chat_history(course_id: Optional[str] = None):
    """清空指定课题的独立教务多轮对话记录 (ISSUE-89)。"""
    target_course = _resolve_target_course_id(course_id)
    conn = get_db_connection()
    try:
        conn.execute("DELETE FROM curator_messages WHERE course_id = ?", (target_course,))
        conn.commit()
    finally:
        conn.close()
    return {"status": "success", "course_id": target_course}


@router.post("/stop")
def stop_curator_agent(payload: Dict[str, Any] = Body(default={})):
    """手动中断正在运行的白提子多轮整理流（保留已完成改动并落盘 Git + partial 日志）。"""
    run_token = payload.get("run_token") if isinstance(payload, dict) else None
    stopped = request_curator_stop(run_token)
    return {"status": "success", "stopped": stopped}


@router.post("/organize")
def organize_course_workspace(payload: Dict[str, Any] = Body(default={})):
    """触发独立教务整理：去冗余合并 References/、术语分级筛选、更新 Lessons/ AI 区块、Git 提交与重刷 ChromaDB。"""
    course_id = _resolve_target_course_id(payload.get("course_id"))
    try:
        run = WorkspaceCurator.organize_course(course_id)
        return {"status": "success", "run": run}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.post("/settings")
def update_course_settings(payload: Dict[str, Any] = Body(...)):
    """接收自然语言配置需求，更新 Settings/user_mission.md + SQLite + Git 提交并记录工作日志。"""
    instruction = (payload.get("instruction") or "").strip()
    if not instruction:
        raise HTTPException(status_code=400, detail="Missing instruction")
    course_id = _resolve_target_course_id(payload.get("course_id"))
    try:
        run = WorkspaceCurator.update_settings_by_instruction(course_id, instruction)
        return {"status": "success", "run": run}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.get("/runs")
def list_curator_runs(course_id: Optional[str] = None, limit: int = 20):
    """查询独立教务整理引擎的历史工作日志。"""
    try:
        runs = WorkspaceCurator.list_runs(course_id=course_id, limit=limit)
        return {"course_id": course_id, "runs": runs}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.get("/runs/{run_id}/diff")
def get_curator_run_diff(run_id: int):
    """获取某次教务整理操作的 Git Diff 详情。"""
    res = WorkspaceCurator.get_run_diff(run_id)
    if not res:
        raise HTTPException(status_code=404, detail="Curator run not found")
    return res


@router.get("/git/commits")
def list_course_git_commits(course_id: Optional[str] = None, limit: int = 20):
    """只读查询指定课题独立 .git 仓库的提交时间线与变更文件列表 (ISSUE-86)。"""
    target_course = _resolve_target_course_id(course_id)
    workspace_dir = MaterialsManager._get_materials_dir(target_course)
    tracker = WorkspaceGitTracker(workspace_dir)
    commits = tracker.list_commits_with_files(limit=limit)
    return {"course_id": target_course, "commits": commits}


@router.get("/git/diff")
def get_course_git_commit_diff(course_id: Optional[str] = None, commit_hash: str = ""):
    """只读获取指定课题某次 Git Commit 的统一 Diff 文本 (ISSUE-86)。"""
    sha = (commit_hash or "").strip()
    if not _GIT_SHA_RE.match(sha):
        raise HTTPException(status_code=400, detail="Invalid commit_hash")
    target_course = _resolve_target_course_id(course_id)
    workspace_dir = MaterialsManager._get_materials_dir(target_course)
    tracker = WorkspaceGitTracker(workspace_dir)
    diff_text = tracker.get_diff_readonly(sha)
    return {"course_id": target_course, "commit_hash": sha, "diff": diff_text}


@router.get("/git/file_diff")
def get_course_git_file_diff(
    course_id: Optional[str] = None,
    commit_hash: str = "",
    path: str = "",
):
    """只读获取某次提交中单个文件的 Unified Diff 与前后完整内容，用于 Unified / Side-by-Side 可视化 (ISSUE-89)。"""
    sha = (commit_hash or "").strip()
    if not _GIT_SHA_RE.match(sha):
        raise HTTPException(status_code=400, detail="Invalid commit_hash")
    clean_path = (path or "").strip()
    if not clean_path or ".." in clean_path.replace("\\", "/").split("/"):
        raise HTTPException(status_code=400, detail="Invalid file path")
    target_course = _resolve_target_course_id(course_id)
    workspace_dir = MaterialsManager._get_materials_dir(target_course)
    tracker = WorkspaceGitTracker(workspace_dir)
    res = tracker.get_file_diff_readonly(sha, clean_path)
    return {"course_id": target_course, "commit_hash": sha, **res}


@router.post("/git/rollback_commit")
def rollback_course_git_commit(payload: Dict[str, Any] = Body(...)):
    """整次提交线性回滚：将课题工作区还原至目标 commit 快照并生成新线性提交，同步 SQLite 与 ChromaDB (ISSUE-89)。"""
    sha = str(payload.get("commit_hash") or "").strip()
    if not _GIT_SHA_RE.match(sha):
        raise HTTPException(status_code=400, detail="Invalid commit_hash")
    target_course = _resolve_target_course_id(payload.get("course_id"))
    workspace_dir = MaterialsManager._get_materials_dir(target_course)
    tracker = WorkspaceGitTracker(workspace_dir)
    try:
        new_sha = tracker.rollback_to(sha)
    except WorkspaceGitError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    _sync_after_workspace_rollback(target_course)
    return {
        "status": "success",
        "course_id": target_course,
        "target_commit": sha,
        "rollback_commit": new_sha,
    }


@router.post("/git/rollback_file")
def rollback_course_git_file(payload: Dict[str, Any] = Body(...)):
    """单文件线性回滚：仅还原指定文件至目标 commit 版本并生成新线性提交，同步 SQLite 与 ChromaDB (ISSUE-89)。"""
    sha = str(payload.get("commit_hash") or "").strip()
    rel_path = str(payload.get("path") or "").strip()
    if not _GIT_SHA_RE.match(sha):
        raise HTTPException(status_code=400, detail="Invalid commit_hash")
    if not rel_path or ".." in rel_path.replace("\\", "/").split("/"):
        raise HTTPException(status_code=400, detail="Invalid file path")
    target_course = _resolve_target_course_id(payload.get("course_id"))
    workspace_dir = MaterialsManager._get_materials_dir(target_course)
    tracker = WorkspaceGitTracker(workspace_dir)
    try:
        new_sha = tracker.rollback_file_to(sha, rel_path)
    except WorkspaceGitError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    _sync_after_workspace_rollback(target_course)
    return {
        "status": "success",
        "course_id": target_course,
        "target_commit": sha,
        "path": rel_path,
        "rollback_commit": new_sha,
    }


@router.post("/rollback")
def rollback_curator_run(payload: Dict[str, Any] = Body(...)):
    """线性安全回滚某次整理操作，联动还原 SQLite 配置/术语并重刷 ChromaDB 向量索引。"""
    raw_id = payload.get("run_id")
    if raw_id is None or not str(raw_id).strip().isdigit():
        raise HTTPException(status_code=400, detail="Missing or invalid run_id")
    try:
        run = WorkspaceCurator.rollback_run(int(str(raw_id).strip()))
        if not run:
            raise HTTPException(status_code=404, detail="Curator run not found")
        return {"status": "success", "run": run}
    except HTTPException:
        raise
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
