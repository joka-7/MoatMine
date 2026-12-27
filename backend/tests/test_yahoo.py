"""Yahoo provider over a fake yfinance client (no network): mapping, units and agorot → shekels."""

import asyncio
import time
from datetime import UTC, date, datetime
from typing import Any

import pandas as pd
import pytest

from app import cache
from app.errors import MarketDataError
from app.jsontypes import JSONDict
from app.market.base import Candle, Quote
from app.market.statements import Annual
from app.market.yahoo import (
    BALANCE_ROWS,
    CASHFLOW_ROWS,
    INCOME_ROWS,
    PriceHistory,
    YahooError,
    YahooProvider,
    YFinanceClient,
    annual_from_frames,
    bars_from_frame,
    events_from_series,
    is_tase,
)


@pytest.fixture(autouse=True)
def fresh_cache():
    cache.clear()


def _ts(day: str) -> int:
    return int(datetime.fromisoformat(day).replace(tzinfo=UTC).timestamp())


class FakeClient:
    """Canned yfinance answers; `fail` makes every call raise it."""

    def __init__(self, info: JSONDict | None = None, history: PriceHistory | None = None,
                 dividends: list[tuple[date, float]] | None = None, splits: list[tuple[date, float]] | None = None,
                 targets: JSONDict | None = None, quotes: list[JSONDict] | None = None, annual: Annual | None = None,
                 fail: Exception | None = None):
        self._info, self._history, self._targets = info or {}, history or PriceHistory("USD", []), targets or {}
        self._dividends, self._splits, self._quotes, self._fail = dividends or [], splits or [], quotes or [], fail
        self._annual = annual or {}

    def _check(self) -> None:
        if self._fail:
            raise self._fail

    def info(self, symbol: str) -> JSONDict:
        self._check()
        return self._info

    def daily(self, symbol: str, start: date, end: date) -> PriceHistory:
        self._check()
        return self._history

    def dividends(self, symbol: str) -> list[tuple[date, float]]:
        self._check()
        return self._dividends

    def splits(self, symbol: str) -> list[tuple[date, float]]:
        self._check()
        return self._splits

    def price_targets(self, symbol: str) -> JSONDict:
        self._check()
        return self._targets

    def search(self, query: str) -> list[JSONDict]:
        self._check()
        return self._quotes

    def annual(self, symbol: str) -> Annual:
        self._check()
        return self._annual


TASE_INFO: JSONDict = {  # Tel Aviv: prices in agorot, statements in shekels
    "currency": "ILA", "financialCurrency": "ILS", "regularMarketPrice": 5000, "regularMarketPreviousClose": 4000,
    "regularMarketTime": 1_700_000_000, "sharesOutstanding": 1_000_000_000, "longName": "Example Ltd",
    "industry": "Banks", "fullExchangeName": "Tel Aviv", "trailingEps": 4.5, "bookValue": 30.0,
    "dividendRate": 200, "returnOnEquity": 0.125, "debtToEquity": 150.0, "fiftyTwoWeekHigh": 6000,
    "ebitda": 2_000_000_000, "totalDebt": 900_000_000, "totalCash": 400_000_000,
}


def run(client: FakeClient, method: str, *args: object) -> Any:
    return asyncio.run(getattr(YahooProvider(client), method)(*args))


@pytest.mark.parametrize(("symbol", "expected"), [("TEVA.TA", True), ("teva.ta", True), ("TEVA", False), ("TA", False)])
def test_is_tase(symbol, expected):
    assert is_tase(symbol) is expected


def test_quote_converts_agorot_to_shekels():
    q = run(FakeClient(TASE_INFO), "quote", "LUMI.TA")
    assert q == {"symbol": "LUMI.TA", "price": 50.0, "change": 10.0, "change_pct": 25.0, "prev_close": 40.0, "ts": 1_700_000_000}


def test_quote_without_a_price_is_an_error_not_a_zero():
    with pytest.raises(MarketDataError):
        run(FakeClient({"currency": "USD"}), "quote", "NOPE")


