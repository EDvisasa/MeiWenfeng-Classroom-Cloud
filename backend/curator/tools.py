"""
Isolated Academic Workspace Toolset for the Multi-Turn Curator Agent (Bug #69).

Strictly scoped to ONE course's workspace directories:
- References/ (read, write/merge, delete superseded duplicates)
- Lessons/ (read, update AI_MANAGED index via lesson_doc while preserving USER_OWNED byte-for-byte)
- Sandbox/ (read, move scattered drafts into Sandbox/lesson_XX/ without deleting or overwriting)
- Settings/ (read, update user_mission.md + SQLite, batch-grade glossary + Settings/glossary.json)

Physical isolation invariant: zero references to mentor conversational/persona tables or modules.
"""

from __future__ import annotations

import json
import os
import shutil
from typing import Any, Dict, List, Optional

from backend.curator.lesson_doc import upsert_lesson_document
from backend.services.course_manager import list_course_progress
from backend.services.glossary_manager import GlossaryManager
from backend.services.materials_manager import MaterialsManager
from backend.services.mission_manager import MissionManager


def _norm_rel(raw: str) -> str:
    return (raw or "").replace("\\", "/").strip().lstrip("/")


def _is_safe_reference_md(rel: str) -> bool:
    norm = _norm_rel(rel)
    if not norm.startswith("References/") or not norm.lower().endswith(".md"):
        return False
    if ".." in norm.split("/"):
        return False
    return True


def _is_safe_sandbox_file(rel: str) -> bool:
    norm = _norm_rel(rel)
    if not norm.startswith("Sandbox/"):
        return False
    if ".." in norm.split("/"):
        return False
    ext = os.path.splitext(norm)[1].lower()
    return ext in MaterialsManager.SANDBOX_EDITABLE_EXTS


