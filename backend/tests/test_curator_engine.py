import os
import json
import pytest

from backend.services.materials_manager import MaterialsManager
from backend.services.course_manager import create_course, append_to_syllabus, ensure_active_lesson
from backend.services.glossary_manager import GlossaryManager
from backend.services.mission_manager import MissionManager
from backend.curator.lesson_doc import upsert_lesson_document, update_user_owned_section
from backend.curator.git_tracker import WorkspaceGitTracker


FORBIDDEN_MEMORY_TOKENS = (
    "memory_logs",
    "memory_knowledge",
    "affection",
    "chat_sessions",
    "character_state",
    "memory_decay",
    "memory_search_engine",
)


def test_curator_package_physical_memory_isolation_static_audit():
    """
    TDD [ISSUE-74 Slice 1]:
    Static guardrail: NO Python file inside `backend/curator/` may reference or import
    primary mentor memory/persona tables or modules (memory_logs, memory_knowledge, affection, chat_sessions, etc.).
    """
    curator_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "curator"))
    py_files = [
        os.path.join(curator_dir, f)
        for f in sorted(os.listdir(curator_dir))
        if f.endswith(".py")
    ]
    assert any(f.endswith("service.py") for f in py_files), "backend/curator/service.py must exist"
    assert any(f.endswith("prompts.py") for f in py_files), "backend/curator/prompts.py must exist"

    for path in py_files:
        src = open(path, "r", encoding="utf-8").read()
        for forbidden in FORBIDDEN_MEMORY_TOKENS:
            assert forbidden not in src, (
                f"ISOLATION VIOLATION: '{forbidden}' found inside {os.path.basename(path)}!"
            )


