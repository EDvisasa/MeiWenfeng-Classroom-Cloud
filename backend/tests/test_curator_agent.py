import os
import json
import pytest

from backend.services.materials_manager import MaterialsManager
from backend.services.course_manager import create_course, append_to_syllabus, ensure_active_lesson
from backend.services.glossary_manager import GlossaryManager
from backend.services.mission_manager import MissionManager
from backend.curator.lesson_doc import upsert_lesson_document, update_user_owned_section


def test_curator_toolset_all_8_tools_and_security_guardrails(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [Bug #69 Step 1]:
    Verify all 8 isolated academic tools in `CuratorToolset`:
    - list_course_files, read_course_file (with pagination), write_reference_file, delete_reference_file,
      update_glossary_terms, sync_lesson_index (preserving USER_OWNED byte-for-byte),
      update_course_settings, move_sandbox_file (strictly inside Sandbox, no overwrite/delete).
    - Security guardrails reject path traversal, deleting Lessons/Settings/Sandbox, and writing outside References/.
    """
    from backend.curator.tools import CuratorToolset

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))

    cid = "course_tools_b69"
    MaterialsManager.create_course(cid, "滴天髓研读")
    create_course(cid, "滴天髓研读")
    append_to_syllabus("第一阶段", "版本源流与注疏体系", course_id=cid, key_points="京图原著;任铁樵阐微")
    ensure_active_lesson(cid)

    lesson_abs = upsert_lesson_document(cid, 1, "版本源流与注疏体系", phase="第一阶段", key_points="京图原著;任铁樵阐微")
    user_block = "## 3. 我的知识总结与知识框图\n- 不可改动的个人手写框图内容！"
    update_user_owned_section(cid, 1, "版本源流与注疏体系", user_block, mode="replace")

    course_dir = tmp_path / "courses" / cid
    (course_dir / "References" / "01_dup_a.md").write_text("# 源流A\n" + "\n".join(f"行{i}" for i in range(1, 25)), encoding="utf-8")
    (course_dir / "References" / "01_dup_b.md").write_text("# 源流B\n补充任铁樵注", encoding="utf-8")
    (course_dir / "Sandbox" / "rough_draft.md").write_text("# 演练草稿\n天干地支练习", encoding="utf-8")
    GlossaryManager.upsert_term("天元", "天干之象", course_id=cid, scope="local", lesson_no=1, allow_global=False, sync_json=True)
    GlossaryManager.upsert_term("废话词", "无意义词条", course_id=cid, scope="local", lesson_no=1, allow_global=False, sync_json=True)
    MissionManager.upsert_user_mission(cid, "# Mission Objective\n\n**Goal**: 研读原典\n\n**Time Budget**: 每日30分钟\n\n**Constraints**: 无\n\n**Verified Skill Level**: 入门\n")

    toolset = CuratorToolset(course_id=cid)
    schemas = toolset.get_openai_tool_schemas()
    tool_names = {s["function"]["name"] for s in schemas}
    assert tool_names == {
        "list_course_files",
        "read_course_file",
        "write_reference_file",
        "delete_reference_file",
        "update_glossary_terms",
        "sync_lesson_index",
        "update_course_settings",
        "move_sandbox_file",
    }

    # 1. list_course_files
    r_list = toolset.execute_tool("list_course_files", {})
    assert r_list["ok"] is True
    assert "References/01_dup_a.md" in r_list["output"]
    assert "Sandbox/rough_draft.md" in r_list["output"]

    # 2. read_course_file with line range
    r_read = toolset.execute_tool("read_course_file", {"path": "References/01_dup_a.md", "start_line": 1, "max_lines": 5})
    assert r_read["ok"] is True
    assert "# 源流A" in r_read["output"]
    assert "行4" in r_read["output"]
    assert "行20" not in r_read["output"]

    # 3. write_reference_file + delete_reference_file
    r_write = toolset.execute_tool(
        "write_reference_file",
        {"path": "References/01_merged_sources.md", "content": "# 版本源流精编\n合并A与B精华。"},
    )
    assert r_write["ok"] is True
    assert (course_dir / "References" / "01_merged_sources.md").exists()
    assert toolset.needs_rag_reindex is True

    r_del = toolset.execute_tool("delete_reference_file", {"path": "References/01_dup_a.md", "reason": "已合并进01_merged_sources.md"})
    assert r_del["ok"] is True
    assert not (course_dir / "References" / "01_dup_a.md").exists()
    assert "References/01_dup_a.md" in toolset.deleted_reference_files

    # 4. update_glossary_terms
    r_gloss = toolset.execute_tool(
        "update_glossary_terms",
        {
            "actions": [
                {"term": "天元", "action": "promote_global", "definition": "十天干，统领阴阳清气", "category": "核心格局"},
                {"term": "废话词", "action": "deprecate"},
            ]
        },
    )
    assert r_gloss["ok"] is True
    g_global, _ = GlossaryManager.get_injection_glossary(cid, lesson_no=1)
    assert any(g["term"] == "天元" for g in g_global)

    # 5. sync_lesson_index preserves USER_OWNED byte-for-byte
    r_sync = toolset.execute_tool(
        "sync_lesson_index",
        {"lesson_no": 1, "reference_paths": ["References/01_merged_sources.md"]},
    )
    assert r_sync["ok"] is True
    lesson_text = open(lesson_abs, "r", encoding="utf-8").read()
    assert "References/01_merged_sources.md" in lesson_text
    assert user_block in lesson_text

    # 6. update_course_settings merges untouched fields cleanly
    r_set = toolset.execute_tool("update_course_settings", {"time_budget": "每日50分钟", "constraints": "多举古籍例证"})
    assert r_set["ok"] is True
    mission_now = MissionManager.get_user_mission(cid)
    assert "研读原典" in mission_now
    assert "每日50分钟" in mission_now
    assert "多举古籍例证" in mission_now

    # 7. move_sandbox_file moves scattered draft cleanly into lesson folder
    r_move = toolset.execute_tool(
        "move_sandbox_file",
        {"source_path": "Sandbox/rough_draft.md", "target_path": "Sandbox/lesson_01/rough_draft.md"},
    )
    assert r_move["ok"] is True
    assert not (course_dir / "Sandbox" / "rough_draft.md").exists()
    assert (course_dir / "Sandbox" / "lesson_01" / "rough_draft.md").exists()

    # 8. Security guardrails: block traversal & protected targets
    assert toolset.execute_tool("delete_reference_file", {"path": "Settings/user_mission.md"})["ok"] is False
    assert toolset.execute_tool("delete_reference_file", {"path": "Sandbox/lesson_01/rough_draft.md"})["ok"] is False
    assert toolset.execute_tool("write_reference_file", {"path": "Lessons/01_hack.md", "content": "hack"})["ok"] is False
    assert toolset.execute_tool("read_course_file", {"path": "../../secret.txt"})["ok"] is False
    assert toolset.execute_tool("move_sandbox_file", {"source_path": "References/01_dup_b.md", "target_path": "Sandbox/x.md"})["ok"] is False


def test_curator_agent_multi_turn_stream_and_rollback(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [Bug #69 Step 2]:
    Multi-turn streaming CuratorAgentRunner:
    - Streams thinking -> tool_start/tool_output/tool_end across multiple turns -> text -> run_done.
    - Preserves USER_OWNED byte-for-byte, commits Git, reindexes ChromaDB, persists curator_runs.
    - Rollback cleanly restores deleted duplicate reference file.
    """
    from backend.curator.agent import CuratorAgentRunner
    from backend.curator.service import WorkspaceCurator
    from backend.curator import rag_reindexer

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))

    cid = "course_agent_stream_b69"
    MaterialsManager.create_course(cid, "多轮流式整理课")
    create_course(cid, "多轮流式整理课")
    append_to_syllabus("第一阶段", "通神论筑基", course_id=cid, key_points="天道;地道;人道")
    ensure_active_lesson(cid)

    lesson_abs = upsert_lesson_document(cid, 1, "通神论筑基", phase="第一阶段", key_points="天道;地道;人道")
    user_note = "## 3. 我的知识总结与知识框图\n- 严禁修改的学生原笔记"
    update_user_owned_section(cid, 1, "通神论筑基", user_note, mode="replace")

    course_dir = tmp_path / "courses" / cid
    (course_dir / "References" / "01_a.md").write_text("# 通神A\n天道内容", encoding="utf-8")
    (course_dir / "References" / "01_b.md").write_text("# 通神B\n地道补充", encoding="utf-8")

    removed_rag = []
    reindexed_cids = []
    monkeypatch.setattr(rag_reindexer, "remove_course_file", lambda rel, **kw: (removed_rag.append(rel), 1)[1])
    monkeypatch.setattr(rag_reindexer, "reindex_course_references", lambda c, **kw: (reindexed_cids.append(c), {"status": "success"})[1])

    turn_counter = {"n": 0}

    def fake_stream_caller(messages, tools, stop_event):
        turn_counter["n"] += 1
        n = turn_counter["n"]
        if n == 1:
            yield {"type": "thinking", "text": "先列出本课题全部文档。"}
            yield {
                "type": "tool_calls_chunk",
                "tool_calls": [
                    {"index": 0, "id": "call_1", "function": {"name": "list_course_files", "arguments": "{}"}}
                ],
            }
        elif n == 2:
            yield {"type": "thinking", "text": "读取并合并两份通神论教案，再同步第1讲索引。"}
            yield {
                "type": "tool_calls_chunk",
                "tool_calls": [
                    {
                        "index": 0,
                        "id": "call_2",
                        "function": {
                            "name": "write_reference_file",
                            "arguments": json.dumps(
                                {"path": "References/01_unified_tongshen.md", "content": "# 通神论精编\n整合天道与地道。"},
                                ensure_ascii=False,
                            ),
                        },
                    },
                    {
                        "index": 1,
                        "id": "call_3",
                        "function": {
                            "name": "delete_reference_file",
                            "arguments": json.dumps({"path": "References/01_a.md", "reason": "已合并"}, ensure_ascii=False),
                        },
                    },
                    {
                        "index": 2,
                        "id": "call_4",
                        "function": {
                            "name": "sync_lesson_index",
                            "arguments": json.dumps(
                                {"lesson_no": 1, "reference_paths": ["References/01_unified_tongshen.md"]},
                                ensure_ascii=False,
                            ),
                        },
                    },
                ],
            }
        else:
            yield {"type": "text", "text": "已完成通神论两份教案合并，并更新第 1 讲索引。"}

    events = list(
        CuratorAgentRunner.run_stream(
            course_id=cid,
            mode="organize",
            stream_caller=fake_stream_caller,
        )
    )
    event_types = [e["type"] for e in events]
    assert "run_start" in event_types
    assert "thinking" in event_types
    assert "tool_start" in event_types
    assert "tool_output" in event_types
    assert "tool_end" in event_types
    assert "text" in event_types
    assert event_types[-1] == "run_done"

    done_evt = events[-1]
    run = done_evt["run"]
    assert run["status"] == "completed"
    assert done_evt.get("error") is None
    assert (course_dir / "References" / "01_unified_tongshen.md").exists()
    assert not (course_dir / "References" / "01_a.md").exists()
    assert user_note in open(lesson_abs, "r", encoding="utf-8").read()
    assert "References/01_a.md" in removed_rag
    assert cid in reindexed_cids

    # Rollback cleanly restores deleted 01_a.md
    rb = WorkspaceCurator.rollback_run(run["id"])
    assert rb is not None
    assert (course_dir / "References" / "01_a.md").exists()
    assert not (course_dir / "References" / "01_unified_tongshen.md").exists()


