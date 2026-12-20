"""SEC EDGAR company facts against canned HTTP responses (no network), with hand-checkable numbers."""

import asyncio

import httpx
import pytest

from app import cache
from app.market.edgar import FACTS_URL, TICKERS_URL, EdgarProvider, annual_facts, fundamentals_from, history_rows

B = 1_000_000_000


@pytest.fixture(autouse=True)
def fresh_cache():
    cache.clear()


def year(y: int, val: float, filed: str | None = None, form: str = "10-K", start: str | None = None) -> dict[str, object]:
    """A full-year duration fact for fiscal year `y` (ending 30 September)."""
    return {"start": start or f"{y - 1}-10-01", "end": f"{y}-09-30", "val": val, "fy": y, "fp": "FY", "form": form,
            "filed": filed or f"{y}-11-01"}


def instant(y: int, val: float) -> dict[str, object]:
    return {"end": f"{y}-09-30", "val": val, "fy": y, "fp": "FY", "form": "10-K", "filed": f"{y}-11-01"}


def facts(us_gaap: dict[str, dict[str, list[dict[str, object]]]]) -> dict[str, object]:
    return {"cik": 1, "entityName": "Example", "facts": {"us-gaap": {tag: {"units": units} for tag, units in us_gaap.items()}}}


COMPANY = facts({
    "RevenueFromContractWithCustomerExcludingAssessedTax": {"USD": [year(2024, 400 * B), year(2023, 380 * B)]},
    "Revenues": {"USD": [year(2019, 200 * B)]},  # the older tag, before the company switched
    "CostOfRevenue": {"USD": [year(2024, 220 * B)]},
    "OperatingIncomeLoss": {"USD": [year(2024, 120 * B), year(2023, 110 * B)]},
    "NetIncomeLoss": {"USD": [year(2024, 100 * B), year(2023, 90 * B)]},
    "NetCashProvidedByUsedInOperatingActivities": {"USD": [year(2024, 115 * B)]},
    "PaymentsToAcquirePropertyPlantAndEquipment": {"USD": [year(2024, 10 * B)]},
    "PaymentsOfDividendsCommonStock": {"USD": [year(2024, 15 * B)]},
    "DepreciationDepletionAndAmortization": {"USD": [year(2024, 10 * B)]},
    "EarningsPerShareDiluted": {"USD/shares": [year(2024, 6.5), year(2019, 3.25)]},
    "WeightedAverageNumberOfDilutedSharesOutstanding": {"shares": [year(2024, 15 * B)]},
    "Assets": {"USD": [instant(2024, 350 * B), instant(2023, 340 * B)]},
    "StockholdersEquity": {"USD": [instant(2024, 60 * B), instant(2023, 62 * B)]},
    "LongTermDebtNoncurrent": {"USD": [instant(2024, 90 * B)]},
    "LongTermDebtCurrent": {"USD": [instant(2024, 10 * B)]},
    "CashAndCashEquivalentsAtCarryingValue": {"USD": [instant(2024, 30 * B)]},
})


def test_annual_facts_keep_full_years_from_annual_reports_only():
    a = annual_facts(facts({"NetIncomeLoss": {"USD": [
        year(2024, 100),
        {**year(2024, 25), "start": "2024-07-01"},  # the fourth quarter, also inside the 10-K
        {**year(2023, 80), "form": "10-Q"},
        {**year(2022, 70), "fp": "Q3"},
    ]}}))
    assert a == {2024: {"net_income": 100.0}}


def test_annual_facts_take_the_latest_filing_of_a_year():
    a = annual_facts(facts({"NetIncomeLoss": {"USD": [year(2023, 90, filed="2024-11-01"), year(2023, 80, filed="2023-11-01")]}}))
    assert a[2023]["net_income"] == 90.0  # restated in the next year's report


def test_annual_facts_prefer_the_first_tag_and_fill_years_from_the_others():
    a = annual_facts(facts({
        "Revenues": {"USD": [year(2017, 1), year(2018, 2)]},
        "RevenueFromContractWithCustomerExcludingAssessedTax": {"USD": [year(2018, 3), year(2019, 4)]},
    }))
    assert {y: r["revenue"] for y, r in a.items()} == {2017: 1.0, 2018: 2.0, 2019: 4.0}


