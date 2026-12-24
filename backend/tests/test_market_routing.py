"""What the router asks Yahoo for, and how it falls back to the primary provider."""

import asyncio
from datetime import UTC, date, datetime

import httpx
import pytest

from app import cache
from app.jsontypes import JSONDict
from app.market import RoutedProvider
from app.market.base import FUNDAMENTAL_KEYS, Candle, NewsItem, Quote
from app.market.finnhub import FinnhubProvider
from app.market.mock import MockProvider
from app.market.sources import MOCK_FALLBACK, source_label, track_sources
from app.market.statements import Annual
from app.market.yahoo import PriceHistory, YahooProvider

START = int(datetime(2024, 1, 1, tzinfo=UTC).timestamp())
END = int(datetime(2024, 3, 1, tzinfo=UTC).timestamp())
DAY = 86400
YAHOO_BARS: list[Candle] = [
    {"t": START + 31 * DAY, "o": 10, "h": 12, "l": 9, "c": 11, "v": 10},
    {"t": START + 32 * DAY, "o": 11, "h": 13, "l": 10, "c": 12, "v": 20},
]
FINNHUB_OK = {"s": "ok", "t": [START + DAY], "o": [1], "h": [2], "l": [0.5], "c": [1.5], "v": [5]}


@pytest.fixture(autouse=True)
def fresh_cache():
    cache.clear()


class FakeYahoo:
    """A yfinance stand-in that counts calls; `fail` makes every call raise."""

    def __init__(self, bars: list[Candle] | None = None, currency: str = "USD", info: JSONDict | None = None,
                 quotes: list[JSONDict] | None = None, annual: Annual | None = None, fail: bool = False):
        self.bars = YAHOO_BARS if bars is None else bars
        self.currency, self._info, self.quotes, self.fail = currency, info or {}, quotes or [], fail
        self._annual = annual or {}
        self.calls: list[str] = []

    def _call(self, name: str) -> None:
        self.calls.append(name)
        if self.fail:
            raise ConnectionError("Yahoo is unreachable")

    def info(self, symbol: str) -> JSONDict:
        self._call("info")
        return self._info

    def daily(self, symbol: str, start: date, end: date) -> PriceHistory:
        self._call("daily")
        return PriceHistory(self.currency, list(self.bars))

    def dividends(self, symbol: str) -> list[tuple[date, float]]:
        self._call("dividends")
        return []

    def splits(self, symbol: str) -> list[tuple[date, float]]:
        self._call("splits")
        return []

    def price_targets(self, symbol: str) -> JSONDict:
        self._call("price_targets")
        return {}

    def search(self, query: str) -> list[JSONDict]:
        self._call("search")
        return self.quotes

    def annual(self, symbol: str) -> Annual:
        self._call("annual")
        return self._annual


class Finnhub:
    """Canned Finnhub HTTP: `status` for candles (200 = real bars), and a count of calls."""

    def __init__(self, status: int = 200):
        self.status, self.calls = status, 0

    def provider(self) -> FinnhubProvider:
        def handler(request: httpx.Request) -> httpx.Response:
            self.calls += 1
            if request.url.path.endswith("/search"):
                return httpx.Response(200, json={"result": [{"symbol": "TEVA", "description": "TEVA PHARMA ADR"}]})
            return httpx.Response(self.status, json=FINNHUB_OK if self.status == 200 else {"error": "no access"})

        return FinnhubProvider("k", transport=httpx.MockTransport(handler))


def fetch(provider: RoutedProvider, symbol: str = "AAPL", resolution: str = "D") -> tuple[list[Candle], str]:
    async def run() -> tuple[list[Candle], str]:
        with track_sources() as used:
            bars = await provider.candles(symbol, resolution, START, END)
        return bars, source_label(provider.name, used)

    return asyncio.run(run())


def test_real_finnhub_bars_are_used_and_yahoo_is_never_asked():
    yahoo = FakeYahoo()
    bars, label = fetch(RoutedProvider(Finnhub(200).provider(), YahooProvider(yahoo)))
    assert [b["c"] for b in bars] == [1.5] and label == "finnhub+yahoo" and yahoo.calls == []


def test_without_candles_on_the_plan_yahoo_daily_bars_replace_the_sample_ones():
    yahoo = FakeYahoo()
    bars, label = fetch(RoutedProvider(Finnhub(403).provider(), YahooProvider(yahoo)))
    assert [b["c"] for b in bars] == [11, 12]
    assert label == "finnhub+yahoo"  # real prices, not labelled as sample data
    assert yahoo.calls == ["daily"]