def test_daily_candles_are_scaled_and_kept_inside_the_range():
    bars: list[Candle] = [{"t": _ts(d), "o": 100, "h": 200, "l": 50, "c": 150, "v": 7} for d in ("2024-01-01", "2024-01-02", "2024-01-03")]
    out = run(FakeClient(history=PriceHistory("ILA", bars)), "daily_candles", "LUMI.TA", _ts("2024-01-02"), _ts("2024-01-03"))
    assert out == [{"t": _ts(d), "o": 1.0, "h": 2.0, "l": 0.5, "c": 1.5, "v": 7} for d in ("2024-01-02", "2024-01-03")]


def test_profile_shows_shekels_and_computes_market_cap_in_millions():
    p = run(FakeClient(TASE_INFO), "profile", "LUMI.TA")
    assert p["currency"] == "ILS" and p["market_cap"] == 50_000 and p["name"] == "Example Ltd" and p["exchange"] == "Tel Aviv"


def test_metrics_use_percent_and_ratios_like_finnhub():
    m = run(FakeClient(TASE_INFO), "metrics", "LUMI.TA")
    assert m["roe"] == 12.5 and m["debt_to_equity"] == 1.5 and m["week52_high"] == 60.0
    assert m["dividend_yield"] == 4.0  # 200 agorot a year on a 5,000-agorot price
    assert m["eps"] == 4.5  # statements and price are both in shekels


def test_per_share_figures_are_dropped_when_statements_use_another_currency():
    info = {**TASE_INFO, "financialCurrency": "USD"}
    assert run(FakeClient(info), "metrics", "TEVA.TA")["eps"] is None
    f = run(FakeClient(info), "fundamentals", "TEVA.TA")
    assert f["eps"] is None and f["bvps"] is None and f["ebitda"] is None


def test_fundamentals_from_the_summary_when_there_are_no_statements():
    f = run(FakeClient(TASE_INFO), "fundamentals", "LUMI.TA")
    assert f["eps"] == 4.5 and f["bvps"] == 30.0 and f["dividend_per_share"] == 2.0
    assert f["shares_outstanding"] == 1_000.0 and f["ebitda"] == 2_000.0 and f["net_debt"] == 500.0
    assert f["statements"] is None


B = 1_000_000_000
ANNUAL: Annual = {
    2024: {"revenue": 40 * B, "gross_profit": 18 * B, "operating_income": 12 * B, "net_income": 10 * B, "eps": 10.0,
           "shares": B, "equity": 50 * B, "operating_cash_flow": 11 * B, "capex": 1 * B, "debt": 9 * B, "cash": 4 * B},
    2023: {"revenue": 36 * B, "net_income": 9 * B},
}


def test_fundamentals_prefer_the_statements_and_keep_them():
    f = run(FakeClient(TASE_INFO, annual=ANNUAL), "fundamentals", "LUMI.TA")
    assert f["eps"] == 10.0 and f["bvps"] == 50.0 and f["fcf_per_share"] == 10.0 and f["net_debt"] == 5_000.0
    assert f["ebitda"] == 2_000.0  # no depreciation in the statements: the summary's figure
    assert f["statements"]["current"]["revenue"] == 40_000.0 and f["statements"]["prior"]["revenue"] == 36_000.0


def test_history_comes_from_the_statements():
    rows = run(FakeClient(annual=ANNUAL), "history", "AAPL")
    assert [r["year"] for r in rows] == [2024, 2023] and rows[0]["operating_income"] == 12_000.0


def test_annual_from_frames_reads_yfinance_rows_and_keeps_outflows_positive():
    years = pd.to_datetime(["2024-12-31", "2023-12-31"])
    income = pd.DataFrame({years[0]: [400.0, 6.5, None], years[1]: [380.0, 6.0, 5.0]}, index=["TotalRevenue", "DilutedEPS", "BasicEPS"])
    balance = pd.DataFrame({years[0]: [60.0]}, index=["StockholdersEquity"])
    cash = pd.DataFrame({years[0]: [-10.0, -15.0]}, index=["CapitalExpenditure", "CashDividendsPaid"])
    a = annual_from_frames((income, INCOME_ROWS), (balance, BALANCE_ROWS), (cash, CASHFLOW_ROWS))
    assert a == {
        2024: {"revenue": 400.0, "eps": 6.5, "equity": 60.0, "capex": 10.0, "dividends_paid": 15.0},
        2023: {"revenue": 380.0, "eps": 6.0},  # the preferred row (diluted) wins where it has a value
    }


