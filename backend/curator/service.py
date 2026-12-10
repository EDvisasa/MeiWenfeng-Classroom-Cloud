"""
Independent Academic Workspace Curator Service (PLAN-05 / ISSUE-74).

Architectural invariants:
- Reuses `model_router.get_active_model()` for LLM configuration.
- Physically isolated from primary mentor conversational/persona storage.
- Preserves `Lessons/XX.md` `USER_OWNED` blocks byte-for-byte via `lesson_doc.upsert_lesson_document`.
- Records every organize/settings/rollback operation with `WorkspaceGitTracker` commits and `curator_runs` logs.
- Supports full-chain consistent linear rollback (Git + SQLite Settings/Glossary + ChromaDB reindex).
"""

from __future__ import annotations

import json
import logging
import os
import re
import sqlite3
from datetime import datetime
from typing import Any, Callable, Dict, List, Optional

from backend.database import get_db_connection
from backend.curator.git_tracker import WorkspaceGitTracker
from backend.curator.lesson_doc import upsert_lesson_document
from backend.curator.prompts import CURATOR_ORGANIZE_SYSTEM_PROMPT, CURATOR_SETTINGS_SYSTEM_PROMPT
from backend.curator import rag_reindexer

logger = logging.getLogger(__name__)

LLMJsonCaller = Callable[[str, str], Optional[Dict[str, Any]]]


