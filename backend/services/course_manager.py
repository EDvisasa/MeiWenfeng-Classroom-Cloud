import sqlite3
import os
from datetime import datetime

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_DEFAULT_DB_PATH = os.path.join(BACKEND_DIR, "classroom.db")
DB_PATH = _DEFAULT_DB_PATH

# In-memory mirror kept aligned with SQLite course_runtime_state row (id=1).
_active_course_id: str = "default"


def _resolve_db_path() -> str:
    """Resolves DB path, honoring both course_manager.DB_PATH and backend.database.DB_PATH patches."""
    if DB_PATH != _DEFAULT_DB_PATH:
        return DB_PATH
    try:
        import backend.database as db_mod
        if getattr(db_mod, "DB_PATH", None):
            return db_mod.DB_PATH
    except Exception:
        pass
    return DB_PATH


def _get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(_resolve_db_path())
    conn.row_factory = sqlite3.Row
    return conn


def _ensure_runtime_state_table(conn: sqlite3.Connection) -> None:
    """Ensures course_runtime_state table and singleton row (id=1) exist."""
    cursor = conn.cursor()
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS course_runtime_state (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            selected_course_id TEXT NOT NULL DEFAULT 'default',
            active_course_id TEXT NOT NULL DEFAULT 'default',
            is_in_lesson INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
    """)
    cursor.execute(
        """
        INSERT OR IGNORE INTO course_runtime_state (id, selected_course_id, active_course_id, is_in_lesson)
        VALUES (1, 'default', 'default', 0)
        """
    )


def _has_column(conn, table: str, column: str) -> bool:
    try:
        cursor = conn.cursor()
        cursor.execute(f"PRAGMA table_info({table})")
        cols = [c[1] for c in cursor.fetchall()]
        return column in cols
    except Exception:
        return False


def _update_runtime_state(
    selected_course_id: str | None = None,
    active_course_id: str | None = None,
    is_in_lesson_flag: bool | None = None,
    touch_last_accessed_for: str | None = None,
) -> dict:
    """Atomically updates specified fields of persisted course_runtime_state (row id=1)."""
    global _active_course_id
    conn = None
    try:
        conn = _get_conn()
        _ensure_runtime_state_table(conn)
        row = conn.execute(
            "SELECT selected_course_id, active_course_id, is_in_lesson FROM course_runtime_state WHERE id = 1"
        ).fetchone()
        cur_selected = (row["selected_course_id"] or "default") if row else "default"
        cur_active = (row["active_course_id"] or "default") if row else (_active_course_id or "default")
        cur_lesson = bool(row["is_in_lesson"]) if row else False

        new_selected = (selected_course_id or "default") if selected_course_id is not None else cur_selected
        new_active = (active_course_id or "default") if active_course_id is not None else cur_active
        new_lesson = int(bool(is_in_lesson_flag)) if is_in_lesson_flag is not None else int(cur_lesson)

        conn.execute(
            """
            UPDATE course_runtime_state
            SET selected_course_id = ?, active_course_id = ?, is_in_lesson = ?, updated_at = datetime('now')
            WHERE id = 1
            """,
            (new_selected, new_active, new_lesson),
        )
        if touch_last_accessed_for:
            conn.execute(
                "UPDATE courses SET last_accessed_at = datetime('now') WHERE id = ?",
                (touch_last_accessed_for,),
            )
        conn.commit()
        _active_course_id = new_active
        return {
            "selected_course_id": new_selected,
            "active_course_id": new_active,
            "is_in_lesson": bool(new_lesson),
        }
    except Exception:
        if active_course_id is not None:
            _active_course_id = active_course_id or "default"
        return {
            "selected_course_id": selected_course_id or "default",
            "active_course_id": _active_course_id,
            "is_in_lesson": bool(is_in_lesson_flag) if is_in_lesson_flag is not None else False,
        }
    finally:
        if conn:
            conn.close()


def get_course_state() -> dict:
    """Returns persisted runtime course state: selected_course_id, active_course_id, and is_in_lesson."""
    global _active_course_id
    conn = None
    try:
        conn = _get_conn()
        _ensure_runtime_state_table(conn)
        conn.commit()
        row = conn.execute(
            "SELECT selected_course_id, active_course_id, is_in_lesson FROM course_runtime_state WHERE id = 1"
        ).fetchone()
        if row:
            state = {
                "selected_course_id": row["selected_course_id"] or "default",
                "active_course_id": row["active_course_id"] or "default",
                "is_in_lesson": bool(row["is_in_lesson"]),
            }
            _active_course_id = state["active_course_id"]
            return state
    except Exception:
        pass
    finally:
        if conn:
            conn.close()
    return {
        "selected_course_id": "default",
        "active_course_id": _active_course_id or "default",
        "is_in_lesson": False,
    }


def get_selected_course_id() -> str:
    """Returns the persisted sidebar-selected course ID (falls back to 'default')."""
    return get_course_state()["selected_course_id"]


def set_selected_course_id(course_id: str) -> str:
    """Persists the sidebar-selected course ID without altering the active archive target."""
    return _update_runtime_state(selected_course_id=course_id or "default")["selected_course_id"]


def is_in_lesson() -> bool:
    """Returns whether an active /lesson lock is currently engaged."""
    return get_course_state()["is_in_lesson"]


def enter_lesson_lock(course_id: str) -> dict:
    """Locks active archive & selected course onto target course during /lesson."""
    cid = course_id or "default"
    return _update_runtime_state(
        selected_course_id=cid,
        active_course_id=cid,
        is_in_lesson_flag=True,
        touch_last_accessed_for=cid,
    )


def exit_lesson_lock() -> dict:
    """Releases /lesson lock and resets active archive to 'default', preserving selected_course_id."""
    return _update_runtime_state(
        active_course_id="default",
        is_in_lesson_flag=False,
        touch_last_accessed_for="default",
    )


def get_active_course_id() -> str:
    """Returns the currently active archive course ID (falls back to 'default')."""
    return get_course_state()["active_course_id"]


def set_active_course_id(course_id: str) -> str:
    """Sets the active archive course ID and updates last_accessed_at in the database."""
    cid = course_id or "default"
    return _update_runtime_state(
        active_course_id=cid,
        touch_last_accessed_for=cid,
    )["active_course_id"]


def reset_active_course_id() -> str:
    """Resets the currently active archive course ID back to 'default'."""
    return set_active_course_id("default")

def create_course(course_id: str, name: str) -> dict:
    """Creates a new course entry in the courses table if it does not already exist."""
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        cursor.execute(
            "INSERT OR IGNORE INTO courses (id, name, status, created_at, last_accessed_at) VALUES (?, ?, 'active', datetime('now'), datetime('now'))",
            (course_id, name)
        )
        conn.commit()
        cursor.execute("SELECT * FROM courses WHERE id = ?", (course_id,))
        row = cursor.fetchone()
        return dict(row) if row else {"id": course_id, "name": name, "status": "active"}
    finally:
        conn.close()

def list_courses() -> list[dict]:
    """Lists all available courses with 'default' first and remaining sorted consistently by id."""
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT id, name, status, created_at, last_accessed_at
            FROM courses
            ORDER BY CASE WHEN id = 'default' THEN 0 ELSE 1 END, id ASC
            """
        )
        rows = cursor.fetchall()
        result = []
        for r in rows:
            item = dict(r)
            item["is_default"] = item.get("id") == "default"
            result.append(item)
        return result
    except Exception:
        return []
    finally:
        conn.close()


