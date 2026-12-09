import os
from datetime import datetime, timedelta
import pytest

from backend.database import get_db_connection, init_db
from backend.services.materials_manager import MaterialsManager
from backend.services.mission_manager import MissionManager
from backend.curator.git_tracker import WorkspaceGitTracker


def test_ldr_lifecycle_5_stage_spaced_repetition_dedup_and_dismiss(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [ISSUE-72 Slice 1]:
    1. Legacy rows without course_id/misconception are archived on migration and NEVER returned as due.
    2. record_misconception creates stage=0 active LDR scheduled +1d, deduplicates identical active misconceptions,
       and mirrors to LDRs/ldr_tracker.md with a WorkspaceGitTracker snapshot commit.
    3. 5-stage spaced repetition (1d -> 3d -> 7d -> 15d -> 30d) advances on pass, regresses on fail,
       and graduates at stage 5 (never due again).
    4. get_due_ldr returns at most 1 due active LDR (never returning not-yet-due, graduated, or dismissed rows).
    5. dismiss_ldr blocks future scheduling; restore_ldr cleanly restores to active.
    """
    from backend.services.ldr_manager import LDRManager

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))

    # Seed a legacy row simulating 2026-06-21 Mission Drift without course_id or misconception
    conn = get_db_connection()
    conn.execute(
        "INSERT INTO learning_decision_records (topic, evidence, implications, course_id, misconception, status) "
        "VALUES ('Mission Drift', 'old', 'new', '', '', 'active')"
    )
    conn.commit()
    conn.close()

    # Re-running init_db idempotently archives legacy empty-misconception rows
    init_db()

    cid = "course_ldr_test"
    t0 = datetime(2026, 12, 10, 10, 0, 0)

    # Legacy archived row must never show up as due
    assert LDRManager.get_due_ldr("default", now=t0 + timedelta(days=365)) is None

    # 1. Create first misconception -> stage 0, due in 1 day
    rec1 = LDRManager.record_misconception(
        course_id=cid,
        topic="十神体系",
        misconception="把正官和七杀的阴阳属性搞反",
        correction="同性相克为七杀（偏官），异性相克为正官",
        evidence="测验选错 B 项",
        lesson_no=3,
        now=t0,
    )
    assert rec1["review_stage"] == 0
    assert rec1["status"] == "active"
    assert rec1["next_review_at"] == "2026-12-11 10:00:00"
    assert rec1["deduplicated"] is False

    # Mirror file + Git snapshot created
    tracker_path = tmp_path / "courses" / cid / "LDRs" / "ldr_tracker.md"
    assert tracker_path.exists()
    md_text = tracker_path.read_text(encoding="utf-8")
    assert "把正官和七杀的阴阳属性搞反" in md_text
    assert "0/5" in md_text

    tracker = WorkspaceGitTracker(str(tmp_path / "courses" / cid))
    assert len(tracker.list_commits(limit=5)) >= 1

    # Deduplication on same active misconception
    rec1_dup = LDRManager.record_misconception(
        course_id=cid,
        topic="十神体系",
        misconception="把正官和七杀的阴阳属性搞反",
        correction="异性相克为正官，同性相克为七杀（补充记忆口诀）",
        lesson_no=3,
        now=t0 + timedelta(hours=2),
    )
    assert rec1_dup["id"] == rec1["id"]
    assert rec1_dup["deduplicated"] is True

    # Add a second misconception scheduled slightly later
    rec2 = LDRManager.record_misconception(
        course_id=cid,
        topic="干支生克",
        misconception="误认为辰戌相合",
        correction="辰戌为六冲而非六合，辰酉合",
        lesson_no=2,
        now=t0 + timedelta(hours=5),
    )
    assert rec2["id"] != rec1["id"]

    # Not yet due at t0 + 12h
    assert LDRManager.get_due_ldr(cid, now=t0 + timedelta(hours=12)) is None

    # At t0 + 2 days, both are due, but get_due_ldr returns strictly the earliest 1 record
    due = LDRManager.get_due_ldr(cid, now=t0 + timedelta(days=2))
    assert due is not None
    assert due["id"] == rec1["id"]

    # 2. Walk 5-stage spaced repetition: 1d -> 3d -> 7d -> 15d -> 30d -> graduated
    t_r1 = t0 + timedelta(days=2)
    u1 = LDRManager.record_review_outcome(rec1["id"], passed=True, now=t_r1)
    assert u1["review_stage"] == 1
    assert u1["status"] == "active"
    assert u1["next_review_at"] == (t_r1 + timedelta(days=3)).strftime("%Y-%m-%d %H:%M:%S")

    t_r2 = t_r1 + timedelta(days=3)
    u2 = LDRManager.record_review_outcome(rec1["id"], passed=True, now=t_r2)
    assert u2["review_stage"] == 2
    assert u2["next_review_at"] == (t_r2 + timedelta(days=7)).strftime("%Y-%m-%d %H:%M:%S")

    # Fail at stage 2 -> regresses to stage 1 and reschedules +1d
    t_fail = t_r2 + timedelta(days=7)
    u_fail = LDRManager.record_review_outcome(rec1["id"], passed=False, now=t_fail)
    assert u_fail["review_stage"] == 1
    assert u_fail["status"] == "active"
    assert u_fail["next_review_at"] == (t_fail + timedelta(days=1)).strftime("%Y-%m-%d %H:%M:%S")

    # Advance through remaining stages 1 -> 2 -> 3 -> 4 -> 5 (graduated)
    t_cur = t_fail + timedelta(days=1)
    for expected_stage, expected_days in [(2, 7), (3, 15), (4, 30)]:
        u = LDRManager.record_review_outcome(rec1["id"], passed=True, now=t_cur)
        assert u["review_stage"] == expected_stage
        assert u["status"] == "active"
        assert u["next_review_at"] == (t_cur + timedelta(days=expected_days)).strftime("%Y-%m-%d %H:%M:%S")
        t_cur = t_cur + timedelta(days=expected_days)

    u_grad = LDRManager.record_review_outcome(rec1["id"], passed=True, now=t_cur)
    assert u_grad["review_stage"] == 5
    assert u_grad["status"] == "graduated"
    assert u_grad["next_review_at"] is None

    # 3. Dismiss rec2 -> never scheduled; then restore -> active & schedulable again
    dismissed = LDRManager.dismiss_ldr(rec2["id"])
    assert dismissed["status"] == "dismissed"
    assert LDRManager.get_due_ldr(cid, now=t_cur + timedelta(days=60)) is None

    restored = LDRManager.restore_ldr(rec2["id"], now=t_cur)
    assert restored["status"] == "active"
    due_after_restore = LDRManager.get_due_ldr(cid, now=t_cur + timedelta(days=2))
    assert due_after_restore is not None
    assert due_after_restore["id"] == rec2["id"]


def test_mission_finalize_retires_mission_drift_md_and_uses_git_snapshot(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [ISSUE-72 Slice 1]:
    Updating an existing course mission via MissionManager.finalize_draft must NOT write
    redundant LDRs/*_mission_drift.md files; instead Settings/user_mission.md is tracked via WorkspaceGitTracker.
    """
    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))
    cid = "course_no_drift"

    MissionManager.finalize_draft(
        final_goal="初始目标",
        final_time="每天30分钟",
        final_constraints="重实践",
        final_skill="入门",
        course_id=cid,
        course_name="无漂移测试课",
    )
    MissionManager.finalize_draft(
        final_goal="调整后的进阶目标",
        final_time="每天60分钟",
        final_constraints="加案例",
        final_skill="中级",
        course_id=cid,
        course_name="无漂移测试课",
    )

    ldrs_dir = tmp_path / "courses" / cid / "LDRs"
    drift_files = list(ldrs_dir.glob("*mission_drift*.md")) if ldrs_dir.exists() else []
    assert drift_files == [], f"Expected zero *_mission_drift.md files, found: {drift_files}"

    tracker = WorkspaceGitTracker(str(tmp_path / "courses" / cid))
    commits = tracker.list_commits(limit=10)
    assert len(commits) >= 2