def test_annual_from_frames_of_empty_statements_is_empty():
    assert annual_from_frames((pd.DataFrame(), INCOME_ROWS)) == {}


def test_company_maps_description_ceo_and_listing_date():
    info = {"longBusinessSummary": "Makes things.", "fullTimeEmployees": 1200, "website": "https://x.example",
            "companyOfficers": [{"name": "A. Chair", "title": "Chairman"}, {"name": "B. Boss", "title": "CEO & Director"}],
            "firstTradeDateEpochUtc": _ts("1999-03-01"), "sector": "Technology"}
    c = run(FakeClient(info), "company", "X")
    assert c["description"] == "Makes things." and c["ceo"] == "B. Boss" and c["ipo"] == "1999-03-01"
    assert c["employees"] == 1200 and c["sector"] == "Technology"


def test_company_with_missing_fields_degrades_to_blanks():
    c = run(FakeClient({"fullTimeEmployees": "n/a", "companyOfficers": "?"}), "company", "X")
    assert c["description"] == "" and c["employees"] is None and c["ceo"] == "" and c["ipo"] == ""


def test_dividends_are_newest_first_and_in_shekels():
    divs = [(date(2024, 6, 1), 120.0), (date(2023, 6, 1), 100.0)]
    out = run(FakeClient(TASE_INFO, dividends=divs), "dividends", "LUMI.TA")
    assert out == [{"date": "2024-06-01", "amount": 1.2}, {"date": "2023-06-01", "amount": 1.0}]


@pytest.mark.parametrize(("factor", "ratio"), [(4.0, "4:1"), (1.5, "1.5:1"), (0.1, "1:10")])
def test_splits_read_like_finnhubs(factor, ratio):
    assert run(FakeClient(splits=[(date(2020, 8, 31), factor)]), "splits", "AAPL") == [{"date": "2020-08-31", "ratio": ratio}]


def test_price_target_is_scaled_and_none_without_a_mean():
    targets = {"current": 5000, "high": 7000, "low": 4000, "mean": 6000, "median": 6100}
    assert run(FakeClient(TASE_INFO, targets=targets), "price_target", "LUMI.TA") == {
        "high": 70.0, "low": 40.0, "mean": 60.0, "median": 61.0, "updated": ""}
    assert run(FakeClient(TASE_INFO, targets={"current": 5000}), "price_target", "LUMI.TA") is None


def test_search_keeps_only_tel_aviv_listings():
    quotes = [{"symbol": "TEVA", "shortname": "Teva NYSE"}, {"symbol": "TEVA.TA", "longname": "Teva Pharmaceutical"}, {"name": "no symbol"}]
    assert run(FakeClient(quotes=quotes), "search", "teva") == [{"symbol": "TEVA.TA", "name": "Teva Pharmaceutical"}]


def test_any_yfinance_failure_becomes_a_yahoo_error_with_its_cause():
    with pytest.raises(YahooError) as err:
        run(FakeClient(fail=ConnectionError("blocked")), "company", "X")
    assert isinstance(err.value.__cause__, ConnectionError)


def test_bars_from_frame_skips_rows_without_prices_and_sorts_oldest_first():
    frame = pd.DataFrame(
        {"Open": [2.0, 1.0, None], "High": [3.0, 2.0, 1.0], "Low": [1.5, 0.5, 1.0], "Close": [2.5, 1.5, 1.0], "Volume": [10, None, 5]},
        index=pd.to_datetime(["2024-01-03", "2024-01-02", "2024-01-04"]).tz_localize("Asia/Jerusalem"),
    )
    assert bars_from_frame(frame) == [
        {"t": _ts("2024-01-02"), "o": 1.0, "h": 2.0, "l": 0.5, "c": 1.5, "v": 0.0},
        {"t": _ts("2024-01-03"), "o": 2.0, "h": 3.0, "l": 1.5, "c": 2.5, "v": 10.0},
    ]


def test_events_from_series_are_newest_first():
    series = pd.Series([0.5, 0.6], index=pd.to_datetime(["2023-05-01", "2024-05-01"]))
    assert events_from_series(series) == [(date(2024, 5, 1), 0.6), (date(2023, 5, 1), 0.5)]