def list_unified_courses() -> list[dict]:
    """
    Single Source of Truth (Bug #64 / ISSUE-74): merges SQLite `courses` and disk course directories
    deduplicated by id, always placing 'default' first and remaining sorted consistently by id.
    """
    from backend.services.materials_manager import MaterialsManager

    merged: dict[str, dict] = {}
    try:
        for disk_c in MaterialsManager.list_courses():
            cid = disk_c.get("id")
            if cid:
                merged[cid] = {
                    "id": cid,
                    "name": disk_c.get("name") or cid,
                    "status": "active",
                    "is_default": cid == "default",
                }
    except Exception:
        pass

    for db_c in list_courses():
        cid = db_c.get("id")
        if cid:
            merged[cid] = {
                **merged.get(cid, {}),
                **db_c,
                "is_default": cid == "default",
            }

    if "default" not in merged:
        merged["default"] = {
            "id": "default",
            "name": "全局日常记录文件（通用）",
            "status": "active",
            "is_default": True,
        }

    ordered = sorted(
        merged.values(),
        key=lambda item: (0 if item["id"] == "default" else 1, item["id"]),
    )
    return ordered

def get_course(course_id: str) -> dict | None:
    """Retrieves course details by id."""
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT id, name, status, created_at, last_accessed_at FROM courses WHERE id = ?", (course_id,))
        row = cursor.fetchone()
        return dict(row) if row else None
    except Exception:
        return None
    finally:
        conn.close()