def test_response_pipeline_ldr_record_guardrail_and_review_idempotency(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [ISSUE-72 Slice 2]:
    1. When original_user_msg has <submit_quiz_result is_correct="true">, <ldr_record> emitted by AI
       is REJECTED by backend guardrail (zero routine-pass LDR noise).
    2. When original_user_msg has <submit_quiz_result is_correct="false">, <ldr_record> creates an active LDR.
    3. <ldr_review id="X" result="pass" /> advances stage once even if duplicated in one reply.
    4. If original_user_msg already carried <submit_quiz_result is_correct="true" ldr_id="X" />,
       <ldr_review id="X" result="pass" /> in the same turn is ignored (no double-advance!).
    5. strip_internal_tags strips <ldr_record> and <ldr_review> cleanly.
    """
    from backend.services.ldr_manager import LDRManager
    from backend.services.course_manager import create_course, set_active_course_id, append_to_syllabus, ensure_active_lesson
    from backend.services.response_pipeline import ResponsePipeline
    from backend.services.action_registry import action_registry
    from backend.services.memory_search_engine import strip_internal_tags
    import backend.services.side_effects  # ensure handlers registered

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))

    cid = "course_ldr_pipe"
    create_course(cid, "管道测试课")
    append_to_syllabus("Phase 1", "指针与引用", course_id=cid)
    ensure_active_lesson(cid)
    set_active_course_id(cid)

    # 1. Correct quiz turn -> backend physically rejects <ldr_record>
    pipe_ok = ResponsePipeline(registry=action_registry, auto_summarize=False)
    pipe_ok.original_user_msg = '我选了：A\n<submit_quiz_result is_correct="true" selected="A" />'
    list(pipe_ok.process_stream([
        '回答正确！<ldr_record topic="指针与引用" misconception="不该记录的流水账" correction="无" />'
    ]))
    assert LDRManager.list_ldrs(cid) == []

    # 2. Wrong quiz turn -> <ldr_record> succeeds
    pipe_wrong = ResponsePipeline(registry=action_registry, auto_summarize=False)
    pipe_wrong.original_user_msg = '我选了：B\n<submit_quiz_result is_correct="false" selected="B" />'
    list(pipe_wrong.process_stream([
        '这里容易混淆哦。<ldr_record topic="指针与引用" misconception="把空指针解引用当成合法默认0值" correction="解引用空指针属于未定义行为，必先判空" />'
    ]))
    ldrs = LDRManager.list_ldrs(cid)
    assert len(ldrs) == 1
    ldr_id = ldrs[0]["id"]
    assert ldrs[0]["review_stage"] == 0
    assert ldrs[0]["lesson_no"] == 1

    # 3. Duplicate <ldr_review> in same verbal review turn -> advances ONLY ONCE (0 -> 1)
    pipe_rev = ResponsePipeline(registry=action_registry, auto_summarize=False)
    pipe_rev.original_user_msg = "解引用空指针是未定义行为，必须先判空。"
    list(pipe_rev.process_stream([
        f'很棒！<ldr_review id="{ldr_id}" result="pass" /><ldr_review id="{ldr_id}" result="pass" />'
    ]))
    assert LDRManager.get_by_id(ldr_id)["review_stage"] == 1

    # 4. Deterministic quiz turn with ldr_id -> pipeline ignores duplicate <ldr_review id="X">
    pipe_quiz_rev = ResponsePipeline(registry=action_registry, auto_summarize=False)
    pipe_quiz_rev.original_user_msg = f'我选了：A\n<submit_quiz_result is_correct="true" selected="A" ldr_id="{ldr_id}" />'
    list(pipe_quiz_rev.process_stream([
        f'太好了，记牢了！<ldr_review id="{ldr_id}" result="pass" />'
    ]))
    # Pipeline alone must NOT double-advance when original_user_msg already carried ldr_id
    assert LDRManager.get_by_id(ldr_id)["review_stage"] == 1

    # 5. strip_internal_tags cleans both tags
    raw_txt = f'正文。<ldr_record topic="T" misconception="M" correction="C" /><ldr_review id="{ldr_id}" result="pass" />'
    assert strip_internal_tags(raw_txt) == "正文。"


def test_lesson_continue_advances_ldr_deterministically_on_quiz_ldr_id(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [ISSUE-72 Slice 2]:
    When user submits <submit_quiz_result is_correct="true" ldr_id="X" />,
    LessonContinueCommandStrategy deterministically advances LDR X once and tells AI not to re-emit <ldr_review>.
    """
    from unittest.mock import patch
    from fastapi.responses import StreamingResponse
    from backend.services.ldr_manager import LDRManager
    from backend.services.course_manager import create_course, set_active_course_id, append_to_syllabus, ensure_active_lesson
    from backend.services.slash_handler import handle_slash_command

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))
    cid = "course_ldr_quiz_det"
    create_course(cid, "确定性回测课")
    append_to_syllabus("Phase 1", "内存对齐", course_id=cid)
    ensure_active_lesson(cid)
    set_active_course_id(cid)

    rec = LDRManager.record_misconception(
        course_id=cid,
        topic="内存对齐",
        misconception="忽略结构体尾部填充字节",
        correction="结构体总大小必须是最大成员对齐值的整数倍",
        lesson_no=1,
    )
    assert rec["review_stage"] == 0

    captured = {}

    def fake_stream(last_user_msg, cleaned_messages, persona_type, system_injection, **kwargs):
        captured["injection"] = system_injection
        return StreamingResponse(iter(["data: {}\n\n"]), media_type="text/event-stream")

    with patch("backend.services.slash_handler._stream_normal_chat_with_injection", side_effect=fake_stream):
        handle_slash_command(
            "/lesson_continue",
            payload={"persona": "default", "atmosphere_mode": "study"},
            last_user_msg=f'我选了：C\n<submit_quiz_result is_correct="true" selected="C" ldr_id="{rec["id"]}" />',
            cleaned_messages=[],
        )

    assert LDRManager.get_by_id(rec["id"])["review_stage"] == 1
    assert "do NOT emit `<ldr_review" in captured["injection"]


