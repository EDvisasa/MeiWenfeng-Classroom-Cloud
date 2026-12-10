import pytest
import sqlite3
import os
import json
from unittest.mock import patch, MagicMock

from backend.database import get_db_connection
from backend.services.course_manager import (
    get_active_course_id,
    set_active_course_id,
    reset_active_course_id,
    get_active_course,
    advance_course_progress,
    append_to_syllabus,
    get_formatted_syllabus,
)
from backend.services.mission_manager import MissionManager
from backend.services.materials_manager import MaterialsManager
from backend.services.action_registry import action_registry
from backend.services.slash_handler import handle_slash_command
import backend.services.side_effects


@pytest.fixture(autouse=True)
def clean_and_reset_env(mock_db_path, tmp_path):
    """Reuse snapshot sqlite db from mock_db_path and isolate materials dir."""
    test_materials = str(tmp_path / "materials")
    os.makedirs(test_materials, exist_ok=True)

    with patch("backend.services.course_manager.DB_PATH", mock_db_path), \
         patch.object(MaterialsManager, "_get_base_materials_dir", return_value=test_materials):
        reset_active_course_id()
        yield mock_db_path, test_materials
        reset_active_course_id()


class DummyPayload:
    def __init__(self, current_file_path=None, persona_type="simplified", session_id="test_sess_001"):
        self.current_file_path = current_file_path
        self.persona_type = persona_type
        self.session_id = session_id


def test_new_course_handler_mirrors_syllabus_md(clean_and_reset_env):
    """Verify <new_course> handler appends to DB and mirrors to courses/<course_id>/Lessons/syllabus.md."""
    test_db, test_materials = clean_and_reset_env

    course_id = "pde_sim"
    MaterialsManager.create_course(course_id, "偏微分方程仿真")
    set_active_course_id(course_id)

    handler = action_registry.get_handler("new_course")
    assert handler is not None

    handler.handle({"phase": "第一阶段：离散化基础", "topic": "有限差分网格剖分"}, "")
    handler.handle({"phase": "第一阶段：离散化基础", "topic": "一维波动方程显式积分"}, "")

    # 1. Verify in database
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT phase, topic, lesson_no, course_id FROM course_progress WHERE course_id = ?", (course_id,))
    rows = cursor.fetchall()
    assert len(rows) == 2
    assert rows[0]["topic"] == "有限差分网格剖分"
    assert rows[1]["topic"] == "一维波动方程显式积分"
    conn.close()

    # 2. Verify mirrored file exists on disk
    syllabus_md = os.path.join(test_materials, "courses", course_id, "Lessons", "syllabus.md")
    assert os.path.exists(syllabus_md)
    with open(syllabus_md, "r", encoding="utf-8") as f:
        content = f.read()
    assert "有限差分网格剖分" in content
    assert "一维波动方程显式积分" in content


def test_lesson_command_dual_track_and_isolation(clean_and_reset_env):
    """Verify /lesson [course_id] locks active course, updates session, and scopes sandbox."""
    test_db, test_materials = clean_and_reset_env

    course_id = "quantum_sim"
    MaterialsManager.create_course(course_id, "量子仿真")
    append_to_syllabus("第一阶段", "薛定谔方程初探", course_id=course_id, lesson_no=1)

    # Activate lesson 1
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("UPDATE course_progress SET status = 'active' WHERE course_id = ? AND topic = '薛定谔方程初探'", (course_id,))
    conn.commit()
    conn.close()

    with patch("backend.services.slash_handler._stream_normal_chat_with_injection") as mock_stream:
        mock_stream.return_value = MagicMock()
        payload = DummyPayload(session_id="sess_q")
        handle_slash_command(f"/lesson {course_id}", payload, f"/lesson {course_id}", [])

        assert mock_stream.called
        call_args = mock_stream.call_args
        system_injection = call_args[0][3]
        prelude_hint = call_args[1]["prelude_hint"]

        # Verify active course locked
        assert get_active_course_id() == course_id
        # Verify system injection has course and sandbox path
        assert course_id in system_injection
        assert f"courses/{course_id}/Sandbox/" in system_injection
        assert "薛定谔方程初探" in system_injection
        # Verify prelude hint has study atmosphere
        assert prelude_hint["atmosphere"] == "study"