@pytest.mark.parametrize("body", [{}, {"facts": {}}, "oops", None, facts({"NetIncomeLoss": {"EUR": [year(2024, 5)]}})])
def test_annual_facts_of_a_strange_or_non_usd_reply_are_empty(body):
    assert annual_facts(body) == {}


def test_fundamentals_in_millions_and_per_share():
    f = fundamentals_from(annual_facts(COMPANY))
    assert f["eps"] == 6.5 and f["shares_outstanding"] == 15_000.0
    assert f["bvps"] == 4.0  # 60B equity / 15B shares
    assert f["fcf_per_share"] == 7.0  # (115B operating cash flow - 10B capex) / 15B shares
    assert f["dividend_per_share"] == 1.0
    assert f["ebitda"] == 130_000.0  # 120B operating income + 10B depreciation
    assert f["net_debt"] == 70_000.0  # 90B + 10B debt - 30B cash
    assert f["eps_growth_5y"] == 14.87 and f["revenue_growth_5y"] == 14.87  # both doubled in 5 years: 2^(1/5) - 1
    cur = f["statements"]["current"]
    assert cur["revenue"] == 400_000.0 and cur["gross_profit"] == 180_000.0  # revenue - cost of revenue
    assert cur["total_liabilities"] == 290_000.0  # assets - equity, no Liabilities tag
    assert f["statements"]["prior"]["revenue"] == 380_000.0


def test_fundamentals_without_facts():
    assert fundamentals_from({}) == {"statements": None}


def test_history_is_newest_first_with_revenue_years_only():
    rows = history_rows(annual_facts(COMPANY))
    assert [r["year"] for r in rows] == [2024, 2023, 2019]
    assert rows[0] == {"year": 2024, "revenue": 400_000.0, "gross_profit": 180_000.0, "operating_income": 120_000.0,
                       "net_income": 100_000.0, "equity": 60_000.0, "debt": 100_000.0, "cash": 30_000.0}


TICKERS = {"0": {"cik_str": 320193, "ticker": "AAPL", "title": "Apple"}, "1": {"cik_str": 1067983, "ticker": "BRK-B", "title": "Berkshire"}}


def provider(status: int = 200) -> tuple[EdgarProvider, list[httpx.Request]]:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        if status != 200:
            return httpx.Response(status)
        if str(request.url) == TICKERS_URL:
            return httpx.Response(200, json=TICKERS)
        return httpx.Response(200, json=COMPANY)

    async def no_wait(_: float) -> None:
        return None

    return EdgarProvider("MoatMine test@example.com", transport=httpx.MockTransport(handler), sleep=no_wait), seen


def test_provider_looks_up_the_company_and_sends_the_required_user_agent():
    p, seen = provider()
    rows = asyncio.run(p.history("aapl"))
    assert rows[0]["revenue"] == 400_000.0
    assert [str(r.url) for r in seen] == [TICKERS_URL, FACTS_URL.format(cik=320193)]
    assert all(r.headers["User-Agent"] == "MoatMine test@example.com" for r in seen)


def test_share_classes_with_a_dot_match_the_secs_dash():
    p, seen = provider()
    asyncio.run(p.fundamentals("BRK.B"))
    assert str(seen[-1].url) == FACTS_URL.format(cik=1067983)


def test_a_symbol_the_sec_does_not_know_needs_no_facts_call():
    p, seen = provider()
    assert asyncio.run(p.fundamentals("TEVA.TA")) == {"statements": None}
    assert asyncio.run(p.history("TEVA.TA")) == []
    assert [str(r.url) for r in seen] == [TICKERS_URL]  # the table is cached between the two calls


def test_one_facts_download_serves_both_history_and_fundamentals():
    p, seen = provider()
    asyncio.run(p.history("AAPL"))
    asyncio.run(p.fundamentals("AAPL"))
    assert len(seen) == 2


def test_http_errors_raise_so_the_router_falls_back():
    p, _ = provider(status=403)
    with pytest.raises(httpx.HTTPStatusError):
        asyncio.run(p.history("AAPL"))
