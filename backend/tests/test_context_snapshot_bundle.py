"""Pure in-process interface tests for ContextSnapshot -> build_context_bundle (ISSUE-112)."""

from backend.services.context_manager import ContextSnapshot, build_context_bundle


def test_build_context_bundle_separates_kv_cache_layers_without_io():
    snapshot = ContextSnapshot(
        static_prompt="STATIC_LAYER_0",
        dynamic_attrs="<dynamic_attributes>affection=80</dynamic_attributes>",
        atmosphere_mode="study",
        recent_memory_text="[L1 | 2026-12-27] 复盘了四柱排盘",
        in_lesson=True,
        active_course_id="ditiansui_bazi",
        active_lesson={"lesson_no": 2, "topic": "八字排盘基础", "zpd_coefficient": 1.2},
        next_pending_lesson={"lesson_no": 3, "topic": "十神体系"},
        active_lesson_key_points=("立春换年", "五虎遁"),
        course_settings={"goal": "精读滴天髓", "time_budget": "每日1小时"},
        global_glossary=({"term": "日主", "definition": "日柱天干"},),
        local_glossary=({"term": "五虎遁", "definition": "年干起正月"},),
        pending_assignments={
            "count": 3,
            "threshold": 3,
            "is_blocked": True,
            "items": [{"id": 1, "lesson_no": 2, "title": "综合排盘", "status": "assigned", "entry_file": "lesson_02/hw.md"}],
        },
        due_ldr={"id": 9, "review_stage": 1, "max_stage": 5, "topic": "换日", "misconception": "误用公历0点", "correction": "区分早晚子时"},
        memory_archive_context="【记录时间：2026-12-20】往日片段",
        course_knowledge_context="### 【知识卡片 | 来源：02.md】\n立春换年",
        kb_count=1,
        mem_count=1,
        reasoning_effort="high",
    )

    bundle = build_context_bundle(snapshot)

    assert bundle.static_system_prompt == "STATIC_LAYER_0"
    assert "<recent_journal_summaries>" in bundle.session_stable_context
    assert "<course_settings>" in bundle.session_stable_context
    assert "<course_glossary>" in bundle.session_stable_context
    # Dynamic lesson/assignments/LDR/recalled context must stay in Layer 3 dynamic_tail (never pollute KV-Cache prefix)
    assert "<active_lesson_context>" not in bundle.session_stable_context
    assert "<active_lesson_context>" in bundle.dynamic_tail
    assert "BACKLOG LIMIT REACHED" in bundle.dynamic_tail
    assert '<due_misconception_review ldr_id="9"' in bundle.dynamic_tail
    assert bundle.dynamic_tail.index("<retrieved_past_memory_archives>") < bundle.dynamic_tail.index("<retrieved_course_knowledge>")
    assert bundle.reasoning_effort == "high"


def test_build_context_bundle_injects_reunion_and_cooldown_in_daily_mode_only():
    daily_snap = ContextSnapshot(
        static_prompt="STATIC",
        dynamic_attrs="ATTRS",
        atmosphere_mode="daily",
        last_user_msg="平复一下，咱们聊正事",
        reunion_info={"absent_days": 5, "new_affection": 78, "stage_floor": 75, "decay_amount": 4},
    )
    study_snap = ContextSnapshot(
        static_prompt="STATIC",
        dynamic_attrs="ATTRS",
        atmosphere_mode="study",
        last_user_msg="平复一下，咱们聊正事",
    )

    daily_bundle = build_context_bundle(daily_snap)
    study_bundle = build_context_bundle(study_snap)

    assert "<reunion_status>" in daily_bundle.dynamic_tail
    assert "<post_intimacy_cooldown_directive>" in daily_bundle.dynamic_tail
    assert "<post_intimacy_cooldown_directive>" not in study_bundle.dynamic_tail
