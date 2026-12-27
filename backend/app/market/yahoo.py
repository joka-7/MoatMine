"""Yahoo Finance through yfinance: daily prices back to the 1990s, annual financial statements (about
four years), dividends, splits, analyst price targets, company descriptions, and Tel Aviv (".TA")
symbols, none of which Finnhub's free plan has.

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
from app.market.retry import Sleep
from app.market.statements import Annual, fundamentals_from, history_rows

logger = logging.getLogger(__name__)

T = TypeVar("T")

# Yahoo quotes some exchanges in a minor unit; the app shows the major one
SUBUNITS = {"ILA": ("ILS", 0.01), "GBp": ("GBP", 0.01), "ZAc": ("ZAR", 0.01)}
RECENT_DAYS = 10  # spans the longest holiday closure, so there are two closes to compare
CONNECTION_RETRIES = 1  # a dropped connection or timeout is repeated once by yfinance, a second later
SUMMARY_RETRY_SECONDS = 1.0
M = 1_000_000  # Yahoo returns raw currency units; the app works in millions


class YahooError(MarketDataError):
    """A yfinance call failed: network, rate limit, or Yahoo changed its reply. The router falls back."""


class SummaryWithheldError(YahooError):
    """Yahoo answered without a summary, twice: it refused the request, or doesn't know the symbol."""


def is_tase(symbol: str) -> bool:
    """Whether `symbol` is a Tel Aviv Stock Exchange listing in Yahoo's notation (e.g. TEVA.TA)."""
    return symbol.upper().endswith(".TA")


def is_index(symbol: str) -> bool:
    """Whether `symbol` is a market index in Yahoo's notation; its values are points, not money."""
    return symbol.startswith("^") or symbol.upper() == "TA35.TA"


def _major_unit(symbol: str, currency: str | None) -> tuple[str | None, float]:
    """The currency to show prices of `symbol` in, and the factor that converts Yahoo's prices to it."""
    if currency is None or is_index(symbol):
        return currency, 1.0
    return SUBUNITS.get(currency, (currency, 1.0))


@dataclass(frozen=True)
class PriceHistory:
    """Daily bars, oldest first, in the currency Yahoo quotes them in."""

    currency: str | None
    bars: list[Candle]


class YahooClient(Protocol):
    """The yfinance reads the provider uses, as plain Python values. Blocking; tests pass a fake."""

    def info(self, symbol: str) -> JSONDict:
        """Yahoo's summary, or {} when Yahoo withholds it or doesn't know the symbol."""
        ...

    def daily(self, symbol: str, start: date, end: date) -> PriceHistory: ...

    def dividends(self, symbol: str) -> list[tuple[date, float]]: ...

    def splits(self, symbol: str) -> list[tuple[date, float]]: ...

    def price_targets(self, symbol: str) -> JSONDict: ...

    def search(self, query: str) -> list[JSONDict]: ...

    def annual(self, symbol: str) -> Annual: ...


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


# Annual field → yfinance statement rows (pretty=False names) that report it, most preferred first
INCOME_ROWS: dict[str, tuple[str, ...]] = {
    "revenue": ("TotalRevenue", "OperatingRevenue"),
    "cost_of_revenue": ("CostOfRevenue",),
    "gross_profit": ("GrossProfit",),
    "operating_income": ("OperatingIncome", "EBIT"),
    "net_income": ("NetIncomeCommonStockholders", "NetIncome"),
    "eps": ("DilutedEPS", "BasicEPS"),
    "shares": ("DilutedAverageShares", "BasicAverageShares"),
    "depreciation": ("ReconciledDepreciation", "DepreciationAndAmortization"),
}
BALANCE_ROWS: dict[str, tuple[str, ...]] = {
    "total_assets": ("TotalAssets",),
    "current_assets": ("CurrentAssets",),
    "current_liabilities": ("CurrentLiabilities",),
    "total_liabilities": ("TotalLiabilitiesNetMinorityInterest",),
    "equity": ("StockholdersEquity",),
    "long_term_debt": ("LongTermDebt", "LongTermDebtAndCapitalLeaseObligation"),
    "debt": ("TotalDebt",),
    "debt_current": ("CurrentDebt", "CurrentDebtAndCapitalLeaseObligation"),
    "cash": ("CashAndCashEquivalents",),
    "retained_earnings": ("RetainedEarnings",),
}
CASHFLOW_ROWS: dict[str, tuple[str, ...]] = {
    "operating_cash_flow": ("OperatingCashFlow",),
    "capex": ("CapitalExpenditure",),  # negative on Yahoo; kept positive here
    "dividends_paid": ("CashDividendsPaid", "CommonStockDividendPaid"),  # likewise
}
_OUTFLOWS = frozenset({"capex", "dividends_paid"})