def test_curator_agent_mid_run_error_keeps_partial_changes_and_sse_endpoint(mock_db_path, tmp_path, monkeypatch):
    """
    TDD [Bug #69 Step 2]:
    1. When turn 2 raises an exception after turn 1 wrote a file, runner emits an explicit `error` event,
       keeps turn 1's file, commits Git, reindexes ChromaDB, and records status='partial' with error detail.
    2. POST /api/curator/run/stream emits valid text/event-stream SSE frames and POST /api/curator/stop succeeds.
    """
    from fastapi.testclient import TestClient
    from backend.main import app
    from backend.curator.agent import CuratorAgentRunner
    from backend.curator import rag_reindexer

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))

    cid = "course_agent_partial_b69"
    MaterialsManager.create_course(cid, "中断容错测试课")
    create_course(cid, "中断容错测试课")
    monkeypatch.setattr(rag_reindexer, "reindex_course_references", lambda c, **kw: {"status": "success"})

    calls = {"n": 0}

    def failing_turn2_stream(messages, tools, stop_event):
        calls["n"] += 1
        if calls["n"] == 1:
            yield {
                "type": "tool_calls_chunk",
                "tool_calls": [
                    {
                        "index": 0,
                        "id": "call_p1",
                        "function": {
                            "name": "write_reference_file",
                            "arguments": json.dumps({"path": "References/partial_saved.md", "content": "# 第一轮已保存"}, ensure_ascii=False),
                        },
                    }
                ],
            }
        else:
            raise TimeoutError("Mocked upstream 120s timeout")

    events = list(
        CuratorAgentRunner.run_stream(
            course_id=cid,
            mode="custom",
            instruction="整理一下教案",
            stream_caller=failing_turn2_stream,
        )
    )
    err_events = [e for e in events if e["type"] == "error"]
    assert len(err_events) == 1
    assert "Mocked upstream 120s timeout" in err_events[0]["text"]
    done_evt = events[-1]
    assert done_evt["type"] == "run_done"
    assert done_evt["run"]["status"] == "partial"
    assert "Mocked upstream 120s timeout" in done_evt["run"]["summary"]
    assert (tmp_path / "courses" / cid / "References" / "partial_saved.md").exists()

    # Verify SSE HTTP endpoint + /api/curator/stop
    def quick_sse_stream(messages, tools, stop_event):
        yield {"type": "thinking", "text": "快速检查"}
        yield {"type": "text", "text": "无需改动"}

    monkeypatch.setattr("backend.curator.agent._default_stream_caller", quick_sse_stream)
    client = TestClient(app)
    resp = client.post("/api/curator/run/stream", json={"course_id": cid, "mode": "custom", "instruction": "检查状态"})
    assert resp.status_code == 200
    assert "text/event-stream" in resp.headers.get("content-type", "")
    assert '"type": "thinking"' in resp.text
    assert '"type": "run_done"' in resp.text
    assert "data: [DONE]" in resp.text

    stop_resp = client.post("/api/curator/stop", json={})
    assert stop_resp.status_code == 200
    assert stop_resp.json()["status"] == "success"


