"""Past test of a strategy's rules: small made-up price series whose results can be worked out by hand."""

from dataclasses import replace
from typing import Any

import pytest

from app.analytics import TRADING_DAYS, annual_volatility_pct
from app.backtest import (
    DAY,
    ExitReason,
    PriceSeries,
    Rules,
    Signal,
    exit_reason,
    goal_record,
    passes,
    performance,
    simulate,
)
from app.market.base import Candle
from app.screener import price_metrics

HOLD = Rules(take_profit_pct=None, stop_loss_pct=None, max_hold_days=None, max_position_pct=100, max_volatility_pct=None,
             above_sma200=False, min_momentum_pct=None, rank_by="momentum", review_days=1000, fee_pct=0)


def _series(after: list[float], opens: dict[int, float] | None = None, before: float = 100.0) -> PriceSeries:
    """A year at one price, then `after`; day numbers in `opens` count from the first day of `after`."""
    closes = [before] * TRADING_DAYS + after
    bars: list[Candle] = [
        {"t": d * DAY, "o": (opens or {}).get(d - TRADING_DAYS, c), "h": c, "l": c, "c": c, "v": 1} for d, c in enumerate(closes)
    ]
    return PriceSeries(bars)


def test_simulate_buys_at_the_next_open_not_at_the_price_it_decided_on() -> None:
    out = simulate(HOLD, {"A": _series([100, 130, 156], opens={1: 120})}, 0)

    assert out.days == [252, 253, 254]
    assert out.values == pytest.approx([1.0, 130 / 120, 156 / 120])
    assert [(t.symbol, t.bought, t.sold, round(t.return_pct, 6)) for t in out.trades] == [("A", 253, None, 30.0)]


@pytest.mark.parametrize(("rules", "after", "reason", "back"), [
    ({"take_profit_pct": 20}, [100, 100, 125, 110, 110], "take_profit", 10.0),
    ({"stop_loss_pct": 10}, [100, 100, 88, 80, 80], "stop_loss", -20.0),
    ({"max_hold_days": 2}, [100, 100, 101, 102, 103], "period", 3.0),
])
def test_simulate_sells_at_the_open_after_the_rule_is_met(rules: dict[str, Any], after: list[float], reason: str, back: float) -> None:
    """The sale is at the next day's price, so a fall can cost more than the stop-loss says."""
    out = simulate(replace(HOLD, **rules), {"A": _series(after)}, 0)

    assert [(t.reason, round(t.return_pct, 6)) for t in out.trades] == [(reason, back)]
    assert out.values[-1] == pytest.approx(1 + back / 100)


def test_simulate_takes_the_fee_on_the_purchase_and_on_the_sale() -> None:
    out = simulate(replace(HOLD, max_hold_days=1, fee_pct=1), {"A": _series([100, 100, 100, 100])}, 0)

    assert out.values == pytest.approx([1.0, 0.99, 0.99, 0.9801])
    assert out.trades[0].return_pct == pytest.approx(-1.99)


def test_simulate_splits_the_money_and_keeps_the_rest_in_cash() -> None:
    """Two of three stocks fit at 40% each: the two that rose most; 20% stays in cash."""
    prices = {
        "LOW": _series([100] * 3),
        "MID": PriceSeries([{"t": d * DAY, "o": p, "h": p, "l": p, "c": p, "v": 1} for d, p in enumerate([100.0] * 100 + [110.0] * 155)]),
        "TOP": PriceSeries([{"t": d * DAY, "o": p, "h": p, "l": p, "c": p, "v": 1} for d, p in enumerate([100.0] * 100 + [150.0] * 155)]),
    }

    out = simulate(replace(HOLD, max_position_pct=40), prices, 0)

    assert [t.symbol for t in out.trades] == ["TOP", "MID"]
    assert out.invested == pytest.approx([0, 0.8, 0.8])