class CuratorToolset:
    """Course-scoped safe tool registry and execution engine for the multi-turn Curator Agent."""

    def __init__(self, course_id: str):
        self.course_id = course_id or "default"
        self.course_dir = MaterialsManager._get_materials_dir(self.course_id)
        for sub in ("References", "Lessons", "Sandbox", "Settings"):
            os.makedirs(os.path.join(self.course_dir, sub), exist_ok=True)

        self.affected_files: List[str] = []
        self.deleted_reference_files: List[str] = []
        self.needs_rag_reindex: bool = False
        self.glossary_touched: bool = False
        self.settings_touched: bool = False

    def _record_file(self, rel_path: str) -> None:
        norm = _norm_rel(rel_path)
        if norm and norm not in self.affected_files:
            self.affected_files.append(norm)

    def get_openai_tool_schemas(self) -> List[Dict[str, Any]]:
        """Returns OpenAI function-calling tool schemas for all 8 academic curator tools."""
        return [
            {
                "type": "function",
                "function": {
                    "name": "list_course_files",
                    "description": "List all files across References/, Lessons/, Sandbox/, and Settings/ in the current course with char/line counts, plus syllabus overview and glossary count.",
                    "parameters": {"type": "object", "properties": {}, "required": []},
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "read_course_file",
                    "description": "Read a file inside the current course workspace with optional line pagination (start_line, max_lines) to inspect long documents cleanly without overloading context.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "path": {"type": "string", "description": "Course-relative path such as References/01_note.md or Settings/glossary.json"},
                            "start_line": {"type": "integer", "description": "1-based start line (default 1)"},
                            "max_lines": {"type": "integer", "description": "Maximum lines to return (default 180, max 400)"},
                        },
                        "required": ["path"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "write_reference_file",
                    "description": "Create or overwrite a clean Markdown lecture note strictly under References/*.md (e.g. when merging overlapping notes into one structured guide).",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "path": {"type": "string", "description": "Target path strictly starting with References/ and ending with .md"},
                            "content": {"type": "string", "description": "Complete clean Markdown content to write"},
                        },
                        "required": ["path", "content"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "delete_reference_file",
                    "description": "Delete an obsolete or redundant References/*.md file AFTER its valuable content has been merged into another References/*.md file. Strictly forbidden outside References/.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "path": {"type": "string", "description": "Path strictly starting with References/ and ending with .md"},
                            "reason": {"type": "string", "description": "Short reason explaining which merged note supersedes this file"},
                        },
                        "required": ["path"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "update_glossary_terms",
                    "description": "Batch classify and refine course glossary terms (promote_global <= 15 core concepts, keep_local, or deprecate noise/duplicates) and mirror Settings/glossary.json.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "actions": {
                                "type": "array",
                                "items": {
                                    "type": "object",
                                    "properties": {
                                        "term": {"type": "string"},
                                        "action": {"type": "string", "enum": ["promote_global", "keep_local", "deprecate"]},
                                        "definition": {"type": "string"},
                                        "category": {"type": "string"},
                                        "lesson_no": {"type": "integer"},
                                        "aliases": {"type": "array", "items": {"type": "string"}},
                                    },
                                    "required": ["term", "action"],
                                },
                            }
                        },
                        "required": ["actions"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "sync_lesson_index",
                    "description": "Update a lesson's Lessons/XX.md AI_MANAGED reference index links while preserving the student's USER_OWNED block byte-for-byte.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "lesson_no": {"type": "integer", "description": "1-based lesson number from the syllabus"},
                            "reference_paths": {
                                "type": "array",
                                "items": {"type": "string"},
                                "description": "List of References/*.md paths associated with this lesson",
                            },
                        },
                        "required": ["lesson_no", "reference_paths"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "update_course_settings",
                    "description": "Update the current course's Settings/user_mission.md and SQLite user_mission while keeping unspecified fields unchanged.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "goal": {"type": "string"},
                            "time_budget": {"type": "string"},
                            "constraints": {"type": "string"},
                            "skill_level": {"type": "string"},
                        },
                        "required": [],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "move_sandbox_file",
                    "description": "Move a scattered Sandbox draft file into an organized lesson subfolder (e.g. Sandbox/lesson_01/...). Never deletes content or overwrites existing files.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "source_path": {"type": "string", "description": "Existing relative path inside Sandbox/"},
                            "target_path": {"type": "string", "description": "Destination relative path inside Sandbox/ (e.g. Sandbox/lesson_01/draft.md)"},
                        },
                        "required": ["source_path", "target_path"],
                    },
                },
            },
        ]

    def execute_tool(self, name: str, arguments: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        args = arguments if isinstance(arguments, dict) else {}
        handlers = {
            "list_course_files": self._tool_list_course_files,
            "read_course_file": self._tool_read_course_file,
            "write_reference_file": self._tool_write_reference_file,
            "delete_reference_file": self._tool_delete_reference_file,
            "update_glossary_terms": self._tool_update_glossary_terms,
            "sync_lesson_index": self._tool_sync_lesson_index,
            "update_course_settings": self._tool_update_course_settings,
            "move_sandbox_file": self._tool_move_sandbox_file,
        }
        fn = handlers.get(name)
        if not fn:
            return {"ok": False, "summary": f"未知工具: {name}", "output": f"Error: Unknown curator tool '{name}'"}
        try:
            return fn(args)
        except Exception as exc:
            return {"ok": False, "summary": f"{name} 执行失败", "output": f"Error: {exc}"}

    # --- Tool Implementations ---

    def _tool_list_course_files(self, _args: Dict[str, Any]) -> Dict[str, Any]:
        tree = MaterialsManager.build_knowledge_tree(course_id=self.course_id)
        sections: List[str] = [f"Course ID: {self.course_id}"]
        total_files = 0
        for group in tree:
            cat = group.get("category", "")
            files = group.get("files") or []
            sections.append(f"\n[{cat}] ({len(files)} files)")
            for item in files:
                rel = item.get("path", "")
                total_files += 1
                try:
                    abs_p = MaterialsManager._get_safe_path(rel, course_id=self.course_id)
                    with open(abs_p, "r", encoding="utf-8", errors="ignore") as f:
                        txt = f.read()
                    line_cnt = txt.count("\n") + (1 if txt else 0)
                    sections.append(f"  - {rel} ({len(txt)} chars, {line_cnt} lines)")
                except Exception:
                    sections.append(f"  - {rel}")

        progress_rows = list_course_progress(self.course_id)
        if progress_rows:
            sections.append(f"\n[Syllabus] ({len(progress_rows)} lessons)")
            for idx, r in enumerate(progress_rows):
                lno = r.get("lesson_no") or (idx + 1)
                sections.append(f"  - Lesson {lno} [{r.get('status', 'pending')}]: {r.get('topic', '')}")

        return {
            "ok": True,
            "summary": f"扫描完成：共 {total_files} 个文件，{len(progress_rows)} 节课时",
            "output": "\n".join(sections),
        }

    def _tool_read_course_file(self, args: Dict[str, Any]) -> Dict[str, Any]:
        rel = _norm_rel(str(args.get("path") or ""))
        if not rel or ".." in rel.split("/"):
            return {"ok": False, "summary": "非法路径被拦截", "output": "Error: Invalid or traversal path rejected"}
        abs_p = MaterialsManager._get_safe_path(rel, course_id=self.course_id)
        if not os.path.isfile(abs_p):
            return {"ok": False, "summary": f"文件不存在: {rel}", "output": f"Error: File not found: {rel}"}

        start_line = max(1, int(args.get("start_line") or 1))
        max_lines = max(1, min(int(args.get("max_lines") or 180), 400))

        with open(abs_p, "r", encoding="utf-8", errors="ignore") as f:
            lines = f.readlines()

        total_lines = len(lines)
        sliced = lines[start_line - 1 : start_line - 1 + max_lines]
        text = "".join(sliced)
        end_line = start_line + len(sliced) - 1 if sliced else start_line
        truncated = False
        if len(text) > 8000:
            text = text[:8000] + "\n...[char limit reached]"
            truncated = True

        header = f"File: {rel} (lines {start_line}-{end_line} of {total_lines})"
        if end_line < total_lines or truncated:
            header += f" — call read_course_file(path='{rel}', start_line={end_line + 1}) for more."
        return {
            "ok": True,
            "summary": f"读取 {rel}（第 {start_line}-{end_line}/{total_lines} 行）",
            "output": f"{header}\n---\n{text}",
        }

    def _tool_write_reference_file(self, args: Dict[str, Any]) -> Dict[str, Any]:
        rel = _norm_rel(str(args.get("path") or ""))
        content = args.get("content")
        if not _is_safe_reference_md(rel):
            return {"ok": False, "summary": "写入路径被安全拦截", "output": "Error: write_reference_file is strictly limited to References/*.md"}
        if not isinstance(content, str) or not content.strip():
            return {"ok": False, "summary": "内容为空，已拒绝写入", "output": "Error: content must be a non-empty string"}

        abs_p = MaterialsManager._get_safe_path(rel, course_id=self.course_id, require_md=True)
        os.makedirs(os.path.dirname(abs_p), exist_ok=True)
        existed = os.path.exists(abs_p)
        with open(abs_p, "w", encoding="utf-8") as f:
            f.write(content)
        self._record_file(rel)
        self.needs_rag_reindex = True
        verb = "更新" if existed else "新建"
        return {
            "ok": True,
            "summary": f"{verb}教案 {rel}（{len(content)} 字符）",
            "output": f"Saved {rel} ({len(content)} chars).",
        }

    def _tool_delete_reference_file(self, args: Dict[str, Any]) -> Dict[str, Any]:
        rel = _norm_rel(str(args.get("path") or ""))
        reason = str(args.get("reason") or "").strip()
        if not _is_safe_reference_md(rel):
            return {"ok": False, "summary": "删除路径被安全拦截", "output": "Error: delete_reference_file is strictly limited to References/*.md"}

        abs_p = MaterialsManager._get_safe_path(rel, course_id=self.course_id)
        if not os.path.isfile(abs_p):
            return {"ok": False, "summary": f"目标教案不存在: {rel}", "output": f"Error: File not found: {rel}"}

        os.remove(abs_p)
        self._record_file(rel)
        if rel not in self.deleted_reference_files:
            self.deleted_reference_files.append(rel)
        self.needs_rag_reindex = True
        detail = f"（原因：{reason}）" if reason else ""
        return {
            "ok": True,
            "summary": f"删除冗余教案 {rel}{detail}",
            "output": f"Deleted redundant reference {rel}. {reason}".strip(),
        }

    def _tool_update_glossary_terms(self, args: Dict[str, Any]) -> Dict[str, Any]:
        actions = args.get("actions")
        if not isinstance(actions, list) or not actions:
            return {"ok": False, "summary": "未提供术语操作列表", "output": "Error: actions must be a non-empty list"}

        promoted, kept, deprecated = 0, 0, 0
        for item in actions:
            if not isinstance(item, dict):
                continue
            term = str(item.get("term") or "").strip()
            act = str(item.get("action") or "").strip().lower()
            if not term:
                continue
            if act == "deprecate":
                GlossaryManager.upsert_term(
                    term,
                    str(item.get("definition") or ""),
                    course_id=self.course_id,
                    status="deprecated",
                    allow_global=False,
                    sync_json=False,
                )
                deprecated += 1
            elif act in ("promote_global", "keep_local"):
                scope = "global" if act == "promote_global" else "local"
                GlossaryManager.upsert_term(
                    term=term,
                    definition=str(item.get("definition") or ""),
                    course_id=self.course_id,
                    scope=scope,
                    category=str(item.get("category") or ""),
                    lesson_no=item.get("lesson_no"),
                    aliases=item.get("aliases") if isinstance(item.get("aliases"), list) else None,
                    status="active",
                    allow_global=(scope == "global"),
                    sync_json=False,
                )
                if scope == "global":
                    promoted += 1
                else:
                    kept += 1

        GlossaryManager.mirror_to_json(self.course_id)
        self._record_file("Settings/glossary.json")
        self.glossary_touched = True
        msg = f"术语更新完成：升格全局 {promoted} 条，保留局部 {kept} 条，废弃 {deprecated} 条"
        return {"ok": True, "summary": msg, "output": msg}

    def _tool_sync_lesson_index(self, args: Dict[str, Any]) -> Dict[str, Any]:
        try:
            lno = int(args.get("lesson_no"))
        except (TypeError, ValueError):
            return {"ok": False, "summary": "无效课时号", "output": "Error: lesson_no must be an integer"}

        raw_refs = args.get("reference_paths") or []
        valid_refs = [
            _norm_rel(r)
            for r in raw_refs
            if isinstance(r, str) and _is_safe_reference_md(r)
        ]
        progress_rows = list_course_progress(self.course_id)
        lesson_map = {int(r.get("lesson_no") or (idx + 1)): r for idx, r in enumerate(progress_rows)}
        row = lesson_map.get(lno)
        if not row:
            return {"ok": False, "summary": f"未找到第 {lno} 讲大纲", "output": f"Error: Lesson {lno} not found in syllabus"}

        abs_doc = upsert_lesson_document(
            course_id=self.course_id,
            lesson_no=lno,
            topic=row.get("topic") or f"第 {lno} 讲",
            phase=row.get("phase") or "",
            key_points=row.get("key_points") or "",
            reference_files=valid_refs,
        )
        rel_doc = os.path.relpath(abs_doc, self.course_dir).replace("\\", "/")
        self._record_file(rel_doc)
        return {
            "ok": True,
            "summary": f"对齐课时 {lno} 索引（关联 {len(valid_refs)} 份教案，USER_OWNED 零改动）",
            "output": f"Synced AI_MANAGED index for {rel_doc} with {len(valid_refs)} references (USER_OWNED preserved byte-for-byte).",
        }

    def _tool_update_course_settings(self, args: Dict[str, Any]) -> Dict[str, Any]:
        raw_current = MissionManager.get_user_mission(self.course_id)
        current = MissionManager.parse_mission_markdown(raw_current)

        goal = str(args.get("goal") or "").strip() or current.get("goal") or "自由探索中（未指定长期课题）"
        time_budget = str(args.get("time_budget") or "").strip() or current.get("time_budget") or "灵活安排"
        constraints = str(args.get("constraints") or "").strip() or current.get("constraints") or "无特殊限制"
        skill_level = str(args.get("skill_level") or "").strip() or current.get("skill_level") or "待评估"

        new_md = (
            "# Mission Objective\n\n"
            f"**Goal**: {goal}\n\n"
            f"**Time Budget**: {time_budget}\n\n"
            f"**Constraints**: {constraints}\n\n"
            f"**Verified Skill Level**: {skill_level}\n"
        )
        MissionManager.upsert_user_mission(self.course_id, new_md)
        MaterialsManager.save_material_content("Settings/user_mission.md", new_md, course_id=self.course_id)
        self._record_file("Settings/user_mission.md")
        self.settings_touched = True
        return {
            "ok": True,
            "summary": "已更新 Settings/user_mission.md 与课题配置",
            "output": f"Updated Settings/user_mission.md:\n{new_md}",
        }

    def _tool_move_sandbox_file(self, args: Dict[str, Any]) -> Dict[str, Any]:
        src_rel = _norm_rel(str(args.get("source_path") or ""))
        dst_rel = _norm_rel(str(args.get("target_path") or ""))
        if not _is_safe_sandbox_file(src_rel) or not _is_safe_sandbox_file(dst_rel):
            return {"ok": False, "summary": "沙盒移动路径被安全拦截", "output": "Error: Both source_path and target_path must be safe files inside Sandbox/"}
        if src_rel == dst_rel:
            return {"ok": True, "summary": f"文件已在目标位置: {dst_rel}", "output": f"No-op: {src_rel} already at destination."}

        src_abs = MaterialsManager._get_safe_path(src_rel, course_id=self.course_id)
        dst_abs = MaterialsManager._get_safe_path(dst_rel, course_id=self.course_id)
        if not os.path.isfile(src_abs):
            return {"ok": False, "summary": f"源草稿不存在: {src_rel}", "output": f"Error: Source file not found: {src_rel}"}
        if os.path.exists(dst_abs):
            return {"ok": False, "summary": f"目标已存在，拒绝覆盖: {dst_rel}", "output": f"Error: Target already exists: {dst_rel}"}

        os.makedirs(os.path.dirname(dst_abs), exist_ok=True)
        shutil.move(src_abs, dst_abs)
        self._record_file(src_rel)
        self._record_file(dst_rel)
        return {
            "ok": True,
            "summary": f"归位草稿 {src_rel} → {dst_rel}",
            "output": f"Moved {src_rel} to {dst_rel}.",
        }
