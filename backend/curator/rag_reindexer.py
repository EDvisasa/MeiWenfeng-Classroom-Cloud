import inspect
import logging
import os
from typing import Any, Dict, List, Optional

from backend.services.rag_factory import get_rag_client

logger = logging.getLogger(__name__)


def normalize_rel_path(rel_path: str) -> str:
    """Normalizes a workspace-relative path to clean POSIX forward slashes."""
    norm = (rel_path or "").replace("\\", "/").strip()
    while norm.startswith("./"):
        norm = norm[2:]
    return norm.lstrip("/")


def resolve_sync_course_and_key(
    file_path: str,
    explicit_course_id: Optional[str] = None,
) -> tuple[str, str]:
    """Resolves (course_id, normalized_relative_source_key) for an arbitrary workspace file path."""
    from backend.services.course_manager import get_active_course_id, get_selected_course_id
    from backend.services.materials_manager import MaterialsManager

    abs_path = os.path.abspath(file_path)
    materials_root = os.path.abspath(MaterialsManager._get_base_materials_dir())
    courses_root = os.path.abspath(os.path.join(materials_root, "courses"))
    daily_default_root = os.path.abspath(os.path.join(materials_root, "daily", "default"))

    inferred_cid: Optional[str] = None
    inferred_key: Optional[str] = None

    try:
        if os.path.commonpath([courses_root, abs_path]) == courses_root:
            rel_from_courses = os.path.relpath(abs_path, courses_root).replace("\\", "/")
            parts = rel_from_courses.split("/", 1)
            if len(parts) == 2 and parts[0]:
                inferred_cid, inferred_key = parts[0], normalize_rel_path(parts[1])
        elif os.path.commonpath([daily_default_root, abs_path]) == daily_default_root:
            inferred_cid = "default"
            inferred_key = normalize_rel_path(os.path.relpath(abs_path, daily_default_root))
        elif os.path.commonpath([materials_root, abs_path]) == materials_root:
            inferred_cid = "default"
            inferred_key = normalize_rel_path(os.path.relpath(abs_path, materials_root))
    except ValueError:
        pass

    if explicit_course_id:
        cid = explicit_course_id
    elif inferred_cid:
        cid = inferred_cid
    else:
        active_cid = get_active_course_id()
        cid = active_cid if active_cid != "default" else get_selected_course_id()

    source_key = inferred_key or os.path.basename(abs_path)
    return cid, source_key


def call_sync_knowledge(
    rag_client: Any,
    files_content: Dict[str, str],
    dataset_name: str,
    course_id: str,
) -> Dict[str, Any]:
    """Invokes rag_client.sync_knowledge, forwarding course_id whenever the client signature accepts it."""
    sig = inspect.signature(rag_client.sync_knowledge)
    params = sig.parameters
    accepts_cid = "course_id" in params or any(
        p.kind == inspect.Parameter.VAR_KEYWORD for p in params.values()
    )
    if accepts_cid:
        return rag_client.sync_knowledge(files_content, dataset_name=dataset_name, course_id=course_id)
    return rag_client.sync_knowledge(files_content, dataset_name=dataset_name)


def sync_course_file(
    rel_path: str,
    content: str,
    course_id: Optional[str] = None,
    dataset_name: str = "Classroom_Knowledge",
) -> Dict[str, Any]:
    """Synchronizes a single course file into RAG under its normalized relative path and course_id."""
    cid = course_id or "default"
    norm_path = normalize_rel_path(rel_path)
    rag_client = get_rag_client()
    return call_sync_knowledge(rag_client, {norm_path: content}, dataset_name=dataset_name, course_id=cid)


def remove_course_file(
    rel_path: str,
    course_id: Optional[str] = None,
    dataset_name: str = "Classroom_Knowledge",
) -> int:
    """Removes all indexed RAG chunks for a specific course file relative path."""
    cid = course_id or "default"
    norm_path = normalize_rel_path(rel_path)
    rag_client = get_rag_client()
    delete_fn = getattr(rag_client, "delete_knowledge_source", None)
    if callable(delete_fn):
        return int(delete_fn(norm_path, dataset_name=dataset_name, course_id=cid) or 0)
    return 0


def reindex_course_references(
    course_id: Optional[str] = None,
    materials_root: Optional[str] = None,
    dataset_name: str = "Classroom_Knowledge",
) -> Dict[str, Any]:
    """Re-indexes all non-README Markdown lecture notes in a course's References/ directory."""
    from backend.services.materials_manager import MaterialsManager

    cid = course_id or "default"
    if materials_root:
        if cid != "default":
            refs_dir = os.path.join(materials_root, "courses", cid, "References")
        else:
            refs_dir = os.path.join(materials_root, "daily", "default", "References")
    else:
        refs_dir = os.path.join(MaterialsManager._get_materials_dir(cid), "References")

    files_map: Dict[str, str] = {}
    if os.path.isdir(refs_dir):
        for root, _, files in os.walk(refs_dir):
            for fname in sorted(files):
                if not fname.endswith(".md") or fname.lower() == "readme.md":
                    continue
                full_path = os.path.join(root, fname)
                rel_from_refs = os.path.relpath(full_path, refs_dir).replace("\\", "/")
                rel_key = f"References/{rel_from_refs}"
                try:
                    with open(full_path, "r", encoding="utf-8", errors="ignore") as f:
                        content = f.read()
                    if content.strip():
                        files_map[rel_key] = content
                except Exception as exc:
                    logger.warning(f"Failed reading {full_path} during reindex: {exc}")

    if not files_map:
        return {"status": "success", "course_id": cid, "indexed_files": [], "message": "No reference documents to index."}

    rag_client = get_rag_client()
    result = call_sync_knowledge(rag_client, files_map, dataset_name=dataset_name, course_id=cid)
    return {
        "status": result.get("status", "success") if isinstance(result, dict) else "success",
        "course_id": cid,
        "indexed_files": sorted(files_map.keys()),
        "detail": result,
    }