def annual_from_frames(*statements: tuple[object, dict[str, tuple[str, ...]]]) -> Annual:
    """yfinance's yearly statement DataFrames (rows: line items, columns: fiscal year ends) as an Annual table."""
    out: Annual = {}
    for frame, rows in statements:
        index = set(getattr(frame, "index", []))
        for field, names in rows.items():
            for name in (n for n in names if n in index):
                for when, value in frame.loc[name].items():  # type: ignore[attr-defined]
                    v = _num(value)
                    if v is None or not hasattr(when, "year"):
                        continue
                    out.setdefault(int(when.year), {}).setdefault(field, abs(v) if field in _OUTFLOWS else v)
    return out


class YFinanceClient:
    """The real YahooClient, over yfinance (imported here so tests never load it)."""

    def __init__(self) -> None:
        import yfinance as yf

        yf.config.network.retries = CONNECTION_RETRIES

    def info(self, symbol: str) -> JSONDict:
        import yfinance as yf

        info = yf.Ticker(symbol).info
        # yfinance only logs a refusal (401) and returns what is left; every real summary has its symbol
        return dict(info) if isinstance(info, dict) and "symbol" in info else {}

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

    def annual(self, symbol: str) -> Annual:
        import yfinance as yf

        t = yf.Ticker(symbol)
        return annual_from_frames((t.get_income_stmt(pretty=False), INCOME_ROWS),
                                  (t.get_balance_sheet(pretty=False), BALANCE_ROWS),
                                  (t.get_cash_flow(pretty=False), CASHFLOW_ROWS))


def _split_ratio(v: float) -> str:
    """Yahoo's split factor (4.0 for a 4-for-1, 0.1 for a 1-for-10) as "to:from", like Finnhub's."""
    return f"{v:g}:1" if v >= 1 else f"1:{1 / v:g}"


@ttl_cache(60)  # a refusal is soon asked about again, without every part of a page repeating it
async def _asked_twice(provider: "YahooProvider", symbol: str) -> JSONDict:
    info = await provider.fresh_info(symbol)
    if info:
        return info
    await provider.sleep(SUMMARY_RETRY_SECONDS)
    return await provider.fresh_info(symbol)


@ttl_cache(3600)  # one company page reads info three times (profile, dividends, targets)
async def _cached_info(provider: "YahooProvider", symbol: str) -> JSONDict:
    info = await _asked_twice(provider, symbol)
    if not info:
        raise SummaryWithheldError(f"yahoo has no summary for {symbol}")
    return info


@ttl_cache(12 * 3600)  # statements change once a quarter at most
async def _cached_annual(provider: "YahooProvider", symbol: str) -> Annual:
    return await provider._call(provider._client.annual, symbol)