def test_ldr_rest_api_list_dismiss_restore_and_404(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [ISSUE-72 Slice 4]:
    1. GET /api/chat/course/ldrs?course_id=... lists course LDRs with stage/status/next_review_at.
    2. POST /api/chat/course/ldrs/{id}/dismiss marks record dismissed so get_due_ldr skips it.
    3. POST /api/chat/course/ldrs/{id}/restore restores record to active.
    4. Unknown ldr_id returns 404.
    """
    from fastapi.testclient import TestClient
    from backend.main import app
    from backend.services.ldr_manager import LDRManager

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))
    cid = "course_ldr_api"
    rec = LDRManager.record_misconception(
        course_id=cid,
        topic="递归终止条件",
        misconception="忘记处理空链表基线条件",
        correction="递归入口先判断 node is None",
        lesson_no=2,
    )

    client = TestClient(app)

    res_list = client.get(f"/api/chat/course/ldrs?course_id={cid}")
    assert res_list.status_code == 200
    body = res_list.json()
    assert body["course_id"] == cid
    assert len(body["ldrs"]) == 1
    assert body["ldrs"][0]["id"] == rec["id"]
    assert body["ldrs"][0]["status"] == "active"

    res_dismiss = client.post(f"/api/chat/course/ldrs/{rec['id']}/dismiss")
    assert res_dismiss.status_code == 200
    assert res_dismiss.json()["ldr"]["status"] == "dismissed"

    res_restore = client.post(f"/api/chat/course/ldrs/{rec['id']}/restore")
    assert res_restore.status_code == 200
    assert res_restore.json()["ldr"]["status"] == "active"

    res_404 = client.post("/api/chat/course/ldrs/999999/dismiss")
    assert res_404.status_code == 404