def test_first_summary_is_read_alone_and_the_rest_together():
    """yfinance opens its Yahoo session on the first call; calls racing to open it are refused."""
    running = most_before_ready = most = 0

    class Session(FakeClient):
        def info(self, symbol: str) -> JSONDict:
            nonlocal running, most, most_before_ready
            running += 1
            most = max(most, running)
            time.sleep(0.02)
            running -= 1
            most_before_ready = most_before_ready or most
            return {"regularMarketPrice": 10, "currency": "USD"}

    provider = YahooProvider(Session())

    async def page() -> list[Quote]:
        return list(await asyncio.gather(*(provider.quote(s) for s in ("^GSPC", "^IXIC", "^DJI", "^RUT"))))

    assert [q["price"] for q in asyncio.run(page())] == [10] * 4
    assert most_before_ready == 1 and most > 1


@pytest.mark.parametrize(("symbol", "price", "change"), [("TEVA.TA", 60.0, 10.0), ("TA35.TA", 6000.0, 1000.0)])
def test_quote_uses_the_last_daily_close_when_the_summary_has_no_price(symbol, price, change):
    bars: list[Candle] = [{"t": _ts(day), "o": c, "h": c, "l": c, "c": c, "v": 0} for day, c in (("2026-01-04", 5000), ("2026-01-05", 6000))]
    q = run(FakeClient(info={}, history=PriceHistory("ILA", bars)), "quote", symbol)
    assert (q["price"], q["change"], q["change_pct"], q["ts"]) == (price, change, 20.0, _ts("2026-01-05"))


class Refusing(FakeClient):
    """Yahoo withholds the first `refusals` summaries, as when it answers 401."""

    def __init__(self, refusals: int):
        super().__init__(TASE_INFO, dividends=[(date(2026, 1, 5), 150.0)])
        self.refusals, self.asked = refusals, 0

    def info(self, symbol: str) -> JSONDict:
        self.asked += 1
        return {} if self.asked <= self.refusals else super().info(symbol)


async def _no_wait(_: float) -> None:
    return None


def test_a_withheld_summary_is_asked_for_once_more():
    client = Refusing(1)
    dividends = asyncio.run(YahooProvider(client, sleep=_no_wait).dividends("TEVA.TA"))
    assert dividends == [{"date": "2026-01-05", "amount": 1.5}] and client.asked == 2


@pytest.mark.parametrize("method", ["company", "dividends", "fundamentals"])
def test_without_a_summary_these_fail_so_the_router_falls_back(method):
    """Dividends most of all: without the currency, agorot would pass for shekels."""
    with pytest.raises(YahooError):
        asyncio.run(getattr(YahooProvider(Refusing(99), sleep=_no_wait), method)("TEVA.TA"))


def test_profile_and_metrics_are_blank_without_a_summary():
    provider = YahooProvider(Refusing(99), sleep=_no_wait)
    assert asyncio.run(provider.profile("TEVA.TA"))["name"] == "TEVA.TA"
    assert set(asyncio.run(provider.metrics("TEVA.TA")).values()) == {None}


def test_a_withheld_summary_is_remembered_for_a_minute_not_an_hour(monkeypatch):
    client = Refusing(2)
    provider = YahooProvider(client, sleep=_no_wait)

    async def company() -> JSONDict:
        return await provider.company("TEVA.TA")

    for _ in range(2):  # the second page view doesn't ask Yahoo again
        with pytest.raises(YahooError):
            asyncio.run(company())
    assert client.asked == 2
    later = time.monotonic() + 61
    monkeypatch.setattr(cache.get, "__defaults__", (lambda: later,))
    assert asyncio.run(company())["description"] == TASE_INFO.get("longBusinessSummary", "") and client.asked == 3


def test_the_real_client_repeats_a_dropped_connection_and_blanks_a_withheld_summary(monkeypatch):
    yf = pytest.importorskip("yfinance")
    monkeypatch.setattr(yf, "Ticker", lambda symbol: type("T", (), {"info": {"trailingPegRatio": None}}))
    client = YFinanceClient()
    assert yf.config.network.retries == 1
    assert client.info("AAPL") == {}
