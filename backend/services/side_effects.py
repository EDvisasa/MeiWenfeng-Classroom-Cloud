import os
import json
import logging
from typing import Dict, Any

from backend.database import get_db_connection
from backend.services.action_registry import SideEffectHandler, action_registry
from backend.services.character_state import CharacterStateManager

logger = logging.getLogger(__name__)

class SystemPassHandler(SideEffectHandler):
    def handle(self, attrs: Dict[str, Any], content: str):
        from backend.services.course_manager import (
            advance_course_progress_with_details,
            format_lesson_advance_hint,
            get_active_course_id,
        )

        course_id = attrs.get("course_id") or get_active_course_id()
        completed_lesson, next_lesson = advance_course_progress_with_details(course_id=course_id)
        logger.info(f"课程进度已通过 [SYSTEM_PASS] 自动推进 [course={course_id}]！")
        hint_text = format_lesson_advance_hint(completed_lesson, next_lesson)
        if not hint_text:
            return None
        return {
            "type": "system_hint",
            "icon": "check",
            "in_lesson": True,
            "course_id": course_id,
            "text": hint_text,
        }


def _resolve_plan_course_id(attrs: Dict[str, Any]) -> str:
    """Resolve target course ID for syllabus mutations, preferring active lesson or selected preview course."""
    from backend.services.course_manager import get_active_course_id, get_selected_course_id
    active_cid = get_active_course_id()
    return attrs.get("course_id") or (active_cid if active_cid != "default" else get_selected_course_id())


class ResetPendingSyllabusHandler(SideEffectHandler):
    def handle(self, attrs: Dict[str, Any], content: str) -> None:
        from backend.services.course_manager import clear_pending_syllabus
        course_id = _resolve_plan_course_id(attrs)
        deleted = clear_pending_syllabus(course_id=course_id)
        logger.info(f"已清空待修大纲以重新编排 [course={course_id}, deleted_pending={deleted}]")

class GlossaryHandler(SideEffectHandler):
    def handle(self, attrs: Dict[str, Any], content: str) -> None:
        term = attrs.get("term", "").strip()
        definition = content.strip()
        if not term:
            return

        from backend.services.course_manager import get_active_course, get_active_course_id
        from backend.services.glossary_manager import GlossaryManager

        course_id = attrs.get("course_id") or get_active_course_id()
        active_lesson = get_active_course(course_id)
        lesson_no = active_lesson.get("lesson_no") if active_lesson else None
        category = (attrs.get("category") or (active_lesson.get("phase") if active_lesson else "") or "").strip()

        # Classroom <glossary> always stores as scope='local' (allow_global=False) to protect global attention budget.
        saved = GlossaryManager.upsert_term(
            term=term,
            definition=definition,
            course_id=course_id,
            scope="local",
            category=category,
            lesson_no=lesson_no,
            allow_global=False,
            sync_json=True,
        )
        logger.info(f"术语已收录 [course={course_id}, lesson={lesson_no}]: {term}")
        return saved

class NewCourseHandler(SideEffectHandler):
    def handle(self, attrs: Dict[str, Any], content: str) -> None:
        phase = attrs.get("phase", "").strip()
        topic = attrs.get("topic", "").strip()
        if not phase or not topic:
            return
        from backend.services.course_manager import (
            append_to_syllabus,
            clear_pending_syllabus,
            sync_syllabus_markdown,
        )
        course_id = _resolve_plan_course_id(attrs)
        key_points = (attrs.get("points") or attrs.get("key_points") or "").strip()
        if attrs.get("_replace_pending_once"):
            clear_pending_syllabus(course_id=course_id)
        append_to_syllabus(phase, topic, course_id=course_id, key_points=key_points)
        logger.info(f"大纲已成功追加新课题 [course={course_id}]: {phase} - {topic}")
        sync_syllabus_markdown(course_id=course_id)

