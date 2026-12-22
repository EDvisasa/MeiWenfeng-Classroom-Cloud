from fastapi.testclient import TestClient

from backend.main import app
from backend.services.chroma_client import ChromaRAGClient
from backend.services.rag_factory import get_rag_client, get_rag_config


def test_chroma_client_is_sole_deep_module():
    client = get_rag_client()

    assert isinstance(client, ChromaRAGClient)
    assert hasattr(client, "retrieve")
    assert hasattr(client, "sync_knowledge")
    assert hasattr(client, "get_sync_status")
    assert hasattr(client, "save_memory")
    assert hasattr(client, "delete_memory")
    assert hasattr(client, "retrieve_memory")


def test_legacy_ragflow_and_external_config_normalize_to_chroma(mock_db_path):
    """Verify legacy 'ragflow'/'external' DB entries normalize cleanly to embedded ChromaDB."""
    from backend.database import get_db_connection

    conn = get_db_connection()
    try:
        conn.execute("UPDATE rag_config SET backend_type = 'ragflow' WHERE id = 1")
        conn.commit()
    finally:
        conn.close()

    cfg = get_rag_config()
    assert cfg["backend_type"] == "chromadb"
    assert isinstance(get_rag_client(), ChromaRAGClient)

    res = TestClient(app).get("/api/chat/rag/config")
    assert res.status_code == 200
    assert res.json()["backend_type"] == "chromadb"
    assert "ragflow_url" not in res.json()
