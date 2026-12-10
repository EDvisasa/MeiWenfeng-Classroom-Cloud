import json
import os
from unittest.mock import patch

import pytest

from backend.services.course_manager import (
    append_to_syllabus,
    ensure_active_lesson,
    reset_active_course_id,
    set_active_course_id,
)
from backend.services.glossary_manager import GlossaryManager
from backend.services.materials_manager import MaterialsManager
from backend.services.side_effects import GlossaryHandler


def test_glossary_handler_forces_local_scope_deduplicates_variants_and_mirrors_structured_json(mock_db_path, tmp_path):
    """Behavior (ISSUE-71 / Bug #60): Classroom <glossary> always stores as local bound to active lesson, deduplicates near-duplicates, and writes structured JSON."""
    test_materials = str(tmp_path / "materials")
    os.makedirs(test_materials, exist_ok=True)
    cid = "ditiansui_bazi"

    with patch("backend.services.course_manager.DB_PATH", mock_db_path), \
         patch.object(MaterialsManager, "_get_base_materials_dir", return_value=test_materials):
        reset_active_course_id()
        MaterialsManager.create_course(cid, "滴天髓")
        append_to_syllabus("第一阶段：通神论", "天道篇", course_id=cid, lesson_no=1)
        ensure_active_lesson(cid)
        set_active_course_id(cid)

        handler = GlossaryHandler()
        # Even if classroom AI tries to set scope="global", handler enforces local
        handler.handle({"term": "三元（天元、地元、人元）", "scope": "global"}, "干为天元、支为地元、支中所藏为人元。")
        # Near-duplicate base term should merge into the same record rather than creating a second row
        handler.handle({"term": "三元"}, "天干、地支与地支藏干三大要素。")

        globals_list, locals_list = GlossaryManager.get_injection_glossary(cid, lesson_no=1)
        assert globals_list == []
        assert len(locals_list) == 1
        assert locals_list[0]["scope"] == "local"
        assert locals_list[0]["lesson_no"] == 1
        assert "第一阶段" in locals_list[0]["category"]
        assert "天干、地支与地支藏干" in locals_list[0]["definition"]

        json_path = os.path.join(test_materials, "courses", cid, "Settings", "glossary.json")
        assert os.path.exists(json_path)
        data = json.loads(open(json_path, "r", encoding="utf-8").read())
        assert len(data) == 1
        entry = next(iter(data.values()))
        assert isinstance(entry, dict)
        assert entry["scope"] == "local"
        assert entry["lesson_no"] == 1
        reset_active_course_id()


def test_glossary_sync_from_json_promotes_global_enforces_caps_and_rejects_bad_json(mock_db_path, tmp_path):
    """Behavior (ISSUE-71): Editing Settings/glossary.json promotes terms to global, deprecates removed terms, caps injection (<=15 global + <=10 local), and rejects invalid JSON."""
    test_materials = str(tmp_path / "materials")
    os.makedirs(test_materials, exist_ok=True)
    cid = "cap_course"

    with patch("backend.services.course_manager.DB_PATH", mock_db_path), \
         patch.object(MaterialsManager, "_get_base_materials_dir", return_value=test_materials):
        # Invalid JSON must fail explicitly
        with pytest.raises(ValueError, match="Invalid JSON"):
            GlossaryManager.sync_from_json(cid, "{not valid json")

        # Seed 20 global terms + 15 local terms for lesson 2 + 2 local terms for lesson 3 via structured JSON
        payload = {}
        for i in range(1, 21):
            payload[f"全局词{i}"] = {
                "definition": f"全局定义{i}",
                "scope": "global",
                "category": "底座",
                "lesson_no": 1,
                "aliases": [],
                "status": "active",
            }
        for i in range(1, 16):
            payload[f"局部词L2_{i}"] = {
                "definition": f"局部L2定义{i}",
                "scope": "local",
                "category": "第二讲",
                "lesson_no": 2,
                "aliases": [],
                "status": "active",
            }
        payload["局部词L3_1"] = "兼容旧版平铺字符串定义"

        count = GlossaryManager.sync_from_json(cid, json.dumps(payload, ensure_ascii=False))
        assert count == 36

        globals_l2, locals_l2 = GlossaryManager.get_injection_glossary(cid, lesson_no=2)
        assert len(globals_l2) == 15
        assert len(locals_l2) == 10
        assert all(t["lesson_no"] == 2 for t in locals_l2)

        # Removing terms from JSON marks them deprecated in DB
        trimmed = {"全局词1": payload["全局词1"]}
        GlossaryManager.sync_from_json(cid, json.dumps(trimmed, ensure_ascii=False))
        globals_after, locals_after = GlossaryManager.get_injection_glossary(cid, lesson_no=2)
        assert [t["term"] for t in globals_after] == ["全局词1"]
        assert locals_after == []