def test_curator_organize_preserves_user_owned_reindexes_rag_and_full_rollback(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [ISSUE-74 Slice 1]:
    1. organize_course merges References/, promotes/deprecates glossary terms, updates Lessons/XX.md AI_MANAGED
       while preserving USER_OWNED byte-for-byte, commits Git, reindexes ChromaDB, and logs curator_runs.
    2. get_run_diff returns non-empty Git diff for the organize run.
    3. rollback_run linearly restores files via Git, bidirectionally re-syncs Settings/glossary.json &
       Settings/user_mission.md back into SQLite, reindexes ChromaDB, and records a rollback run.
    4. When LLM fails/returns None, organize_course gracefully degrades to deterministic cleanup without error.
    """
    from backend.curator.service import WorkspaceCurator
    from backend.curator import rag_reindexer

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))

    cid = "course_curator_test"
    MaterialsManager.create_course(cid, "教务整理测试课")
    create_course(cid, "教务整理测试课")
    append_to_syllabus("Phase 1", "指针与内存模型", course_id=cid, key_points="地址;解引用")
    ensure_active_lesson(cid)

    # Seed USER_OWNED note that MUST NEVER be touched by curator
    lesson_path = upsert_lesson_document(cid, 1, "指针与内存模型", phase="Phase 1", key_points="地址;解引用")
    update_user_owned_section(cid, 1, "指针与内存模型", "## 3. 我的知识总结与知识框图\n- 人类手写铁律内容：不可更改！", mode="replace")

    # Seed 2 redundant References files and 2 glossary terms (1 core + 1 noise)
    course_dir = tmp_path / "courses" / cid
    (course_dir / "References" / "ptr_part1.md").write_text("# 指针基础1\n重复内容A", encoding="utf-8")
    (course_dir / "References" / "ptr_part2.md").write_text("# 指针基础2\n重复内容A与补充B", encoding="utf-8")
    GlossaryManager.upsert_term("指针", "保存内存地址的变量", course_id=cid, scope="local", lesson_no=1, allow_global=False, sync_json=True)
    GlossaryManager.upsert_term("水词示例", "无意义口水词", course_id=cid, scope="local", lesson_no=1, allow_global=False, sync_json=True)

    # Track ChromaDB reindex calls
    reindex_calls = []
    monkeypatch.setattr(
        rag_reindexer,
        "reindex_course_references",
        lambda target_cid, **kwargs: (reindex_calls.append(target_cid), {"status": "success", "course_id": target_cid})[1],
    )
    monkeypatch.setattr(rag_reindexer, "remove_course_file", lambda rel, **kwargs: 1)

    # Mock LLM returning structured organize plan
    def fake_llm_organize(sys_p, user_p):
        return {
            "summary": "合并2份指针教案去冗余，晋升核心词「指针」为 global 并弃用水词",
            "reference_updates": [
                {"path": "References/ptr_unified.md", "content": "# 指针与内存精讲\n整合后的清晰内容A与补充B\n"}
            ],
            "reference_deletes": ["References/ptr_part1.md", "References/ptr_part2.md"],
            "glossary_actions": [
                {"term": "指针", "action": "promote_global", "definition": "保存内存地址的核心变量", "category": "Phase 1"},
                {"term": "水词示例", "action": "deprecate"},
            ],
            "lesson_reference_map": {"1": ["References/ptr_unified.md"]},
        }

    run = WorkspaceCurator.organize_course(cid, llm_caller=fake_llm_organize)
    assert run["action"] == "organize"
    assert run["status"] == "completed"
    assert run["rag_reindexed"] == 1
    assert run["git_commit_before"]
    assert run["git_commit_after"]
    assert len(reindex_calls) == 1

    # Verify disk changes + USER_OWNED preserved byte-for-byte
    assert (course_dir / "References" / "ptr_unified.md").exists()
    assert not (course_dir / "References" / "ptr_part1.md").exists()
    lesson_text = open(lesson_path, "r", encoding="utf-8").read()
    assert "References/ptr_unified.md" in lesson_text
    assert "人类手写铁律内容：不可更改！" in lesson_text

    # Verify glossary promoted/deprecated in SQLite
    global_terms, local_terms = GlossaryManager.get_injection_glossary(cid, lesson_no=1)
    assert [t["term"] for t in global_terms] == ["指针"]
    assert all(t["term"] != "水词示例" for t in local_terms)

    # Verify Diff retrieval works
    diff_info = WorkspaceCurator.get_run_diff(run["id"])
    assert "ptr_unified.md" in diff_info["diff"]

    # Rollback -> restores deleted files, re-syncs SQLite glossary back to local, reindexes ChromaDB
    rb = WorkspaceCurator.rollback_run(run["id"])
    assert rb["action"] == "rollback"
    assert rb["rag_reindexed"] == 1
    assert len(reindex_calls) == 2
    assert (course_dir / "References" / "ptr_part1.md").exists()
    assert not (course_dir / "References" / "ptr_unified.md").exists()

    # Glossary rolled back to pre-organize state (指针 back to local, not global)
    global_after_rb, local_after_rb = GlossaryManager.get_injection_glossary(cid, lesson_no=1)
    assert global_after_rb == []
    assert any(t["term"] == "指针" for t in local_after_rb)

    # Graceful degraded fallback when LLM fails (returns None)
    degraded_run = WorkspaceCurator.organize_course(cid, llm_caller=lambda s, u: None)
    assert degraded_run["status"] == "degraded"
    assert degraded_run["rag_reindexed"] == 1


def test_curator_settings_update_by_instruction_and_rollback(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [ISSUE-74 Slice 1]:
    update_settings_by_instruction updates Settings/user_mission.md + SQLite user_mission + Git commit + curator_runs,
    and rolling it back restores both the file and SQLite user_mission.
    """
    from backend.curator.service import WorkspaceCurator
    from backend.curator import rag_reindexer

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))
    monkeypatch.setattr(
        rag_reindexer,
        "reindex_course_references",
        lambda target_cid, **kwargs: {"status": "success", "course_id": target_cid},
    )

    cid = "course_curator_settings"
    MissionManager.finalize_draft("精通指针", "每天 60 分钟", "偏理论", "入门", course_id=cid, course_name="配置更新课")

    def fake_settings_llm(sys_p, user_p):
        return {
            "goal": "精通指针与内存安全",
            "time_budget": "每天 30 分钟",
            "constraints": "多举实战案例，拒绝视频",
            "skill_level": "入门",
            "summary": "调整每日时长为 30 分钟并强化实战案例约束",
        }

    run = WorkspaceCurator.update_settings_by_instruction(
        cid,
        "以后每天改成学 30 分钟，多举实战案例，不要看视频",
        llm_caller=fake_settings_llm,
    )
    assert run["action"] == "settings_update"
    assert "每天 30 分钟" in MissionManager.get_user_mission(cid)
    assert "多举实战案例" in (tmp_path / "courses" / cid / "Settings" / "user_mission.md").read_text(encoding="utf-8")

    # Rollback restores previous SQLite user_mission as well!
    WorkspaceCurator.rollback_run(run["id"])
    assert "每天 60 分钟" in MissionManager.get_user_mission(cid)


