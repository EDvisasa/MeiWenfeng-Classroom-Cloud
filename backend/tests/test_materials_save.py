import os
import pytest
from backend.services.materials_manager import MaterialsManager


@pytest.fixture(autouse=True)
def isolate_materials_root(tmp_path, monkeypatch):
    """Isolate MaterialsManager root to tmp_path so tests never touch production data/materials."""
    isolated_materials = str(tmp_path / "materials")
    os.makedirs(isolated_materials, exist_ok=True)
    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: isolated_materials))
    return isolated_materials


def test_save_material_content_tracer_bullet():
    """
    Tracer Bullet Test: Verify that save_material_content successfully writes
    a markdown file under Sandbox/ and get_material_content reads it back.
    """
    rel_path = "Sandbox/test_tdd_tracer.md"
    test_content = "# TDD Tracer Bullet\nThis is a test file for TDD."

    result = MaterialsManager.save_material_content(rel_path, test_content)
    assert result is True

    # Verify reading it back via get_material_content
    read_content = MaterialsManager.get_material_content(rel_path)
    assert read_content == test_content

def test_save_material_content_security_guardrails():
    """Verify that path traversal, dangerous executables, and non-md outside Sandbox are strictly blocked."""
    with pytest.raises(ValueError, match="Directory traversal attempt"):
        MaterialsManager.save_material_content("../../windows/system32/hack.md", "hack")

    # Dangerous executable in Sandbox is blocked
    with pytest.raises(ValueError, match="not allowed"):
        MaterialsManager.save_material_content("Sandbox/hack.ps1", "Remove-Item *")

    # Non-md code file outside Sandbox is blocked
    with pytest.raises(ValueError, match="not allowed"):
        MaterialsManager.save_material_content("References/hack.py", "print('hack')")

    # Safe cross-discipline code/text inside Sandbox/lesson_XX/ IS allowed (ISSUE-73 / Bug #63)
    assert MaterialsManager.save_material_content("Sandbox/lesson_01/practice.py", "print('ok')") is True
    assert MaterialsManager.get_material_content("Sandbox/lesson_01/practice.py") == "print('ok')"

def test_api_materials_save_endpoint(monkeypatch):
    """
    Verify POST /api/chat/materials/save writes file, blocks illegal paths with 403,
    and initiates background RAG sync.
    """
    from fastapi.testclient import TestClient
    from backend.main import app
    client = TestClient(app)

    # Mock RAG client sync_knowledge so we can verify it was called without hitting external vector DB
    sync_called = []
    class MockRagClient:
        def sync_knowledge(self, files_content, dataset_name="Classroom_Knowledge"):
            sync_called.append((files_content, dataset_name))
            return {"status": "success"}

    import backend.routers.course as course_mod
    monkeypatch.setattr(course_mod, "get_rag_client", lambda: MockRagClient(), raising=False)

    rel_path = "Sandbox/test_api_save.md"
    test_content = "# API Save Test\nTesting POST endpoint."

    try:
        # Test valid save
        res = client.post("/api/chat/materials/save", json={"path": rel_path, "content": test_content})
        assert res.status_code == 200, f"Expected 200, got {res.status_code}: {res.text}"
        data = res.json()
        assert data["status"] == "success"
        
        # Verify file actually written
        assert MaterialsManager.get_material_content(rel_path) == test_content
        
        # Verify background RAG sync initiated
        assert len(sync_called) == 1
        assert sync_called[0][0] == {rel_path: test_content}
        assert sync_called[0][1] == "Classroom_Knowledge"

        # Test traversal rejection (403)
        res_traversal = client.post("/api/chat/materials/save", json={"path": "../hack.md", "content": "hack"})
        assert res_traversal.status_code == 403
        assert "Directory traversal attempt" in res_traversal.json()["detail"]

        # Test dangerous executable extension rejection (403)
        res_ext = client.post("/api/chat/materials/save", json={"path": "Sandbox/test.exe", "content": "hack"})
        assert res_ext.status_code == 403
        assert "not allowed" in res_ext.json()["detail"]

        # Test Lessons/*.html read-only protection (403 on write)
        res_html = client.post("/api/chat/materials/save", json={"path": "Lessons/demo.html", "content": "<h1>hi</h1>"})
        assert res_html.status_code == 403

    finally:
        base_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        full_path = os.path.join(base_root, "data", "materials", rel_path)
        if os.path.exists(full_path):
            os.remove(full_path)


