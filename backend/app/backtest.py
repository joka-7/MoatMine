"""What a strategy's rules would have done on past prices, next to simply holding the S&P 500.

Every decision uses closing prices up to that day and is carried out at the stock's next opening
price, so the test never knows more than the user would have. Results are in percent of the money
put in: the amount itself is never needed here. Fees count; dividends, taxes and currency moves don't.
"""

import math
from bisect import bisect_right
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from itertools import accumulate, pairwise
from typing import Literal

from app.analytics import TRADING_DAYS, annual_volatility_pct, max_drawdown_pct
from app.market.base import Candle

SKIP_DAYS = 21  # momentum leaves out the latest month, as in the screener
AVERAGE_DAYS = 200
YEAR = 365
DAY = 86_400

RankBy = Literal["momentum", "low_volatility"]
ExitReason = Literal["take_profit", "stop_loss", "period", "rules"]


@dataclass(frozen=True)
class Rules:
    """When to buy, how much, and when to sell. None switches a rule off; percentages are positive."""

    take_profit_pct: float | None
    stop_loss_pct: float | None
    max_hold_days: int | None
    max_position_pct: float
    max_volatility_pct: float | None
    above_sma200: bool
    min_momentum_pct: float | None
    rank_by: RankBy
    review_days: int
    fee_pct: float


@dataclass(frozen=True)
class Signal:
    """What the rules look at, from closes up to one day."""

    momentum_pct: float
    volatility_pct: float
    above_average: bool


