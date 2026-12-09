import os
import pytest

from backend.services.materials_manager import MaterialsManager
from backend.services.course_manager import create_course, append_to_syllabus, ensure_active_lesson
from backend.curator.lesson_doc import USER_OWNED_START, USER_OWNED_END, upsert_lesson_document
from backend.curator.git_tracker import WorkspaceGitTracker


def test_assignment_lifecycle_starter_file_grading_writeback_and_backlog_threshold(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [ISSUE-73 Slice 2]:
    1. create_assignment writes DB row + starter file under Sandbox/lesson_XX/ + Git commit.
    2. Cross-lesson grading (verified) writes progress, requirements, feedback_summary & sandbox path
       back to the assignment's ORIGINAL Lessons/XX.md AI_MANAGED block while preserving USER_OWNED byte-for-byte.
    3. Pending backlog count tracks active/submitted/revision_needed; >= 3 sets is_blocked=True;
       updating/cancelling/verifying drops count below 3 and clears is_blocked.
    4. update_user_owned_section writes user summary into USER_OWNED without touching AI_MANAGED.
    """
    from backend.services.assignment_manager import AssignmentManager
    from backend.curator.lesson_doc import update_user_owned_section

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))

    cid = "course_hw_lifecycle"
    create_course(cid, "作业闭环测试课")
    append_to_syllabus("Phase 1", "函数抽象与模块化", course_id=cid, key_points="单一职责;接口边界")
    append_to_syllabus("Phase 1", "数据结构实战", course_id=cid, key_points="链表;哈希表")
    ensure_active_lesson(cid)

    # Seed custom user notes inside Lesson 1 USER_OWNED
    lesson1_path = upsert_lesson_document(
        course_id=cid,
        lesson_no=1,
        topic="函数抽象与模块化",
        phase="Phase 1",
        key_points="单一职责;接口边界",
    )
    user_note = "\n## 3. 我的知识总结与知识框图\n- 人类手写核心框图：绝不可丢失！\n"
    update_user_owned_section(
        course_id=cid,
        lesson_no=1,
        topic="函数抽象与模块化",
        user_markdown=user_note,
        mode="replace",
    )
    assert "人类手写核心框图：绝不可丢失！" in open(lesson1_path, "r", encoding="utf-8").read()

    # 1. Create HW #1 for Lesson 1 (.py code assignment)
    hw1 = AssignmentManager.create_assignment(
        course_id=cid,
        lesson_no=1,
        title="实现带边界检查的分页器",
        requirements="1. 支持页码越界裁剪\n2. 编写 3 个断言测试",
        entry_file="lesson_01/paginator.py",
    )
    assert hw1["status"] == "assigned"
    assert hw1["sandbox_dir"] == "Sandbox/lesson_01"
    assert hw1["entry_file"] == "Sandbox/lesson_01/paginator.py"

    starter_path = tmp_path / "courses" / cid / "Sandbox" / "lesson_01" / "paginator.py"
    assert starter_path.exists()
    assert "实现带边界检查的分页器" in starter_path.read_text(encoding="utf-8")

    # 2. Submit & grade revision_needed -> stays in pending backlog
    sub1 = AssignmentManager.submit_assignment(hw1["id"])
    assert sub1["status"] == "submitted"
    rev1 = AssignmentManager.grade_assignment(hw1["id"], status="revision_needed", feedback_summary="边界 page=0 漏处理")
    assert rev1["status"] == "revision_needed"
    assert rev1["feedback_summary"] == "边界 page=0 漏处理"

    # 3. Create 2 more assignments -> pending count hits 3 -> backlog blocked!
    hw2 = AssignmentManager.create_assignment(course_id=cid, lesson_no=2, title="案例推演作业A", requirements="分析案例A")
    hw3 = AssignmentManager.create_assignment(course_id=cid, lesson_no=2, title="案例推演作业B", requirements="分析案例B")
    summary_3 = AssignmentManager.get_pending_summary(cid)
    assert summary_3["count"] == 3
    assert summary_3["is_blocked"] is True

    # Negotiate & lighten hw2 requirements, cancel hw3 -> count drops to 2 -> unblocked
    upd2 = AssignmentManager.update_assignment(hw2["id"], requirements="精简版：只做第一问")
    assert "精简版" in upd2["requirements"]
    can3 = AssignmentManager.cancel_assignment(hw3["id"])
    assert can3["status"] == "cancelled"

    summary_2 = AssignmentManager.get_pending_summary(cid)
    assert summary_2["count"] == 2
    assert summary_2["is_blocked"] is False

    # 4. Verify hw1 -> automatically writes back to Lesson 1 Lessons/01_*.md AI_MANAGED & preserves USER_OWNED byte-for-byte
    ver1 = AssignmentManager.grade_assignment(
        hw1["id"],
        status="verified",
        feedback_summary="边界处理严谨，测试覆盖完整，通过验收。",
    )
    assert ver1["status"] == "verified"

    final_doc = open(lesson1_path, "r", encoding="utf-8").read()
    assert "实现带边界检查的分页器" in final_doc
    assert "边界处理严谨，测试覆盖完整，通过验收。" in final_doc
    assert "Sandbox/lesson_01/paginator.py" in final_doc
    # USER_OWNED preserved intact!
    assert "人类手写核心框图：绝不可丢失！" in final_doc
    # Sandbox draft file preserved (not deleted)
    assert starter_path.exists()

    # Git commits recorded in course workspace
    tracker = WorkspaceGitTracker(str(tmp_path / "courses" / cid))
    assert len(tracker.list_commits(limit=10)) >= 2


def test_homework_pipeline_tags_and_backlog_context_injection(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [ISSUE-73 Slice 3]:
    1. ResponsePipeline intercepts <assign_homework>, <update_homework>, <grade_homework> and updates DB + Lessons/XX.md.
    2. In-lesson context injects <course_assignments>:
       - 1-2 pending: soft reminder mode (no backlog block).
       - >= 3 pending: backlog block directive forbidding <system_pass /> until reduced < 3.
       - Off-class: ZERO <course_assignments>.
    3. /submit with assignment_id injects exact entry_file & read_file + <grade_homework> grading contract.
    """
    from unittest.mock import patch
    from fastapi.responses import StreamingResponse
    from backend.services.assignment_manager import AssignmentManager
    from backend.services.course_manager import enter_lesson_lock, exit_lesson_lock
    from backend.services.response_pipeline import ResponsePipeline
    from backend.services.action_registry import action_registry
    from backend.services.context_manager import build_base_system_prompt
    from backend.services.slash_handler import handle_slash_command
    from backend.services.memory_search_engine import strip_internal_tags
    import backend.services.side_effects  # ensure registered

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))

    cid = "course_hw_pipe"
    create_course(cid, "作业管线测试课")
    append_to_syllabus("Phase 1", "第一讲：命理基础", course_id=cid, key_points="干支;五行")
    append_to_syllabus("Phase 1", "第二讲：格局分析", course_id=cid, key_points="月令;用神")
    ensure_active_lesson(cid)
    enter_lesson_lock(cid)

    # 1. AI emits <assign_homework> after user confirmed
    pipe1 = ResponsePipeline(registry=action_registry, auto_summarize=False)
    pipe1.original_user_msg = "好，就按这个难度留作业吧"
    list(pipe1.process_stream([
        '那好，我为你建好这份练习单。<assign_homework title="十神案例推演" requirements="任选一个命例列出十神" entry_file="lesson_01/bazi_case.md" />'
    ]))
    pending = AssignmentManager.list_assignments(cid, only_pending=True)
    assert len(pending) == 1
    hw_id = pending[0]["id"]
    assert pending[0]["entry_file"] == "Sandbox/lesson_01/bazi_case.md"

    # 2. Context with 1 pending -> soft reminder, NOT blocked
    bundle_1, _, _ = build_base_system_prompt(last_user_msg="继续上课", atmosphere_mode="study")
    assert "<course_assignments" in bundle_1.dynamic_tail
    assert "十神案例推演" in bundle_1.dynamic_tail
    assert "BACKLOG LIMIT REACHED" not in bundle_1.dynamic_tail
    # Verify 3-step end-of-lesson cadence is present
    assert "<lesson_summary_draft" in bundle_1.dynamic_tail

    # Add 2 more pending -> count == 3 -> BACKLOG LIMIT REACHED
    hw2 = AssignmentManager.create_assignment(cid, 1, "作业2", "要求2")
    hw3 = AssignmentManager.create_assignment(cid, 1, "作业3", "要求3")
    bundle_3, _, _ = build_base_system_prompt(last_user_msg="进下一讲吧", atmosphere_mode="study")
    assert "BACKLOG LIMIT REACHED" in bundle_3.dynamic_tail

    # Off-class -> ZERO <course_assignments>
    exit_lesson_lock()
    bundle_off, _, _ = build_base_system_prompt(last_user_msg="晚安", atmosphere_mode="daily")
    assert "<course_assignments" not in bundle_off.dynamic_tail

    # Re-enter lesson, test <update_homework> negotiation + <grade_homework> verification
    enter_lesson_lock(cid)
    pipe2 = ResponsePipeline(registry=action_registry, auto_summarize=False)
    pipe2.original_user_msg = "作业3先取消吧，作业1我交上去了"
    list(pipe2.process_stream([
        f'行，作业3我先帮你取消，作业1我看过了很扎实！<update_homework id="{hw3["id"]}" status="cancelled" /><grade_homework id="{hw_id}" status="verified" summary="十神标注准确，逻辑清楚" />'
    ]))
    assert AssignmentManager.get_by_id(hw3["id"])["status"] == "cancelled"
    assert AssignmentManager.get_by_id(hw_id)["status"] == "verified"
    assert AssignmentManager.get_pending_summary(cid)["count"] == 1  # only hw2 left

    # 3. /submit with assignment_id injects exact entry_file & read_file grading contract
    captured = {}
    def fake_stream(last_user_msg, cleaned_messages, persona_type, system_injection, **kwargs):
        captured["injection"] = system_injection
        return StreamingResponse(iter(["data: {}\n\n"]), media_type="text/event-stream")

    with patch("backend.services.slash_handler._stream_normal_chat_with_injection", side_effect=fake_stream):
        handle_slash_command(
            "/submit",
            payload={"persona": "default", "atmosphere_mode": "study"},
            last_user_msg=f"/submit [assignment_id={hw2['id']}] {hw2['entry_file']}",
            cleaned_messages=[],
        )
    assert hw2["entry_file"] in captured["injection"]
    assert "read_file" in captured["injection"]
    assert "<grade_homework" in captured["injection"]

    # 4. strip_internal_tags strips homework control tags
    cleaned = strip_internal_tags(
        '好。<assign_homework title="A" /><update_homework id="1" status="cancelled" /><grade_homework id="1" status="verified" summary="ok" />'
    )
    assert cleaned == "好。"


