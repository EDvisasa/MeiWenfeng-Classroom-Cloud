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

from backend.curator.agent import CuratorAgentRunner, request_curator_stop
from backend.curator.git_tracker import WorkspaceGitTracker
from backend.curator.service import WorkspaceCurator
from backend.services.materials_manager import MaterialsManager

router = APIRouter(prefix="/api/curator", tags=["curator"])
_GIT_SHA_RE = re.compile(r"^[0-9a-fA-F]{6,40}$")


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

    def event_generator():
        try:
            for event in CuratorAgentRunner.run_stream(
                course_id=course_id,
                mode=mode,
                instruction=instruction,
                max_iterations=max_iterations,
            ):
                yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
        except Exception as exc:
            err_evt = {"type": "error", "text": f"{type(exc).__name__}: {exc}"}
            yield f"data: {json.dumps(err_evt, ensure_ascii=False)}\n\n"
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
