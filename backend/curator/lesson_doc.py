import os
import re
from typing import List, Optional

AI_MANAGED_START = "<!-- AI_MANAGED:START -->"
AI_MANAGED_END = "<!-- AI_MANAGED:END -->"
USER_OWNED_START = "<!-- USER_OWNED:START -->"
USER_OWNED_END = "<!-- USER_OWNED:END -->"

_DEFAULT_USER_OWNED_BODY = (
    "\n## 3. 我的知识总结与知识框图\n"
    "<!-- 人类主权区：本讲结束后请在此沉淀个人总结或知识框图；后台教务整理只读禁改 -->\n\n"
)


def parse_key_points(raw: str) -> List[str]:
    """Splits semicolon/newline/comma-separated key points into a clean ordered list."""
    if not raw or not isinstance(raw, str):
        return []
    parts = re.split(r"[;；\n]+", raw)
    return [p.strip(" -•*·\t\r") for p in parts if p.strip(" -•*·\t\r")]


def lesson_filename(lesson_no: int, topic: str) -> str:
    """Builds a deterministic, filesystem-safe filename for a single lesson archive."""
    safe_topic = re.sub(r'[\\/:*?"<>|\r\n]+', "_", (topic or "未命名课时").strip())
    safe_topic = re.sub(r"\s+", "_", safe_topic).strip("_")[:48] or "lesson"
    return f"{int(lesson_no):02d}_{safe_topic}.md"


def _resolve_lessons_dir(course_id: str, materials_root: Optional[str] = None) -> str:
    from backend.services.materials_manager import MaterialsManager

    if materials_root:
        if course_id and course_id != "default":
            return os.path.join(materials_root, "courses", course_id, "Lessons")
        return os.path.join(materials_root, "daily", "default", "Lessons")
    return os.path.join(MaterialsManager._get_materials_dir(course_id), "Lessons")


def _find_existing_lesson_file(lessons_dir: str, lesson_no: int, default_name: str) -> str:
    """Finds an existing file matching the same lesson_no prefix so each lesson strictly keeps ONE file."""
    prefix = f"{int(lesson_no):02d}_"
    if os.path.isdir(lessons_dir):
        for fname in sorted(os.listdir(lessons_dir)):
            if fname.startswith(prefix) and fname.endswith(".md"):
                return os.path.join(lessons_dir, fname)
    return os.path.join(lessons_dir, default_name)


def _render_ai_managed_body(
    phase: str,
    key_points: str,
    reference_files: Optional[List[str]],
    assignment_summary: str,
    lesson_no: int,
) -> str:
    points = parse_key_points(key_points)
    lines = ["", "## 1. 本讲知识点拆解与关联教案"]
    if phase:
        lines.append(f"- **所属阶段**：{phase}")
    if points:
        lines.append("- **核心知识点**：")
        for pt in points:
            lines.append(f"  - {pt}")
    else:
        lines.append("- **核心知识点**：待开讲或整理时细化补充")

    refs = [r.strip() for r in (reference_files or []) if r and r.strip()]
    if refs:
        lines.append("- **关联教案**：")
        for ref in refs:
            lines.append(f"  - `{ref}`")
    else:
        lines.append("- **关联教案**：暂无（课堂 `<explainer>` 落盘后自动归档至 `References/`）")

    lines.extend(["", "## 2. 作业与实操概括"])
    if assignment_summary and assignment_summary.strip():
        summary_str = assignment_summary.strip()
        if summary_str.startswith("-") or "\n" in summary_str:
            lines.append(summary_str)
        else:
            lines.append(f"- {summary_str}")
    else:
        lines.append(f"- 作业状态：暂未布置（演练草稿目录：`Sandbox/lesson_{int(lesson_no):02d}/`）")
    lines.append("")
    return "\n".join(lines)


def _extract_preserved_user_block(existing_text: str) -> str:
    """Extracts the exact USER_OWNED inner slice, or safeguards all non-AI text if markers were removed."""
    if USER_OWNED_START in existing_text and USER_OWNED_END in existing_text:
        after_start = existing_text.split(USER_OWNED_START, 1)[1]
        return after_start.split(USER_OWNED_END, 1)[0]

    # User accidentally deleted comment anchors: strip any surviving AI_MANAGED region and preserve every remaining line.
    cleaned = existing_text
    if AI_MANAGED_START in cleaned and AI_MANAGED_END in cleaned:
        before = cleaned.split(AI_MANAGED_START, 1)[0]
        after = cleaned.split(AI_MANAGED_END, 1)[1]
        cleaned = (before + "\n" + after).strip()
    else:
        cleaned = cleaned.strip()

    if not cleaned:
        return _DEFAULT_USER_OWNED_BODY
    return f"\n{cleaned}\n"