def test_end_lesson_resets_to_default_archive(clean_and_reset_env):
    """Verify /end_lesson dismisses class, unloads directives, and resets active archive to default."""
    test_db, test_materials = clean_and_reset_env

    set_active_course_id("quantum_sim")
    assert get_active_course_id() == "quantum_sim"

    with patch("backend.services.slash_handler._stream_normal_chat_with_injection") as mock_stream:
        mock_stream.return_value = MagicMock()
        payload = DummyPayload(session_id="sess_q")
        handle_slash_command("/end_lesson", payload, "/end_lesson", [])

        assert mock_stream.called
        call_args = mock_stream.call_args
        system_injection = call_args[0][3]
        prelude_hint = call_args[1]["prelude_hint"]

        # Verify active archive reset to default
        assert get_active_course_id() == "default"
        # Verify mode="recess" and daily atmosphere
        assert 'mode="recess"' in system_injection
        assert prelude_hint["atmosphere"] == "daily"


def test_plan_command_scoped_and_preserves_completed(clean_and_reset_env):
    """Verify /plan scopes to course and protects completed lessons."""
    test_db, test_materials = clean_and_reset_env

    course_id = "mech_robotics"
    MaterialsManager.create_course(course_id, "机器人动力学")
    append_to_syllabus("第一阶段", "刚体运动学", course_id=course_id, lesson_no=1)
    append_to_syllabus("第一阶段", "拉格朗日方程", course_id=course_id, lesson_no=2)

    # Mark lesson 1 completed
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("UPDATE course_progress SET status = 'completed' WHERE course_id = ? AND topic = '刚体运动学'", (course_id,))
    cursor.execute("UPDATE course_progress SET status = 'active' WHERE course_id = ? AND topic = '拉格朗日方程'", (course_id,))
    conn.commit()
    conn.close()

    with patch("backend.services.slash_handler._stream_normal_chat_with_injection") as mock_stream:
        mock_stream.return_value = MagicMock()
        payload = DummyPayload(session_id="sess_mech")
        handle_slash_command(f"/plan {course_id}", payload, f"/plan {course_id}", [])

        assert mock_stream.called
        call_args = mock_stream.call_args
        system_injection = call_args[0][3]

        assert course_id in system_injection
        assert "[已完成]" in system_injection
        assert "刚体运动学" in system_injection
        assert "COMPLETED LESSONS PROTECTION" in system_injection


def test_slash_commands_and_interrogation_forward_atmosphere_mode(clean_and_reset_env):
    """Verify Bug #54: /lesson and mission interrogation preserve study mode, while /end_lesson forces daily."""
    from backend.services.slash_handler import _stream_normal_chat_with_injection, handle_mission_interrogation

    class StudyPayload(DummyPayload):
        def __init__(self, atmosphere_mode="study"):
            super().__init__(session_id="sess_atm")
            self.atmosphere_mode = atmosphere_mode

    course_id = "atm_test_course"
    MaterialsManager.create_course(course_id, "氛围测试")
    append_to_syllabus("第一阶段", "测试课时", course_id=course_id, lesson_no=1)

    with patch("backend.services.slash_handler._stream_normal_chat_with_injection") as mock_stream:
        mock_stream.return_value = MagicMock()
        handle_slash_command(f"/lesson {course_id}", StudyPayload("study"), f"/lesson {course_id}", [])
        assert mock_stream.call_args.kwargs.get("atmosphere_mode") == "study"

        mock_stream.reset_mock()
        handle_slash_command("/end_lesson", StudyPayload("study"), "/end_lesson", [])
        assert mock_stream.call_args.kwargs.get("atmosphere_mode") == "daily"

        mock_stream.reset_mock()
        handle_mission_interrogation(
            "帮我定个计划",
            [],
            "simplified",
            {"goal": "测试", "daily_time_budget": "", "hard_constraints": "", "current_skill_level": ""},
            session_id="sess_atm",
            atmosphere_mode="study",
        )
        assert mock_stream.call_args.kwargs.get("atmosphere_mode") == "study"

    with patch("backend.services.context_manager.build_base_system_prompt") as mock_build:
        mock_build.return_value = (MagicMock(), 0, 0)
        _stream_normal_chat_with_injection(
            "/lesson",
            [],
            "simplified",
            "<system_directive />",
            session_id="sess_atm",
            atmosphere_mode="study",
        )
        assert mock_build.call_args.kwargs.get("atmosphere_mode") == "study"