def _course_scope(conn: sqlite3.Connection, cid: str) -> tuple[bool, bool, str, tuple, str]:
    """Returns (has_cid, has_lno, scope_sql, scope_params, order_by) for course_progress queries."""
    has_cid = _has_column(conn, "course_progress", "course_id")
    has_lno = _has_column(conn, "course_progress", "lesson_no")
    order_by = "lesson_no ASC, id ASC" if has_lno else "id ASC"
    if not has_cid:
        return has_cid, has_lno, "1=1", (), order_by
    if cid == "default":
        return has_cid, has_lno, "(course_id = 'default' OR course_id IS NULL)", (), order_by
    return has_cid, has_lno, "course_id = ?", (cid,), order_by


def _lesson_label(row: dict) -> str:
    lno = row.get("lesson_no")
    topic = row.get("topic") or "当前课时"
    return f"课时 {lno} · {topic}" if lno else topic


def format_lesson_advance_hint(completed_lesson: dict | None, next_lesson: dict | None) -> str:
    """Formats a user-facing progress transition message for chat system_hint banners."""
    if completed_lesson and next_lesson:
        return f"已完成「{_lesson_label(completed_lesson)}」，进度已推进至「{_lesson_label(next_lesson)}」。"
    if completed_lesson and not next_lesson:
        return f"已完成「{_lesson_label(completed_lesson)}」，当前阶段已排大纲已全部修完！"
    if not completed_lesson and next_lesson:
        return f"课程进度已开启，当前进入「{_lesson_label(next_lesson)}」。"
    return ""


def get_active_course(course_id: str | None = None) -> dict | None:
    """Retrieves the currently active course phase and topic for a specific course."""
    cid = course_id if course_id is not None else get_active_course_id()
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        _, _, scope_sql, scope_params, order_by = _course_scope(conn, cid)
        cursor.execute(
            f"SELECT * FROM course_progress WHERE {scope_sql} AND status = 'active' ORDER BY {order_by} LIMIT 1",
            scope_params,
        )
        row = cursor.fetchone()
        if row:
            return dict(row)
        return None
    finally:
        conn.close()


def get_next_pending_lesson(course_id: str | None = None, after_lesson: dict | None = None) -> dict | None:
    """Returns the next pending lesson without mutating database state."""
    cid = course_id if course_id is not None else get_active_course_id()
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        _, has_lno, scope_sql, scope_params, order_by = _course_scope(conn, cid)
        if after_lesson and has_lno and after_lesson.get("lesson_no") is not None:
            lno = after_lesson["lesson_no"]
            aid = after_lesson["id"]
            cursor.execute(
                f"SELECT * FROM course_progress WHERE {scope_sql} AND status = 'pending' "
                f"AND (lesson_no > ? OR (lesson_no = ? AND id > ?)) ORDER BY {order_by} LIMIT 1",
                (*scope_params, lno, lno, aid),
            )
        elif after_lesson:
            cursor.execute(
                f"SELECT * FROM course_progress WHERE {scope_sql} AND status = 'pending' AND id > ? ORDER BY {order_by} LIMIT 1",
                (*scope_params, after_lesson["id"]),
            )
        else:
            cursor.execute(
                f"SELECT * FROM course_progress WHERE {scope_sql} AND status = 'pending' ORDER BY {order_by} LIMIT 1",
                scope_params,
            )
        row = cursor.fetchone()
        return dict(row) if row else None
    finally:
        conn.close()