def upsert_lesson_document(
    course_id: str,
    lesson_no: int,
    topic: str,
    phase: str = "",
    key_points: str = "",
    reference_files: Optional[List[str]] = None,
    assignment_summary: str = "",
    materials_root: Optional[str] = None,
) -> str:
    """Creates or updates a single lesson's Lessons/XX_*.md file while preserving USER_OWNED byte-for-byte."""
    cid = course_id or "default"
    lessons_dir = _resolve_lessons_dir(cid, materials_root=materials_root)
    os.makedirs(lessons_dir, exist_ok=True)

    target_path = _find_existing_lesson_file(lessons_dir, lesson_no, lesson_filename(lesson_no, topic))
    if os.path.exists(target_path):
        with open(target_path, "r", encoding="utf-8", errors="ignore") as f:
            existing_text = f.read()
        user_owned_inner = _extract_preserved_user_block(existing_text)
    else:
        user_owned_inner = _DEFAULT_USER_OWNED_BODY

    ai_body = _render_ai_managed_body(
        phase=phase,
        key_points=key_points,
        reference_files=reference_files,
        assignment_summary=assignment_summary,
        lesson_no=lesson_no,
    )

    document = (
        f"# 课时 {int(lesson_no):02d}：{topic}\n\n"
        f"{AI_MANAGED_START}"
        f"{ai_body}"
        f"{AI_MANAGED_END}\n\n"
        f"{USER_OWNED_START}"
        f"{user_owned_inner}"
        f"{USER_OWNED_END}\n"
    )

    with open(target_path, "w", encoding="utf-8") as f:
        f.write(document)
    return target_path


_ATX_HEADING_RE = re.compile(r"^(#{1,6})(\s+.*)$")


def _normalize_user_summary_headings(markdown: str, min_target_level: int = 3) -> str:
    """
    Ensures headings written under `## 3. 我的知识总结与知识框图` start at `###` or deeper
    so Markmap / Markdown outlines always nest them cleanly under section 3 instead of
    detaching as sibling `##` headings. Skips fenced code blocks (e.g. ```mermaid).
    """
    lines = markdown.splitlines()
    in_fence = False
    fence_marker = ""
    min_found = None

    for line in lines:
        stripped = line.lstrip()
        if stripped.startswith("```") or stripped.startswith("~~~"):
            marker = stripped[:3]
            if not in_fence:
                in_fence = True
                fence_marker = marker
            elif stripped.startswith(fence_marker):
                in_fence = False
                fence_marker = ""
            continue
        if in_fence:
            continue
        m = _ATX_HEADING_RE.match(line)
        if m:
            lvl = len(m.group(1))
            if min_found is None or lvl < min_found:
                min_found = lvl

    if min_found is None or min_found >= min_target_level:
        return markdown

    shift = min_target_level - min_found
    out = []
    in_fence = False
    fence_marker = ""
    for line in lines:
        stripped = line.lstrip()
        if stripped.startswith("```") or stripped.startswith("~~~"):
            marker = stripped[:3]
            if not in_fence:
                in_fence = True
                fence_marker = marker
            elif stripped.startswith(fence_marker):
                in_fence = False
                fence_marker = ""
            out.append(line)
            continue
        if in_fence:
            out.append(line)
            continue
        m = _ATX_HEADING_RE.match(line)
        if m:
            new_lvl = min(6, len(m.group(1)) + shift)
            out.append(f"{'#' * new_lvl}{m.group(2)}")
        else:
            out.append(line)
    return "\n".join(out)


def update_user_owned_section(
    course_id: str,
    lesson_no: int,
    topic: str,
    user_markdown: str,
    mode: str = "append",
    phase: str = "",
    key_points: str = "",
    materials_root: Optional[str] = None,
) -> str:
    """
    Explicit user-initiated write to a lesson's USER_OWNED section (e.g. clicking '写入本讲笔记').
    Guarantees AI_MANAGED stays intact while safely appending or replacing USER_OWNED.
    """
    cid = course_id or "default"
    target_path = upsert_lesson_document(
        course_id=cid,
        lesson_no=lesson_no,
        topic=topic,
        phase=phase,
        key_points=key_points,
        materials_root=materials_root,
    )
    with open(target_path, "r", encoding="utf-8", errors="ignore") as f:
        existing_text = f.read()

    clean_incoming = _normalize_user_summary_headings((user_markdown or "").strip())
    if not clean_incoming:
        return target_path

    current_user_inner = _extract_preserved_user_block(existing_text)
    is_default_placeholder = "<!-- 人类主权区：" in current_user_inner and len(current_user_inner.strip().splitlines()) <= 2

    if mode == "replace" or is_default_placeholder:
        if "## 3." in clean_incoming:
            new_user_inner = f"\n{clean_incoming}\n"
        else:
            new_user_inner = f"\n## 3. 我的知识总结与知识框图\n\n{clean_incoming}\n"
    else:
        new_user_inner = f"{current_user_inner.rstrip()}\n\n{clean_incoming}\n"

    if USER_OWNED_START in existing_text and USER_OWNED_END in existing_text:
        prefix = existing_text.split(USER_OWNED_START, 1)[0]
        suffix = existing_text.split(USER_OWNED_END, 1)[1]
        updated_doc = f"{prefix}{USER_OWNED_START}{new_user_inner}{USER_OWNED_END}{suffix}"
    else:
        updated_doc = (
            f"{existing_text.rstrip()}\n\n"
            f"{USER_OWNED_START}{new_user_inner}{USER_OWNED_END}\n"
        )

    with open(target_path, "w", encoding="utf-8") as f:
        f.write(updated_doc)
    return target_path