def test_lesson_locks_selected_course_and_end_lesson_releases_to_default(clean_and_reset_env):
    """Verify Bug #55: selecting a course keeps archive at default until /lesson locks it, and /end_lesson unlocks back to default."""
    from backend.services.course_manager import (
        set_selected_course_id,
        get_selected_course_id,
        is_in_lesson,
    )

    test_db, test_materials = clean_and_reset_env
    course_id = "ditiansui_bazi"
    MaterialsManager.create_course(course_id, "滴天髓研读")
    MissionManager.finalize_draft("研读原典", "每日50分钟", "批注对照", "零基础", course_id=course_id, course_name="滴天髓研读")
    # Simulate clean off-class state right after mission setup completes
    reset_active_course_id()
    set_selected_course_id(course_id)
    assert get_active_course_id() == "default"
    assert is_in_lesson() is False

    # Off-class <explainer> must save to default, not pollute ditiansui_bazi
    explainer_handler = action_registry.get_handler("explainer")
    explainer_handler.handle({"title": "casual_note"}, "课外闲聊笔记")
    default_ref_dir = os.path.join(test_materials, "daily", "default", "References")
    course_ref_dir = os.path.join(test_materials, "courses", course_id, "References")
    assert any("casual_note" in f for f in os.listdir(default_ref_dir))
    assert not os.path.exists(course_ref_dir) or not any("casual_note" in f for f in os.listdir(course_ref_dir))

    # Running /lesson without explicit course arg automatically locks onto selected_course_id
    with patch("backend.services.slash_handler._stream_normal_chat_with_injection") as mock_stream:
        mock_stream.return_value = MagicMock()
        handle_slash_command("/lesson", DummyPayload(session_id="sess_dt"), "/lesson", [])
        assert is_in_lesson() is True
        assert get_active_course_id() == course_id
        assert get_selected_course_id() == course_id
        assert mock_stream.call_args.kwargs["prelude_hint"].get("in_lesson") is True

        # During lesson, <explainer> saves strictly into ditiansui_bazi
        explainer_handler.handle({"title": "lesson1_note"}, "通神论第一课")
        assert any("lesson1_note" in f for f in os.listdir(course_ref_dir))

        # /end_lesson releases lock & resets active archive to default, while keeping selected_course_id for next class
        handle_slash_command("/end_lesson", DummyPayload(session_id="sess_dt"), "/end_lesson", [])
        assert is_in_lesson() is False
        assert get_active_course_id() == "default"
        assert get_selected_course_id() == course_id
        assert mock_stream.call_args.kwargs["prelude_hint"].get("in_lesson") is False