def advance_course_progress_with_details(course_id: str | None = None) -> tuple[dict | None, dict | None]:
    """Marks current active lesson completed, activates the next pending lesson, and returns (completed, next_active)."""
    cid = course_id if course_id is not None else get_active_course_id()
    completed_lesson = None
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        _, has_lno, scope_sql, scope_params, order_by = _course_scope(conn, cid)

        cursor.execute(
            f"SELECT * FROM course_progress WHERE {scope_sql} AND status = 'active' ORDER BY {order_by} LIMIT 1",
            scope_params,
        )
        active_row = cursor.fetchone()
        if active_row:
            completed_lesson = dict(active_row)
            cursor.execute("UPDATE course_progress SET status = 'completed' WHERE id = ?", (active_row["id"],))
            if has_lno and active_row["lesson_no"] is not None:
                lno = active_row["lesson_no"]
                cursor.execute(
                    f"SELECT id FROM course_progress WHERE {scope_sql} AND status = 'pending' "
                    f"AND (lesson_no > ? OR (lesson_no = ? AND id > ?)) ORDER BY {order_by} LIMIT 1",
                    (*scope_params, lno, lno, active_row["id"]),
                )
            else:
                cursor.execute(
                    f"SELECT id FROM course_progress WHERE {scope_sql} AND status = 'pending' AND id > ? ORDER BY {order_by} LIMIT 1",
                    (*scope_params, active_row["id"]),
                )
        else:
            cursor.execute(
                f"SELECT id FROM course_progress WHERE {scope_sql} AND status = 'pending' ORDER BY {order_by} LIMIT 1",
                scope_params,
            )

        next_row = cursor.fetchone()
        if next_row:
            cursor.execute("UPDATE course_progress SET status = 'active' WHERE id = ?", (next_row["id"],))
        conn.commit()
    finally:
        conn.close()

    sync_syllabus_markdown(cid)
    next_active = get_active_course(cid)
    _ensure_lesson_document_for_row(cid, next_active)
    return completed_lesson, next_active


def advance_course_progress(course_id: str | None = None) -> dict | None:
    """Marks current active course as completed and activates the next pending course for this course_id."""
    _, next_lesson = advance_course_progress_with_details(course_id)
    return next_lesson


def activate_lesson(
    course_id: str | None = None,
    lesson_id: int | None = None,
    lesson_no: int | None = None,
) -> dict | None:
    """Switches the target lesson to 'active' inside its course, reverting any prior uncompleted active lesson to 'pending'."""
    if lesson_id is None and lesson_no is None:
        return None
    if course_id is not None:
        cid = course_id or "default"
    else:
        active_cid = get_active_course_id()
        cid = active_cid if active_cid != "default" else get_selected_course_id()

    conn = _get_conn()
    try:
        cursor = conn.cursor()
        _, has_lno, scope_sql, scope_params, order_by = _course_scope(conn, cid)

        target_row = None
        if lesson_id is not None:
            cursor.execute(
                f"SELECT * FROM course_progress WHERE {scope_sql} AND id = ? LIMIT 1",
                (*scope_params, int(lesson_id)),
            )
            target_row = cursor.fetchone()
        if target_row is None and lesson_no is not None:
            if has_lno:
                cursor.execute(
                    f"SELECT * FROM course_progress WHERE {scope_sql} AND lesson_no = ? ORDER BY {order_by} LIMIT 1",
                    (*scope_params, int(lesson_no)),
                )
                target_row = cursor.fetchone()
            else:
                cursor.execute(f"SELECT * FROM course_progress WHERE {scope_sql} ORDER BY {order_by}", scope_params)
                rows = cursor.fetchall()
                idx = int(lesson_no) - 1
                if 0 <= idx < len(rows):
                    target_row = rows[idx]

        if not target_row:
            return None

        target_id = target_row["id"]
        cursor.execute(
            f"UPDATE course_progress SET status = 'pending' WHERE {scope_sql} AND status = 'active' AND id != ?",
            (*scope_params, target_id),
        )
        cursor.execute("UPDATE course_progress SET status = 'active' WHERE id = ?", (target_id,))
        conn.commit()
    finally:
        conn.close()

    sync_syllabus_markdown(cid)
    activated = get_active_course(cid)
    _ensure_lesson_document_for_row(cid, activated)
    return activated


