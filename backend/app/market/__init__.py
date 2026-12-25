import logging
import time
from datetime import UTC, datetime
from functools import lru_cache
from typing import TYPE_CHECKING, Any

import httpx

from app.cache import ttl_cache
from app.config import get_settings
from app.jsontypes import JSONDict
from app.market.bars import EOD_RESOLUTIONS, regroup
from app.market.base import FUNDAMENTAL_KEYS, Candle, FxHistory, FxRates, MarketProvider, NewsItem, Quote
from app.market.yahoo import YahooError, is_index, is_tase

if TYPE_CHECKING:
    from app.market.yahoo import YahooProvider

logger = logging.getLogger(__name__)

# what a Yahoo call can fail with: YahooError wraps yfinance's own; the rest are mapping slips
_FAILURES = (YahooError, httpx.HTTPError, KeyError, IndexError, TypeError, ValueError)


# open pages refresh themselves; these keep that within Finnhub's free 60 calls a minute
QUOTE_SECONDS = 30
NEWS_SECONDS = 600
FX_SECONDS = 6 * 3600  # published once a day


def describe_error(e: BaseException) -> dict[str, object]:
    """Loggable fields for a provider error. Never the message: httpx errors embed the URL."""
    status = e.response.status_code if isinstance(e, httpx.HTTPStatusError) else None
    cause = type(e.__cause__).__name__ if isinstance(e, YahooError) and e.__cause__ else None
    return {"error": type(e).__name__, "status_code": status, "cause": cause}


@ttl_cache(6 * 3600)  # Yahoo has no published quota; one call serves every chart range for six hours
async def _yahoo_daily(provider: "RoutedProvider", symbol: str, first_year: int) -> list[Candle]:
    """All daily bars from January of `first_year` to today, so one call serves every range from there."""
    assert provider.yahoo is not None
    start = int(datetime(first_year, 1, 1, tzinfo=UTC).timestamp())
    return await provider.yahoo.daily_candles(symbol, start, int(time.time()))


@ttl_cache(QUOTE_SECONDS)
async def _quote(provider: "RoutedProvider", symbol: str) -> Quote:
    yahoo = provider._yahoo_for(symbol)
    return await (yahoo.quote(symbol) if yahoo else provider.primary.quote(symbol))


@ttl_cache(NEWS_SECONDS)
async def _news(provider: "RoutedProvider", symbol: str, days: int) -> list[NewsItem]:
    return await provider.primary.news(symbol, days)


@ttl_cache(FX_SECONDS)
async def _fx_rates(provider: "RoutedProvider") -> FxRates:
    return await provider.primary.fx_rates()


@ttl_cache(FX_SECONDS)
async def _fx_history(provider: "RoutedProvider") -> FxHistory:
    return await provider.primary.fx_history()


@ttl_cache(3600)
async def _yahoo_search(provider: "RoutedProvider", query: str) -> list[JSONDict]:
    assert provider.yahoo is not None
    return await provider.yahoo.search(query)