def test_lesson_lazy_activates_first_pending_and_system_pass_syncs_syllabus(clean_and_reset_env):
    """Verify Bug #58: /lesson promotes first pending lesson to active, and <system_pass> advances + updates syllabus.md."""
    test_db, test_materials = clean_and_reset_env
    course_id = "bazi_test"
    MaterialsManager.create_course(course_id, "八字原典研读")
    append_to_syllabus("第一阶段", "天干地支阴阳", course_id=course_id, lesson_no=1)
    append_to_syllabus("第一阶段", "月令提纲强弱", course_id=course_id, lesson_no=2)

    assert get_active_course(course_id) is None

    with patch("backend.services.slash_handler._stream_normal_chat_with_injection") as mock_stream:
        mock_stream.return_value = MagicMock()
        handle_slash_command(f"/lesson {course_id}", DummyPayload(session_id="sess_bz"), f"/lesson {course_id}", [])

        # Lesson 1 should now be lazily promoted to active
        active_now = get_active_course(course_id)
        assert active_now is not None
        assert active_now["topic"] == "天干地支阴阳"
        assert active_now["status"] == "active"
        assert "天干地支阴阳" in mock_stream.call_args[0][3]
        assert mock_stream.call_args.kwargs.get("extra_hints") is None

        syllabus_md = os.path.join(test_materials, "courses", course_id, "Lessons", "syllabus.md")
        with open(syllabus_md, "r", encoding="utf-8") as f:
            assert "[当前] 课时1: 天干地支阴阳" in f.read()

    # Trigger <system_pass> without explicit course_id -> uses active course, completes L1, activates L2, updates .md
    pass_handler = action_registry.get_handler("system_pass")
    assert pass_handler is not None
    pass_handler.handle({}, "")

    active_after = get_active_course(course_id)
    assert active_after is not None
    assert active_after["topic"] == "月令提纲强弱"
    assert active_after["status"] == "active"

    syllabus_text = get_formatted_syllabus(course_id)
    assert "[已完成] 课时1: 天干地支阴阳" in syllabus_text
    assert "[当前] 课时2: 月令提纲强弱" in syllabus_text
    with open(syllabus_md, "r", encoding="utf-8") as f:
        md_after = f.read()
        assert "[已完成] 课时1: 天干地支阴阳" in md_after
        assert "[当前] 课时2: 月令提纲强弱" in md_after


def test_lesson_empty_syllabus_emits_plan_suggestion_bubble(clean_and_reset_env):
    """Verify /lesson on a course with 0 syllabus items stays exploratory and emits a plan_suggestion hint."""
    test_db, _ = clean_and_reset_env
    course_id = "fresh_course"
    MaterialsManager.create_course(course_id, "空白新课")

    with patch("backend.services.slash_handler._stream_normal_chat_with_injection") as mock_stream:
        mock_stream.return_value = MagicMock()
        handle_slash_command(f"/lesson {course_id}", DummyPayload(session_id="sess_empty"), f"/lesson {course_id}", [])

        extra_hints = mock_stream.call_args.kwargs.get("extra_hints")
        assert isinstance(extra_hints, list) and len(extra_hints) == 1
        assert extra_hints[0]["hint_kind"] == "plan_suggestion"
        assert extra_hints[0]["course_id"] == course_id
        assert "Exploratory Trial Mode" in mock_stream.call_args[0][3]