def list_course_progress(course_id: str | None = None) -> list[dict]:
    """Lists all syllabus rows for a specific course ordered by lesson_no and id."""
    cid = course_id if course_id is not None else get_active_course_id()
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        _, _, scope_sql, scope_params, order_by = _course_scope(conn, cid)
        cursor.execute(
            f"SELECT * FROM course_progress WHERE {scope_sql} ORDER BY {order_by}",
            scope_params,
        )
        return [dict(r) for r in cursor.fetchall()]
    except Exception:
        return []
    finally:
        conn.close()


def get_formatted_syllabus(course_id: str | None = None) -> str:
    """Retrieves the entire syllabus history formatted for the AI to read, isolated by course_id."""
    cid = course_id if course_id is not None else get_active_course_id()
    rows = list_course_progress(cid)

    if not rows:
        return "当前没有任何课程进度。"

    lines = []
    current_phase = None

    for row in rows:
        phase = row["phase"]
        topic = row["topic"]
        status = row["status"]
        lesson_no = row.get("lesson_no")

        if phase != current_phase:
            lines.append(f"\n【{phase}】")
            current_phase = phase

        status_marker = "[未修]"
        if status == "completed":
            status_marker = "[已完成]"
        elif status == "active":
            status_marker = "[当前]"

        prefix = f"课时{lesson_no}: " if lesson_no else ""
        lines.append(f"- {status_marker} {prefix}{topic}")

    return "\n".join(lines).strip()


def sync_syllabus_markdown(course_id: str | None = None) -> None:
    """Mirrors the SQLite syllabus progress into Lessons/syllabus.md for the target course."""
    cid = course_id if course_id is not None else get_active_course_id()
    try:
        from backend.services.materials_manager import MaterialsManager

        materials_base = MaterialsManager._get_materials_dir()
        if cid and cid != "default":
            lessons_dir = os.path.join(materials_base, "courses", cid, "Lessons")
        else:
            lessons_dir = os.path.join(materials_base, "Lessons")
        os.makedirs(lessons_dir, exist_ok=True)
        syllabus_md_path = os.path.join(lessons_dir, "syllabus.md")
        syllabus_content = f"# Course Syllabus: {cid}\n\n{get_formatted_syllabus(cid)}\n"
        with open(syllabus_md_path, "w", encoding="utf-8") as f:
            f.write(syllabus_content)
    except Exception:
        pass


def _ensure_lesson_document_for_row(course_id: str, row: dict | None) -> None:
    """Lazily creates/refreshes the single Lessons/XX_*.md file for an activated lesson while preserving USER_OWNED."""
    if not row:
        return
    try:
        from backend.curator.lesson_doc import upsert_lesson_document

        lno = row.get("lesson_no") or 1
        topic = row.get("topic") or "未命名课时"
        phase = row.get("phase") or ""
        key_points = row.get("key_points") or ""
        upsert_lesson_document(
            course_id=course_id,
            lesson_no=int(lno),
            topic=topic,
            phase=phase,
            key_points=key_points,
        )
    except Exception:
        pass


