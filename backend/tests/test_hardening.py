"""Response headers, input bounds and what the API publishes about itself."""

import pytest
from sqlalchemy import String

from app.main import docs_urls
from app.models import Account, StockNote, Strategy, Target, WatchItem, WatchList
from app.schemas import AccountIn, NoteIn, StrategyIn, TargetIn, WatchIn, WatchListIn
from tests.conftest import auth

A = auth("hardening")


def test_every_response_carries_the_security_headers(client):
    for path in ("/health", "/portfolio", "/no-such-page"):
        h = client.get(path, headers=A).headers
        assert h["x-content-type-options"] == "nosniff"
        assert h["x-frame-options"] == "DENY"
        assert h["referrer-policy"] == "no-referrer"
        assert h["cache-control"] == "no-store"  # portfolios must not stay in a shared computer's cache
        assert h["strict-transport-security"].startswith("max-age=")


@pytest.mark.parametrize(("auth_mode", "published"), [("dev", True), ("firebase", False)])
def test_interactive_api_docs_exist_only_in_dev(auth_mode, published):
    assert all((url is not None) is published for url in docs_urls(auth_mode).values())


@pytest.mark.parametrize("symbol", ["AAPL", "brk.b", "TEVA.TA", "BTC-USD", "^GSPC"])
def test_real_ticker_shapes_are_accepted(client, symbol):
    assert client.get(f"/stocks/{symbol}/quote", headers=A).status_code == 200


@pytest.mark.parametrize("symbol", ["A B", "A&token=x", "%3Cscript%3E", "A" * 25])
def test_text_that_is_not_a_ticker_is_refused_before_it_reaches_a_provider(client, symbol):
    assert client.get(f"/stocks/{symbol}/quote", headers=A).status_code == 422


@pytest.mark.parametrize(("path", "body"), [
    ("/ai/chat", {"messages": [{"role": "user", "content": "x" * 20_001}]}),
    ("/ai/chat", {"messages": [{"role": "user", "content": "x"}] * 101}),
    ("/stocks/AAPL/notes", {"title": "t", "body": "x" * 20_001}),
    ("/watchlist", {"symbol": "AAPL", "note": "x" * 2_001}),
    ("/accounts", {"name": "a", "currency": "x" * 9}),
])
def test_oversized_input_is_refused(client, path, body):
    assert client.post(path, json=body, headers=A).status_code == 422


def test_quote_says_where_the_price_came_from(client):
    assert client.get("/stocks/AAPL/quote", headers=A).headers["x-data-source"] == "mock"


@pytest.mark.parametrize(("schema", "model"), [(AccountIn, Account), (WatchIn, WatchItem), (WatchListIn, WatchList), (NoteIn, StockNote), (TargetIn, Target), (StrategyIn, Strategy)])
def test_free_text_limits_fit_their_database_columns(schema, model):
    """SQLite ignores column widths and Postgres does not: a looser schema is a 500 only in production."""
    for name, field in schema.model_fields.items():
        column = model.__table__.columns.get(name)
        if column is None or not isinstance(column.type, String) or column.type.length is None or "Literal" in str(field.annotation):
            continue
        limits = [m.max_length for m in field.metadata if hasattr(m, "max_length")]
        assert limits and max(limits) <= column.type.length, name
