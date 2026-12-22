import httpx
import openai
import pytest
from unittest.mock import MagicMock, patch
from fastapi import FastAPI
from fastapi.testclient import TestClient


def test_model_config_reasoning_effort_persistence_and_per_model_isolation(mock_db_path):
    """
    TDD Slice 1:
    - model_config exposes `reasoning_effort` defaulting to 'auto'.
    - POST /api/chat/models/reasoning_effort persists per-model effort and rejects invalid values with 400.
    - Switching models remembers each model's own reasoning_effort independently.
    """
    from backend.routers.models import router as models_router
    from backend.services.model_router import get_active_model

    app = FastAPI()
    app.include_router(models_router)
    client = TestClient(app)

    # 1. List models -> every seeded model has reasoning_effort='auto'
    res_list = client.get("/api/chat/models")
    assert res_list.status_code == 200
    models = res_list.json()
    assert len(models) >= 2
    for m in models:
        assert m.get("reasoning_effort") == "auto"

    first_id = models[0]["id"]
    second_id = models[1]["id"]

    # 2. Invalid effort -> HTTP 400
    res_bad = client.post("/api/chat/models/reasoning_effort", json={"model_id": first_id, "reasoning_effort": "ultra"})
    assert res_bad.status_code == 400

    # 3. Set first model to 'high' and second model to 'off'
    res_1 = client.post("/api/chat/models/reasoning_effort", json={"model_id": first_id, "reasoning_effort": "high"})
    assert res_1.status_code == 200
    assert res_1.json()["reasoning_effort"] == "high"

    res_2 = client.post("/api/chat/models/reasoning_effort", json={"model_id": second_id, "reasoning_effort": "off"})
    assert res_2.status_code == 200
    assert res_2.json()["reasoning_effort"] == "off"

    # 4. Switching between models preserves each model's own effort
    with patch("backend.routers.models.detect_and_update_max_tokens"):
        client.post("/api/chat/switch_model", json={"id": first_id})
        assert get_active_model()["reasoning_effort"] == "high"

        # Omitting model_id updates currently active model
        res_active = client.post("/api/chat/models/reasoning_effort", json={"reasoning_effort": "low"})
        assert res_active.status_code == 200
        assert get_active_model()["reasoning_effort"] == "low"

        client.post("/api/chat/switch_model", json={"id": second_id})
        assert get_active_model()["reasoning_effort"] == "off"


def test_build_reasoning_request_params_and_400_auto_fallback():
    """
    TDD Slice 2:
    - 'auto' emits no extra params; 'low'/'medium'/'high' emit standard reasoning_effort.
    - 'off' emits extra_body={'enable_thinking': False} for local/Qwen endpoints and reasoning_effort='none' for cloud non-Qwen.
    - When upstream returns HTTP 400 BadRequestError, OpenAILLMClient strips reasoning params and retries seamlessly.
    """
    from backend.services.agent_executor import OpenAILLMClient, build_reasoning_request_params

    assert build_reasoning_request_params("auto", "https://api.openai.com/v1", "gpt-5") == {}
    assert build_reasoning_request_params("low", "https://api.openai.com/v1", "gpt-5") == {"reasoning_effort": "low"}
    assert build_reasoning_request_params("medium", "http://127.0.0.1:18200/v1", "qwen3.5-27b") == {"reasoning_effort": "medium"}
    assert build_reasoning_request_params("high", "https://api.deepseek.com/v1", "deepseek-chat") == {"reasoning_effort": "high"}
    assert build_reasoning_request_params("off", "http://127.0.0.1:18200/v1", "qwen3.5-27b") == {
        "extra_body": {"enable_thinking": False}
    }
    assert build_reasoning_request_params("off", "https://dashscope.aliyuncs.com/compatible-mode/v1", "qwen-max") == {
        "extra_body": {"enable_thinking": False}
    }
    assert build_reasoning_request_params("off", "https://api.openai.com/v1", "gpt-5") == {
        "reasoning_effort": "none"
    }

    # Test 400 BadRequestError seamless retry stripping reasoning_effort / extra_body
    llm = OpenAILLMClient(
        api_key="sk-test",
        base_url="http://127.0.0.1:18200/v1",
        model_id="local-legacy-model",
        reasoning_effort="high",
    )

    seen_calls = []
    fake_chunk = MagicMock()
    fake_delta = MagicMock()
    fake_delta.reasoning_content = None
    fake_delta.content = "降级重试成功！"
    fake_delta.tool_calls = None
    fake_chunk.choices = [MagicMock(delta=fake_delta)]

    def _fake_create(**kwargs):
        seen_calls.append(dict(kwargs))
        if "reasoning_effort" in kwargs or "extra_body" in kwargs:
            req = httpx.Request("POST", "http://127.0.0.1:18200/v1/chat/completions")
            resp = httpx.Response(400, request=req, json={"error": {"message": "Unrecognized parameter: reasoning_effort"}})
            raise openai.BadRequestError("Unrecognized parameter: reasoning_effort", response=resp, body=None)
        return iter([fake_chunk])

    llm.client.chat.completions.create = _fake_create

    events = list(llm.stream_completion([{"role": "user", "content": "你好"}]))
    assert len(seen_calls) == 2
    assert seen_calls[0].get("reasoning_effort") == "high"
    assert "reasoning_effort" not in seen_calls[1]
    assert "extra_body" not in seen_calls[1]
    assert any(ev.get("type") == "text" and "降级重试成功" in ev.get("text", "") for ev in events)


def test_context_manager_injects_thinking_effort_cue_in_tail_only_when_non_auto(mock_db_path):
    """
    TDD Slice 2:
    - When active model's reasoning_effort == 'auto', no <thinking_effort> cue is injected.
    - When reasoning_effort is 'low'/'medium'/'high'/'off', a 1-line <thinking_effort> cue appears
      in Layer 3 tail <system_injection> (NOT in Message 0 prefix, preserving KV-Cache).
    """
    from backend.services.context_manager import ContextBundle, assemble_messages

    bundle_auto = ContextBundle(static_system_prompt="You are a mentor.", dynamic_tail="", reasoning_effort="auto")
    msgs_auto = assemble_messages([{"role": "user", "content": "你好"}], bundle_auto)
    assert "<thinking_effort>" not in msgs_auto[0]["content"]
    assert "<thinking_effort>" not in msgs_auto[-1]["content"]

    bundle_high = ContextBundle(static_system_prompt="You are a mentor.", dynamic_tail="", reasoning_effort="high")
    msgs_high = assemble_messages([{"role": "user", "content": "你好"}], bundle_high)
    assert "<thinking_effort>" not in msgs_high[0]["content"]
    assert "<thinking_effort>HIGH" in msgs_high[-1]["content"]

    bundle_off = ContextBundle(static_system_prompt="You are a mentor.", dynamic_tail="", reasoning_effort="off")
    msgs_off = assemble_messages([{"role": "user", "content": "你好"}], bundle_off)
    assert "<thinking_effort>" not in msgs_off[0]["content"]
    assert "<thinking_effort>OFF" in msgs_off[-1]["content"]
