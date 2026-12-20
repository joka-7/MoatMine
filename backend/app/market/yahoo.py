"""Yahoo Finance through yfinance: daily prices back to the 1990s, dividends, splits, analyst price
targets, company descriptions, and Tel Aviv (".TA") symbols, none of which Finnhub's free plan has.

yfinance needs no key and has no published quota. Yahoo's terms allow personal use only, so this
source is off unless YAHOO_ENABLED is set (README → Market data). yfinance blocks, so every call
runs in a worker thread. Tel Aviv prices arrive in agorot (currency "ILA") and leave here in shekels.
"""

import asyncio
import logging
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Protocol, TypeVar

from app.cache import ttl_cache
from app.errors import MarketDataError
from app.jsontypes import JSONDict
from app.market.base import Candle, Quote

logger = logging.getLogger(__name__)

T = TypeVar("T")

# Yahoo quotes some exchanges in a minor unit; the app shows the major one
SUBUNITS = {"ILA": ("ILS", 0.01), "GBp": ("GBP", 0.01), "ZAc": ("ZAR", 0.01)}
M = 1_000_000  # Yahoo returns raw currency units; the app works in millions


class YahooError(MarketDataError):
    """A yfinance call failed: network, rate limit, or Yahoo changed its reply. The router falls back."""


def is_tase(symbol: str) -> bool:
    """Whether `symbol` is a Tel Aviv Stock Exchange listing in Yahoo's notation (e.g. TEVA.TA)."""
    return symbol.upper().endswith(".TA")


@dataclass(frozen=True)
class PriceHistory:
    """Daily bars, oldest first, in the currency Yahoo quotes them in."""

    currency: str | None
    bars: list[Candle]


class YahooClient(Protocol):
    """The yfinance reads the provider uses, as plain Python values. Blocking; tests pass a fake."""

    def info(self, symbol: str) -> JSONDict: ...

    def daily(self, symbol: str, start: date, end: date) -> PriceHistory: ...

    def dividends(self, symbol: str) -> list[tuple[date, float]]: ...

    def splits(self, symbol: str) -> list[tuple[date, float]]: ...

    def price_targets(self, symbol: str) -> JSONDict: ...

    def search(self, query: str) -> list[JSONDict]: ...


def _num(v: object) -> float | None:
    """A finite number, or None (Yahoo leaves gaps as None, NaN or strings)."""
    if isinstance(v, bool) or not isinstance(v, int | float):
        return None
    f = float(v)
    return f if f == f and f not in (float("inf"), float("-inf")) else None


def _day_ts(d: date) -> int:
    return int(datetime(d.year, d.month, d.day, tzinfo=UTC).timestamp())


def bars_from_frame(frame: object) -> list[Candle]:
    """yfinance's history DataFrame (Open/High/Low/Close/Volume, one row per day) as candles, oldest first.

    Rows with a missing price are skipped; a missing volume counts as 0.
    """
    out: list[Candle] = []
    for index, row in frame.iterrows():  # type: ignore[attr-defined]
        o, h, lo, c = (_num(row.get(k)) for k in ("Open", "High", "Low", "Close"))
        if o is None or h is None or lo is None or c is None:
            continue
        out.append({"t": _day_ts(index.date()), "o": o, "h": h, "l": lo, "c": c, "v": _num(row.get("Volume")) or 0.0})
    out.sort(key=lambda b: b["t"])
    return out


def events_from_series(series: object) -> list[tuple[date, float]]:
    """yfinance's dividends or splits Series (date index → value) as (day, value), newest first."""
    out = [(index.date(), v) for index, value in series.items() if (v := _num(value)) is not None]  # type: ignore[attr-defined]
    out.sort(key=lambda e: e[0], reverse=True)
    return out


class YFinanceClient:
    """The real YahooClient, over yfinance (imported here so tests never load it)."""

    def info(self, symbol: str) -> JSONDict:
        import yfinance as yf

        info = yf.Ticker(symbol).info
        return dict(info) if isinstance(info, dict) else {}

    def daily(self, symbol: str, start: date, end: date) -> PriceHistory:
        import yfinance as yf

        ticker = yf.Ticker(symbol)
        # end is exclusive in yfinance; unadjusted prices match what the exchange printed
        frame = ticker.history(start=start.isoformat(), end=(end + timedelta(days=1)).isoformat(), interval="1d",
                               auto_adjust=False, actions=False, raise_errors=True)
        currency = ticker.history_metadata.get("currency")
        return PriceHistory(currency if isinstance(currency, str) else None, bars_from_frame(frame))

    def dividends(self, symbol: str) -> list[tuple[date, float]]:
        import yfinance as yf

        return events_from_series(yf.Ticker(symbol).dividends)

    def splits(self, symbol: str) -> list[tuple[date, float]]:
        import yfinance as yf

        return events_from_series(yf.Ticker(symbol).splits)

    def price_targets(self, symbol: str) -> JSONDict:
        import yfinance as yf

        targets = yf.Ticker(symbol).analyst_price_targets
        return dict(targets) if isinstance(targets, dict) else {}

    def search(self, query: str) -> list[JSONDict]:
        import yfinance as yf

        quotes = yf.Search(query, max_results=10, news_count=0, lists_count=0).quotes
        return [dict(q) for q in quotes if isinstance(q, dict)] if isinstance(quotes, list) else []


