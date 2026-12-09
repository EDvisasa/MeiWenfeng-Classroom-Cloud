"""
Independent Academic Curator REST Router (PLAN-05 / ISSUE-74).

Exposes:
- POST /api/curator/organize
- POST /api/curator/settings
- GET  /api/curator/runs
- GET  /api/curator/runs/{run_id}/diff
- POST /api/curator/rollback
"""

from typing import Any, Dict, Optional
from fastapi import APIRouter, Body, HTTPException

from backend.curator.service import WorkspaceCurator

router = APIRouter(prefix="/api/curator", tags=["curator"])


def _resolve_target_course_id(explicit_course_id: Optional[str]) -> str:
    if explicit_course_id and explicit_course_id.strip():
        return explicit_course_id.strip()
    from backend.services.course_manager import get_active_course_id, get_selected_course_id, is_in_lesson
    return get_active_course_id() if is_in_lesson() else get_selected_course_id()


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