class YahooProvider:
    name = "yahoo"

    def __init__(self, client: YahooClient | None = None, sleep: Sleep = asyncio.sleep):
        self._client: YahooClient = client or YFinanceClient()
        self.sleep = sleep
        self._opening = asyncio.Lock()
        self._opened = False

    async def _call(self, fn: Callable[..., T], *args: object) -> T:
        """Run a blocking client call in a thread; any failure becomes a YahooError for the router."""
        try:
            return await asyncio.to_thread(fn, *args)
        except Exception as e:  # yfinance raises many unrelated types (HTTP, parsing, its own YF*Error)
            raise YahooError(f"yahoo {getattr(fn, '__name__', 'call')} failed") from e

    async def fresh_info(self, symbol: str) -> JSONDict:
        """Yahoo's summary of `symbol` (price, profile, ratios), read now."""
        if not self._opened:
            # yfinance signs in to Yahoo on its first call; several at once spoil each other's sign-in
            async with self._opening:
                if not self._opened:
                    info = await self._call(self._client.info, symbol)
                    self._opened = _num(info.get("regularMarketPrice")) is not None
                    return info
        return await self._call(self._client.info, symbol)

    async def _info(self, symbol: str, fresh: bool = False) -> tuple[JSONDict, str | None, float]:
        """Yahoo's info for `symbol` (up to an hour old unless `fresh`), the currency to show, and
        the factor that converts its prices to it.

        Raises:
            SummaryWithheldError: there is none, unless `fresh`, which returns it blank.
            YahooError: the call failed.
        """
        info = await (self.fresh_info(symbol) if fresh else _cached_info(self, symbol))
        currency = info.get("currency")
        major, factor = _major_unit(symbol, currency if isinstance(currency, str) else None)
        return info, major, factor

    async def _info_or_blank(self, symbol: str) -> tuple[JSONDict, str | None, float]:
        """`_info`, blank instead of failing, for what no other provider has for Tel Aviv and indices."""
        try:
            return await self._info(symbol)
        except SummaryWithheldError:
            logger.warning("yahoo summary withheld; showing blanks", extra={"symbol": symbol})
            return {}, None, 1.0

    async def quote(self, symbol: str) -> Quote:
        """The current price; when Yahoo withholds its summary, the last daily close (`ts` says from when).

        Raises:
            MarketDataError: Yahoo has neither.
        """
        info, _, factor = await self._info(symbol, fresh=True)
        price = _num(info.get("regularMarketPrice")) or _num(info.get("currentPrice"))
        if not price:
            return await self._last_close(symbol)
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

    async def _last_close(self, symbol: str) -> Quote:
        now = int(datetime.now(UTC).timestamp())
        history = await self._call(self._client.daily, symbol, *(datetime.fromtimestamp(t, UTC).date() for t in (now - RECENT_DAYS * 86400, now)))
        if not history.bars:
            raise MarketDataError(f"no price for {symbol}")
        _, factor = _major_unit(symbol, history.currency)
        last, before = history.bars[-1], history.bars[-2] if len(history.bars) > 1 else history.bars[-1]
        return {
            "symbol": symbol,
            "price": round(last["c"] * factor, 4),
            "change": round((last["c"] - before["c"]) * factor, 4),
            "change_pct": round((last["c"] / before["c"] - 1) * 100, 4) if before["c"] else 0.0,
            "prev_close": round(before["c"] * factor, 4),
            "ts": last["t"],
        }

    async def daily_candles(self, symbol: str, start: int, end: int) -> list[Candle]:
        """Daily bars between `start` and `end` (unix seconds), oldest first, in the major currency unit."""
        first = datetime.fromtimestamp(start, UTC).date()
        last = datetime.fromtimestamp(end, UTC).date()
        history = await self._call(self._client.daily, symbol, first, last)
        _, factor = _major_unit(symbol, history.currency)
        return [
            {"t": b["t"], "o": b["o"] * factor, "h": b["h"] * factor, "l": b["l"] * factor, "c": b["c"] * factor, "v": b["v"]}
            for b in history.bars if start <= b["t"] <= end
        ]

    async def profile(self, symbol: str) -> JSONDict:
        info, currency, factor = await self._info_or_blank(symbol)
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
        info, currency, factor = await self._info_or_blank(symbol)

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

    async def history(self, symbol: str) -> list[JSONDict]:
        """Annual figures, newest first, in millions of the currency the company reports in."""
        return history_rows(await _cached_annual(self, symbol))

    async def fundamentals(self, symbol: str) -> JSONDict:
        """Valuation inputs from the annual statements, gaps filled from Yahoo's summary.

        When the company reports in another currency than its shares trade in (Teva reports in
        dollars, trades in shekels in Tel Aviv), per-share and money inputs would be compared with
        the price in the wrong unit, so they are left out; the statements themselves stay.
        """
        info, currency, factor = await self._info(symbol)
        f = fundamentals_from(await _cached_annual(self, symbol))
        same = self._same_currency(info, currency)
        shares = _num(info.get("sharesOutstanding"))
        ebitda, debt, cash = (_num(info.get(k)) for k in ("ebitda", "totalDebt", "totalCash"))
        rate = _num(info.get("dividendRate"))
        summary: JSONDict = {
            "eps": _num(info.get("trailingEps")),
            "bvps": _num(info.get("bookValue")),
            "ebitda": round(ebitda / M, 1) if ebitda is not None else None,
            "net_debt": round((debt - cash) / M, 1) if debt is not None and cash is not None else None,
        }
        money = ("eps", "bvps", "fcf_per_share", "ebitda", "net_debt")
        out: JSONDict = {k: (f.get(k) if f.get(k) is not None else summary.get(k)) if same else None for k in money}
        return {
            **out,
            "dividend_per_share": round(rate * factor, 4) if rate is not None else f.get("dividend_per_share") if same else None,
            "eps_growth_5y": f.get("eps_growth_5y") if same else None,
            "revenue_growth_5y": f.get("revenue_growth_5y"),
            "shares_outstanding": round(shares / M, 1) if shares else f.get("shares_outstanding"),
            "roic_5y": None,
            "statements": f.get("statements"),
        }

    async def search(self, query: str) -> list[JSONDict]:
        """Tel Aviv listings matching `query`; other markets come from the primary provider's search."""
        quotes = await self._call(self._client.search, query)
        return [
            {"symbol": str(q["symbol"]), "name": str(q.get("longname") or q.get("shortname") or "")}
            for q in quotes if isinstance(q.get("symbol"), str) and is_tase(str(q["symbol"]))
        ]
