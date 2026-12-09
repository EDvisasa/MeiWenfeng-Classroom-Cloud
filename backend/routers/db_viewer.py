from typing import Optional, List, Any
from fastapi import APIRouter, HTTPException
from backend.database import get_db_connection

router = APIRouter(prefix="/api/chat/db", tags=["database"])

_DATE_COL_PRIORITY = ("timestamp", "created_at", "updated_at", "last_updated", "last_accessed_at")
_TEXT_COL_TYPES = ("TEXT", "VARCHAR", "CHAR", "CLOB")


@router.get("/tables")
def list_tables():
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
        tables = [row["name"] for row in cursor.fetchall()]
        conn.close()
        return {"tables": tables}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/tables/{table_name}")
def get_table_data(
    table_name: str,
    limit: int = 200,
    offset: int = 0,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    keyword: Optional[str] = None,
    status: Optional[str] = None,
    liked: Optional[str] = None,
):
    try:
        limit = max(1, min(limit, 500))
        offset = max(0, offset)
        conn = get_db_connection()
        cursor = conn.cursor()

        # Validate table name against sqlite_master to prevent SQL injection
        cursor.execute("SELECT name FROM sqlite_master WHERE type='table' AND name=?", (table_name,))
        if not cursor.fetchone():
            conn.close()
            raise HTTPException(status_code=404, detail="Table not found")

        cursor.execute(f"PRAGMA table_info({table_name})")
        col_rows = cursor.fetchall()
        columns = [col["name"] for col in col_rows]
        col_set = set(columns)

        # Detect adaptive filterable columns for this table (ISSUE-75)
        date_col = next((c for c in _DATE_COL_PRIORITY if c in col_set), None)
        has_status = "status" in col_set
        has_liked = "is_liked" in col_set
        text_cols = [
            col["name"]
            for col in col_rows
            if any(t in (col["type"] or "").upper() for t in _TEXT_COL_TYPES)
            or col["name"] in ("content", "summary", "topic", "term", "definition", "title", "name", "misconception")
        ]

        where_clauses: List[str] = []
        params: List[Any] = []

        if keyword and keyword.strip() and text_cols:
            kw_pat = f"%{keyword.strip()}%"
            sub = " OR ".join(f'CAST("{c}" AS TEXT) LIKE ?' for c in text_cols)
            where_clauses.append(f"({sub})")
            params.extend([kw_pat] * len(text_cols))

        if date_col:
            if date_from and date_from.strip():
                df = date_from.strip()
                if len(df) == 10:
                    df = f"{df} 00:00:00"
                where_clauses.append(f'"{date_col}" >= ?')
                params.append(df)
            if date_to and date_to.strip():
                dt = date_to.strip()
                if len(dt) == 10:
                    dt = f"{dt} 23:59:59"
                where_clauses.append(f'"{date_col}" <= ?')
                params.append(dt)

        if has_status and status and status.strip() and status.strip().lower() != "all":
            where_clauses.append('LOWER(COALESCE("status", \'\')) = ?')
            params.append(status.strip().lower())

        if has_liked and liked is not None and str(liked).strip() in ("0", "1"):
            where_clauses.append('COALESCE("is_liked", 0) = ?')
            params.append(int(str(liked).strip()))

        where_sql = f" WHERE {' AND '.join(where_clauses)}" if where_clauses else ""

        cursor.execute(f"SELECT COUNT(*) as total FROM {table_name}{where_sql}", params)
        total_count = cursor.fetchone()["total"]

        order_sql = ""
        if table_name in ["chat_messages", "memory_logs", "curator_runs", "course_assignments", "learning_decision_records"]:
            order_sql = " ORDER BY id DESC"
        elif table_name == "turn_side_effects":
            order_sql = " ORDER BY created_at DESC"

        cursor.execute(
            f"SELECT * FROM {table_name}{where_sql}{order_sql} LIMIT ? OFFSET ?",
            [*params, limit, offset],
        )
        rows = cursor.fetchall()
        conn.close()

        return {
            "table": table_name,
            "columns": columns,
            "data": [dict(row) for row in rows],
            "total": total_count,
            "limit": limit,
            "offset": offset,
            "filter_capabilities": {
                "date_col": date_col,
                "has_status": has_status,
                "has_liked": has_liked,
                "has_keyword": bool(text_cols),
            },
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