def test_curator_agent_preserves_reasoning_content_across_tool_hops(mock_db_path, tmp_path, monkeypatch):
    """Curator multi-hop tool loop preserves reasoning_content on assistant_msg without polluting content."""
    from backend.curator.agent import CuratorAgentRunner

    monkeypatch.setattr(MaterialsManager, "_get_base_materials_dir", classmethod(lambda cls: str(tmp_path)))
    cid = "course_curator_rc_test"
    MaterialsManager.create_course(cid, "滴天髓研读")
    create_course(cid, "滴天髓研读")

    captured_calls = []

    def two_hop_stream(messages, tools, stop_event):
        captured_calls.append(json.loads(json.dumps(messages, ensure_ascii=False)))
        if len(captured_calls) == 1:
            yield {"type": "thinking", "text": "先列出课程文件目录，确认结构。"}
            yield {
                "type": "tool_calls_chunk",
                "tool_calls": [
                    {
                        "index": 0,
                        "id": "call_rc_1",
                        "function": {"name": "list_course_files", "arguments": "{}"},
                    }
                ],
            }
        else:
            yield {"type": "text", "text": "目录已核查完毕。"}

    events = list(
        CuratorAgentRunner.run_stream(
            course_id=cid,
            mode="custom",
            instruction="检查目录",
            stream_caller=two_hop_stream,
        )
    )
    assert events[-1]["type"] == "run_done"
    assert len(captured_calls) == 2
    hop2_asst = [m for m in captured_calls[1] if m["role"] == "assistant"][-1]
    assert hop2_asst.get("reasoning_content") == "先列出课程文件目录，确认结构。"
    assert "先列出课程文件目录" not in hop2_asst["content"]