def test_knowledge_tree_includes_nested_sandbox_code_and_lesson_html(isolate_materials_root):
    """TDD [ISSUE-73 / Bug #63]: Knowledge tree recursively surfaces Sandbox/lesson_XX/ code/text and Lessons/*.html."""
    cid = "tree_cross_discipline"
    MaterialsManager.create_course(cid, "跨学科目录树测试")
    base = os.path.join(isolate_materials_root, "courses", cid)

    os.makedirs(os.path.join(base, "Sandbox", "lesson_01"), exist_ok=True)
    with open(os.path.join(base, "Sandbox", "lesson_01", "homework.py"), "w", encoding="utf-8") as f:
        f.write("print('hw')\n")
    with open(os.path.join(base, "Sandbox", "lesson_01", "case_study.md"), "w", encoding="utf-8") as f:
        f.write("# 案例推演\n")
    with open(os.path.join(base, "Sandbox", "lesson_01", "bad.exe"), "w", encoding="utf-8") as f:
        f.write("binary")
    with open(os.path.join(base, "Lessons", "0001-interactive.html"), "w", encoding="utf-8") as f:
        f.write("<html><body>demo</body></html>")

    tree = MaterialsManager.build_knowledge_tree(cid)
    sandbox_group = next(g for g in tree if g["category"] == "Sandbox")
    sandbox_paths = [f["path"] for f in sandbox_group["files"]]
    assert "Sandbox/lesson_01/homework.py" in sandbox_paths
    assert "Sandbox/lesson_01/case_study.md" in sandbox_paths
    assert "Sandbox/lesson_01/bad.exe" not in sandbox_paths

    lessons_group = next(g for g in tree if g["category"] == "Lessons")
    lessons_paths = [f["path"] for f in lessons_group["files"]]
    assert "Lessons/0001-interactive.html" in lessons_paths


def test_settings_files_visible_sync_bidirectionally_to_db_and_commit_git(isolate_materials_root, monkeypatch):
    """Behavior (ISSUE-71 / Bug #62): Editing Settings/user_mission.md and Settings/glossary.json syncs to SQLite, creates git snapshots, rejects invalid JSON, and exposes glossary.json in tree."""
    import json
    from fastapi.testclient import TestClient
    from backend.curator.git_tracker import WorkspaceGitTracker
    from backend.main import app
    from backend.services.glossary_manager import GlossaryManager
    from backend.services.mission_manager import MissionManager

    cid = "settings_sync_course"
    MaterialsManager.create_course(cid, "配置双向同步测试")

    sync_rag_calls = []
    class DummyRag:
        def sync_knowledge(self, files_content, dataset_name="Classroom_Knowledge", course_id=None):
            sync_rag_calls.append((files_content, dataset_name, course_id))
            return {"status": "success"}

    import backend.routers.course as course_mod
    monkeypatch.setattr(course_mod, "get_rag_client", lambda: DummyRag(), raising=False)

    client = TestClient(app)

    # 1. Save Settings/user_mission.md -> updates SQLite user_mission + commits git, skips Classroom_Knowledge RAG
    new_mission = "# Mission Objective\n\n**Goal**: 精通八字原典\n\n**Time Budget**: 每日40分钟\n\n**Constraints**: 不看视频\n\n**Verified Skill Level**: 入门\n"
    r_m = client.post(
        "/api/chat/materials/save",
        json={"path": "Settings/user_mission.md", "content": new_mission, "course_id": cid},
    )
    assert r_m.status_code == 200
    assert "每日40分钟" in MissionManager.get_user_mission(cid)
    assert sync_rag_calls == []

    # 2. Save invalid JSON to Settings/glossary.json -> rejected with 400
    r_bad = client.post(
        "/api/chat/materials/save",
        json={"path": "Settings/glossary.json", "content": "{bad json", "course_id": cid},
    )
    assert r_bad.status_code == 400

    # 3. Save valid structured Settings/glossary.json -> syncs to SQLite + visible in knowledge tree + git snapshot created
    glossary_payload = {
        "用神": {
            "definition": "八字命局中平衡扶抑的关键五行枢纽。",
            "scope": "global",
            "category": "核心格局",
            "lesson_no": 1,
            "aliases": [],
            "status": "active",
        }
    }
    r_g = client.post(
        "/api/chat/materials/save",
        json={
            "path": "Settings/glossary.json",
            "content": json.dumps(glossary_payload, ensure_ascii=False, indent=2),
            "course_id": cid,
        },
    )
    assert r_g.status_code == 200
    assert sync_rag_calls == []

    globals_db, _ = GlossaryManager.get_injection_glossary(cid, lesson_no=1)
    assert [g["term"] for g in globals_db] == ["用神"]

    # Knowledge tree exposes Settings/glossary.json
    tree = MaterialsManager.build_knowledge_tree(course_id=cid)
    settings_cat = next((c for c in tree if c["category"] == "Settings"), None)
    assert settings_cat is not None
    assert any(f["path"] == "Settings/glossary.json" for f in settings_cat["files"])

    # Independent WorkspaceGitTracker recorded snapshot commits inside isolated course workspace
    tracker = WorkspaceGitTracker(MaterialsManager._get_materials_dir(cid))
    commits = tracker.list_commits(limit=10)
    assert len(commits) >= 2