class ExplainerHandler(SideEffectHandler):
    def handle(self, attrs: Dict[str, Any], content: str) -> None:
        title = attrs.get("title", "").strip()
        content = content.strip()
        if not title: return

        safe_title = os.path.basename(title)
        if not safe_title: return
        if not safe_title.endswith(".md"):
            safe_title += ".md"

        from backend.services.course_manager import get_active_course_id
        course_id = attrs.get("course_id") or get_active_course_id()

        if hasattr(self, "base_dir"):
            docs_dir = self.base_dir
        else:
            from backend.services.materials_manager import MaterialsManager
            materials_base = MaterialsManager._get_materials_dir()
            if course_id and course_id != "default":
                docs_dir = os.path.join(materials_base, "courses", course_id, "References")
            else:
                docs_dir = os.path.join(materials_base, "References")

        os.makedirs(docs_dir, exist_ok=True)

        # In non-test environment, auto-associate with active course phase & topic
        if not hasattr(self, "base_dir"):
            try:
                from backend.services.course_manager import get_active_course
                active_course = get_active_course(course_id)
                if active_course:
                    phase = active_course.get("phase", "")
                    topic = active_course.get("topic", "")
                    
                    prefix = ""
                    if "一" in phase: prefix = "01_第一阶_"
                    elif "二" in phase: prefix = "02_第二阶_"
                    elif "三" in phase: prefix = "03_第三阶_"
                    elif "四" in phase: prefix = "04_第四阶_"
                    elif "五" in phase: prefix = "05_第五阶_"
                    elif "六" in phase: prefix = "06_第六阶_"
                    
                    if prefix and not safe_title.startswith(("01_", "02_", "03_", "04_", "05_", "06_")):
                        safe_title = f"{prefix}{safe_title}"

                    if not content.startswith("> **课程归属**"):
                        header = f"> **课程归属**：{phase} | **课题**：{topic}\n\n"
                        content = header + content
            except Exception as e:
                logger.warning(f"Failed to associate active course in ExplainerHandler: {e}")

        # Additional check: resolve absolute path and ensure it's still inside docs_dir
        filepath = os.path.abspath(os.path.join(docs_dir, safe_title))
        if not filepath.startswith(os.path.abspath(docs_dir)):
            logger.warning(f"Path traversal attempt blocked: {title}")
            return

        with open(filepath, "w", encoding="utf-8") as f:
            f.write(content)
        logger.info(f"长文参考讲义 Markdown 文件已落地生成: {filepath}")

        # Auto-sync newly written lecture reference into course-scoped RAG (ISSUE-70 / Bug #59)
        rel_key = f"References/{safe_title}"
        if not hasattr(self, "base_dir"):
            try:
                from backend.curator.rag_reindexer import sync_course_file

                sync_course_file(rel_key, content, course_id=course_id, dataset_name="Classroom_Knowledge")
            except Exception as e:
                logger.warning(f"Auto RAG sync failed for explainer {safe_title} [course={course_id}]: {e}")
        return rel_key

class PropertyUpdateHandler(SideEffectHandler):
    def handle(self, attrs: Dict[str, Any], content: str) -> None:
        affection_delta = int(attrs.get("affection_delta", 0))
        social_status_delta = int(attrs.get("social_status_delta", 0))
        social_skills_delta = int(attrs.get("social_skills_delta", 0))
        refractory_delta = int(attrs.get("refractory_delta", 0))

        is_climax = str(attrs.get("climax", "")).lower() in ("true", "1") or str(attrs.get("is_climax", "")).lower() in ("true", "1")

        set_refractory = attrs.get("set_refractory")
        if set_refractory is not None:
            set_refractory = int(set_refractory)
            # 大模型高潮触发规范为输出 set_refractory="10"
            # 此时路由至 trigger_climax 进行拟人生理累加 (10 -> 18 -> 24)，防止连战被降级覆盖
            if set_refractory == 10:
                CharacterStateManager.trigger_climax(intensity=10)
                set_refractory = None
        elif is_climax:
            CharacterStateManager.trigger_climax(intensity=10)

        set_affection = attrs.get("set_affection")
        if set_affection is not None:
            set_affection = int(set_affection)

        is_cooldown = str(attrs.get("is_cooldown", "")).lower() in ("true", "1")

        CharacterStateManager.modify_state(
            affection_delta=affection_delta,
            social_status_delta=social_status_delta,
            social_skills_delta=social_skills_delta,
            refractory_delta=refractory_delta,
            set_refractory=set_refractory,
            set_affection=set_affection,
            is_cooldown=is_cooldown,
            enforce_daily_cap=True
        )
        logger.info(f"动态属性已自动更新: {attrs}")