class RoutedProvider:
    """The primary provider (mock / finnhub), filled in by Yahoo (yfinance) when YAHOO_ENABLED is set:
    daily, weekly and monthly bars when the primary's plan has none, annual statements and the
    valuation inputs built from them, company descriptions, dividends, splits and price targets,
    and everything for indices and Tel Aviv (".TA") symbols.

    Any Yahoo failure falls back to the primary, so a missing source never breaks a page; each
    fallback is logged so a block or a changed reply shows up in the logs.
    """

    def __init__(self, primary: MarketProvider, yahoo: "YahooProvider | None" = None):
        self.primary = primary
        self.yahoo = yahoo
        self.name = primary.name + ("+yahoo" if yahoo else "")

    def _yahoo_for(self, symbol: str) -> "YahooProvider | None":
        """Yahoo, when it is configured and `symbol` is an index or a Tel Aviv listing, which the primary doesn't cover."""
        return self.yahoo if self.yahoo is not None and (is_tase(symbol) or is_index(symbol)) else None

    async def quote(self, symbol: str) -> Quote:
        """The latest price, at most `QUOTE_SECONDS` old."""
        quote = await _quote(self, symbol)
        return quote.copy()

    async def candles(self, symbol: str, resolution: str, start: int, end: int) -> list[Candle]:
        """The primary's bars; if its plan has none (or it's an index or a Tel Aviv symbol), Yahoo's end-of-day bars; then sample bars.

        Yahoo is only asked for daily history, so intraday charts keep falling back to sample bars.
        Bars from Yahoo are real prices: the result is labelled "<primary>+yahoo…", not sample data.
        """
        live = getattr(self.primary, "live_candles", None)
        sample = getattr(self.primary, "sample_candles", None)
        if self.yahoo is None or live is None or sample is None or resolution not in EOD_RESOLUTIONS:
            return await self.primary.candles(symbol, resolution, start, end)
        if self._yahoo_for(symbol) is None:
            bars: list[Candle] | None = await live(symbol, resolution, start, end)
            if bars is not None:
                return bars
        try:
            daily = await _yahoo_daily(self, symbol, datetime.fromtimestamp(start, UTC).year)
        except _FAILURES as e:
            logger.warning("yahoo candles failed; using sample data", extra={"symbol": symbol, **describe_error(e)})
        else:
            eod = regroup([b for b in daily if start <= b["t"] <= end], resolution)
            if eod:
                return eod
        out: list[Candle] = await sample(symbol, resolution, start, end)
        return out

    async def metrics(self, symbol: str) -> dict[str, float | None]:
        yahoo = self._yahoo_for(symbol)
        return await (yahoo.metrics(symbol) if yahoo else self.primary.metrics(symbol))

    async def news(self, symbol: str, days: int = 14) -> list[NewsItem]:
        """Headlines from the last `days` days, at most `NEWS_SECONDS` old."""
        return [item.copy() for item in await _news(self, symbol, days)]

    async def fx_rates(self) -> FxRates:
        return await _fx_rates(self)

    async def fx_history(self) -> FxHistory:
        return await _fx_history(self)

    async def profile(self, symbol: str) -> JSONDict:
        yahoo = self._yahoo_for(symbol)
        return await (yahoo.profile(symbol) if yahoo else self.primary.profile(symbol))

    async def search(self, query: str) -> list[JSONDict]:
        """The primary's matches, then Tel Aviv listings from Yahoo that the primary doesn't know."""
        found = await self.primary.search(query)
        if self.yahoo is None:
            return found
        try:
            tase = await _yahoo_search(self, query)
        except _FAILURES as e:
            logger.warning("yahoo search failed; primary results only", extra=describe_error(e))
            return found
        known = {str(r.get("symbol", "")).upper() for r in found}
        return found + [r for r in tase if str(r["symbol"]).upper() not in known]

    async def earnings(self, symbol: str) -> list[JSONDict]:
        return await self.primary.earnings(symbol)

    async def recommendations(self, symbol: str) -> list[JSONDict]:
        return await self.primary.recommendations(symbol)

    async def _first(self, source: object, method: str, symbol: str) -> Any:  # whatever that method returns
        """`source.method(symbol)` if it gives a non-empty answer, else the primary's."""
        if source is not None:
            try:
                out = await getattr(source, method)(symbol)
                if out:
                    return out
            except _FAILURES as e:
                logger.warning(f"{getattr(source, 'name', 'source')} failed; using primary provider",
                               extra={"method": method, "symbol": symbol, **describe_error(e)})
        return await getattr(self.primary, method)(symbol)

    async def company(self, symbol: str) -> JSONDict:
        out: JSONDict = await self._first(self.yahoo, "company", symbol)
        return out

    async def price_target(self, symbol: str) -> JSONDict | None:
        out: JSONDict | None = await self._first(self.yahoo, "price_target", symbol)
        return out

    async def dividends(self, symbol: str) -> list[JSONDict]:
        out: list[JSONDict] = await self._first(self.yahoo, "dividends", symbol)
        return out

    async def splits(self, symbol: str) -> list[JSONDict]:
        out: list[JSONDict] = await self._first(self.yahoo, "splits", symbol)
        return out

    async def history(self, symbol: str) -> list[JSONDict]:
        out: list[JSONDict] = await self._first(self.yahoo, "history", symbol)
        return out

    async def fundamentals(self, symbol: str) -> JSONDict:
        yahoo = self._yahoo_for(symbol)
        if yahoo:  # no free Finnhub data for Tel Aviv listings
            try:
                return await yahoo.fundamentals(symbol)
            except _FAILURES as e:  # the pages built on this say "no data" rather than fail
                logger.warning("yahoo fundamentals failed", extra={"symbol": symbol, **describe_error(e)})
                return {**dict.fromkeys(FUNDAMENTAL_KEYS), "statements": None}
        base = await self.primary.fundamentals(symbol)
        if not self.yahoo:
            return base
        try:
            f = await self.yahoo.fundamentals(symbol)
        except _FAILURES as e:
            logger.warning("yahoo failed; using primary provider", extra={"method": "fundamentals", "symbol": symbol, **describe_error(e)})
            return base
        # Yahoo wins where it has a value; the primary fills the gaps (e.g. 5-year growth, ROIC)
        merged = {k: f.get(k) if f.get(k) is not None else base.get(k) for k in FUNDAMENTAL_KEYS}
        merged["statements"] = f.get("statements") or base.get("statements")
        return merged


@lru_cache
def get_provider() -> RoutedProvider:
    s = get_settings()
    if s.market_provider == "finnhub" and s.finnhub_api_key:
        from app.market.finnhub import FinnhubProvider

        primary: MarketProvider = FinnhubProvider(s.finnhub_api_key)
    else:
        from app.market.mock import MockProvider

        primary = MockProvider()
    yahoo = None
    if s.yahoo_enabled:
        from app.market.yahoo import YahooProvider

        yahoo = YahooProvider()
    return RoutedProvider(primary, yahoo)