def ensure_active_lesson(course_id: str | None = None) -> dict | None:
    """Returns the current active lesson, lazily promoting the first pending lesson when starting /lesson."""
    cid = course_id if course_id is not None else get_active_course_id()
    current = get_active_course(cid)
    if current:
        _ensure_lesson_document_for_row(cid, current)
        return current

    conn = _get_conn()
    promoted = False
    try:
        cursor = conn.cursor()
        _, _, scope_sql, scope_params, order_by = _course_scope(conn, cid)
        cursor.execute(
            f"SELECT id FROM course_progress WHERE {scope_sql} AND status = 'pending' ORDER BY {order_by} LIMIT 1",
            scope_params,
        )
        next_row = cursor.fetchone()
        if next_row:
            cursor.execute("UPDATE course_progress SET status = 'active' WHERE id = ?", (next_row["id"],))
            conn.commit()
            promoted = True
    finally:
        conn.close()

    if promoted:
        sync_syllabus_markdown(cid)
    active = get_active_course(cid)
    _ensure_lesson_document_for_row(cid, active)
    return active


def clear_pending_syllabus(course_id: str | None = None) -> int:
    """Deletes only unstarted ('pending') syllabus items for re-planning while preserving completed and active lessons."""
    cid = course_id if course_id is not None else get_active_course_id()
    conn = _get_conn()
    deleted = 0
    try:
        cursor = conn.cursor()
        _, _, scope_sql, scope_params, _ = _course_scope(conn, cid)
        cursor.execute(f"DELETE FROM course_progress WHERE {scope_sql} AND status = 'pending'", scope_params)
        deleted = cursor.rowcount
        conn.commit()
    finally:
        conn.close()

    sync_syllabus_markdown(cid)
    return deleted

def append_to_syllabus(
    phase: str,
    topic: str,
    course_id: str | None = None,
    lesson_no: int | None = None,
    key_points: str = "",
) -> None:
    """Adds a new topic (with optional structured key_points) to the syllabus as pending."""
    cid = course_id if course_id is not None else get_active_course_id()
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        has_cid = _has_column(conn, "course_progress", "course_id")
        has_lno = _has_column(conn, "course_progress", "lesson_no")
        has_kp = _has_column(conn, "course_progress", "key_points")

        if has_cid and has_lno and has_kp:
            if lesson_no is None:
                cursor.execute("SELECT MAX(lesson_no) FROM course_progress WHERE course_id = ?", (cid,))
                max_val = cursor.fetchone()[0]
                lesson_no = (max_val or 0) + 1
            cursor.execute(
                "INSERT INTO course_progress (phase, topic, status, score, course_id, lesson_no, key_points) VALUES (?, ?, 'pending', 0, ?, ?, ?)",
                (phase, topic, cid, lesson_no, key_points or ""),
            )
        elif has_cid and has_lno:
            if lesson_no is None:
                cursor.execute("SELECT MAX(lesson_no) FROM course_progress WHERE course_id = ?", (cid,))
                max_val = cursor.fetchone()[0]
                lesson_no = (max_val or 0) + 1
            cursor.execute(
                "INSERT INTO course_progress (phase, topic, status, score, course_id, lesson_no) VALUES (?, ?, 'pending', 0, ?, ?)",
                (phase, topic, cid, lesson_no),
            )
        elif has_cid:
            cursor.execute(
                "INSERT INTO course_progress (phase, topic, status, score, course_id) VALUES (?, ?, 'pending', 0, ?)",
                (phase, topic, cid),
            )
        else:
            cursor.execute(
                "INSERT INTO course_progress (phase, topic, status, score) VALUES (?, ?, 'pending', 0)",
                (phase, topic),
            )
        conn.commit()
    finally:
        conn.close()

# ============ ZPD (最近发展区) 动态难度追踪 ============
# SSOT: docs/GLOSSARY.md —— ZPD 指标列驻留于 course_progress 表
ZPD_COEFFICIENT_MIN = 0.5
ZPD_COEFFICIENT_MAX = 3.0
ZPD_COEFFICIENT_STEP = 0.1
ZPD_STREAK_THRESHOLD = 2

def _resolve_zpd_topic(topic: str | None, course_id: str | None = None) -> str:
    """Resolves the topic to track; falls back to the active course topic."""
    if topic:
        return topic
    active = get_active_course(course_id)
    return active["topic"] if active else ""