def _split_ratio(v: float) -> str:
    """Yahoo's split factor (4.0 for a 4-for-1, 0.1 for a 1-for-10) as "to:from", like Finnhub's."""
    return f"{v:g}:1" if v >= 1 else f"1:{1 / v:g}"


@ttl_cache(3600)  # one company page reads info three times (profile, dividends, targets)
async def _cached_info(provider: "YahooProvider", symbol: str) -> JSONDict:
    return await provider.fresh_info(symbol)


class YahooProvider:
    name = "yahoo"

    def __init__(self, client: YahooClient | None = None):
        self._client: YahooClient = client or YFinanceClient()

    async def _call(self, fn: Callable[..., T], *args: object) -> T:
        """Run a blocking client call in a thread; any failure becomes a YahooError for the router."""
        try:
            return await asyncio.to_thread(fn, *args)
        except Exception as e:  # yfinance raises many unrelated types (HTTP, parsing, its own YF*Error)
            raise YahooError(f"yahoo {getattr(fn, '__name__', 'call')} failed") from e

    async def fresh_info(self, symbol: str) -> JSONDict:
        """Yahoo's summary of `symbol` (price, profile, ratios), read now."""
        return await self._call(self._client.info, symbol)

    async def _info(self, symbol: str, fresh: bool = False) -> tuple[JSONDict, str | None, float]:
        """Yahoo's info for `symbol` (up to an hour old unless `fresh`), the currency to show, and
        the factor that converts its prices to it."""
        info = await (self.fresh_info(symbol) if fresh else _cached_info(self, symbol))
        currency = info.get("currency")
        major, factor = SUBUNITS.get(currency, (currency, 1.0)) if isinstance(currency, str) else (None, 1.0)
        return info, major, factor

    async def quote(self, symbol: str) -> Quote:
        info, _, factor = await self._info(symbol, fresh=True)
        price = _num(info.get("regularMarketPrice")) or _num(info.get("currentPrice"))
        if not price:
            raise MarketDataError(f"no price for {symbol}")
        prev = _num(info.get("regularMarketPreviousClose")) or _num(info.get("previousClose")) or price
        when = _num(info.get("regularMarketTime"))
        return {
            "symbol": symbol,
            "price": round(price * factor, 4),
            "change": round((price - prev) * factor, 4),
            "change_pct": round((price / prev - 1) * 100, 4) if prev else 0.0,
            "prev_close": round(prev * factor, 4),
            "ts": int(when) if when else int(datetime.now(UTC).timestamp()),
        }

    async def daily_candles(self, symbol: str, start: int, end: int) -> list[Candle]:
        """Daily bars between `start` and `end` (unix seconds), oldest first, in the major currency unit."""
        first = datetime.fromtimestamp(start, UTC).date()
        last = datetime.fromtimestamp(end, UTC).date()
        history = await self._call(self._client.daily, symbol, first, last)
        _, factor = SUBUNITS.get(history.currency or "", ("", 1.0))
        return [
            {"t": b["t"], "o": b["o"] * factor, "h": b["h"] * factor, "l": b["l"] * factor, "c": b["c"] * factor, "v": b["v"]}
            for b in history.bars if start <= b["t"] <= end
        ]

    async def profile(self, symbol: str) -> JSONDict:
        info, currency, factor = await self._info(symbol)
        price = _num(info.get("regularMarketPrice")) or _num(info.get("currentPrice"))
        shares = _num(info.get("sharesOutstanding"))
        return {
            "symbol": symbol,
            "name": info.get("longName") or info.get("shortName") or symbol,
            "industry": info.get("industry") or "",
            "exchange": info.get("fullExchangeName") or info.get("exchange") or "",
            "currency": currency or "",
            "logo": "",
            # computed rather than Yahoo's marketCap, whose unit for agorot-quoted shares isn't documented
            "market_cap": round(price * factor * shares / M, 0) if price and shares else None,
        }

    def _same_currency(self, info: JSONDict, currency: str | None) -> bool:
        """Whether per-share figures from the statements (EPS, book value) are in the price's currency."""
        return currency is not None and info.get("financialCurrency") == currency

    async def metrics(self, symbol: str) -> dict[str, float | None]:
        info, currency, factor = await self._info(symbol)

        def pct(key: str) -> float | None:  # Yahoo gives fractions (0.25); the app shows percent
            v = _num(info.get(key))
            return round(v * 100, 2) if v is not None else None

        def scaled(key: str) -> float | None:
            v = _num(info.get(key))
            return round(v * factor, 4) if v is not None else None

        price = _num(info.get("regularMarketPrice")) or _num(info.get("currentPrice"))
        rate = _num(info.get("dividendRate"))
        d2e = _num(info.get("debtToEquity"))  # a percentage on Yahoo (150 = 1.5x)
        return {
            "pe": _num(info.get("trailingPE")),
            "forward_pe": _num(info.get("forwardPE")),
            "pb": _num(info.get("priceToBook")),
            "ps": _num(info.get("priceToSalesTrailing12Months")),
            "peg": _num(info.get("trailingPegRatio")) or _num(info.get("pegRatio")),
            "eps": _num(info.get("trailingEps")) if self._same_currency(info, currency) else None,
            "roe": pct("returnOnEquity"),
            "roa": pct("returnOnAssets"),
            "gross_margin": pct("grossMargins"),
            "net_margin": pct("profitMargins"),
            "debt_to_equity": round(d2e / 100, 4) if d2e is not None else None,
            "current_ratio": _num(info.get("currentRatio")),
            # from the rate rather than Yahoo's dividendYield, whose unit changed between versions
            "dividend_yield": round(rate / price * 100, 2) if rate is not None and price else None,
            "beta": _num(info.get("beta")),
            "week52_high": scaled("fiftyTwoWeekHigh"),
            "week52_low": scaled("fiftyTwoWeekLow"),
        }

    async def company(self, symbol: str) -> JSONDict:
        info, _, _ = await self._info(symbol)
        officers = info.get("companyOfficers")
        ceo = next(
            (str(o.get("name", "")) for o in officers if isinstance(o, dict) and "CEO" in str(o.get("title", "")).upper()),
            "",
        ) if isinstance(officers, list) else ""
        listed = _num(info.get("firstTradeDateEpochUtc"))
        employees = info.get("fullTimeEmployees")
        return {
            "description": info.get("longBusinessSummary") or "",
            "website": info.get("website") or "",
            "employees": employees if isinstance(employees, int) and not isinstance(employees, bool) else None,
            "ceo": ceo,
            "country": info.get("country") or "",
            "ipo": datetime.fromtimestamp(listed, UTC).date().isoformat() if listed else "",
            "sector": info.get("sector") or "",
            "industry": info.get("industry") or "",
            "logo": "",
        }

    async def dividends(self, symbol: str) -> list[JSONDict]:
        events = await self._call(self._client.dividends, symbol)
        if not events:
            return []
        _, _, factor = await self._info(symbol)  # dividends come in the same unit as prices
        return [{"date": d.isoformat(), "amount": round(v * factor, 4)} for d, v in events[:40]]

    async def splits(self, symbol: str) -> list[JSONDict]:
        events = await self._call(self._client.splits, symbol)
        return [{"date": d.isoformat(), "ratio": _split_ratio(v)} for d, v in events if v > 0]

    async def price_target(self, symbol: str) -> JSONDict | None:
        targets = await self._call(self._client.price_targets, symbol)
        if _num(targets.get("mean")) is None:
            return None
        _, _, factor = await self._info(symbol)

        def scaled(key: str) -> float | None:
            v = _num(targets.get(key))
            return round(v * factor, 2) if v is not None else None

        return {"high": scaled("high"), "low": scaled("low"), "mean": scaled("mean"), "median": scaled("median"), "updated": ""}

    async def fundamentals(self, symbol: str) -> JSONDict:
        """Valuation inputs from Yahoo's summary, for listings with no SEC filings (Tel Aviv). No statements."""
        info, currency, factor = await self._info(symbol)
        same = self._same_currency(info, currency)
        shares = _num(info.get("sharesOutstanding"))
        ebitda, debt, cash = (_num(info.get(k)) for k in ("ebitda", "totalDebt", "totalCash"))
        rate = _num(info.get("dividendRate"))
        return {
            "eps": _num(info.get("trailingEps")) if same else None,
            "bvps": _num(info.get("bookValue")) if same else None,
            "fcf_per_share": None,
            "dividend_per_share": round(rate * factor, 4) if rate is not None else None,
            "eps_growth_5y": None,
            "revenue_growth_5y": None,
            "shares_outstanding": round(shares / M, 1) if shares else None,
            "ebitda": round(ebitda / M, 1) if ebitda is not None and same else None,
            "net_debt": round((debt - cash) / M, 1) if debt is not None and cash is not None and same else None,
            "roic_5y": None,
            "statements": None,
        }

    async def search(self, query: str) -> list[JSONDict]:
        """Tel Aviv listings matching `query`; other markets come from the primary provider's search."""
        quotes = await self._call(self._client.search, query)
        return [
            {"symbol": str(q["symbol"]), "name": str(q.get("longname") or q.get("shortname") or "")}
            for q in quotes if isinstance(q.get("symbol"), str) and is_tase(str(q["symbol"]))
        ]