class PriceSeries:
    """One stock's daily opens and closes, with running sums so any day's signal costs the same."""

    def __init__(self, bars: Sequence[Candle]):
        usable = {b["t"] // DAY: b for b in bars if b["c"] > 0}
        self.days = sorted(usable)
        self.closes = [usable[d]["c"] for d in self.days]
        self.opens = [usable[d]["o"] if usable[d]["o"] > 0 else usable[d]["c"] for d in self.days]
        self.at = {d: i for i, d in enumerate(self.days)}
        moves = [b / a - 1 for a, b in pairwise(self.closes)]
        self._closes = list(accumulate(self.closes, initial=0.0))
        self._moves = list(accumulate(moves, initial=0.0))
        self._squares = list(accumulate((m * m for m in moves), initial=0.0))

    def signal(self, i: int) -> Signal | None:
        """The signal at the close of bar `i`, or None before there is a year of prices."""
        if i < TRADING_DAYS:
            return None
        n = TRADING_DAYS - 1
        average_move = (self._moves[i] - self._moves[i - n]) / n
        variance = (self._squares[i] - self._squares[i - n]) / n - average_move**2
        average = (self._closes[i + 1] - self._closes[i + 1 - AVERAGE_DAYS]) / AVERAGE_DAYS
        return Signal(
            momentum_pct=(self.closes[i - SKIP_DAYS] / self.closes[i - TRADING_DAYS] - 1) * 100,
            volatility_pct=math.sqrt(max(variance, 0.0) * TRADING_DAYS) * 100,
            above_average=self.closes[i] > average,
        )

    def close_on(self, day: int) -> float | None:
        """The last close on or before `day`."""
        i = bisect_right(self.days, day)
        return self.closes[i - 1] if i else None


@dataclass(frozen=True)
class Trade:
    """One purchase, and its sale once there was one. Days are counted from 1970-01-01."""

    symbol: str
    bought: int
    sold: int | None
    return_pct: float
    reason: ExitReason | None


@dataclass
class _Position:
    shares: float
    price: float
    paid: float
    day: int


@dataclass
class Simulation:
    """The value of the strategy at each day's close (starting from 1.0), and its trades."""

    days: list[int] = field(default_factory=list)
    values: list[float] = field(default_factory=list)
    invested: list[float] = field(default_factory=list)
    trades: list[Trade] = field(default_factory=list)


def passes(rules: Rules, s: Signal) -> bool:
    """Whether a stock with this signal may be bought or kept at a review."""
    if rules.max_volatility_pct is not None and s.volatility_pct > rules.max_volatility_pct:
        return False
    if rules.min_momentum_pct is not None and s.momentum_pct < rules.min_momentum_pct:
        return False
    return s.above_average or not rules.above_sma200


def exit_reason(rules: Rules, bought_at: float, close: float, held_days: int) -> ExitReason | None:
    """Why a position should be sold after this close, if it should."""
    change = round((close / bought_at - 1) * 100, 6)  # or a fall of exactly the limit can miss it by a float's last digit
    if rules.stop_loss_pct is not None and change <= -rules.stop_loss_pct:
        return "stop_loss"
    if rules.take_profit_pct is not None and change >= rules.take_profit_pct:
        return "take_profit"
    if rules.max_hold_days is not None and held_days >= rules.max_hold_days:
        return "period"
    return None


def _rank(rules: Rules, signals: dict[str, Signal]) -> list[str]:
    """The stocks that pass, best first; ties go by name so a test always repeats itself."""
    def key(symbol: str) -> tuple[float, str]:
        s = signals[symbol]
        return (-s.momentum_pct if rules.rank_by == "momentum" else s.volatility_pct, symbol)

    return sorted((sym for sym, s in signals.items() if passes(rules, s)), key=key)


class _Book:
    """The simulated cash and positions, and the orders waiting for the next open."""

    def __init__(self, rules: Rules, prices: dict[str, PriceSeries]):
        self.rules, self.prices = rules, prices
        self.cash = 1.0
        self.positions: dict[str, _Position] = {}
        self.selling: dict[str, ExitReason] = {}
        self.buying: list[str] = []
        self.out = Simulation()

    def fill_orders(self, day: int) -> None:
        """Carry out waiting orders at today's opening prices, sales first so their cash can be used."""
        keep = 1 - self.rules.fee_pct / 100
        for symbol, reason in list(self.selling.items()):
            i = self.prices[symbol].at.get(day)
            if i is None:
                continue
            p = self.positions.pop(symbol)
            got = p.shares * self.prices[symbol].opens[i] * keep
            self.cash += got
            self.out.trades.append(Trade(symbol, p.day, day, (got / p.paid - 1) * 100, reason))
            del self.selling[symbol]
        share = (self.out.values[-1] if self.out.values else 1.0) * self.rules.max_position_pct / 100
        for symbol in list(self.buying):
            i = self.prices[symbol].at.get(day)
            if i is None:
                continue
            self.buying.remove(symbol)
            paid = min(share, self.cash)
            if paid < share / 2:  # what is left over is too little to be the position the rules ask for
                continue
            price = self.prices[symbol].opens[i]
            self.positions[symbol] = _Position(paid * keep / price, price, paid, day)
            self.cash -= paid

    def value_positions(self, day: int) -> None:
        held = sum(p.shares * (self.prices[s].close_on(day) or p.price) for s, p in self.positions.items())
        self.out.days.append(day)
        self.out.values.append(self.cash + held)
        self.out.invested.append(held / (self.cash + held))

    def check_exits(self, day: int) -> None:
        for symbol, p in self.positions.items():
            i = self.prices[symbol].at.get(day)
            if i is None or symbol in self.selling:
                continue
            if reason := exit_reason(self.rules, p.price, self.prices[symbol].closes[i], day - p.day):
                self.selling[symbol] = reason

    def review(self, day: int) -> None:
        """Sell what no longer passes the rules and line up the best stocks for the free places."""
        signals: dict[str, Signal] = {}
        for symbol, series in self.prices.items():
            i = bisect_right(series.days, day) - 1
            if i >= 0 and (s := series.signal(i)):
                signals[symbol] = s
        for symbol in self.positions:
            if symbol in signals and not passes(self.rules, signals[symbol]):
                self.selling.setdefault(symbol, "rules")
        places = int(100 // self.rules.max_position_pct) - len(self.positions) + len(self.selling)
        self.buying = [s for s in _rank(self.rules, signals) if s not in self.positions][:places]


def simulate(rules: Rules, prices: dict[str, PriceSeries], start: int) -> Simulation:
    """Run the rules day by day from `start` (days since 1970), or from when a stock first has a year of prices."""
    ready = [s.days[TRADING_DAYS] for s in prices.values() if len(s.days) > TRADING_DAYS]
    if not ready:
        return Simulation()
    first = max(start, min(ready))
    book = _Book(rules, prices)
    for n, day in enumerate(sorted({d for s in prices.values() for d in s.days if d >= first})):
        book.fill_orders(day)
        book.value_positions(day)
        book.check_exits(day)
        if n % rules.review_days == 0:
            book.review(day)
    for symbol, p in book.positions.items():
        last = book.prices[symbol].close_on(book.out.days[-1]) or p.price
        book.out.trades.append(Trade(symbol, p.day, None, (p.shares * last / p.paid - 1) * 100, None))
    return book.out


@dataclass(frozen=True)
class Performance:
    total_return_pct: float
    annual_return_pct: float | None
    volatility_pct: float | None
    max_drawdown_pct: float


def performance(days: list[int], values: list[float]) -> Performance:
    """Return, risk and worst fall of a value series. The yearly return needs at least a year."""
    growth = values[-1] / values[0]
    years = (days[-1] - days[0]) / YEAR
    return Performance(
        total_return_pct=round((growth - 1) * 100, 2),
        annual_return_pct=round((growth ** (1 / years) - 1) * 100, 2) if years >= 1 else None,
        volatility_pct=annual_volatility_pct(values),
        max_drawdown_pct=max_drawdown_pct(values) or 0.0,
    )


@dataclass(frozen=True)
class GoalRecord:
    """How twelve-month periods, one starting each month, compare with the yearly goal."""

    periods: int
    reached: int
    lost: int
    best_pct: float | None
    worst_pct: float | None


def goal_record(days: list[int], values: list[float], goal_annual_pct: float) -> GoalRecord:
    returns: list[float] = []
    month = None
    for i, day in enumerate(days):
        if day + YEAR > days[-1]:
            break
        this_month = datetime.fromtimestamp(day * DAY, UTC).strftime("%Y-%m")
        if this_month != month:
            month = this_month
            returns.append(round((values[bisect_right(days, day + YEAR) - 1] / values[i] - 1) * 100, 2))
    return GoalRecord(
        periods=len(returns),
        reached=sum(r >= goal_annual_pct for r in returns),
        lost=sum(r < 0 for r in returns),
        best_pct=max(returns, default=None),
        worst_pct=min(returns, default=None),
    )