class FinalizeMissionHandler:
    def handle(self, attrs: dict, content: str):
        final_goal = attrs.get('goal', '默认研学目标')
        final_time = attrs.get('time', '每天1小时')
        final_constraints = attrs.get('constraints', '无')
        final_skill = attrs.get('skill', '零基础')
        course_id = attrs.get('course_id')
        if not course_id:
            import re
            slug = re.sub(r'[^a-zA-Z0-9_\-]', '_', final_goal.lower()).strip('_')
            slug = re.sub(r'_+', '_', slug)
            course_id = slug[:30] if slug else "default"

        from backend.services.mission_manager import MissionManager
        MissionManager.finalize_draft(
            final_goal=final_goal,
            final_time=final_time,
            final_constraints=final_constraints,
            final_skill=final_skill,
            course_id=course_id,
            course_name=final_goal[:30]
        )


class LdrRecordHandler:
    """Mistake-driven LDR writer with hard guardrail against routine-pass quiz noise."""

    def handle(self, attrs: dict, content: str):
        if attrs.get("_quiz_is_correct") is True:
            logger.info("Skipping <ldr_record> because current quiz submission was correct (mistake-driven guardrail).")
            return None

        misconception = (attrs.get("misconception") or content or "").strip()
        if not misconception:
            return None

        from backend.services.course_manager import get_active_course, get_active_course_id
        from backend.services.ldr_manager import LDRManager

        course_id = attrs.get("course_id") or get_active_course_id()
        active_lesson = get_active_course(course_id)
        topic = (attrs.get("topic") or (active_lesson.get("topic") if active_lesson else "") or "课堂易错点").strip()
        correction = (attrs.get("correction") or attrs.get("implications") or "").strip()
        evidence = (attrs.get("evidence") or "").strip()
        raw_lno = attrs.get("lesson_no")
        lesson_no = int(raw_lno) if raw_lno and str(raw_lno).isdigit() else (active_lesson.get("lesson_no") if active_lesson else None)

        res = LDRManager.record_misconception(
            course_id=course_id,
            topic=topic,
            misconception=misconception,
            correction=correction,
            evidence=evidence,
            lesson_no=lesson_no,
        )
        logger.info(f"Recorded mistake-driven LDR #{res['id']} for course={course_id} (stage={res['review_stage']})")
        return res


class LdrReviewHandler:
    """Spaced-repetition review outcome handler with per-turn idempotency."""

    def handle(self, attrs: dict, content: str):
        raw_id = attrs.get("id") or attrs.get("ldr_id")
        if not raw_id or not str(raw_id).strip().isdigit():
            return None
        ldr_id = int(str(raw_id).strip())

        already_reviewed = attrs.get("_already_reviewed_ldr_ids")
        if isinstance(already_reviewed, set) and ldr_id in already_reviewed:
            logger.info(f"Skipping duplicate <ldr_review id='{ldr_id}'> already processed in this turn.")
            return None

        result_str = (attrs.get("result") or attrs.get("outcome") or "").strip().lower()
        if result_str in ("pass", "passed", "true", "correct", "1"):
            passed = True
        elif result_str in ("fail", "failed", "false", "wrong", "0"):
            passed = False
        else:
            return None

        from backend.services.ldr_manager import LDRManager
        res = LDRManager.record_review_outcome(ldr_id, passed=passed)
        if isinstance(already_reviewed, set):
            already_reviewed.add(ldr_id)
        logger.info(f"Processed <ldr_review id='{ldr_id}' result='{result_str}'> -> {res}")
        return res