def test_plan_replace_pending_preserves_completed_and_active_in_pipeline(clean_and_reset_env):
    """Verify /plan prompt includes Verified Skill Baseline and rebuild modes replace only pending lessons."""
    from backend.services.response_pipeline import ResponsePipeline
    from backend.services.course_manager import list_course_progress

    test_db, _ = clean_and_reset_env
    course_id = "rebuild_course"
    MaterialsManager.create_course(course_id, "微积分进阶")
    MissionManager.finalize_draft(
        "掌握微积分",
        "每天1小时",
        "重推导",
        "高中函数扎实，极限概念模糊",
        course_id=course_id,
        course_name="微积分进阶",
    )
    append_to_syllabus("阶段一", "函数与邻域", course_id=course_id, lesson_no=1)
    append_to_syllabus("阶段一", "极限定义", course_id=course_id, lesson_no=2)
    append_to_syllabus("阶段二", "旧版大杂烩未修课", course_id=course_id, lesson_no=3)

    conn = get_db_connection()
    conn.execute("UPDATE course_progress SET status = 'completed' WHERE course_id = ? AND lesson_no = 1", (course_id,))
    conn.execute("UPDATE course_progress SET status = 'active' WHERE course_id = ? AND lesson_no = 2", (course_id,))
    conn.commit()
    conn.close()

    with patch("backend.services.slash_handler._stream_normal_chat_with_injection") as mock_stream:
        mock_stream.return_value = MagicMock()
        handle_slash_command(f"/plan {course_id}", DummyPayload(session_id="sess_plan"), f"/plan {course_id}", [])
        sys_inj = mock_stream.call_args[0][3]
        assert "高中函数扎实，极限概念模糊" in sys_inj
        assert "<reset_pending_syllabus />" in sys_inj

    # Simulate LLM emitting multiple mode="replace_pending" tags in ONE response -> clears old L3 once, inserts L3+L4!
    set_active_course_id(course_id)
    pipeline = ResponsePipeline(registry=action_registry, session_id="test-rebuild")
    stream_chunks = [
        '为你把未修阶段拆细如下：',
        '<new_course mode="replace_pending" phase="阶段二" topic="连续性与介值定理" />',
        '<new_course mode="replace_pending" phase="阶段二" topic="导数几何意义与链式法则" />',
    ]
    list(pipeline.process_stream(iter(stream_chunks)))

    rows = list_course_progress(course_id)
    assert [(r["status"], r["topic"]) for r in rows] == [
        ("completed", "函数与邻域"),
        ("active", "极限定义"),
        ("pending", "连续性与介值定理"),
        ("pending", "导数几何意义与链式法则"),
    ]

    # Now test explicit <reset_pending_syllabus /> tag path as well
    pipeline2 = ResponsePipeline(registry=action_registry, session_id="test-rebuild")
    stream_chunks_2 = [
        '<reset_pending_syllabus />',
        '<new_course phase="阶段二" topic="泰勒展开入门" />',
    ]
    list(pipeline2.process_stream(iter(stream_chunks_2)))
    rows2 = list_course_progress(course_id)
    assert [(r["status"], r["topic"]) for r in rows2] == [
        ("completed", "函数与邻域"),
        ("active", "极限定义"),
        ("pending", "泰勒展开入门"),
    ]


def test_status_endpoint_returns_course_progress(clean_and_reset_env):
    """Verify GET /api/chat/status includes course_progress for the selected/active course."""
    from fastapi.testclient import TestClient
    from backend.main import app
    from backend.services.course_manager import set_selected_course_id, ensure_active_lesson

    course_id = "status_prog_course"
    MaterialsManager.create_course(course_id, "进度接口测试")
    append_to_syllabus("第一阶段", "课时A", course_id=course_id, lesson_no=1)
    append_to_syllabus("第一阶段", "课时B", course_id=course_id, lesson_no=2)
    ensure_active_lesson(course_id)
    set_selected_course_id(course_id)

    res = TestClient(app).get("/api/chat/status")
    assert res.status_code == 200
    data = res.json()
    assert "course_progress" in data
    assert [(item["topic"], item["status"]) for item in data["course_progress"]] == [
        ("课时A", "active"),
        ("课时B", "pending"),
    ]