def test_api_materials_delete_permissions_rag_cleanup_and_git_snapshot(isolate_materials_root, monkeypatch):
    """TDD: Delete endpoint allows References/Sandbox/Lessons, blocks Settings/LDRs/traversal, removes ChromaDB vectors, and commits to workspace Git."""
    from fastapi.testclient import TestClient
    from backend.curator.git_tracker import WorkspaceGitTracker
    from backend.main import app

    cid = "delete_flow_course"
    MaterialsManager.create_course(cid, "删除联动测试")
    base = os.path.join(isolate_materials_root, "courses", cid)

    # Seed files across all 5 categories
    ref_file = os.path.join(base, "References", "01_gpio_note.md")
    lesson_file = os.path.join(base, "Lessons", "01_intro.md")
    lesson_html = os.path.join(base, "Lessons", "01_visual.html")
    sandbox_file = os.path.join(base, "Sandbox", "lesson_01", "draft.py")
    settings_file = os.path.join(base, "Settings", "user_mission.md")
    ldr_file = os.path.join(base, "LDRs", "001_mistake.md")

    os.makedirs(os.path.dirname(sandbox_file), exist_ok=True)
    for fp, text in [
        (ref_file, "# GPIO Note"),
        (lesson_file, "# Lesson 1"),
        (lesson_html, "<html><body>demo</body></html>"),
        (sandbox_file, "print('draft')\n"),
        (settings_file, "# Mission Objective\n"),
        (ldr_file, "# LDR 1\n"),
    ]:
        with open(fp, "w", encoding="utf-8") as f:
            f.write(text)

    # Commit initial baseline so deleting creates an actual traceable Git diff/commit
    tracker = WorkspaceGitTracker(MaterialsManager._get_materials_dir(cid))
    tracker.commit_changes("Seed initial files for delete test")
    commits_before = len(tracker.list_commits(limit=20))

    deleted_rag_sources = []

    class DummyRag:
        def delete_knowledge_source(self, source_key, dataset_name="Classroom_Knowledge", course_id=None):
            deleted_rag_sources.append((source_key, dataset_name, course_id))
            return 3

    import backend.curator.rag_reindexer as reindexer_mod
    monkeypatch.setattr(reindexer_mod, "get_rag_client", lambda: DummyRag())

    client = TestClient(app)

    # 1. Delete References/ file -> 200, file removed, ChromaDB source deleted, Git commit recorded
    res_ref = client.post(
        "/api/chat/materials/delete",
        json={"path": "References/01_gpio_note.md", "course_id": cid},
    )
    assert res_ref.status_code == 200, res_ref.text
    body = res_ref.json()
    assert body["status"] == "success"
    assert body["removed_chunks"] == 3
    assert body["git_commit"]
    assert not os.path.exists(ref_file)
    assert ("References/01_gpio_note.md", "Classroom_Knowledge", cid) in deleted_rag_sources
    assert len(tracker.list_commits(limit=20)) > commits_before

    # 2. Delete Sandbox/ nested code file & Lessons/ .md / .html -> 200
    for allowed_rel, disk_path in [
        ("Sandbox/lesson_01/draft.py", sandbox_file),
        ("Lessons/01_intro.md", lesson_file),
        ("Lessons/01_visual.html", lesson_html),
    ]:
        r = client.post("/api/chat/materials/delete", json={"path": allowed_rel, "course_id": cid})
        assert r.status_code == 200, f"Failed deleting {allowed_rel}: {r.text}"
        assert not os.path.exists(disk_path)

    # 3. Protected categories Settings/ and LDRs/ -> 403 and files remain intact
    for protected_rel, disk_path in [
        ("Settings/user_mission.md", settings_file),
        ("LDRs/001_mistake.md", ldr_file),
    ]:
        r = client.post("/api/chat/materials/delete", json={"path": protected_rel, "course_id": cid})
        assert r.status_code == 403, f"Expected 403 for {protected_rel}, got {r.status_code}"
        assert os.path.exists(disk_path)

    # 4. Path traversal -> 403; missing allowed file -> 404
    r_trav = client.post("/api/chat/materials/delete", json={"path": "../outside.md", "course_id": cid})
    assert r_trav.status_code == 403

    r_missing = client.post("/api/chat/materials/delete", json={"path": "References/does_not_exist.md", "course_id": cid})
    assert r_missing.status_code == 404


