import os
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Dict, Any, Optional
from backend.database import get_db_connection
from backend.services.rag_factory import get_rag_client

router = APIRouter(prefix="/api/chat", tags=["rag", "knowledge"])

class SyncRequest(BaseModel):
    files: Dict[str, str]
    dataset_name: str = "Classroom_Knowledge"
    course_id: Optional[str] = None

@router.post("/sync_knowledge")
def sync_knowledge(payload: SyncRequest):
    """同步前端知识库文件到当前 RAG 后端"""
    from backend.curator.rag_reindexer import call_sync_knowledge
    from backend.services.course_manager import get_active_course_id, get_selected_course_id

    active_cid = get_active_course_id()
    target_cid = payload.course_id or (active_cid if active_cid != "default" else get_selected_course_id())
    rag_client = get_rag_client()
    result = call_sync_knowledge(
        rag_client,
        payload.files,
        dataset_name=payload.dataset_name,
        course_id=target_cid,
    )
    if result["status"] == "error":
        raise HTTPException(status_code=500, detail=result["message"])
    return result

class SyncFileRequest(BaseModel):
    file_path: str
    dataset_name: str = "Classroom_Knowledge"
    course_id: Optional[str] = None

@router.post("/files/sync")
def sync_file(payload: SyncFileRequest):
    file_path = os.path.abspath(payload.file_path)
    if not os.path.exists(file_path) or os.path.isdir(file_path):
        raise HTTPException(status_code=400, detail="Invalid file path")
    try:
        with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
            content = f.read()
        from backend.curator.rag_reindexer import call_sync_knowledge, resolve_sync_course_and_key

        target_cid, source_key = resolve_sync_course_and_key(file_path, explicit_course_id=payload.course_id)
        rag_client = get_rag_client()
        result = call_sync_knowledge(
            rag_client,
            {source_key: content},
            dataset_name=payload.dataset_name,
            course_id=target_cid,
        )
        if result["status"] == "error":
            raise HTTPException(status_code=500, detail=result["message"])
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/files/sync_status")
def get_sync_status_api(dataset_name: str = "Classroom_Knowledge"):
    rag_client = get_rag_client()
    result = rag_client.get_sync_status(dataset_name)
    if result["status"] == "error":
        raise HTTPException(status_code=500, detail=result["message"])
    return result

# ── RAG 配置端点 ────────────────────────────────────────────────────

class RagConfigUpdate(BaseModel):
    backend_type: str  # "chromadb" | "external"
    external_url: str = ""
    external_key: str = ""


def _normalize_rag_config(row_dict: Dict[str, Any]) -> Dict[str, Any]:
    backend_type = row_dict.get("backend_type") or "chromadb"
    if backend_type not in ("chromadb", "external"):
        backend_type = "chromadb"
    return {
        "id": row_dict.get("id", 1),
        "backend_type": backend_type,
        "external_url": row_dict.get("external_url") or "",
        "external_key": row_dict.get("external_key") or "",
    }


@router.get("/rag/config")
def get_rag_config_api():
    """获取当前 RAG 后端配置"""
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM rag_config WHERE id = 1")
        row = cursor.fetchone()
        conn.close()
        if row:
            return _normalize_rag_config(dict(row))
        return {"backend_type": "chromadb", "external_url": "", "external_key": ""}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/rag/update")
def update_rag_config(payload: RagConfigUpdate):
    """保存 RAG 后端配置"""
    backend_type = payload.backend_type if payload.backend_type in ("chromadb", "external") else "chromadb"
    try:
        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("SELECT COUNT(*) FROM rag_config")
        if cursor.fetchone()[0] == 0:
            cursor.execute(
                "INSERT INTO rag_config (id, backend_type, external_url, external_key) VALUES (1, ?, ?, ?)",
                (backend_type, payload.external_url, payload.external_key)
            )
        else:
            cursor.execute(
                """UPDATE rag_config SET backend_type=?, external_url=?, external_key=? WHERE id=1""",
                (backend_type, payload.external_url, payload.external_key)
            )
        conn.commit()
        conn.close()
        return {"status": "success", "backend_type": backend_type}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