def test_activate_lesson_switches_target_and_advance_follows_lesson_no(clean_and_reset_env):
    """Verify clicking/activating any lesson moves active status cleanly and advance_course_progress follows subsequent lessons."""
    from backend.services.course_manager import (
        activate_lesson,
        advance_course_progress_with_details,
        list_course_progress,
    )

    test_db, test_materials = clean_and_reset_env
    course_id = "switch_test"
    MaterialsManager.create_course(course_id, "课时切换测试")
    for idx, topic in enumerate(["第一讲", "第二讲", "第三讲", "第四讲"], start=1):
        append_to_syllabus("第一阶段", topic, course_id=course_id, lesson_no=idx)

    # Activate lesson 1, complete it -> lesson 2 active, then jump to lesson 4 directly
    activate_lesson(course_id=course_id, lesson_no=1)
    comp1, next1 = advance_course_progress_with_details(course_id)
    assert comp1["lesson_no"] == 1
    assert next1["lesson_no"] == 2

    # Jump straight to lesson 3 while lesson 2 was active (uncompleted) -> lesson 1 remains green, lesson 2 reverts to gray, lesson 3 is blue
    switched = activate_lesson(course_id=course_id, lesson_no=3)
    assert switched["lesson_no"] == 3
    rows_after_jump = list_course_progress(course_id)
    assert [(r["lesson_no"], r["status"]) for r in rows_after_jump] == [
        (1, "completed"),
        (2, "pending"),
        (3, "active"),
        (4, "pending"),
    ]

    # Advancing from lesson 3 activates lesson 4 (does NOT revert backward to skipped lesson 2)
    comp3, next3 = advance_course_progress_with_details(course_id)
    assert comp3["lesson_no"] == 3
    assert next3["lesson_no"] == 4
    rows_after_adv = list_course_progress(course_id)
    assert [(r["lesson_no"], r["status"]) for r in rows_after_adv] == [
        (1, "completed"),
        (2, "pending"),
        (3, "completed"),
        (4, "active"),
    ]


def test_system_pass_bare_and_self_closing_tags_advance_and_emit_sse_hint(clean_and_reset_env):
    """Verify both <system_pass /> and un-slashed <system_pass> trigger progression and emit SSE system_hint."""
    from backend.services.course_manager import ensure_active_lesson, list_course_progress
    from backend.services.response_pipeline import ResponsePipeline

    course_id = "sse_pass_course"
    MaterialsManager.create_course(course_id, "流式通关测试")
    append_to_syllabus("阶段一", "天干总论", course_id=course_id, lesson_no=1)
    append_to_syllabus("阶段一", "地支总论", course_id=course_id, lesson_no=2)
    append_to_syllabus("阶段一", "五行生克", course_id=course_id, lesson_no=3)
    ensure_active_lesson(course_id)
    set_active_course_id(course_id)

    # 1. Self-closing <system_pass />
    pipeline1 = ResponsePipeline(registry=action_registry, session_id="test-sse-pass-1")
    sse_events_1 = list(
        pipeline1.process_stream(
            iter([
                "这一讲你掌握得很扎实！<system_pass />",
                "<monologue>表现不错</monologue>",
                '<property_update affection_delta="0" />',
            ])
        )
    )
    parsed_1 = []
    for raw in sse_events_1:
        if raw.startswith("data: "):
            try:
                parsed_1.append(json.loads(raw[6:].strip()))
            except Exception:
                pass
    hint_1 = [ev for ev in parsed_1 if ev.get("type") == "system_hint"]
    assert len(hint_1) == 1
    assert hint_1[0]["icon"] == "check"
    assert "天干总论" in hint_1[0]["text"]
    assert "地支总论" in hint_1[0]["text"]
    assert [(r["lesson_no"], r["status"]) for r in list_course_progress(course_id)] == [
        (1, "completed"),
        (2, "active"),
        (3, "pending"),
    ]

    # 2. Un-slashed <system_pass> (e.g. if LLM mimics bare tag name without '/')
    pipeline2 = ResponsePipeline(registry=action_registry, session_id="test-sse-pass-2")
    sse_events_2 = list(
        pipeline2.process_stream(
            iter([
                "第二讲也过关了。<system_pass><monologue>继续加油</monologue>",
            ])
        )
    )
    parsed_2 = [json.loads(raw[6:].strip()) for raw in sse_events_2 if raw.startswith("data: ")]
    hint_2 = [ev for ev in parsed_2 if ev.get("type") == "system_hint"]
    assert len(hint_2) == 1
    assert "地支总论" in hint_2[0]["text"]
    assert "五行生克" in hint_2[0]["text"]
    assert [(r["lesson_no"], r["status"]) for r in list_course_progress(course_id)] == [
        (1, "completed"),
        (2, "completed"),
        (3, "active"),
    ]