def get_zpd_metrics(topic: str | None = None, course_id: str | None = None) -> dict:
    """Retrieves the current ZPD difficulty metrics (coefficient + streaks) for a topic."""
    cid = course_id if course_id is not None else get_active_course_id()
    resolved = _resolve_zpd_topic(topic, cid)
    conn = _get_conn()
    try:
        cursor = conn.cursor()
        has_cid = _has_column(conn, "course_progress", "course_id")
        if not has_cid or cid == "default":
            where_clause = "topic = ? AND (course_id = 'default' OR course_id IS NULL)" if has_cid else "topic = ?"
            cursor.execute(f"SELECT * FROM course_progress WHERE {where_clause} ORDER BY id DESC LIMIT 1", (resolved,))
        else:
            cursor.execute(
                "SELECT * FROM course_progress WHERE topic = ? AND course_id = ? ORDER BY id DESC LIMIT 1",
                (resolved, cid),
            )
        row = cursor.fetchone()
        if row:
            row_dict = dict(row)
            return {
                "topic": row_dict["topic"],
                "coefficient": float(row_dict.get("zpd_coefficient", 1.0)),
                "consecutive_correct": int(row_dict.get("consecutive_correct", 0)),
                "consecutive_wrong": int(row_dict.get("consecutive_wrong", 0)),
                "total_consecutive_wrong": int(row_dict.get("total_consecutive_wrong", 0)),
            }
        return {"topic": resolved, "coefficient": 1.0, "consecutive_correct": 0, "consecutive_wrong": 0, "total_consecutive_wrong": 0}
    finally:
        conn.close()

def record_quiz_result(is_correct: bool, topic: str | None = None, course_id: str | None = None) -> dict:
    """Updates ZPD metrics after a quiz answer."""
    cid = course_id if course_id is not None else get_active_course_id()
    resolved = _resolve_zpd_topic(topic, cid)
    metrics = get_zpd_metrics(resolved, cid)
    coefficient = metrics["coefficient"]
    consecutive_correct = metrics["consecutive_correct"]
    consecutive_wrong = metrics["consecutive_wrong"]
    total_consecutive_wrong = metrics.get("total_consecutive_wrong", 0)

    if is_correct:
        consecutive_correct += 1
        consecutive_wrong = 0
        total_consecutive_wrong = 0
        if consecutive_correct >= ZPD_STREAK_THRESHOLD:
            coefficient = round(min(coefficient + ZPD_COEFFICIENT_STEP, ZPD_COEFFICIENT_MAX), 2)
            consecutive_correct = 0
    else:
        consecutive_wrong += 1
        consecutive_correct = 0
        total_consecutive_wrong += 1
        if consecutive_wrong >= ZPD_STREAK_THRESHOLD:
            coefficient = round(max(coefficient - ZPD_COEFFICIENT_STEP, ZPD_COEFFICIENT_MIN), 2)
            consecutive_wrong = 0

    conn = _get_conn()
    try:
        cursor = conn.cursor()
        has_cid = _has_column(conn, "course_progress", "course_id")
        if not has_cid or cid == "default":
            where_clause = "topic = ? AND (course_id = 'default' OR course_id IS NULL)" if has_cid else "topic = ?"
            cursor.execute(
                f"UPDATE course_progress SET zpd_coefficient = ?, consecutive_correct = ?, consecutive_wrong = ?, total_consecutive_wrong = ? WHERE {where_clause}",
                (coefficient, consecutive_correct, consecutive_wrong, total_consecutive_wrong, resolved),
            )
        else:
            cursor.execute(
                "UPDATE course_progress SET zpd_coefficient = ?, consecutive_correct = ?, consecutive_wrong = ?, total_consecutive_wrong = ? WHERE topic = ? AND course_id = ?",
                (coefficient, consecutive_correct, consecutive_wrong, total_consecutive_wrong, resolved, cid),
            )
        conn.commit()
    finally:
        conn.close()
    return get_zpd_metrics(resolved, cid)
