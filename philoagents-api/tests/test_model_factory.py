"""Check the OpenAI request payload without credentials, network or Opik setup."""

import importlib.util
import sys
from pathlib import Path
from types import ModuleType, SimpleNamespace

import pytest
from langchain_core.messages import HumanMessage

SOURCE = Path(__file__).parents[1] / "src" / "philoagents"


def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def factory(monkeypatch):
    # Import the factory in isolation from the application's Opik initialization.
    package = ModuleType("philoagents")
    package.__path__ = [str(SOURCE)]
    config = ModuleType("philoagents.config")
    config.settings = SimpleNamespace(
        LLM_PROVIDER="openai",
        LLM_MODEL="gpt-6-luna",
        LLM_MODEL_SUMMARY="gpt-6-luna",
        OPENAI_API_KEY="test-key-not-a-credential",
    )
    monkeypatch.setitem(sys.modules, "philoagents", package)
    monkeypatch.setitem(sys.modules, "philoagents.config", config)
    return load_module(
        "isolated_model_factory", SOURCE / "application/llm_service/model_factory.py"
    )


@pytest.mark.parametrize("builder", ["get_chat_model", "get_summary_model"])
def test_luna_requests_use_supported_parameters(factory, builder):
    model = getattr(factory, builder)()
    payload = model._get_request_payload([HumanMessage(content="Ciao!")])

    assert payload["model"] == "gpt-6-luna"
    assert payload["reasoning_effort"] == "none"
    assert "temperature" not in payload


def test_luna_victory_tool_keeps_compatible_request_parameters(factory):
    tools = load_module(
        "isolated_victory_tools", SOURCE / "application/conversation_service/workflow/tools.py"
    )
    model = factory.get_chat_model()
    bound = model.bind_tools(tools.victory_tools)
    payload = model._get_request_payload(
        [HumanMessage(content="Il colpevole è BOBBY")], **bound.kwargs
    )

    assert payload["tools"][0]["function"]["name"] == "trigger_victory"
    assert payload["reasoning_effort"] == "none"
    assert "temperature" not in payload


def test_legacy_openai_model_preserves_temperature(factory):
    model = factory.get_chat_model(model_name="gpt-4o-mini", temperature=0.3)
    payload = model._get_request_payload([HumanMessage(content="Ciao!")])

    assert payload["model"] == "gpt-4o-mini"
    assert payload["temperature"] == 0.3
    assert "reasoning_effort" not in payload