@pytest.mark.parametrize(
    ("yahoo", "why"),
    [(FakeYahoo(fail=True), "Yahoo is unreachable"), (FakeYahoo(bars=[]), "Yahoo has no bars for the symbol"), (None, "Yahoo is off")],
)
def test_otherwise_the_chart_shows_sample_bars_labelled_as_such(yahoo, why):
    p = RoutedProvider(Finnhub(403).provider(), YahooProvider(yahoo) if yahoo else None)
    bars, label = fetch(p)
    assert bars and label == MOCK_FALLBACK, why


def test_intraday_charts_keep_using_sample_bars_because_yahoo_is_only_asked_for_daily_history():
    yahoo = FakeYahoo()
    bars, label = fetch(RoutedProvider(Finnhub(403).provider(), YahooProvider(yahoo)), resolution="60")
    assert bars and label == MOCK_FALLBACK and yahoo.calls == []


def test_one_yahoo_call_serves_repeated_chart_loads():
    yahoo = FakeYahoo()
    p = RoutedProvider(Finnhub(403).provider(), YahooProvider(yahoo))
    fetch(p)
    fetch(p, resolution="W")
    assert yahoo.calls == ["daily"]


def test_tel_aviv_charts_come_from_yahoo_in_shekels_without_asking_finnhub():
    finnhub, yahoo = Finnhub(200), FakeYahoo(currency="ILA", bars=[{"t": START + DAY, "o": 1000, "h": 1200, "l": 900, "c": 1100, "v": 3}])
    bars, label = fetch(RoutedProvider(finnhub.provider(), YahooProvider(yahoo)), symbol="LUMI.TA")
    assert [(b["o"], b["c"]) for b in bars] == [(10.0, 11.0)] and label == "finnhub+yahoo" and finnhub.calls == 0


def test_tel_aviv_quotes_and_profiles_come_from_yahoo_and_us_ones_from_finnhub():
    finnhub = Finnhub(200)
    yahoo = FakeYahoo(info={"currency": "ILA", "regularMarketPrice": 2500, "regularMarketPreviousClose": 2500})
    p = RoutedProvider(finnhub.provider(), YahooProvider(yahoo))
    assert asyncio.run(p.quote("LUMI.TA"))["price"] == 25.0 and finnhub.calls == 0
    assert asyncio.run(p.profile("LUMI.TA"))["currency"] == "ILS" and finnhub.calls == 0
    asyncio.run(p.quote("AAPL"))
    assert finnhub.calls == 1


@pytest.mark.parametrize("symbol", ["^GSPC", "^TA125.TA", "TA35.TA"])
def test_indices_come_from_yahoo_in_points_and_are_never_rescaled(symbol):
    finnhub = Finnhub(200)
    yahoo = FakeYahoo(currency="ILA", bars=[{"t": START + DAY, "o": 1000, "h": 1200, "l": 900, "c": 1100, "v": 3}],
                      info={"currency": "ILA", "regularMarketPrice": 2500, "regularMarketPreviousClose": 2000})
    p = RoutedProvider(finnhub.provider(), YahooProvider(yahoo))
    quote = asyncio.run(p.quote(symbol))
    assert (quote["price"], quote["change_pct"]) == (2500, 25)
    assert fetch(p, symbol=symbol)[0][0]["c"] == 1100
    assert finnhub.calls == 0


def test_search_adds_tel_aviv_listings_and_survives_a_yahoo_failure():
    quotes = [{"symbol": "TEVA.TA", "longname": "Teva Pharmaceutical"}, {"symbol": "TEVA", "shortname": "Teva NYSE"}]
    p = RoutedProvider(Finnhub().provider(), YahooProvider(FakeYahoo(quotes=quotes)))
    assert [r["symbol"] for r in asyncio.run(p.search("teva"))] == ["TEVA", "TEVA.TA"]
    broken = RoutedProvider(Finnhub().provider(), YahooProvider(FakeYahoo(fail=True)))
    assert [r["symbol"] for r in asyncio.run(broken.search("teva pharma"))] == ["TEVA"]  # not the cached "teva"


def test_company_prefers_yahoo_and_logs_the_fallback_when_it_fails(caplog):
    good = RoutedProvider(MockProvider(), YahooProvider(FakeYahoo(info={"longBusinessSummary": "Real text."})))
    assert asyncio.run(good.company("AAPL"))["description"] == "Real text."
    broken = RoutedProvider(MockProvider(), YahooProvider(FakeYahoo(fail=True)))
    with caplog.at_level("WARNING", logger="app.market"):
        company = asyncio.run(broken.company("MSFT"))  # not AAPL, whose summary the first call cached
    assert company["sector"]  # served by the primary provider
    rec = next(r for r in caplog.records if r.name == "app.market")
    assert rec.method == "company" and rec.error == "YahooError" and rec.cause == "ConnectionError"