class AssignHomeworkHandler:
    """Creates a negotiated homework assignment after explicit student confirmation (ISSUE-73)."""

    def handle(self, attrs: dict, content: str):
        title = (attrs.get("title") or "").strip()
        requirements = (attrs.get("requirements") or content or "").strip()
        if not title and not requirements:
            return None

        from backend.services.course_manager import get_active_course, get_active_course_id
        from backend.services.assignment_manager import AssignmentManager

        course_id = attrs.get("course_id") or get_active_course_id()
        active_lesson = get_active_course(course_id)
        raw_lno = attrs.get("lesson_no")
        lesson_no = int(raw_lno) if raw_lno and str(raw_lno).isdigit() else (active_lesson.get("lesson_no") if active_lesson else 1)
        entry_file = attrs.get("entry_file") or attrs.get("file")

        hw = AssignmentManager.create_assignment(
            course_id=course_id,
            lesson_no=lesson_no,
            title=title or f"课时 {lesson_no} 综合实战作业",
            requirements=requirements,
            entry_file=entry_file,
        )
        logger.info(f"Created negotiated assignment #{hw['id']} ({hw['entry_file']}) for course={course_id}")
        return {
            "type": "system_hint",
            "icon": "book",
            "hint_kind": "homework_assigned",
            "text": f"已建立课后作业：{hw['title']}（草稿文件：{hw['entry_file']}）",
            "course_id": course_id,
            "assignment_id": hw["id"],
        }


class UpdateHomeworkHandler:
    """Updates negotiated homework requirements or cancels an assignment (ISSUE-73)."""

    def handle(self, attrs: dict, content: str):
        raw_id = attrs.get("id") or attrs.get("assignment_id")
        if not raw_id or not str(raw_id).strip().isdigit():
            return None
        aid = int(str(raw_id).strip())
        from backend.services.assignment_manager import AssignmentManager

        updated = AssignmentManager.update_assignment(
            aid,
            requirements=attrs.get("requirements"),
            title=attrs.get("title"),
            status=attrs.get("status"),
        )
        if not updated:
            return None
        logger.info(f"Updated assignment #{aid}: status={updated['status']}")
        return {
            "type": "system_hint",
            "icon": "book",
            "hint_kind": "homework_updated",
            "text": f"作业「{updated['title']}」状态已更新为：{updated['status']}",
            "course_id": updated["course_id"],
            "assignment_id": updated["id"],
        }


class GradeHomeworkHandler:
    """Records AI homework grading outcome and archives verified summary into Lessons/XX.md (ISSUE-73)."""

    def handle(self, attrs: dict, content: str):
        raw_id = attrs.get("id") or attrs.get("assignment_id")
        if not raw_id or not str(raw_id).strip().isdigit():
            return None
        aid = int(str(raw_id).strip())
        status = (attrs.get("status") or "").strip().lower()
        if status not in ("verified", "revision_needed"):
            return None
        summary = (attrs.get("summary") or attrs.get("feedback") or content or "").strip()

        from backend.services.assignment_manager import AssignmentManager
        graded = AssignmentManager.grade_assignment(aid, status=status, feedback_summary=summary)
        if not graded:
            return None
        logger.info(f"Graded assignment #{aid} -> {status}")
        msg = (
            f"作业「{graded['title']}」已通过验收，评语已归档至课时 {graded['lesson_no']} 档案。"
            if status == "verified"
            else f"作业「{graded['title']}」需进一步修改，请在待办卡片点击打开完善后重新提交。"
        )
        return {
            "type": "system_hint",
            "icon": "book",
            "hint_kind": "homework_graded",
            "text": msg,
            "course_id": graded["course_id"],
            "assignment_id": graded["id"],
        }


# Register handlers
action_registry.register("system_pass", SystemPassHandler())
action_registry.register("reset_pending_syllabus", ResetPendingSyllabusHandler())
action_registry.register("glossary", GlossaryHandler())
action_registry.register("new_course", NewCourseHandler())
action_registry.register("explainer", ExplainerHandler())
action_registry.register("property_update", PropertyUpdateHandler())
action_registry.register("finalize_mission", FinalizeMissionHandler())
action_registry.register("ldr_record", LdrRecordHandler())
action_registry.register("ldr_review", LdrReviewHandler())
action_registry.register("assign_homework", AssignHomeworkHandler())
action_registry.register("update_homework", UpdateHomeworkHandler())
action_registry.register("grade_homework", GradeHomeworkHandler())