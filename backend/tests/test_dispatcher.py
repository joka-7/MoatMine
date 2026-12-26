"""The server-wide AI budget: per-user quotas alone don't stop many accounts draining the server's keys."""

from datetime import date

import pytest
from model_dispatcher import CompletionRequest, Message, Role, TenantId, ToolCall, ToolResult, ToolSpec

from app.ai import dispatcher
from app.config import get_settings
from tests.conftest import auth, reply


def test_daily_token_budget_resets_each_day():
    day = [date(2026, 1, 1)]
    b = dispatcher.DailyTokenBudget(today=lambda: day[0])
    b.add(700)
    b.add(300)
    assert b.used() == 1_000 and b.exhausted(1_000) and not b.exhausted(0)  # 0 means no cap
    day[0] = date(2026, 1, 2)
    assert b.used() == 0 and not b.exhausted(1_000)


@pytest.fixture
def fresh_budget(monkeypatch):
    budget = dispatcher.DailyTokenBudget()
    monkeypatch.setattr(dispatcher, "SERVER_BUDGET", budget)
    return budget


def test_chat_on_the_server_key_counts_against_the_budget(client, fake_ai, fresh_budget):
    fake_ai.plans["anthropic"] = {"scripted": [reply("hello")]}
    r = client.post("/ai/chat", json={"model": "anthropic", "messages": [{"role": "user", "content": "hi"}]}, headers=auth("budget-user"))
    assert r.status_code == 200, r.text
    assert fresh_budget.used() > 0  # the mock reports prompt + completion tokens


def test_chat_on_the_users_own_key_doesnt_touch_the_budget(client, fake_ai, fresh_budget):
    who = auth("own-key-user")
    cfg = {"providers": [{"provider": "anthropic", "model": "claude-haiku-4-5-20251001", "apiKeys": ["sk-ant-own-key-123456"]}], "ollamaUrl": ""}
    assert client.put("/ai/settings", json={"config": cfg}, headers=who).status_code == 200
    fake_ai.plans["anthropic"] = {"scripted": [reply("hello")]}
    r = client.post("/ai/chat", json={"model": "anthropic", "messages": [{"role": "user", "content": "hi"}]}, headers=who)
    assert r.status_code == 200, r.text
    assert fresh_budget.used() == 0


def test_spent_budget_turns_server_keys_off(client, fake_ai, fresh_budget, monkeypatch):
    monkeypatch.setattr(get_settings(), "ai_server_tokens_per_day", 100)
    fresh_budget.add(100)
    fake_ai.plans["anthropic"] = {"scripted": [reply("should not run")]}
    r = client.post("/ai/chat", json={"model": "anthropic", "messages": [{"role": "user", "content": "hi"}]}, headers=auth("budget-user-2"))
    assert r.status_code == 503 and "budget" in r.json()["detail"]["detail"]
    assert "anthropic" not in fake_ai.built  # the server-key adapter was never built


def test_a_saved_model_that_was_shut_down_is_replaced(client, fake_ai):
    who = auth("old-model-user")
    cfg = {"providers": [{"provider": "groq", "model": "llama-3.3-70b-versatile", "apiKeys": ["gsk-own-key-1234567890"]}], "ollamaUrl": ""}
    assert client.put("/ai/settings", json={"config": cfg}, headers=who).status_code == 200
    fake_ai.plans["groq"] = {"scripted": [reply("hello")]}
    r = client.post("/ai/chat", json={"model": "groq", "messages": [{"role": "user", "content": "hi"}]}, headers=who)
    assert r.json()["model"] == "groq:openai/gpt-oss-120b"


def test_replacements_and_defaults_are_never_themselves_replaced():
    current = {*dispatcher.REPLACED_MODELS.values(), *(v[2] for v in dispatcher.VENDORS.values())}
    assert not current & dispatcher.REPLACED_MODELS.keys()


def _after_a_tool_call() -> CompletionRequest:
    call = ToolCall(id="c1", name="get_quote", arguments={"symbol": "KO"})
    return CompletionRequest(
        messages=(Message(role=Role.USER, content="KO?"), Message(role=Role.ASSISTANT, tool_calls=(call,)),
                  Message(role=Role.TOOL, tool_result=ToolResult(call_id="c1", content="70"))),
        tenant=TenantId("u"), tools=(ToolSpec(name="get_quote", description="price", parameters={"type": "object"}),))


def test_openai_requests_use_the_parameters_its_current_models_accept():
    with_tools = dispatcher._OpenAIChatProvider(model="gpt-6-luna")._build_kwargs(_after_a_tool_call())
    assert "max_tokens" not in with_tools and with_tools["max_completion_tokens"] > 0
    assert with_tools["reasoning_effort"] == "none"
    other_model = dispatcher._OpenAIChatProvider(model="gpt-6.2-sol")._build_kwargs(_after_a_tool_call())
    assert "reasoning_effort" not in other_model  # it refuses "none"


def test_gemini_tool_calls_are_replayed_with_a_thought_signature():
    _, contents = dispatcher._GeminiToolProvider(model="gemini-3.5-flash-lite")._build_contents(_after_a_tool_call())
    signed = [bool(p.thought_signature) for c in contents for p in c.parts]
    assert signed == [False, True, False]  # question, call, result


def _external_call(monkeypatch, ip_for: dict[str, str], handler) -> tuple[list[str], BaseException | None]:
    """Call the external-agent provider with DNS and HTTP faked; returns the URLs requested and any error."""
    import asyncio
    import socket

    import httpx2

    def resolve(host, port, *a, **k):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip_for[host], port))]

    monkeypatch.setattr(socket, "getaddrinfo", resolve)
    seen: list[str] = []

    def record(request):
        seen.append(str(request.url))
        return handler(request)

    class _Faked(httpx2.AsyncClient):  # keeps the provider's own settings, only the network is faked
        def __init__(self, **kw: object) -> None:
            super().__init__(transport=httpx2.MockTransport(record), **kw)  # type: ignore[arg-type]

    monkeypatch.setattr(httpx2, "AsyncClient", _Faked)
    provider = dispatcher.external_factory("https://agent.example.com/v1", "m")
    request = CompletionRequest(messages=(Message(role=Role.USER, content="hi"),), tenant=TenantId("u"))
    try:
        asyncio.run(provider.acomplete(request, api_key="k"))
    except Exception as e:  # the SDK wraps transport errors in its own types
        return seen, e
    return seen, None


@pytest.mark.parametrize(("ip", "redirect_to", "requests_made"), [
    # a public host bouncing the call to an internal address: the redirect is not followed
    ("93.184.216.34", "http://10.0.0.5/v1/chat/completions", 1),
    # a URL saved before the save-time check, or re-pointed DNS: refused before any request
    ("169.254.169.254", None, 0),
])
def test_external_agent_never_reaches_private_hosts(monkeypatch, ip, redirect_to, requests_made):
    import httpx2

    def handler(request):
        return httpx2.Response(307, headers={"Location": redirect_to}) if redirect_to else httpx2.Response(200, json={})

    seen, error = _external_call(monkeypatch, {"agent.example.com": ip, "10.0.0.5": "10.0.0.5"}, handler)
    assert len(seen) == requests_made and all("10.0.0.5" not in u for u in seen), (seen, repr(error), repr(error.__cause__ if error else None))
    assert error is not None