def _ensure_curator_runs_table(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS curator_runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            course_id TEXT NOT NULL DEFAULT 'default',
            action TEXT NOT NULL,
            summary TEXT DEFAULT '',
            git_commit_before TEXT DEFAULT '',
            git_commit_after TEXT DEFAULT '',
            affected_files TEXT DEFAULT '[]',
            rag_reindexed INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'completed',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
        """
    )


def _extract_json_object(raw_text: str) -> Optional[Dict[str, Any]]:
    if not raw_text:
        return None
    cleaned = raw_text.strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned, re.IGNORECASE)
    if fence:
        cleaned = fence.group(1).strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start == -1 or end == -1 or end <= start:
        return None
    try:
        parsed = json.loads(cleaned[start : end + 1])
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


def _default_llm_json_caller(system_prompt: str, user_prompt: str) -> Optional[Dict[str, Any]]:
    """Calls active model via model_router using an isolated one-shot OpenAI client."""
    try:
        from openai import OpenAI
        from backend.services.http_client import create_openai_client
        from backend.services.model_router import get_active_model

        model_info = get_active_model()
        base_url = model_info.get("base_url")
        api_key = model_info.get("api_key") or "sk-local-gateway"
        model_id = model_info.get("selected_model_id") or "deepseek-chat"
        if not base_url:
            return None

        client = create_openai_client(
            api_key=api_key,
            base_url=base_url,
            timeout=45.0,
            openai_cls=OpenAI,
        )
        resp = client.chat.completions.create(
            model=model_id,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.2,
            max_tokens=4096,
        )
        content = resp.choices[0].message.content if resp.choices else ""
        return _extract_json_object(content or "")
    except Exception as exc:
        logger.warning(f"Curator LLM call unavailable, falling back deterministically: {exc}")
        return None


def _safe_reference_relpath(raw_path: str) -> Optional[str]:
    norm = (raw_path or "").replace("\\", "/").strip().lstrip("/")
    if not norm.startswith("References/") or not norm.lower().endswith(".md"):
        return None
    if ".." in norm.split("/"):
        return None
    return norm


def _row_to_run_dict(row: sqlite3.Row) -> Dict[str, Any]:
    d = dict(row)
    try:
        d["affected_files"] = json.loads(d.get("affected_files") or "[]")
    except Exception:
        d["affected_files"] = []
    d["rag_reindexed"] = int(d.get("rag_reindexed") or 0)
    return d


class WorkspaceCurator:
    """Stateless-session academic curator executing organize, settings update, and rollback workflows."""

    @classmethod
    def _ensure_baseline_commit(cls, tracker: WorkspaceGitTracker, label: str = "baseline") -> str:
        """Commits any pre-existing uncommitted files so git_commit_before is an exact restorable snapshot."""
        tracker.ensure_repo()
        tracker.commit_changes(f"curator: snapshot before {label}")
        commits = tracker.list_commits(limit=1)
        return commits[0]["hash"] if commits else ""

    @classmethod
    def _insert_run(
        cls,
        course_id: str,
        action: str,
        summary: str,
        git_before: str,
        git_after: str,
        affected_files: List[str],
        rag_reindexed: int,
        status: str,
    ) -> Dict[str, Any]:
        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        conn = get_db_connection()
        try:
            _ensure_curator_runs_table(conn)
            cur = conn.cursor()
            cur.execute(
                "INSERT INTO curator_runs "
                "(course_id, action, summary, git_commit_before, git_commit_after, affected_files, rag_reindexed, status, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    course_id or "default",
                    action,
                    summary,
                    git_before or "",
                    git_after or "",
                    json.dumps(sorted(set(affected_files)), ensure_ascii=False),
                    int(bool(rag_reindexed)),
                    status,
                    now_str,
                ),
            )
            run_id = cur.lastrowid
            conn.commit()
            row = conn.execute("SELECT * FROM curator_runs WHERE id = ?", (run_id,)).fetchone()
            return _row_to_run_dict(row)
        finally:
            conn.close()

    @classmethod
    def list_runs(cls, course_id: Optional[str] = None, limit: int = 20) -> List[Dict[str, Any]]:
        conn = get_db_connection()
        try:
            _ensure_curator_runs_table(conn)
            if course_id:
                rows = conn.execute(
                    "SELECT * FROM curator_runs WHERE course_id = ? ORDER BY id DESC LIMIT ?",
                    (course_id, int(limit)),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM curator_runs ORDER BY id DESC LIMIT ?",
                    (int(limit),),
                ).fetchall()
            return [_row_to_run_dict(r) for r in rows]
        finally:
            conn.close()

    @classmethod
    def get_run_by_id(cls, run_id: int) -> Optional[Dict[str, Any]]:
        conn = get_db_connection()
        try:
            _ensure_curator_runs_table(conn)
            row = conn.execute("SELECT * FROM curator_runs WHERE id = ?", (int(run_id),)).fetchone()
            return _row_to_run_dict(row) if row else None
        finally:
            conn.close()

    @classmethod
    def get_run_diff(cls, run_id: int) -> Optional[Dict[str, Any]]:
        from backend.services.materials_manager import MaterialsManager

        run = cls.get_run_by_id(run_id)
        if not run:
            return None
        course_dir = MaterialsManager._get_materials_dir(run["course_id"])
        tracker = WorkspaceGitTracker(course_dir)
        diff_text = ""
        if run.get("git_commit_after"):
            try:
                diff_text = tracker.get_diff(run["git_commit_after"])
            except Exception as exc:
                diff_text = f"(无法获取 Diff: {exc})"
        return {"run": run, "diff": diff_text}

    @classmethod
    def organize_course(
        cls,
        course_id: str,
        llm_caller: Optional[LLMJsonCaller] = None,
    ) -> Dict[str, Any]:
        """
        Runs the structured organize pipeline for a course:
        1. Snapshot pre-state via WorkspaceGitTracker.
        2. Collect References/*.md, active glossary, and syllabus rows.
        3. Invoke isolated LLM JSON planner (or safe deterministic fallback when unavailable).
        4. Apply validated reference merges, glossary grading, and Lessons/XX.md AI_MANAGED index updates
           (preserving USER_OWNED byte-for-byte).
        5. Commit Git snapshot + full ChromaDB reindex + persist curator_runs log.
        """
        from backend.services.materials_manager import MaterialsManager
        from backend.services.glossary_manager import GlossaryManager
        from backend.services.course_manager import list_course_progress

        cid = course_id or "default"
        course_dir = MaterialsManager._get_materials_dir(cid)
        os.makedirs(os.path.join(course_dir, "References"), exist_ok=True)
        os.makedirs(os.path.join(course_dir, "Lessons"), exist_ok=True)
        os.makedirs(os.path.join(course_dir, "Settings"), exist_ok=True)

        # Ensure Settings/glossary.json mirrors DB before taking baseline commit so rollback can restore exact DB state
        GlossaryManager.mirror_to_json(cid)

        tracker = WorkspaceGitTracker(course_dir)
        git_before = cls._ensure_baseline_commit(tracker, label="organize")

        # Gather references
        refs_dir = os.path.join(course_dir, "References")
        ref_files: Dict[str, str] = {}
        for fname in sorted(os.listdir(refs_dir)):
            full = os.path.join(refs_dir, fname)
            if os.path.isfile(full) and fname.lower().endswith(".md"):
                with open(full, "r", encoding="utf-8", errors="ignore") as f:
                    ref_files[f"References/{fname}"] = f.read()

        # Gather active glossary
        glossary_path = os.path.join(course_dir, "Settings", "glossary.json")
        glossary_json_text = "{}"
        if os.path.exists(glossary_path):
            with open(glossary_path, "r", encoding="utf-8", errors="ignore") as f:
                glossary_json_text = f.read()

        # Gather syllabus rows
        progress_rows = list_course_progress(cid)
        lesson_map = {int(r.get("lesson_no") or (idx + 1)): r for idx, r in enumerate(progress_rows)}

        user_payload = {
            "course_id": cid,
            "references": {k: v[:4000] for k, v in ref_files.items()},
            "glossary": json.loads(glossary_json_text) if glossary_json_text.strip() else {},
            "syllabus": [
                {
                    "lesson_no": lno,
                    "phase": row.get("phase", ""),
                    "topic": row.get("topic", ""),
                    "key_points": row.get("key_points", ""),
                    "status": row.get("status", "pending"),
                }
                for lno, row in sorted(lesson_map.items())
            ],
        }

        caller = llm_caller or _default_llm_json_caller
        plan = caller(CURATOR_ORGANIZE_SYSTEM_PROMPT, json.dumps(user_payload, ensure_ascii=False, indent=2))

        affected_files: List[str] = []
        status = "completed"
        summary = ""

        if isinstance(plan, dict):
            summary = str(plan.get("summary") or "已完成教案去冗余、术语分级与课时索引整理").strip()

            # 1. Apply validated reference updates
            for item in (plan.get("reference_updates") or []):
                if not isinstance(item, dict):
                    continue
                rel = _safe_reference_relpath(item.get("path", ""))
                content = item.get("content")
                if not rel or not isinstance(content, str) or not content.strip():
                    continue
                abs_p = MaterialsManager._get_safe_path(rel, course_id=cid, require_md=True)
                os.makedirs(os.path.dirname(abs_p), exist_ok=True)
                with open(abs_p, "w", encoding="utf-8") as f:
                    f.write(content)
                affected_files.append(rel)

            # 2. Apply validated reference deletes
            for raw_del in (plan.get("reference_deletes") or []):
                rel = _safe_reference_relpath(str(raw_del))
                if not rel:
                    continue
                abs_p = MaterialsManager._get_safe_path(rel, course_id=cid, require_md=True)
                if os.path.exists(abs_p) and os.path.isfile(abs_p):
                    os.remove(abs_p)
                    try:
                        rag_reindexer.remove_course_file(rel, course_id=cid)
                    except Exception:
                        pass
                    affected_files.append(rel)

            # 3. Apply glossary grading actions
            glossary_changed = False
            for ga in (plan.get("glossary_actions") or []):
                if not isinstance(ga, dict):
                    continue
                term = str(ga.get("term") or "").strip()
                act = str(ga.get("action") or "").strip().lower()
                if not term:
                    continue
                if act == "promote_global":
                    GlossaryManager.upsert_term(
                        term,
                        str(ga.get("definition") or ""),
                        course_id=cid,
                        scope="global",
                        category=str(ga.get("category") or ""),
                        status="active",
                        allow_global=True,
                        sync_json=False,
                    )
                    glossary_changed = True
                elif act == "deprecate":
                    GlossaryManager.upsert_term(
                        term,
                        str(ga.get("definition") or ""),
                        course_id=cid,
                        status="deprecated",
                        allow_global=False,
                        sync_json=False,
                    )
                    glossary_changed = True
                elif act == "keep_local":
                    GlossaryManager.upsert_term(
                        term,
                        str(ga.get("definition") or ""),
                        course_id=cid,
                        scope="local",
                        category=str(ga.get("category") or ""),
                        status="active",
                        allow_global=False,
                        sync_json=False,
                    )
                    glossary_changed = True
            if glossary_changed:
                GlossaryManager.mirror_to_json(cid)
                affected_files.append("Settings/glossary.json")

            # 4. Update Lessons/XX.md AI_MANAGED reference index (strictly preserving USER_OWNED byte-for-byte!)
            lrm = plan.get("lesson_reference_map") or {}
            if isinstance(lrm, dict):
                for raw_lno, ref_list in lrm.items():
                    if not str(raw_lno).isdigit() or not isinstance(ref_list, list):
                        continue
                    lno = int(raw_lno)
                    row = lesson_map.get(lno)
                    if not row:
                        continue
                    valid_refs = [r for r in (_safe_reference_relpath(str(x)) for x in ref_list) if r]
                    abs_lesson = upsert_lesson_document(
                        course_id=cid,
                        lesson_no=lno,
                        topic=row.get("topic") or f"课时 {lno}",
                        phase=row.get("phase") or "",
                        key_points=row.get("key_points") or "",
                        reference_files=valid_refs,
                    )
                    affected_files.append(os.path.relpath(abs_lesson, course_dir).replace("\\", "/"))
        else:
            # Safe deterministic degraded fallback: mirror glossary + align existing References index into active lessons
            status = "degraded"
            summary = "模型规划暂不可用，已自动降级执行确定性整理（术语镜像同步 + 教案索引对齐 + 向量重刷）"
            GlossaryManager.mirror_to_json(cid)
            affected_files.append("Settings/glossary.json")
            current_refs = sorted(ref_files.keys())
            for lno, row in sorted(lesson_map.items()):
                if row.get("status") in ("active", "completed"):
                    abs_lesson = upsert_lesson_document(
                        course_id=cid,
                        lesson_no=lno,
                        topic=row.get("topic") or f"课时 {lno}",
                        phase=row.get("phase") or "",
                        key_points=row.get("key_points") or "",
                        reference_files=current_refs,
                    )
                    affected_files.append(os.path.relpath(abs_lesson, course_dir).replace("\\", "/"))

        commit_sha = tracker.commit_changes(f"curator(organize): {summary[:60]}")
        git_after = commit_sha or (tracker.list_commits(limit=1)[0]["hash"] if tracker.list_commits(limit=1) else git_before)

        rag_ok = 0
        try:
            rag_reindexer.reindex_course_references(cid)
            rag_ok = 1
        except Exception as re_exc:
            logger.error(f"Curator RAG reindex failed for course={cid}: {re_exc}")

        return cls._insert_run(
            course_id=cid,
            action="organize",
            summary=summary,
            git_before=git_before,
            git_after=git_after,
            affected_files=affected_files,
            rag_reindexed=rag_ok,
            status=status,
        )

    @classmethod
    def update_settings_by_instruction(
        cls,
        course_id: str,
        instruction: str,
        llm_caller: Optional[LLMJsonCaller] = None,
    ) -> Dict[str, Any]:
        """Updates Settings/user_mission.md & SQLite user_mission from a natural-language user request."""
        from backend.services.materials_manager import MaterialsManager
        from backend.services.mission_manager import MissionManager

        clean_inst = (instruction or "").strip()
        if not clean_inst:
            raise ValueError("instruction must not be empty")

        cid = course_id or "default"
        course_dir = MaterialsManager._get_materials_dir(cid)
        os.makedirs(os.path.join(course_dir, "Settings"), exist_ok=True)
        mission_path = os.path.join(course_dir, "Settings", "user_mission.md")

        # Ensure Settings/user_mission.md exists before baseline commit so rollback restores prior content cleanly
        raw_current = MissionManager.get_user_mission(cid)
        if not os.path.exists(mission_path) and raw_current and raw_current != "未知目标":
            with open(mission_path, "w", encoding="utf-8") as f:
                f.write(raw_current)

        tracker = WorkspaceGitTracker(course_dir)
        git_before = cls._ensure_baseline_commit(tracker, label="settings_update")

        parsed_cur = MissionManager.parse_mission_markdown(raw_current)
        user_payload = {
            "current_settings": parsed_cur,
            "user_instruction": clean_inst,
        }
        caller = llm_caller or _default_llm_json_caller
        plan = caller(CURATOR_SETTINGS_SYSTEM_PROMPT, json.dumps(user_payload, ensure_ascii=False, indent=2))

        if isinstance(plan, dict) and (plan.get("goal") or plan.get("constraints") or plan.get("time_budget")):
            goal = str(plan.get("goal") or parsed_cur.get("goal") or "自由探索中").strip()
            time_budget = str(plan.get("time_budget") or parsed_cur.get("time_budget") or "灵活安排").strip()
            constraints = str(plan.get("constraints") or parsed_cur.get("constraints") or "无特殊限制").strip()
            skill_level = str(plan.get("skill_level") or parsed_cur.get("skill_level") or "待评估").strip()
            summary = str(plan.get("summary") or f"已按指令更新课题配置：{clean_inst[:40]}").strip()
            status = "completed"
        else:
            goal = parsed_cur.get("goal") or "自由探索中"
            time_budget = parsed_cur.get("time_budget") or "灵活安排"
            old_c = parsed_cur.get("constraints") or ""
            constraints = f"{old_c}；{clean_inst}".strip("；")
            skill_level = parsed_cur.get("skill_level") or "待评估"
            summary = f"模型暂不可用，已将偏好指令直接追加至课题约束：{clean_inst[:40]}"
            status = "degraded"

        new_md = (
            f"# Mission Objective\n\n"
            f"**Goal**: {goal}\n\n"
            f"**Time Budget**: {time_budget}\n\n"
            f"**Constraints**: {constraints}\n\n"
            f"**Verified Skill Level**: {skill_level}\n"
        )
        with open(mission_path, "w", encoding="utf-8") as f:
            f.write(new_md)
        MissionManager.upsert_user_mission(cid, new_md)

        commit_sha = tracker.commit_changes(f"curator(settings): {summary[:60]}")
        git_after = commit_sha or (tracker.list_commits(limit=1)[0]["hash"] if tracker.list_commits(limit=1) else git_before)

        return cls._insert_run(
            course_id=cid,
            action="settings_update",
            summary=summary,
            git_before=git_before,
            git_after=git_after,
            affected_files=["Settings/user_mission.md"],
            rag_reindexed=0,
            status=status,
        )

    @classmethod
    def rollback_run(cls, run_id: int) -> Optional[Dict[str, Any]]:
        """
        Linearly rolls back workspace files to `run.git_commit_before`, re-syncs restored
        `Settings/user_mission.md` and `Settings/glossary.json` back into SQLite,
        reindexes ChromaDB for the course, and logs a new `rollback` run.
        """
        from backend.services.materials_manager import MaterialsManager
        from backend.services.mission_manager import MissionManager
        from backend.services.glossary_manager import GlossaryManager

        target_run = cls.get_run_by_id(run_id)
        if not target_run:
            return None
        target_sha = target_run.get("git_commit_before")
        if not target_sha:
            raise ValueError("Target run does not have a valid git_commit_before snapshot")

        cid = target_run["course_id"]
        course_dir = MaterialsManager._get_materials_dir(cid)
        tracker = WorkspaceGitTracker(course_dir)

        commits_before = tracker.list_commits(limit=1)
        head_before_rb = commits_before[0]["hash"] if commits_before else ""

        new_sha = tracker.rollback_to(target_sha) or head_before_rb

        # Bidirectionally restore SQLite Settings from rolled-back disk files
        restored_files: List[str] = []
        mission_path = os.path.join(course_dir, "Settings", "user_mission.md")
        if os.path.exists(mission_path):
            with open(mission_path, "r", encoding="utf-8", errors="ignore") as f:
                MissionManager.upsert_user_mission(cid, f.read())
            restored_files.append("Settings/user_mission.md")

        glossary_path = os.path.join(course_dir, "Settings", "glossary.json")
        if os.path.exists(glossary_path):
            with open(glossary_path, "r", encoding="utf-8", errors="ignore") as f:
                GlossaryManager.sync_from_json(cid, f.read())
            restored_files.append("Settings/glossary.json")

        rag_ok = 0
        try:
            rag_reindexer.reindex_course_references(cid)
            rag_ok = 1
        except Exception as re_exc:
            logger.error(f"Curator rollback RAG reindex failed for course={cid}: {re_exc}")

        return cls._insert_run(
            course_id=cid,
            action="rollback",
            summary=f"已线性回滚工作日志 #{run_id} 至快照 {target_sha[:8]}，并同步还原配置/术语表与向量索引",
            git_before=head_before_rb,
            git_after=new_sha,
            affected_files=restored_files,
            rag_reindexed=rag_ok,
            status="completed",
        )
