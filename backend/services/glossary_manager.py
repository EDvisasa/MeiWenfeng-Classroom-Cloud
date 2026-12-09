import json
import logging
import os
import re
import sqlite3
from typing import Any, Dict, List, Optional, Tuple

from backend.database import get_db_connection

logger = logging.getLogger(__name__)

_PAREN_SUFFIX_RE = re.compile(r"\s*[（(][^）)]*[）)]\s*$")


def _canonical_term(term: str) -> str:
    """Normalizes a term for intra-course deduplication (e.g. '三元（天元、地元、人元）' -> '三元')."""
    base = _PAREN_SUFFIX_RE.sub("", (term or "").strip()).strip()
    return (base or (term or "").strip()).lower()


def _parse_aliases(raw: Any) -> List[str]:
    if isinstance(raw, list):
        return [str(x).strip() for x in raw if str(x).strip()]
    if isinstance(raw, str) and raw.strip():
        try:
            loaded = json.loads(raw)
            if isinstance(loaded, list):
                return [str(x).strip() for x in loaded if str(x).strip()]
        except Exception:
            return [p.strip() for p in re.split(r"[,，;；]+", raw) if p.strip()]
    return []


def _ensure_glossary_columns(conn: sqlite3.Connection) -> set:
    cursor = conn.cursor()
    cursor.execute("PRAGMA table_info(glossary)")
    cols = {c[1] for c in cursor.fetchall()}
    migrations = {
        "course_id": "TEXT DEFAULT 'default'",
        "scope": "TEXT DEFAULT 'local'",
        "category": "TEXT DEFAULT ''",
        "lesson_no": "INTEGER DEFAULT NULL",
        "aliases": "TEXT DEFAULT '[]'",
        "status": "TEXT DEFAULT 'active'",
    }
    for col, ddl in migrations.items():
        if col not in cols:
            try:
                cursor.execute(f"ALTER TABLE glossary ADD COLUMN {col} {ddl}")
                cols.add(col)
            except sqlite3.OperationalError:
                pass
    return cols


def _resolve_glossary_json_path(course_id: str) -> str:
    from backend.services.materials_manager import MaterialsManager

    materials_base = MaterialsManager._get_materials_dir()
    if course_id and course_id != "default":
        settings_dir = os.path.join(materials_base, "courses", course_id, "Settings")
    else:
        settings_dir = os.path.join(materials_base, "Settings")
    os.makedirs(settings_dir, exist_ok=True)
    return os.path.join(settings_dir, "glossary.json")


