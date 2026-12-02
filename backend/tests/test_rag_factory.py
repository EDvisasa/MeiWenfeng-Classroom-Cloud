import pytest
from unittest.mock import patch, MagicMock

from backend.services.rag_factory import get_rag_client, get_rag_config
from backend.services.chroma_client import ChromaRAGClient
from backend.services.external_rag_client import ExternalRAGClient


@patch("backend.services.rag_factory.get_rag_config")
def test_external_client_interface(mock_get_config):
    mock_get_config.return_value = {"backend_type": "external"}
    client = get_rag_client()

    assert isinstance(client, ExternalRAGClient)
    assert hasattr(client, "retrieve")
    assert hasattr(client, "sync_knowledge")
    assert hasattr(client, "get_sync_status")
    assert hasattr(client, "save_memory")
    assert hasattr(client, "delete_memory")
    assert hasattr(client, "retrieve_memory")

    assert client.save_memory("user", "assistant") is False
    assert client.retrieve_memory("query") == []


@patch("backend.services.rag_factory.get_rag_config")
def test_chroma_client_interface(mock_get_config):
    mock_get_config.return_value = {"backend_type": "chromadb"}
    client = get_rag_client()

    assert isinstance(client, ChromaRAGClient)
    assert hasattr(client, "save_memory")
    assert hasattr(client, "delete_memory")
    assert hasattr(client, "retrieve_memory")


def test_legacy_ragflow_config_falls_back_to_chroma(mock_db_path):
    """Verify legacy 'ragflow' DB entries safely fall back to embedded ChromaDB without crashing."""
    from backend.database import get_db_connection
    from fastapi.testclient import TestClient
    from backend.main import app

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


def test_external_retrieve_returns_list():
    client = ExternalRAGClient(base_url="http://test", api_key="test")
    with patch("httpx.Client") as mock_http_cls:
        mock_post = mock_http_cls.return_value.__enter__.return_value.post
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"chunks": ["chunk1", "chunk2"]}
        mock_post.return_value = mock_resp

        results = client.retrieve("test query")
        assert isinstance(results, list)
        assert len(results) == 2
        assert results[0] == "chunk1"