def test_curator_default_stream_caller_sampling_and_400_fallback(monkeypatch):
    """Verify Curator _default_stream_caller omits local temperature, uses chat_template_kwargs, and retries 400."""
    import threading
    import httpx
    import openai
    from unittest.mock import MagicMock
    from backend.curator.agent import _default_stream_caller
    from backend.services.agent_executor import _STRIP_REASONING_ENDPOINTS

    fake_delta = MagicMock(reasoning_content=None, reasoning=None, content="整理完成", tool_calls=None)
    fake_chunk = MagicMock(choices=[MagicMock(delta=fake_delta)])
    seen_calls = []

    fake_client = MagicMock()

    def _fake_create(**kwargs):
        seen_calls.append(dict(kwargs))
        if any("reasoning_content" in m for m in kwargs.get("messages", [])):
            req = httpx.Request("POST", "http://127.0.0.1:18200/v1/chat/completions")
            resp = httpx.Response(400, request=req, json={"error": {"message": "Unknown field: reasoning_content"}})
            raise openai.BadRequestError("Unknown field: reasoning_content", response=resp, body=None)
        return iter([fake_chunk])

    fake_client.chat.completions.create = _fake_create

    saved_endpoints = set(_STRIP_REASONING_ENDPOINTS)
    try:
        _STRIP_REASONING_ENDPOINTS.clear()
        monkeypatch.setattr(
            "backend.curator.agent._resolve_curator_model_info",
            lambda _id=None: {
                "base_url": "http://127.0.0.1:18200/v1",
                "api_key": "sk-local",
                "selected_model_id": "Qwen4-35B-A3B-UD-IQ4_XS",
                "reasoning_effort": "off",
            },
        )
        monkeypatch.setattr("backend.services.http_client.create_openai_client", lambda **kw: fake_client)

        msgs = [
            {"role": "user", "content": "整理"},
            {"role": "assistant", "content": "", "reasoning_content": "step 1", "tool_calls": []},
        ]
        out = list(_default_stream_caller(msgs, [], threading.Event()))
        assert any(c.get("type") == "text" and "整理完成" in c.get("text", "") for c in out)
        # Stage 1 strips extra_body, Stage 2 strips reasoning_content -> 3 calls total
        assert len(seen_calls) == 3
        assert "temperature" not in seen_calls[0]
        assert seen_calls[0].get("extra_body") == {"chat_template_kwargs": {"enable_thinking": False}}
        assert "extra_body" not in seen_calls[1]
        assert "reasoning_content" not in seen_calls[2]["messages"][1]
    finally:
        _STRIP_REASONING_ENDPOINTS.clear()
        _STRIP_REASONING_ENDPOINTS.update(saved_endpoints)


