import http.server
import json
import os
import socketserver
import threading
import pytest
from fastapi.testclient import TestClient


def test_local_and_private_host_detection_and_normalization():
    """TDD [Bug #66]: Loopback & RFC1918 LAN addresses bypass system proxy; public domains keep system proxy."""
    from backend.services.http_client import (
        is_local_or_private_host,
        should_trust_env,
        normalize_local_url,
    )

    local_urls = [
        "http://127.0.0.1:18200/v1",
        "http://localhost:18200/v1",
        "http://LOCALHOST/v1",
        "http://[::1]:18200/v1",
        "http://0.0.0.0:18200/v1",
        "http://192.168.1.20:11434/v1",
        "http://10.0.0.5:8000/v1",
        "http://172.16.8.9:8080/v1",
        "http://169.254.1.2:8080/v1",
        "http://workstation.local:8080/v1",
    ]
    for url in local_urls:
        assert is_local_or_private_host(url) is True, f"Expected local/private: {url}"
        assert should_trust_env(url) is False, f"Expected trust_env=False: {url}"

    public_urls = [
        "https://api.openai.com/v1",
        "https://generativelanguage.googleapis.com/v1beta/openai/",
        "https://gcli.ggchan.dev/v1",
        "http://8.8.8.8:8080/v1",
    ]
    for url in public_urls:
        assert is_local_or_private_host(url) is False, f"Expected public: {url}"
        assert should_trust_env(url) is True, f"Expected trust_env=True: {url}"

    assert normalize_local_url("http://localhost:18200/v1") == "http://127.0.0.1:18200/v1"
    assert normalize_local_url("http://LOCALHOST/v1") == "http://127.0.0.1/v1"
    assert normalize_local_url("https://api.openai.com/v1") == "https://api.openai.com/v1"


def test_ensure_local_no_proxy_env_preserves_existing(monkeypatch):
    """TDD [Bug #66]: Process-level NO_PROXY preserves custom entries and idempotently adds loopback hosts."""
    from backend.services.http_client import ensure_local_no_proxy_env

    monkeypatch.setenv("NO_PROXY", "internal.corp")

    val = ensure_local_no_proxy_env()
    parts = [p.strip() for p in val.split(",") if p.strip()]
    assert "internal.corp" in parts
    assert "127.0.0.1" in parts
    assert "localhost" in parts
    assert "::1" in parts
    assert os.environ["NO_PROXY"] == os.environ["no_proxy"]

    # Idempotent second call does not duplicate entries
    val2 = ensure_local_no_proxy_env()
    parts2 = [p.strip() for p in val2.split(",") if p.strip()]
    assert len(parts2) == len(set(parts2))


def test_models_available_and_openai_client_bypass_active_system_proxy(monkeypatch):
    """
    Real TCP loopback test [Bug #66]:
    With HTTP_PROXY/HTTPS_PROXY poisoned to an unreachable proxy (simulating Sparkle System Proxy),
    GET /api/chat/models/available against a real local 127.0.0.1 server MUST succeed directly,
    and OpenAILLMClient must disable trust_env for loopback while keeping trust_env=True for public URLs.
    """
    from backend.main import app
    from backend.services.agent_executor import OpenAILLMClient

    class _FakeModelsHandler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path == "/v1/models":
                body = json.dumps({"data": [{"id": "sparkle-bypass-model"}]}).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            else:
                self.send_response(404)
                self.end_headers()

        def log_message(self, format, *args):
            pass

    server = socketserver.TCPServer(("127.0.0.1", 0), _FakeModelsHandler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    try:
        # Simulate Sparkle system proxy active & empty NO_PROXY
        monkeypatch.setenv("HTTP_PROXY", "http://127.0.0.1:1")
        monkeypatch.setenv("HTTPS_PROXY", "http://127.0.0.1:1")
        monkeypatch.setenv("http_proxy", "http://127.0.0.1:1")
        monkeypatch.setenv("https_proxy", "http://127.0.0.1:1")
        monkeypatch.delenv("NO_PROXY", raising=False)
        monkeypatch.delenv("no_proxy", raising=False)

        client = TestClient(app)
        resp = client.get(
            "/api/chat/models/available",
            params={"base_url": f"http://127.0.0.1:{port}/v1", "protocol": "openai"},
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "success", f"Expected direct loopback success under proxy, got: {data}"
        assert data["models"] == ["sparkle-bypass-model"]

        # OpenAILLMClient must bypass env proxy for 127.0.0.1 / LAN, and keep env proxy for public endpoints
        local_llm = OpenAILLMClient(api_key="none", base_url=f"http://127.0.0.1:{port}/v1", model_id="sparkle-bypass-model")
        assert getattr(local_llm.client._client, "_trust_env", True) is False

        lan_llm = OpenAILLMClient(api_key="none", base_url="http://192.168.1.50:18200/v1", model_id="lan-model")
        assert getattr(lan_llm.client._client, "_trust_env", True) is False

        pub_llm = OpenAILLMClient(api_key="sk-test", base_url="https://api.openai.com/v1", model_id="gpt-4o")
        assert getattr(pub_llm.client._client, "_trust_env", False) is True
    finally:
        server.shutdown()
        server.server_close()
