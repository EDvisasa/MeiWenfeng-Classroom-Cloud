import os
import logging
from fastapi import APIRouter, HTTPException, Body, BackgroundTasks
from typing import Dict, Any, Optional
from backend.database import get_db_connection
from backend.services.mission_manager import MissionManager
from backend.services.materials_manager import MaterialsManager
from backend.services.rag_factory import get_rag_client

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/chat", tags=["course", "status", "materials"])

@router.get("/status")
def get_status_summary():
    """获取右侧状态栏所需的课程进度、Mission状态和好感度数据"""
    try:
        conn = get_db_connection()
        cursor = conn.cursor()

        # 获取好感度与动态属性
        cursor.execute("SELECT value, social_status, social_skills, refractory_period FROM affection WHERE id = 1")
        aff_row = cursor.fetchone()
        affection = aff_row["value"] if aff_row else 50
        social_status = aff_row["social_status"] if aff_row else 50
        social_skills = aff_row["social_skills"] if aff_row else 50
        refractory_period = aff_row["refractory_period"] if aff_row else 0

        # 获取当前激活的模型
        cursor.execute("SELECT name, selected_model_id FROM model_config WHERE is_active = 1 LIMIT 1")
        model_row = cursor.fetchone()
        active_model = model_row["name"] if model_row else "未设置"
        active_sub_model = model_row["selected_model_id"] if model_row and model_row["selected_model_id"] else None

        conn.close()
        
        from backend.services.course_manager import (
            get_course_state,
            list_courses as db_list_courses,
            get_active_course,
            list_course_progress,
        )
        course_state = get_course_state()
        selected_course_id = course_state["selected_course_id"]
        active_course_id = course_state["active_course_id"]
        is_in_lesson = course_state["is_in_lesson"]
        display_course_id = active_course_id if is_in_lesson else selected_course_id

        from backend.services.course_manager import list_unified_courses
        courses = list_unified_courses()
        active_lesson = get_active_course(display_course_id)
        course_progress = list_course_progress(display_course_id)

        # 获取 Mission 相关状态（平时预览所选课题，上课时展示并锁定活跃课题）
        active_draft = MissionManager.get_active_draft()
        user_mission = MissionManager.get_user_mission(display_course_id)
        parsed_mission = MissionManager.parse_mission_markdown(user_mission)
        
        # 获取知识树（聚焦在当前展示课题）
        knowledge_tree = MaterialsManager.build_knowledge_tree(course_id=display_course_id)

        # 获取当前展示课题的未完成待办作业 (ISSUE-73)
        from backend.services.assignment_manager import AssignmentManager
        pending_hw = AssignmentManager.get_pending_summary(display_course_id)

        return {
            "affection": affection,
            "social_status": social_status,
            "social_skills": social_skills,
            "refractory_period": refractory_period,
            "active_model": active_model,
            "active_sub_model": active_sub_model,
            "selected_course_id": selected_course_id,
            "active_course_id": active_course_id,
            "is_in_lesson": is_in_lesson,
            "courses": courses,
            "active_lesson": active_lesson,
            "course_progress": course_progress,
            "assignments": pending_hw["items"],
            "assignment_backlog_blocked": pending_hw["is_blocked"],
            "mission": {
                "current_mission": user_mission,
                "parsed_goal": parsed_mission.get("goal") or user_mission,
                "time_budget": parsed_mission.get("time_budget", ""),
                "constraints": parsed_mission.get("constraints", ""),
                "skill_level": parsed_mission.get("skill_level", ""),
                "is_drafting": active_draft is not None,
                "draft_details": active_draft
            },
            "knowledge_tree": knowledge_tree
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/course/select")
def select_course_preview(payload: Dict[str, Any] = Body(...)):
    """在未上课状态下切换右边栏选定/预览课题（不改变资料归档指针 active_course_id）。"""
    from backend.services.course_manager import get_course_state, is_in_lesson, set_selected_course_id

    if is_in_lesson():
        raise HTTPException(
            status_code=409,
            detail="当前正在上课锁定中，请先输入 /end_lesson 下课解锁后再切换课题",
        )
    course_id = payload.get("course_id", "default")
    set_selected_course_id(course_id)
    state = get_course_state()
    return {"status": "success", **state}


@router.post("/course/active")
def switch_active_course(payload: Dict[str, Any] = Body(...)):
    """切换当前全局活跃课程（受上课锁保护，Bug #64 / ISSUE-74）"""
    course_id = payload.get("course_id", "default")
    from backend.services.course_manager import get_active_course_id, is_in_lesson, set_active_course_id
    if is_in_lesson() and course_id != get_active_course_id():
        raise HTTPException(
            status_code=409,
            detail="当前正在上课锁定中，请先输入 /end_lesson 下课解锁后再切换活跃课程",
        )
    set_active_course_id(course_id)
    return {"status": "success", "active_course_id": course_id}


@router.post("/course/lesson/select")
def select_course_lesson(payload: Dict[str, Any] = Body(...)):
    """切换当前课题下的指定课时为 active（点击哪个上哪个），并同步 syllabus.md。"""
    from backend.services.course_manager import activate_lesson, get_course_state

    state = get_course_state()
    requested_cid = payload.get("course_id")
    if state["is_in_lesson"] and requested_cid and requested_cid != state["active_course_id"]:
        raise HTTPException(
            status_code=409,
            detail="当前正在上课锁定中，请先输入 /end_lesson 下课解锁后再切换其他课题的课时",
        )

    target_cid = requested_cid or (state["active_course_id"] if state["is_in_lesson"] else state["selected_course_id"])
    lesson_id = payload.get("lesson_id")
    lesson_no = payload.get("lesson_no")
    if lesson_id is None and lesson_no is None:
        raise HTTPException(status_code=400, detail="Missing lesson_id or lesson_no")

    activated = activate_lesson(course_id=target_cid, lesson_id=lesson_id, lesson_no=lesson_no)
    if not activated:
        raise HTTPException(status_code=404, detail="未找到对应的课程课时")

    updated_state = get_course_state()
    return {"status": "success", "course_id": target_cid, "lesson": activated, **updated_state}


@router.get("/course/ldrs")
def list_course_ldrs(course_id: Optional[str] = None):
    """列出指定课程的易错点与 5 阶间隔复习记录 (ISSUE-72)。"""
    from backend.services.course_manager import get_active_course_id, get_selected_course_id, is_in_lesson
    from backend.services.ldr_manager import LDRManager

    target_cid = course_id or (get_active_course_id() if is_in_lesson() else get_selected_course_id())
    try:
        ldrs = LDRManager.list_ldrs(target_cid, include_archived=False)
        return {"course_id": target_cid, "ldrs": ldrs}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/course/ldrs/{ldr_id}/dismiss")
def dismiss_course_ldr(ldr_id: int):
    """一键取消/忽略被 AI 误判记录的 LDR，使其不再参与间隔复习调度。"""
    from backend.services.ldr_manager import LDRManager

    updated = LDRManager.dismiss_ldr(ldr_id)
    if not updated:
        raise HTTPException(status_code=404, detail="LDR record not found")
    return {"status": "success", "ldr": updated}


@router.post("/course/ldrs/{ldr_id}/restore")
def restore_course_ldr(ldr_id: int):
    """恢复误取消的 LDR，重新纳入间隔复习调度。"""
    from backend.services.ldr_manager import LDRManager

    updated = LDRManager.restore_ldr(ldr_id)
    if not updated:
        raise HTTPException(status_code=404, detail="LDR record not found")
    return {"status": "success", "ldr": updated}


@router.get("/course/assignments")
def list_course_assignments(course_id: Optional[str] = None, only_pending: bool = False):
    """列出指定课程的协商式课后作业列表与滞留状态 (ISSUE-73)。"""
    from backend.services.course_manager import get_active_course_id, get_selected_course_id, is_in_lesson
    from backend.services.assignment_manager import AssignmentManager

    target_cid = course_id or (get_active_course_id() if is_in_lesson() else get_selected_course_id())
    try:
        items = AssignmentManager.list_assignments(target_cid, only_pending=only_pending)
        pending = AssignmentManager.get_pending_summary(target_cid)
        return {
            "course_id": target_cid,
            "assignments": items,
            "pending_count": pending["count"],
            "is_blocked": pending["is_blocked"],
            "threshold": pending["threshold"],
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/course/assignments/{assignment_id}/submit")
def submit_course_assignment(assignment_id: int):
    """标记作业为已提交并返回精确 /submit 批改触发指令。"""
    from backend.services.assignment_manager import AssignmentManager

    updated = AssignmentManager.submit_assignment(assignment_id)
    if not updated:
        raise HTTPException(status_code=404, detail="Assignment not found")
    submit_cmd = f"/submit [assignment_id={updated['id']}] {updated['entry_file']}\n我已完成并提交了作业「{updated['title']}」，请用 read_file 检查并批改。"
    return {"status": "success", "assignment": updated, "submit_command": submit_cmd}


@router.post("/course/assignments/{assignment_id}/cancel")
def cancel_course_assignment(assignment_id: int):
    """取消指定待办作业。"""
    from backend.services.assignment_manager import AssignmentManager

    updated = AssignmentManager.cancel_assignment(assignment_id)
    if not updated:
        raise HTTPException(status_code=404, detail="Assignment not found")
    return {"status": "success", "assignment": updated}


@router.post("/course/lesson/user_summary")
def save_lesson_user_summary(payload: Dict[str, Any] = Body(...)):
    """用户点击草案卡按钮后，受控写入本讲 Lessons/XX.md 的 USER_OWNED 区域并记录 Git 快照 (ISSUE-73)。"""
    from backend.services.course_manager import (
        get_active_course,
        get_active_course_id,
        get_selected_course_id,
        is_in_lesson,
        list_course_progress,
    )
    from backend.curator.lesson_doc import update_user_owned_section
    from backend.curator.git_tracker import WorkspaceGitTracker

    content = (payload.get("content") or "").strip()
    if not content:
        raise HTTPException(status_code=400, detail="Summary content cannot be empty")

    target_cid = payload.get("course_id") or (get_active_course_id() if is_in_lesson() else get_selected_course_id())
    mode = (payload.get("mode") or "append").strip().lower()
    if mode not in ("append", "replace"):
        mode = "append"

    active_lesson = get_active_course(target_cid)
    lesson_no = payload.get("lesson_no") or (active_lesson.get("lesson_no") if active_lesson else 1)
    lesson_no = int(lesson_no)

    topic = (payload.get("topic") or "").strip()
    phase = ""
    key_points = ""
    for row in list_course_progress(target_cid):
        if int(row.get("lesson_no") or 0) == lesson_no:
            topic = topic or (row.get("topic") or f"课时 {lesson_no}")
            phase = row.get("phase") or ""
            key_points = row.get("key_points") or ""
            break
    if not topic:
        topic = (active_lesson.get("topic") if active_lesson else f"课时 {lesson_no}")

    try:
        abs_path = update_user_owned_section(
            course_id=target_cid,
            lesson_no=lesson_no,
            topic=topic,
            user_markdown=content,
            mode=mode,
            phase=phase,
            key_points=key_points,
        )
        course_dir = MaterialsManager._get_materials_dir(target_cid)
        rel_path = os.path.relpath(abs_path, course_dir).replace("\\", "/")
        try:
            WorkspaceGitTracker(course_dir).commit_changes(f"lesson: save user summary to {rel_path}")
        except Exception as ge:
            logger.debug(f"Git snapshot skipped on user summary save: {ge}")
        return {"status": "success", "course_id": target_cid, "lesson_no": lesson_no, "path": rel_path}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/materials/courses")
def list_courses():
    """获取所有可用课程项目列表（统一合并 SQLite 与磁盘课程目录，Bug #64 / ISSUE-74）"""
    try:
        from backend.services.course_manager import list_unified_courses
        courses = list_unified_courses()
        return {"courses": courses}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/materials/courses/create")
def create_course(payload: Dict[str, Any] = Body(...)):
    """创建新的分课程项目隔离目录及标准子文件夹"""
    from backend.services.course_manager import create_course as db_create_course

    course_id = payload.get("course_id")
    name = payload.get("name")
    if not course_id:
        raise HTTPException(status_code=400, detail="Missing course_id")
    try:
        course = MaterialsManager.create_course(course_id, name)
        db_create_course(course["id"], course["name"])
        return {"status": "success", "course": course}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/materials/tree")
def get_materials_tree(course_id: Optional[str] = None):
    """获取指定课程的知识与微课目录大纲树"""
    try:
        tree = MaterialsManager.build_knowledge_tree(course_id=course_id)
        return {"knowledge_tree": tree, "course_id": course_id or "default"}
    except ValueError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/materials/content")
def get_material(path: str, course_id: Optional[str] = None):
    """获取指定课程下的 Markdown 文件内容"""
    try:
        content = MaterialsManager.get_material_content(path, course_id=course_id)
        return {"content": content, "path": path, "course_id": course_id or "default"}
    except ValueError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/materials/save")
def save_material(payload: Dict[str, Any] = Body(...), background_tasks: BackgroundTasks = None):
    """保存指定课程下的文档内容；Settings/ 双向同步 SQLite + Git 快照，其余文档异步同步 RAG"""
    path = payload.get("path")
    content = payload.get("content")
    course_id = payload.get("course_id")
    if not path or content is None:
        raise HTTPException(status_code=400, detail="Missing path or content")

    norm_path = path.replace("\\", "/").strip().lstrip("/")
    target_cid = course_id or "default"
    is_settings_mission = norm_path == "Settings/user_mission.md"
    is_settings_glossary = norm_path == "Settings/glossary.json"
    is_lesson_doc = norm_path.startswith("Lessons/")

    try:
        # Validate glossary JSON strictly BEFORE persisting to disk
        if is_settings_glossary:
            from backend.services.glossary_manager import GlossaryManager

            try:
                GlossaryManager.sync_from_json(target_cid, content)
            except ValueError as json_err:
                raise HTTPException(status_code=400, detail=str(json_err))

        MaterialsManager.save_material_content(path, content, course_id=course_id)

        if is_settings_mission:
            MissionManager.upsert_user_mission(target_cid, content)

        # Record local workspace git snapshot for Settings/ & Lessons/ edits (ISSUE-71)
        if is_settings_mission or is_settings_glossary or is_lesson_doc:
            try:
                from backend.curator.git_tracker import WorkspaceGitTracker

                tracker = WorkspaceGitTracker(MaterialsManager._get_materials_dir(target_cid))
                tracker.commit_changes(f"Save {target_cid}/{norm_path}")
            except Exception:
                pass

        # Settings/ are injected directly into context (<course_settings> / <course_glossary>), never duplicated into RAG
        if background_tasks and not (is_settings_mission or is_settings_glossary):
            try:
                from backend.curator.rag_reindexer import call_sync_knowledge

                rag_client = get_rag_client()
                rag_key = f"{course_id}/{path}" if course_id and course_id != "default" else path
                background_tasks.add_task(
                    call_sync_knowledge,
                    rag_client,
                    {rag_key: content},
                    "Classroom_Knowledge",
                    target_cid,
                )
            except Exception:
                pass
        return {"status": "success", "message": "Material saved and synced", "course_id": target_cid}
    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/materials/delete")
def delete_material(payload: Dict[str, Any] = Body(...)):
    """删除指定课程下 References/、Sandbox/、Lessons/ 内的文档，并同步清理 ChromaDB 切片与记录工作区 Git 快照。"""
    path = payload.get("path")
    course_id = payload.get("course_id")
    if not path:
        raise HTTPException(status_code=400, detail="Missing path")

    target_cid = course_id or "default"
    try:
        norm_path = MaterialsManager.delete_material(path, course_id=course_id)

        removed_chunks = 0
        try:
            from backend.curator.rag_reindexer import remove_course_file

            removed_chunks = remove_course_file(
                norm_path,
                course_id=target_cid,
                dataset_name="Classroom_Knowledge",
            )
        except Exception as rag_err:
            logger.warning(f"Failed to remove ChromaDB chunks for {target_cid}/{norm_path}: {rag_err}")

        git_commit = None
        try:
            from backend.curator.git_tracker import WorkspaceGitTracker

            tracker = WorkspaceGitTracker(MaterialsManager._get_materials_dir(target_cid))
            git_commit = tracker.commit_changes(f"Delete {target_cid}/{norm_path}")
        except Exception as git_err:
            logger.warning(f"Failed to record workspace git commit for delete {target_cid}/{norm_path}: {git_err}")

        return {
            "status": "success",
            "path": norm_path,
            "course_id": target_cid,
            "removed_chunks": removed_chunks,
            "git_commit": git_commit,
        }
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/update_affection")
def update_affection(payload: Dict[str, Any] = Body(...)):
    """更新好感度值及动态属性值"""
    delta = payload.get("delta", 0)
    social_status_delta = payload.get("social_status_delta", 0)
    social_skills_delta = payload.get("social_skills_delta", 0)
    refractory_delta = payload.get("refractory_delta", 0)
    set_refractory = payload.get("set_refractory", None)

    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT value, social_status, social_skills, refractory_period FROM affection WHERE id = 1")
        row = cursor.fetchone()
        if not row:
            cursor.execute("INSERT INTO affection (id, value, social_status, social_skills, refractory_period, last_updated) VALUES (1, 50, 50, 50, 0, datetime('now'))")
            current = 50
            cur_social_status = 50
            cur_social_skills = 50
            cur_refractory = 0
        else:
            current = row["value"]
            cur_social_status = row["social_status"]
            cur_social_skills = row["social_skills"]
            cur_refractory = row["refractory_period"]

        new_val = max(0, min(100, current + delta))
        new_social_status = max(0, min(100, cur_social_status + social_status_delta))
        new_social_skills = max(0, min(100, cur_social_skills + social_skills_delta))

        if set_refractory is not None:
            new_refractory = set_refractory
        else:
            new_refractory = max(0, cur_refractory + refractory_delta)

        cursor.execute("UPDATE affection SET value = ?, social_status = ?, social_skills = ?, refractory_period = ?, last_updated = datetime('now') WHERE id = 1", (new_val, new_social_status, new_social_skills, new_refractory))
        conn.commit()
        conn.close()
        return {
            "status": "success",
            "affection": new_val,
            "social_status": new_social_status,
            "social_skills": new_social_skills,
            "refractory_period": new_refractory
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