def test_curator_rest_api_organize_settings_runs_diff_and_rollback(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [ISSUE-74 Slice 2]:
    Verifies POST /api/curator/organize, POST /api/curator/settings, GET /api/curator/runs,
    GET /api/curator/runs/{id}/diff, and POST /api/curator/rollback end-to-end.
    """
    from fastapi.testclient import TestClient
    from backend.main import app
    from backend.curator import service as curator_svc
    from backend.curator import rag_reindexer

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))
    monkeypatch.setattr(
        rag_reindexer,
        "reindex_course_references",
        lambda target_cid, **kwargs: {"status": "success", "course_id": target_cid},
    )
    monkeypatch.setattr(curator_svc, "_default_llm_json_caller", lambda s, u: None)

    cid = "course_curator_api"
    MaterialsManager.create_course(cid, "教务路由课")
    MissionManager.finalize_draft("学 Rust", "每天 40 分钟", "重实战", "入门", course_id=cid, course_name="教务路由课")

    client = TestClient(app)

    r_org = client.post("/api/curator/organize", json={"course_id": cid})
    assert r_org.status_code == 200
    org_run = r_org.json()["run"]
    assert org_run["action"] == "organize"

    r_set = client.post("/api/curator/settings", json={"course_id": cid, "instruction": "以后少讲废话多给练习"})
    assert r_set.status_code == 200
    set_run = r_set.json()["run"]
    assert set_run["action"] == "settings_update"
    assert "以后少讲废话多给练习" in MissionManager.get_user_mission(cid)

    r_runs = client.get(f"/api/curator/runs?course_id={cid}")
    assert r_runs.status_code == 200
    assert len(r_runs.json()["runs"]) == 2

    r_diff = client.get(f"/api/curator/runs/{set_run['id']}/diff")
    assert r_diff.status_code == 200
    assert "user_mission.md" in r_diff.json()["diff"]

    r_rb = client.post("/api/curator/rollback", json={"run_id": set_run["id"]})
    assert r_rb.status_code == 200
    assert r_rb.json()["run"]["action"] == "rollback"
    assert "以后少讲废话多给练习" not in MissionManager.get_user_mission(cid)


def test_bug_64_unified_course_list_and_course_active_lesson_lock(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [ISSUE-74 Slice 3 / Bug #64]:
    1. GET /api/chat/status and GET /api/chat/materials/courses return a unified course list
       merging both SQLite courses and disk course directories without losing either source.
    2. POST /api/chat/course/active enforces the /lesson lock (returns 409 when switching away during class).
    """
    from fastapi.testclient import TestClient
    from backend.main import app
    from backend.services.course_manager import enter_lesson_lock, exit_lesson_lock

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))

    # One course only in DB, one course only on disk
    create_course("db_only_course", "仅数据库课程")
    MaterialsManager.create_course("disk_only_course", "仅磁盘目录课程")

    client = TestClient(app)
    status_ids = {c["id"] for c in client.get("/api/chat/status").json()["courses"]}
    mat_ids = {c["id"] for c in client.get("/api/chat/materials/courses").json()["courses"]}
    assert "db_only_course" in status_ids and "disk_only_course" in status_ids
    assert "db_only_course" in mat_ids and "disk_only_course" in mat_ids

    # During /lesson, POST /api/chat/course/active must reject switching to a different course with 409
    enter_lesson_lock("db_only_course")
    res_locked = client.post("/api/chat/course/active", json={"course_id": "disk_only_course"})
    assert res_locked.status_code == 409

    # Off-class, switching succeeds
    exit_lesson_lock()
    res_ok = client.post("/api/chat/course/active", json={"course_id": "disk_only_course"})
    assert res_ok.status_code == 200


