"""Fetching prices for a strategy's past test and shaping its result."""

import asyncio
import logging
import time
from dataclasses import asdict, fields
from datetime import UTC, datetime

import httpx

from app.backtest import (
    DAY,
    PriceSeries,
    Rules,
    Simulation,
    Trade,
    goal_record,
    performance,
    simulate,
)
from app.errors import MarketDataError
from app.market import describe_error
from app.market.base import MarketProvider
from app.market.sources import MOCK_FALLBACK, track_sources
from app.schemas import (
    BacktestIn,
    BacktestOut,
    BacktestPoint,
    BacktestTrade,
    GoalOut,
    PerformanceOut,
)

logger = logging.getLogger(__name__)

BENCHMARK = "SPY"
WARM_UP_DAYS = 400  # calendar days before the test starts: the rules need a year of prices
CONCURRENCY = 4
SYMBOL_TIMEOUT_SECONDS = 30.0
CURVE_STEP = 5  # a point a week is enough for the chart
MAX_TRADES = 100


async def _prices(provider: MarketProvider, symbol: str, start: int, end: int, gate: asyncio.Semaphore) -> PriceSeries | None:
    """Real daily prices, or None: sample bars mixed into real ones would make the whole test fiction."""
    async with gate:
        try:
            with track_sources() as used:
                async with asyncio.timeout(SYMBOL_TIMEOUT_SECONDS):
                    bars = await provider.candles(symbol, "D", start, end)
        except (httpx.HTTPError, MarketDataError, TimeoutError) as e:
            logger.warning("backtest: no prices", extra={"symbol": symbol, **describe_error(e)})
            return None
    return PriceSeries(bars) if bars and MOCK_FALLBACK not in used else None


def _iso(day: int) -> str:
    return datetime.fromtimestamp(day * DAY, UTC).date().isoformat()


def _trade(t: Trade) -> BacktestTrade:
    return BacktestTrade(symbol=t.symbol, bought=_iso(t.bought), sold=_iso(t.sold) if t.sold is not None else None,
                         return_pct=round(t.return_pct, 2), reason=t.reason)


def _result(body: BacktestIn, sim: Simulation, bench: PriceSeries | None, skipped: list[str], source: str) -> BacktestOut:
    closes = [bench.close_on(d) for d in sim.days] if bench else []
    base = closes[0] if closes else None
    held = [c / base for c in closes if c is not None] if base else []  # a price on the first day means one on every later day
    closed = [t for t in sim.trades if t.sold is not None]
    shown = sorted({*range(0, len(sim.days), CURVE_STEP), len(sim.days) - 1})
    reasons = [t.reason for t in closed if t.reason]
    return BacktestOut(
        start=_iso(sim.days[0]), end=_iso(sim.days[-1]),
        strategy=PerformanceOut(**asdict(performance(sim.days, sim.values))),
        benchmark=PerformanceOut(**asdict(performance(sim.days, held))) if held else None,
        benchmark_symbol=BENCHMARK,
        goal=GoalOut(annual_pct=body.goal_annual_pct, **asdict(goal_record(sim.days, sim.values, body.goal_annual_pct))),
        invested_pct=round(sum(sim.invested) / len(sim.invested) * 100, 1),
        trades_closed=len(closed),
        win_rate_pct=round(sum(t.return_pct > 0 for t in closed) / len(closed) * 100, 1) if closed else None,
        exits={r: reasons.count(r) for r in dict.fromkeys(reasons)},
        trades=[_trade(t) for t in sorted(sim.trades, key=lambda t: (t.bought, t.symbol), reverse=True)[:MAX_TRADES]],
        curve=[BacktestPoint(day=_iso(sim.days[i]), strategy=round(sim.values[i] * 100, 2),
                             benchmark=round(held[i] * 100, 2) if held else None) for i in shown],
        skipped=skipped, data_source=source,
    )


async def backtest(provider: MarketProvider, body: BacktestIn, now: float | None = None) -> BacktestOut:
    """Test the rules on the last `body.years` years of daily prices.

    Raises:
        MarketDataError: none of the stocks has a year of real prices before the test could start.
    """
    end = int(now if now is not None else time.time())
    start = end - body.years * 365 * DAY
    gate = asyncio.Semaphore(CONCURRENCY)
    wanted = [*body.symbols, BENCHMARK]
    fetched = await asyncio.gather(*(_prices(provider, s, start - WARM_UP_DAYS * DAY, end, gate) for s in wanted))
    prices = {s: p for s, p in zip(body.symbols, fetched, strict=False) if p}
    rules = Rules(**{f.name: getattr(body, f.name) for f in fields(Rules)})
    sim = await asyncio.to_thread(simulate, rules, prices, start // DAY)
    if not sim.days:
        raise MarketDataError("There isn't a year of real prices for any of these stocks, so the rules can't be tested.")
    skipped = [s for s in body.symbols if s not in prices]
    return await asyncio.to_thread(_result, body, sim, fetched[-1], skipped, provider.name)