def test_assignment_and_user_summary_rest_apis(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [ISSUE-73 Slice 4]:
    1. GET /api/chat/status and GET /api/chat/course/assignments return course pending assignments.
    2. POST /api/chat/course/assignments/{id}/submit marks submitted and returns exact submit_command.
    3. POST /api/chat/course/assignments/{id}/cancel marks cancelled.
    4. POST /api/chat/course/lesson/user_summary writes user summary into Lessons/XX.md USER_OWNED
       while leaving AI_MANAGED untouched and creating a WorkspaceGitTracker snapshot.
    """
    from fastapi.testclient import TestClient
    from backend.main import app
    from backend.services.assignment_manager import AssignmentManager
    from backend.services.course_manager import set_selected_course_id

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))

    cid = "course_hw_api"
    create_course(cid, "作业接口测试")
    append_to_syllabus("Phase 1", "模块与封装", course_id=cid, key_points="内聚;低耦合")
    ensure_active_lesson(cid)
    set_selected_course_id(cid)

    hw = AssignmentManager.create_assignment(cid, 1, "封装练习", "写一个干净的封装类", entry_file="lesson_01/encap.py")

    client = TestClient(app)

    r_status = client.get("/api/chat/status")
    assert r_status.status_code == 200
    status_data = r_status.json()
    assert any(a["id"] == hw["id"] for a in status_data["assignments"])

    r_list = client.get(f"/api/chat/course/assignments?course_id={cid}")
    assert r_list.status_code == 200
    assert len(r_list.json()["assignments"]) == 1

    r_sub = client.post(f"/api/chat/course/assignments/{hw['id']}/submit")
    assert r_sub.status_code == 200
    assert r_sub.json()["assignment"]["status"] == "submitted"
    assert hw["entry_file"] in r_sub.json()["submit_command"]

    r_can = client.post(f"/api/chat/course/assignments/{hw['id']}/cancel")
    assert r_can.status_code == 200
    assert r_can.json()["assignment"]["status"] == "cancelled"

    r_sum = client.post(
        "/api/chat/course/lesson/user_summary",
        json={
            "course_id": cid,
            "lesson_no": 1,
            "content": "### 本讲脑图\n- 高内聚：相关逻辑放一起\n- 低耦合：依赖抽象接口",
            "mode": "append",
        },
    )
    assert r_sum.status_code == 200
    saved_rel = r_sum.json()["path"]
    assert saved_rel.startswith("Lessons/01_")
    full_text = (tmp_path / "courses" / cid / saved_rel).read_text(encoding="utf-8")
    assert "高内聚：相关逻辑放一起" in full_text
    assert "<!-- AI_MANAGED:START -->" in full_text
    assert "<!-- USER_OWNED:START -->" in full_text