class GlossaryManager:
    """Deep module owning graded, deduplicated per-course glossary storage and JSON mirroring (ISSUE-71)."""

    @classmethod
    def mirror_to_json(cls, course_id: str) -> str:
        """Exports all active glossary entries for course_id to Settings/glossary.json."""
        cid = course_id or "default"
        conn = get_db_connection()
        try:
            _ensure_glossary_columns(conn)
            cursor = conn.cursor()
            if cid == "default":
                cursor.execute(
                    "SELECT term, definition, scope, category, lesson_no, aliases, status "
                    "FROM glossary WHERE (course_id = 'default' OR course_id IS NULL) "
                    "AND COALESCE(status, 'active') = 'active' ORDER BY id ASC"
                )
            else:
                cursor.execute(
                    "SELECT term, definition, scope, category, lesson_no, aliases, status "
                    "FROM glossary WHERE course_id = ? "
                    "AND COALESCE(status, 'active') = 'active' ORDER BY id ASC",
                    (cid,),
                )
            rows = cursor.fetchall()
        finally:
            conn.close()

        payload: Dict[str, Dict[str, Any]] = {}
        for row in rows:
            payload[row["term"]] = {
                "definition": row["definition"] or "",
                "scope": (row["scope"] or "local").lower(),
                "category": row["category"] or "",
                "lesson_no": row["lesson_no"],
                "aliases": _parse_aliases(row["aliases"]),
                "status": row["status"] or "active",
            }

        json_path = _resolve_glossary_json_path(cid)
        with open(json_path, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
        return json_path

    @classmethod
    def upsert_term(
        cls,
        term: str,
        definition: str,
        course_id: str = "default",
        *,
        scope: str = "local",
        category: str = "",
        lesson_no: Optional[int] = None,
        aliases: Optional[List[str]] = None,
        status: str = "active",
        allow_global: bool = False,
        sync_json: bool = True,
    ) -> Optional[Dict[str, Any]]:
        """Inserts or deduplicates+updates a glossary term inside course_id."""
        clean_term = (term or "").strip()
        clean_def = (definition or "").strip()
        if not clean_term:
            return None

        cid = course_id or "default"
        effective_scope = "global" if (allow_global and str(scope).lower() == "global") else "local"
        effective_status = status if status in ("active", "deprecated", "rolled_back") else "active"
        incoming_aliases = _parse_aliases(aliases)
        canon_in = _canonical_term(clean_term)

        conn = get_db_connection()
        try:
            _ensure_glossary_columns(conn)
            cursor = conn.cursor()
            if cid == "default":
                cursor.execute("SELECT * FROM glossary WHERE course_id = 'default' OR course_id IS NULL ORDER BY id ASC")
            else:
                cursor.execute("SELECT * FROM glossary WHERE course_id = ? ORDER BY id ASC", (cid,))
            existing_rows = cursor.fetchall()

            matched_row = None
            for row in existing_rows:
                row_term = row["term"] or ""
                row_aliases = _parse_aliases(row["aliases"])
                if (
                    _canonical_term(row_term) == canon_in
                    or clean_term.lower() == row_term.lower()
                    or any(_canonical_term(a) == canon_in for a in row_aliases)
                ):
                    matched_row = row
                    break

            if matched_row:
                old_term = matched_row["term"] or clean_term
                merged_aliases = _parse_aliases(matched_row["aliases"])
                for a in incoming_aliases:
                    if a not in merged_aliases:
                        merged_aliases.append(a)

                # Prefer the shorter canonical label as primary term while preserving the verbose form in aliases
                primary_term = old_term
                if len(clean_term) < len(old_term) and _canonical_term(clean_term) == _canonical_term(old_term):
                    primary_term = clean_term
                    if old_term not in merged_aliases:
                        merged_aliases.append(old_term)
                elif clean_term != old_term and clean_term not in merged_aliases:
                    merged_aliases.append(clean_term)

                merged_aliases = [a for a in merged_aliases if a != primary_term]
                final_scope = (
                    effective_scope
                    if allow_global
                    else (matched_row["scope"] or "local")
                )
                final_cat = category or (matched_row["category"] or "")
                final_lno = lesson_no if lesson_no is not None else matched_row["lesson_no"]

                cursor.execute(
                    "UPDATE glossary SET term = ?, definition = ?, scope = ?, category = ?, lesson_no = ?, aliases = ?, status = ?, course_id = ? WHERE id = ?",
                    (
                        primary_term,
                        clean_def or (matched_row["definition"] or ""),
                        final_scope,
                        final_cat,
                        final_lno,
                        json.dumps(merged_aliases, ensure_ascii=False),
                        effective_status,
                        cid,
                        matched_row["id"],
                    ),
                )
                row_id = matched_row["id"]
                stored_term = primary_term
            else:
                try:
                    cursor.execute(
                        "INSERT INTO glossary (term, definition, course_id, scope, category, lesson_no, aliases, status) "
                        "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                        (
                            clean_term,
                            clean_def,
                            cid,
                            effective_scope,
                            category or "",
                            lesson_no,
                            json.dumps(incoming_aliases, ensure_ascii=False),
                            effective_status,
                        ),
                    )
                    row_id = cursor.lastrowid
                    stored_term = clean_term
                except sqlite3.IntegrityError:
                    # Legacy schema has global UNIQUE(term): update existing row if conflict occurs
                    cursor.execute(
                        "UPDATE glossary SET definition = ?, course_id = ?, scope = ?, category = ?, lesson_no = ?, aliases = ?, status = ? WHERE term = ?",
                        (
                            clean_def,
                            cid,
                            effective_scope,
                            category or "",
                            lesson_no,
                            json.dumps(incoming_aliases, ensure_ascii=False),
                            effective_status,
                            clean_term,
                        ),
                    )
                    row_id = None
                    stored_term = clean_term

            conn.commit()
        finally:
            conn.close()

        if sync_json:
            try:
                cls.mirror_to_json(cid)
            except Exception as exc:
                logger.error(f"Failed to mirror glossary to JSON for course={cid}: {exc}")

        return {
            "id": row_id,
            "term": stored_term,
            "definition": clean_def,
            "course_id": cid,
            "scope": effective_scope,
            "category": category or "",
            "lesson_no": lesson_no,
            "status": effective_status,
        }

    @classmethod
    def sync_from_json(cls, course_id: str, raw_json_str: str) -> int:
        """Validates and bidirectionally syncs Settings/glossary.json back into SQLite glossary table."""
        try:
            parsed = json.loads(raw_json_str)
        except Exception as exc:
            raise ValueError(f"Invalid JSON in Settings/glossary.json: {exc}") from exc

        if not isinstance(parsed, dict):
            raise ValueError("Invalid JSON in Settings/glossary.json: root must be a JSON object")

        cid = course_id or "default"
        kept_canonical = set()
        synced_count = 0

        for term_key, val in parsed.items():
            term_name = str(term_key or "").strip()
            if not term_name:
                continue
            if isinstance(val, str):
                definition = val.strip()
                scope = "local"
                category = ""
                lesson_no = None
                aliases: List[str] = []
                status = "active"
            elif isinstance(val, dict):
                definition = str(val.get("definition") or "").strip()
                scope = str(val.get("scope") or "local").strip().lower()
                category = str(val.get("category") or "").strip()
                raw_lno = val.get("lesson_no")
                lesson_no = int(raw_lno) if raw_lno is not None and str(raw_lno).strip() != "" else None
                aliases = _parse_aliases(val.get("aliases"))
                status = str(val.get("status") or "active").strip().lower()
            else:
                raise ValueError(f"Invalid JSON entry for term '{term_name}': expected string or object")

            cls.upsert_term(
                term_name,
                definition,
                course_id=cid,
                scope=scope,
                category=category,
                lesson_no=lesson_no,
                aliases=aliases,
                status=status,
                allow_global=True,
                sync_json=False,
            )
            kept_canonical.add(_canonical_term(term_name))
            synced_count += 1

        # Deprecate any previously active terms in this course that were removed from JSON
        conn = get_db_connection()
        try:
            _ensure_glossary_columns(conn)
            cursor = conn.cursor()
            if cid == "default":
                cursor.execute(
                    "SELECT id, term FROM glossary WHERE (course_id = 'default' OR course_id IS NULL) "
                    "AND COALESCE(status, 'active') = 'active'"
                )
            else:
                cursor.execute(
                    "SELECT id, term FROM glossary WHERE course_id = ? AND COALESCE(status, 'active') = 'active'",
                    (cid,),
                )
            for row in cursor.fetchall():
                if _canonical_term(row["term"]) not in kept_canonical:
                    cursor.execute("UPDATE glossary SET status = 'deprecated' WHERE id = ?", (row["id"],))
            conn.commit()
        finally:
            conn.close()

        return synced_count

    @classmethod
    def get_injection_glossary(
        cls,
        course_id: str,
        lesson_no: Optional[int] = None,
        global_limit: int = 15,
        local_limit: int = 10,
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        """Returns capped (global_terms, current_lesson_local_terms) for low-noise prompt injection."""
        cid = course_id or "default"
        conn = get_db_connection()
        try:
            _ensure_glossary_columns(conn)
            cursor = conn.cursor()
            scope_sql = "(course_id = 'default' OR course_id IS NULL)" if cid == "default" else "course_id = ?"
            scope_params = () if cid == "default" else (cid,)

            cursor.execute(
                f"SELECT id, term, definition, scope, category, lesson_no, aliases, status FROM glossary "
                f"WHERE {scope_sql} AND COALESCE(status, 'active') = 'active' AND LOWER(COALESCE(scope, 'local')) = 'global' "
                f"ORDER BY id ASC LIMIT ?",
                (*scope_params, int(global_limit)),
            )
            global_rows = [dict(r) for r in cursor.fetchall()]

            local_rows: List[Dict[str, Any]] = []
            if lesson_no is not None:
                cursor.execute(
                    f"SELECT id, term, definition, scope, category, lesson_no, aliases, status FROM glossary "
                    f"WHERE {scope_sql} AND COALESCE(status, 'active') = 'active' AND LOWER(COALESCE(scope, 'local')) != 'global' "
                    f"AND lesson_no = ? ORDER BY id ASC LIMIT ?",
                    (*scope_params, int(lesson_no), int(local_limit)),
                )
                local_rows = [dict(r) for r in cursor.fetchall()]

            return global_rows, local_rows
        finally:
            conn.close()
