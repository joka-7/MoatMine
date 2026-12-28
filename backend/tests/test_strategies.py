"""Saved strategies and their past test: the /strategies routes and the price fetching behind them."""

import asyncio
from typing import Any

import httpx
import pytest

from app.errors import MarketDataError
from app.market.base import Candle
from app.market.mock import MockProvider
from app.market.sources import MOCK_FALLBACK, note_source
from app.schemas import BacktestIn
from app.strategies import backtest
from tests.conftest import auth

ME = auth("strategy-user")
OTHER = auth("strategy-other")
NOW = 1_700_000_000
TEST = {"symbols": ["AAPL", "MSFT", "NVDA"], "max_position_pct": 34, "goal_annual_pct": 10, "years": 2}
RULES = {"symbols": ["aapl", " AAPL", "BRK.B"], "max_position_pct": 10, "stop_loss_pct": 15,
         "goal_annual_pct": 12, "max_loss_pct": 15, "amount": 10_000, "hold_days": 365, "intent": "growth"}


@pytest.fixture(autouse=True)
def empty(client: Any) -> None:
    client.delete("/me/data", headers=ME)
    client.delete("/me/data", headers=OTHER)


def test_save_change_and_delete_a_strategy(client: Any) -> None:
    created = client.post("/strategies", json={"name": " Steady ", "rules": RULES}, headers=ME)
    assert created.status_code == 201
    assert (created.json()["name"], created.json()["rules"]["symbols"]) == ("Steady", ["AAPL", "BRK.B"])
    path = f"/strategies/{created.json()['id']}"

    changed = client.put(path, json={"name": "Bolder", "rules": {**RULES, "stop_loss_pct": None}}, headers=ME)
    assert changed.json()["rules"]["stop_loss_pct"] is None
    assert client.get("/strategies", headers=ME).json() == [changed.json()]

    assert client.delete(path, headers=ME).status_code == 204
    assert client.get("/strategies", headers=ME).json() == []


def test_another_users_strategy_is_not_found(client: Any) -> None:
    path = f"/strategies/{client.post('/strategies', json={'name': 'Mine', 'rules': RULES}, headers=ME).json()['id']}"

    assert client.get("/strategies", headers=OTHER).json() == []
    assert client.put(path, json={"name": "x", "rules": RULES}, headers=OTHER).status_code == 404
    assert client.delete(path, headers=OTHER).status_code == 404


@pytest.mark.parametrize("change", [
    {"symbols": []}, {"symbols": ["A B"]}, {"symbols": [f"S{i}" for i in range(31)]}, {"stop_loss_pct": -5}, {"stop_loss_pct": 100},
    {"max_position_pct": 0}, {"amount": 0}, {"hold_days": 0}, {"goal_annual_pct": 0}, {"intent": "gamble"}, {"review_days": 0},
])
def test_rules_out_of_range_are_refused(client: Any, change: dict[str, object]) -> None:
    assert client.post("/strategies", json={"name": "Bad", "rules": {**RULES, **change}}, headers=ME).status_code == 422


def test_strategies_are_in_the_export_and_go_with_the_users_data(client: Any) -> None:
    client.post("/strategies", json={"name": "Mine", "rules": RULES}, headers=ME)

    assert [s["name"] for s in client.get("/me/data", headers=ME).json()["strategies"]] == ["Mine"]
    assert client.delete("/me/data", headers=ME).json()["strategies"] == 1
    assert client.get("/strategies", headers=ME).json() == []


def test_backtest_route_compares_with_the_benchmark_and_says_the_prices_are_samples(client: Any) -> None:
    out = client.post("/strategies/backtest", json=TEST, headers=ME)

    assert out.status_code == 200
    body = out.json()
    assert (body["data_source"], body["benchmark_symbol"], body["skipped"]) == ("mock", "SPY", [])
    assert body["curve"][0] == {"day": body["start"], "strategy": 100.0, "benchmark": 100.0}
    assert body["curve"][-1]["strategy"] == pytest.approx(100 + body["strategy"]["total_return_pct"], abs=0.02)
    assert body["goal"]["periods"] > 0


class _Feed(MockProvider):
    """Sample prices standing in for real ones, with some symbols failing in different ways."""

    name = "live"

    async def candles(self, symbol: str, resolution: str, start: int, end: int) -> list[Candle]:
        if symbol == "DOWN":
            raise httpx.ConnectError("no route")
        if symbol == "FAKE":
            note_source(MOCK_FALLBACK)
        return [] if symbol == "NONE" else await super().candles(symbol, resolution, start, end)


def _run(symbols: list[str]) -> Any:
    return asyncio.run(backtest(_Feed(), BacktestIn(**{**TEST, "symbols": symbols}), NOW))


def test_backtest_leaves_out_stocks_without_real_prices_and_names_them() -> None:
    out = _run(["AAPL", "DOWN", "FAKE", "NONE"])

    assert out.skipped == ["DOWN", "FAKE", "NONE"]
    assert {t.symbol for t in out.trades} == {"AAPL"}
    assert out.data_source == "live"


def test_backtest_without_any_real_prices_fails() -> None:
    with pytest.raises(MarketDataError, match="a year of real prices"):
        _run(["DOWN", "FAKE"])
