import os
import re
import sys
import json
import logging
from typing import Optional, List, Dict, Any

logger = logging.getLogger(__name__)

_PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEFAULT_PROD_MATERIALS_DIR = os.path.abspath(os.path.join(_PROJECT_ROOT, "data", "materials"))

class MaterialsManager:
    @classmethod
    def _sanitize_course_id(cls, course_id: Optional[str]) -> Optional[str]:
        """Validate course_id: allows alphanumeric, dash, and underscore; rejects paths/traversal."""
        if not course_id or course_id in ("default", "", "root", "None"):
            return None
        if not re.match(r'^[a-zA-Z0-9_\-]+$', course_id):
            raise ValueError("Forbidden: Invalid course ID: only alphanumeric, dashes, and underscores allowed")
        return course_id

    @classmethod
    def _get_base_materials_dir(cls) -> str:
        """Resolve the root directory for all materials (overridable via MATERIALS_DIR env var or tests)."""
        override = (os.environ.get("MATERIALS_DIR") or "").strip()
        if override:
            return os.path.abspath(override)
        return DEFAULT_PROD_MATERIALS_DIR

    @classmethod
    def _check_mutation_safety(cls, action: str, target_path: Optional[str] = None) -> None:
        """运行时安全防护 (Bug #71)：严禁在测试环境下对生产 data/materials 目录执行任何写/删/Git 操作。"""
        is_test_env = "pytest" in sys.modules or os.environ.get("TESTING") == "1"
        if not is_test_env:
            return
        check_target = os.path.abspath(target_path or cls._get_base_materials_dir())
        prod_norm = os.path.normcase(DEFAULT_PROD_MATERIALS_DIR)
        target_norm = os.path.normcase(check_target)
        try:
            in_prod = os.path.commonpath([prod_norm, target_norm]) == prod_norm
        except ValueError:
            in_prod = False
        if in_prod:
            raise RuntimeError(
                f"【全域红线拦截】禁止在测试环境下改写生产教案工作区: {check_target} (Action: {action})！"
                f"测试流程必须依赖 conftest.py 的 isolate_materials_dir 或重定向 MATERIALS_DIR / _get_base_materials_dir 至临时目录。"
            )

    @classmethod
    def _get_materials_dir(cls, course_id: Optional[str] = None) -> str:
        """Resolve isolated workspace root: daily/default/ for default, or courses/<course_id>/ for named courses."""
        base_materials = cls._get_base_materials_dir()

        safe_course_id = cls._sanitize_course_id(course_id)
        if safe_course_id:
            courses_base = os.path.abspath(os.path.join(base_materials, "courses"))
            target_dir = os.path.abspath(os.path.join(courses_base, safe_course_id))
            if not os.path.normcase(target_dir).startswith(os.path.normcase(courses_base)):
                raise ValueError("Forbidden: Directory traversal attempt")
            return target_dir

        return os.path.abspath(os.path.join(base_materials, "daily", "default"))

    SANDBOX_EDITABLE_EXTS = {
        ".md", ".txt", ".py", ".c", ".cpp", ".cc", ".h", ".hpp",
        ".js", ".jsx", ".ts", ".tsx", ".json", ".csv", ".html",
        ".css", ".sql", ".yaml", ".yml", ".xml", ".java", ".go", ".rs",
    }

    DELETABLE_CATEGORIES = {"References", "Sandbox", "Lessons"}

    @classmethod
    def _is_allowed_deletable_path(cls, rel_path: str, safe_path: str) -> bool:
        norm_rel = (rel_path or "").replace("\\", "/").strip().lstrip("/")
        if "/" not in norm_rel:
            return False
        top_dir = norm_rel.split("/", 1)[0]
        if top_dir not in cls.DELETABLE_CATEGORIES:
            return False
        ext = os.path.splitext(safe_path)[1].lower()
        if top_dir == "References":
            return ext == ".md"
        if top_dir == "Lessons":
            return ext in {".md", ".html"}
        if top_dir == "Sandbox":
            return ext in cls.SANDBOX_EDITABLE_EXTS
        return False

    @classmethod
    def _is_allowed_editable_path(cls, rel_path: str, safe_path: str) -> bool:
        norm_rel = (rel_path or "").replace("\\", "/").strip().lstrip("/")
        ext = os.path.splitext(safe_path)[1].lower()
        if ext == ".md":
            return True
        if norm_rel == "Settings/glossary.json":
            return True
        if norm_rel.startswith("Sandbox/") and ext in cls.SANDBOX_EDITABLE_EXTS:
            return True
        return False

    @classmethod
    def _get_safe_path(cls, rel_path: str, course_id: Optional[str] = None, require_md: bool = False) -> str:
        materials_dir = cls._get_materials_dir(course_id)
        safe_path = os.path.abspath(os.path.join(materials_dir, rel_path))
        if not os.path.normcase(safe_path).startswith(os.path.normcase(materials_dir)):
            raise ValueError("Forbidden: Directory traversal attempt")
        if require_md and not cls._is_allowed_editable_path(rel_path, safe_path):
            raise ValueError("Forbidden: File type not allowed for modification")
        return safe_path

    @classmethod
    def list_courses(cls) -> List[Dict[str, Any]]:
        """List all isolated courses along with the default global course."""
        courses = [
            {
                "id": "default",
                "name": "全局日常记录文件（通用）",
                "is_default": True
            }
        ]
        base_materials = cls._get_base_materials_dir()
        courses_base = os.path.join(base_materials, "courses")
        if os.path.exists(courses_base) and os.path.isdir(courses_base):
            for entry in sorted(os.listdir(courses_base)):
                entry_path = os.path.join(courses_base, entry)
                if os.path.isdir(entry_path):
                    meta_path = os.path.join(entry_path, "course.json")
                    course_name = entry
                    if os.path.exists(meta_path):
                        try:
                            with open(meta_path, "r", encoding="utf-8") as f:
                                meta = json.load(f)
                                course_name = meta.get("name", entry)
                        except Exception as e:
                            logger.warning(f"Failed to read course meta for {entry}: {e}")
                    courses.append({
                        "id": entry,
                        "name": course_name,
                        "is_default": False
                    })
        return courses

    @classmethod
    def create_course(cls, course_id: str, name: Optional[str] = None) -> Dict[str, Any]:
        """Create a new isolated course directory with standard subfolders and metadata."""
        safe_id = cls._sanitize_course_id(course_id)
        if not safe_id:
            raise ValueError("Forbidden: Course ID cannot be empty or default")

        base_materials = cls._get_base_materials_dir()
        courses_base = os.path.abspath(os.path.join(base_materials, "courses"))
        target_dir = os.path.abspath(os.path.join(courses_base, safe_id))
        if not os.path.normcase(target_dir).startswith(os.path.normcase(courses_base)):
            raise ValueError("Forbidden: Directory traversal attempt")
        cls._check_mutation_safety("create_course", target_dir)

        os.makedirs(target_dir, exist_ok=True)
        for folder in ["Lessons", "Sandbox", "References", "LDRs", "Settings"]:
            os.makedirs(os.path.join(target_dir, folder), exist_ok=True)

        display_name = name.strip() if name and name.strip() else safe_id
        meta = {
            "id": safe_id,
            "name": display_name
        }
        meta_path = os.path.join(target_dir, "course.json")
        with open(meta_path, "w", encoding="utf-8") as f:
            json.dump(meta, f, ensure_ascii=False, indent=2)

        return meta

    @classmethod
    def build_knowledge_tree(cls, course_id: Optional[str] = None) -> List[Dict[str, Any]]:
        """
        Scans data/materials/ (or data/materials/courses/<course_id>/) and returns:
        [
            {
                "category": "Lessons",
                "files": [{"name": "0001-React基础", "path": "Lessons/0001-React基础.md"}]
            },
            ...
        ]
        """
        materials_dir = cls._get_materials_dir(course_id)
        if not os.path.exists(materials_dir):
            return []

        tree = []
        preferred_order = ["Lessons", "LDRs", "References", "Sandbox", "Settings"]
        
        # Subdirs in target dir; exclude hidden dirs (e.g. .git) and legacy "courses"
        subdirs = [
            d for d in os.listdir(materials_dir)
            if os.path.isdir(os.path.join(materials_dir, d)) and not d.startswith(".") and d != "courses"
        ]
        
        sorted_subdirs = sorted(subdirs, key=lambda x: preferred_order.index(x) if x in preferred_order else 999)

        for category in sorted_subdirs:
            cat_path = os.path.join(materials_dir, category)
            files_list = []
            if os.path.exists(cat_path):
                if category == "Sandbox":
                    # Recursively surface cross-discipline practice/homework files under Sandbox/lesson_XX/
                    for walk_root, dirnames, filenames in os.walk(cat_path):
                        dirnames[:] = sorted(d for d in dirnames if not d.startswith("."))
                        for file in sorted(filenames):
                            ext = os.path.splitext(file)[1].lower()
                            if ext not in cls.SANDBOX_EDITABLE_EXTS:
                                continue
                            full_f = os.path.join(walk_root, file)
                            sub_rel = os.path.relpath(full_f, cat_path).replace("\\", "/")
                            rel_path = f"{category}/{sub_rel}"
                            display_name = sub_rel[:-3] if (ext == ".md" and "/" not in sub_rel) else sub_rel
                            files_list.append({
                                "name": display_name,
                                "path": rel_path,
                            })
                    files_list.sort(key=lambda item: item["path"])
                else:
                    for file in sorted(os.listdir(cat_path)):
                        full_f = os.path.join(cat_path, file)
                        if not os.path.isfile(full_f):
                            continue
                        ext = os.path.splitext(file)[1].lower()
                        is_md = ext == ".md"
                        is_lesson_html = category == "Lessons" and ext == ".html"
                        is_glossary_json = category == "Settings" and file == "glossary.json"
                        if is_md or is_lesson_html or is_glossary_json:
                            rel_path = f"{category}/{file}"
                            files_list.append({
                                "name": file[:-3] if is_md else file,
                                "path": rel_path,
                                **({"read_only": True} if is_lesson_html else {}),
                            })
            if files_list or category in preferred_order:
                tree.append({
                    "category": category,
                    "files": files_list
                })
                
        return tree

    @classmethod
    def get_material_content(cls, rel_path: str, course_id: Optional[str] = None) -> str:
        """Reads a specific markdown file from data/materials/ or course directory."""
        safe_path = cls._get_safe_path(rel_path, course_id=course_id)
        if os.path.exists(safe_path) and os.path.isfile(safe_path):
            with open(safe_path, "r", encoding="utf-8") as f:
                return f.read()
        return f"Document not found: {rel_path}"

    @classmethod
    def save_material_content(cls, rel_path: str, content: str, course_id: Optional[str] = None) -> bool:
        """Saves a markdown file to materials or course directory with path traversal and extension protection."""
        safe_path = cls._get_safe_path(rel_path, course_id=course_id, require_md=True)
        cls._check_mutation_safety("save_material_content", safe_path)
        os.makedirs(os.path.dirname(safe_path), exist_ok=True)
        with open(safe_path, "w", encoding="utf-8") as f:
            f.write(content)
        return True

    @classmethod
    def delete_material(cls, rel_path: str, course_id: Optional[str] = None) -> str:
        """Deletes a file strictly under References/, Sandbox/, or Lessons/ with path traversal protection."""
        safe_path = cls._get_safe_path(rel_path, course_id=course_id, require_md=False)
        cls._check_mutation_safety("delete_material", safe_path)
        if not cls._is_allowed_deletable_path(rel_path, safe_path):
            raise ValueError("Forbidden: Only files under References/, Sandbox/, or Lessons/ may be deleted")
        if not os.path.exists(safe_path) or not os.path.isfile(safe_path):
            raise FileNotFoundError(f"Document not found: {rel_path}")
        os.remove(safe_path)
        return (rel_path or "").replace("\\", "/").strip().lstrip("/")