def test_curator_git_commits_and_diff_endpoints(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [ISSUE-86]:
    GET /api/curator/git/commits and GET /api/curator/git/diff return read-only commit timeline
    with per-file change statuses and unified diff, and reject malformed hashes with 400.
    """
    from fastapi.testclient import TestClient
    from backend.main import app
    from backend.curator.git_tracker import WorkspaceGitTracker

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))
    cid = "git_vis_course"
    create_course(cid, "Git 可视化测试课")
    MaterialsManager.create_course(cid, "Git 可视化测试课")
    root = MaterialsManager._get_materials_dir(cid)

    ref_file = os.path.join(root, "References", "01_demo.md")
    with open(ref_file, "w", encoding="utf-8") as f:
        f.write("# Demo\nhello world\n")

    tracker = WorkspaceGitTracker(root)
    sha = tracker.commit_changes("Add demo reference")
    assert sha

    client = TestClient(app)
    r_commits = client.get(f"/api/curator/git/commits?course_id={cid}&limit=10")
    assert r_commits.status_code == 200
    commits = r_commits.json()["commits"]
    assert len(commits) >= 1
    assert commits[0]["hash"] == sha
    assert any("01_demo.md" in f["path"] for f in commits[0]["files"])

    r_diff = client.get(f"/api/curator/git/diff?course_id={cid}&commit_hash={sha}")
    assert r_diff.status_code == 200
    assert "hello world" in r_diff.json()["diff"]

    r_bad = client.get(f"/api/curator/git/diff?course_id={cid}&commit_hash=not-a-sha!")
    assert r_bad.status_code == 400


def test_issue_89_file_diff_dual_rollback_and_curator_chat_persistence(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [ISSUE-89]:
    1. GET /api/curator/git/file_diff returns unified diff + old_content + new_content.
    2. POST /api/curator/git/rollback_file restores a single file linearly without touching sibling files.
    3. POST /api/curator/git/rollback_commit restores entire workspace linearly.
    4. GET/DELETE /api/curator/chat persists and clears isolated curator_messages per course.
    """
    from fastapi.testclient import TestClient
    from backend.main import app
    from backend.curator.git_tracker import WorkspaceGitTracker
    from backend.curator.router import _append_curator_chat

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))
    cid = "issue_89_course"
    create_course(cid, "变更可视化测试课")
    MaterialsManager.create_course(cid, "变更可视化测试课")
    root = MaterialsManager._get_materials_dir(cid)
    tracker = WorkspaceGitTracker(root)

    f1 = os.path.join(root, "References", "a.md")
    f2 = os.path.join(root, "References", "b.md")
    with open(f1, "w", encoding="utf-8") as f:
        f.write("line1\nline2\n")
    with open(f2, "w", encoding="utf-8") as f:
        f.write("b_v1\n")
    sha1 = tracker.commit_changes("Save issue_89_course/References/a.md")
    assert sha1

    with open(f1, "w", encoding="utf-8") as f:
        f.write("line1\nline2_changed\nline3_added\n")
    with open(f2, "w", encoding="utf-8") as f:
        f.write("b_v2\n")
    sha2 = tracker.commit_changes("Curator organize refs")
    assert sha2

    client = TestClient(app)
    r_commits = client.get(f"/api/curator/git/commits?course_id={cid}&limit=10")
    assert r_commits.status_code == 200
    commits = r_commits.json()["commits"]
    assert commits[0]["source"] == "curator"
    assert commits[1]["source"] == "manual"
    assert commits[0]["total_additions"] >= 2

    r_fdiff = client.get(f"/api/curator/git/file_diff?course_id={cid}&commit_hash={sha2}&path=References/a.md")
    assert r_fdiff.status_code == 200
    fdiff = r_fdiff.json()
    assert "line2" in fdiff["old_content"]
    assert "line2_changed" in fdiff["new_content"]
    assert "+line3_added" in fdiff["diff"]

    # Single-file rollback only restores a.md to sha1, leaving b.md at b_v2
    r_rf = client.post("/api/curator/git/rollback_file", json={"course_id": cid, "commit_hash": sha1, "path": "References/a.md"})
    assert r_rf.status_code == 200
    assert open(f1, encoding="utf-8").read() == "line1\nline2\n"
    assert open(f2, encoding="utf-8").read() == "b_v2\n"

    # Full commit rollback restores b.md back to b_v1 as well
    r_rc = client.post("/api/curator/git/rollback_commit", json={"course_id": cid, "commit_hash": sha1})
    assert r_rc.status_code == 200
    assert open(f2, encoding="utf-8").read() == "b_v1\n"

    # Isolated curator chat persistence
    _append_curator_chat(cid, "user", "帮我整理笔记", {"mode": "custom"})
    _append_curator_chat(cid, "assistant", "已整理完成", {"git_commit_after": sha2, "affected_files": ["References/a.md"]})
    r_chat = client.get(f"/api/curator/chat?course_id={cid}")
    assert r_chat.status_code == 200
    msgs = r_chat.json()["messages"]
    assert len(msgs) == 2
    assert msgs[1]["metadata"]["git_commit_after"] == sha2

    r_del = client.delete(f"/api/curator/chat?course_id={cid}")
    assert r_del.status_code == 200
    assert client.get(f"/api/curator/chat?course_id={cid}").json()["messages"] == []