def test_simulate_review_sells_what_no_longer_passes() -> None:
    out = simulate(replace(HOLD, above_sma200=True, review_days=1), {"A": _series([101, 101, 50, 50, 50])}, 0)

    assert [(t.bought, t.sold, t.reason) for t in out.trades] == [(253, 255, "rules")]


def test_simulate_needs_a_year_of_prices_and_starts_no_earlier_than_asked() -> None:
    short = PriceSeries([{"t": d * DAY, "o": 1, "h": 1, "l": 1, "c": 1, "v": 1} for d in range(TRADING_DAYS)])

    assert simulate(HOLD, {"A": short}, 0).days == []
    assert simulate(HOLD, {}, 0).days == []
    assert simulate(HOLD, {"A": _series([100] * 10)}, 258).days[0] == 258


def test_simulate_does_not_look_ahead() -> None:
    """Changing only what comes later leaves every earlier value as it was."""
    rules = replace(HOLD, take_profit_pct=10, stop_loss_pct=5, review_days=2)
    first = [100, 104, 111, 108, 101, 95, 99, 103]
    whole = simulate(rules, {"A": _series([*first, 200, 300])}, 0)
    other = simulate(rules, {"A": _series([*first, 20, 10])}, 0)

    assert whole.values[: len(first)] == other.values[: len(first)]


def test_signal_matches_the_screener_numbers() -> None:
    closes = [100 + (i * 7) % 13 + i / 10 for i in range(300)]
    bars: list[Candle] = [{"t": i * DAY, "o": c, "h": c, "l": c, "c": c, "v": 1} for i, c in enumerate(closes)]

    signal = PriceSeries(bars).signal(299)

    assert signal is not None
    assert signal.volatility_pct == pytest.approx(annual_volatility_pct(closes[-252:]), abs=0.01)
    assert signal.momentum_pct == pytest.approx(price_metrics(bars)["momentum"], abs=0.01)
    assert signal.above_average == (closes[-1] > sum(closes[-200:]) / 200)


@pytest.mark.parametrize(("rules", "expected"), [
    ({}, True),
    ({"max_volatility_pct": 30}, True),
    ({"max_volatility_pct": 29.9}, False),
    ({"min_momentum_pct": 5}, True),
    ({"min_momentum_pct": 5.1}, False),
    ({"above_sma200": True}, False),
])
def test_passes(rules: dict[str, Any], expected: bool) -> None:
    assert passes(replace(HOLD, **rules), Signal(momentum_pct=5, volatility_pct=30, above_average=False)) is expected


@pytest.mark.parametrize(("close", "held", "expected"), [
    (120, 1, "take_profit"), (119, 1, None), (90, 1, "stop_loss"), (91, 1, None), (100, 30, "period"), (90, 30, "stop_loss"),
])
def test_exit_reason(close: float, held: int, expected: ExitReason | None) -> None:
    assert exit_reason(replace(HOLD, take_profit_pct=20, stop_loss_pct=10, max_hold_days=30), 100, close, held) == expected


def test_performance_gives_a_yearly_return_only_from_a_year_up() -> None:
    two_years = performance([0, 365, 730], [1.0, 0.8, 1.21])

    assert (two_years.total_return_pct, two_years.annual_return_pct, two_years.max_drawdown_pct) == (21.0, 10.0, -20.0)
    assert performance([0, 364], [1.0, 1.1]).annual_return_pct is None


def test_goal_record_counts_a_twelve_month_period_from_each_month() -> None:
    """From 1 January and 1 February 1970: +10% and -10%; from 1 March there is no full year."""
    days = [0, 31, 59, 365, 396]
    record = goal_record(days, [100, 100, 100, 110, 90], 10)

    assert (record.periods, record.reached, record.lost, record.best_pct, record.worst_pct) == (2, 1, 1, 10.0, -10.0)
    assert goal_record([0, 364], [1, 2], 10).periods == 0