B = 1_000_000_000
USD = {"currency": "USD", "financialCurrency": "USD"}
ANNUAL: Annual = {y: {"revenue": r * B, "operating_income": r * B / 4, "equity": 50 * B} for y, r in
                  [(2024, 40), (2023, 36), (2022, 33), (2021, 30)]}
ANNUAL[2024].update(eps=6.5, shares=B)


def test_yahoo_fundamentals_win_where_they_have_a_value_and_the_primary_fills_the_rest():
    p = RoutedProvider(MockProvider(), YahooProvider(FakeYahoo(info=USD, annual=ANNUAL)))
    f, primary = asyncio.run(p.fundamentals("AAPL")), asyncio.run(MockProvider().fundamentals("AAPL"))
    assert f["eps"] == 6.5 and f["bvps"] == 50.0
    assert f["eps_growth_5y"] == primary["eps_growth_5y"]  # four years of statements give no 5-year growth
    assert f["statements"]["current"]["revenue"] == 40_000.0


@pytest.mark.parametrize("yahoo", [FakeYahoo(fail=True), FakeYahoo()], ids=["Yahoo unreachable", "no statements"])
def test_without_yahoo_statements_fundamentals_and_history_are_the_primarys(yahoo):
    p = RoutedProvider(MockProvider(), YahooProvider(yahoo))
    f, primary = asyncio.run(p.fundamentals("AAPL")), asyncio.run(MockProvider().fundamentals("AAPL"))
    assert {k: f.get(k) for k in ["eps", "bvps", "statements"]} == {k: primary.get(k) for k in ["eps", "bvps", "statements"]}
    assert asyncio.run(p.history("AAPL")) == asyncio.run(MockProvider().history("AAPL"))


def test_history_comes_from_yahoo_when_it_has_years():
    rows = asyncio.run(RoutedProvider(MockProvider(), YahooProvider(FakeYahoo(annual=ANNUAL))).history("AAPL"))
    assert [r["year"] for r in rows] == [2024, 2023, 2022, 2021] and rows[0]["revenue"] == 40_000.0


def test_tel_aviv_fundamentals_come_from_yahoo_alone():
    yahoo = FakeYahoo(info={"currency": "ILA", "financialCurrency": "ILS", "trailingEps": 3.0})
    f = asyncio.run(RoutedProvider(MockProvider(), YahooProvider(yahoo)).fundamentals("LUMI.TA"))
    assert f["eps"] == 3.0 and f["statements"] is None  # nothing from the primary's sample data


def test_tel_aviv_fundamentals_are_empty_rather_than_an_error_when_yahoo_fails():
    p = RoutedProvider(MockProvider(), YahooProvider(FakeYahoo(fail=True)))
    f = asyncio.run(p.fundamentals("LUMI.TA"))
    assert f["statements"] is None and f["eps"] is None and set(f) == {*FUNDAMENTAL_KEYS, "statements"}


def test_a_company_page_reads_yahoos_summary_once_but_quotes_never_use_that_copy():
    yahoo = FakeYahoo(info={"currency": "USD", "regularMarketPrice": 10.0})
    p = RoutedProvider(MockProvider(), YahooProvider(yahoo))

    async def page() -> None:
        await p.company("AAPL")
        await p.price_target("AAPL")
        await p.dividends("AAPL")
        await p.quote("LUMI.TA")
        await p.quote("LUMI.TA")

    asyncio.run(page())
    assert yahoo.calls.count("info") == 2  # one for the page, one for both quotes


class CountingPrimary(MockProvider):
    """Sample data that records which quotes and news were really fetched."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, str, int | None]] = []

    async def quote(self, symbol: str) -> Quote:
        self.calls.append(("quote", symbol, None))
        return await super().quote(symbol)

    async def news(self, symbol: str, days: int = 14) -> list[NewsItem]:
        self.calls.append(("news", symbol, days))
        return await super().news(symbol, days)


def test_pages_refreshing_together_share_one_quote_and_one_news_request():
    primary = CountingPrimary()
    p = RoutedProvider(primary)

    async def refresh() -> None:
        first = await p.quote("AAPL")
        first["price"] = -1  # a caller's change must not reach the next one
        assert (await p.quote("AAPL"))["price"] > 0
        await p.quote("MSFT")
        await p.news("AAPL", 7)
        await p.news("AAPL", 7)
        await p.news("AAPL", 30)

    asyncio.run(refresh())
    assert primary.calls == [("quote", "AAPL", None), ("quote", "MSFT", None), ("news", "AAPL", 7), ("news", "AAPL", 30)]


def test_provider_name_lists_the_sources_in_use():
    assert RoutedProvider(MockProvider()).name == "mock"
    assert RoutedProvider(MockProvider(), YahooProvider(FakeYahoo())).name == "mock+yahoo"