def test_next_command_strategy_and_progression_prompts(clean_and_reset_env):
    """Verify /next advances syllabus + locks course + handles completion, and active lesson context injects progression rules."""
    from backend.services.context_manager import build_base_system_prompt
    from backend.services.course_manager import ensure_active_lesson, exit_lesson_lock, list_course_progress

    course_id = "next_cmd_course"
    MaterialsManager.create_course(course_id, "下一讲指令测试")
    append_to_syllabus("第一阶段", "第1讲内容", course_id=course_id, lesson_no=1)
    append_to_syllabus("第一阶段", "第2讲内容", course_id=course_id, lesson_no=2)
    ensure_active_lesson(course_id)
    from backend.services.course_manager import enter_lesson_lock
    enter_lesson_lock(course_id)

    # Normal chat context during lesson must carry Current Active Lesson + 3-step end-of-lesson cadence
    bundle, _, _ = build_base_system_prompt(last_user_msg="我都明白了", atmosphere_mode="study")
    assert "<active_lesson_context>" in bundle
    assert "Three-Step End-of-Lesson Cadence" in bundle
    assert "DO NOT ADVANCE YET" in bundle
    assert "<lesson_summary_draft" in bundle
    assert "<assign_homework" in bundle
    assert "第1讲内容" in bundle
    assert "第2讲内容" in bundle
    assert "<system_pass />" in bundle

    with patch("backend.services.slash_handler._stream_normal_chat_with_injection") as mock_stream:
        mock_stream.return_value = MagicMock()
        handle_slash_command("/next", DummyPayload(session_id="sess_next"), "/next", [])

        assert mock_stream.called
        sys_inj = mock_stream.call_args[0][3]
        prelude = mock_stream.call_args.kwargs["prelude_hint"]
        assert prelude["icon"] == "check"
        assert "第1讲内容" in prelude["text"]
        assert "第2讲内容" in prelude["text"]
        assert "第2讲内容" in sys_inj
        assert [(r["lesson_no"], r["status"]) for r in list_course_progress(course_id)] == [
            (1, "completed"),
            (2, "active"),
        ]

        # Calling /next on final lesson completes stage
        mock_stream.reset_mock()
        handle_slash_command("/next", DummyPayload(session_id="sess_next"), "/next", [])
        sys_inj_done = mock_stream.call_args[0][3]
        prelude_done = mock_stream.call_args.kwargs["prelude_hint"]
        extra_hints_done = mock_stream.call_args.kwargs.get("extra_hints")
        assert 'mode="lesson_completed"' in sys_inj_done
        assert "第2讲内容" in prelude_done["text"]
        assert extra_hints_done and extra_hints_done[0]["hint_kind"] == "plan_suggestion"

        # Verify /lesson_continue & /submit enforce two-step transition (do NOT emit <system_pass /> prematurely before confirmation)
        mock_stream.reset_mock()
        handle_slash_command(
            "/lesson_continue",
            DummyPayload(session_id="sess_next"),
            '<submit_quiz_result is_correct="true" />',
            [],
        )
        cont_inj = mock_stream.call_args[0][3]
        assert "Do NOT emit `<system_pass />` yet" in cont_inj

        mock_stream.reset_mock()
        handle_slash_command("/submit", DummyPayload(session_id="sess_next"), "/submit", [])
        submit_inj = mock_stream.call_args[0][3]
        assert "Do NOT emit `<system_pass />` on the initial verification/praise turn" in submit_inj
    exit_lesson_lock()

