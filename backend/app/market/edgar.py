"""SEC EDGAR company facts: ten years and more of annual statements for every company that files
with the SEC in US GAAP, free and with no key (https://www.sec.gov/search-filings/edgar-application-programming-interfaces).

The SEC asks every client to send a User-Agent naming the app and a contact email (SEC_USER_AGENT)
and to stay under 10 requests a second; one ticker table a day and one facts file per company
every 12 hours keeps far below that. Companies that file in IFRS (most foreign filers) or in
another currency have no USD US-GAAP facts, so they come back empty and the router falls back.
"""

import asyncio
import logging
from datetime import date

import httpx

from app.cache import ttl_cache
from app.jsontypes import JSONDict
from app.market.base import STATEMENT_KEYS
from app.market.retry import Sleep, get_with_retry

logger = logging.getLogger(__name__)

TICKERS_URL = "https://www.sec.gov/files/company_tickers.json"
FACTS_URL = "https://data.sec.gov/api/xbrl/companyfacts/CIK{cik:010d}.json"
M = 1_000_000  # EDGAR reports raw dollars; the app works in millions

ANNUAL_FORMS = frozenset({"10-K", "10-K/A", "20-F", "20-F/A", "40-F", "40-F/A"})

# what we keep per fiscal year → US-GAAP tags that report it, most preferred first. Companies
# switch tags over the years (Revenues → RevenueFromContractWithCustomer… in 2018), so each year
# takes the first tag that has a value for it.
DURATION_TAGS: dict[str, tuple[str, ...]] = {
    "revenue": ("Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax",
                "RevenueFromContractWithCustomerIncludingAssessedTax", "SalesRevenueNet"),
    "cost_of_revenue": ("CostOfRevenue", "CostOfGoodsAndServicesSold"),
    "gross_profit": ("GrossProfit",),
    "operating_income": ("OperatingIncomeLoss",),
    "net_income": ("NetIncomeLoss", "ProfitLoss"),
    "operating_cash_flow": ("NetCashProvidedByUsedInOperatingActivities",
                            "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations"),
    "capex": ("PaymentsToAcquirePropertyPlantAndEquipment",),
    "dividends_paid": ("PaymentsOfDividendsCommonStock", "PaymentsOfDividends"),
    "depreciation": ("DepreciationDepletionAndAmortization", "DepreciationAndAmortization",
                     "DepreciationAmortizationAndAccretionNet"),
    "eps": ("EarningsPerShareDiluted", "EarningsPerShareBasic"),
    "shares": ("WeightedAverageNumberOfDilutedSharesOutstanding", "WeightedAverageNumberOfSharesOutstandingBasic"),
}
INSTANT_TAGS: dict[str, tuple[str, ...]] = {
    "total_assets": ("Assets",),
    "current_assets": ("AssetsCurrent",),
    "current_liabilities": ("LiabilitiesCurrent",),
    "total_liabilities": ("Liabilities",),
    "equity": ("StockholdersEquity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"),
    "long_term_debt": ("LongTermDebtNoncurrent", "LongTermDebt"),
    "debt": ("LongTermDebt", "DebtLongtermAndShorttermCombinedAmount"),
    "debt_current": ("LongTermDebtCurrent", "DebtCurrent"),
    "cash": ("CashAndCashEquivalentsAtCarryingValue", "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents"),
    "retained_earnings": ("RetainedEarningsAccumulatedDeficit",),
}
UNITS = {"eps": "USD/shares", "shares": "shares"}  # everything else is in USD

Annual = dict[int, dict[str, float]]  # fiscal year (the year its period ends) → field → value


def _is_full_year(fact: JSONDict) -> bool:
    start, end = fact.get("start"), fact.get("end")
    if not (isinstance(start, str) and isinstance(end, str)):
        return False
    try:
        days = (date.fromisoformat(end) - date.fromisoformat(start)).days
    except ValueError:
        return False
    return 350 <= days <= 380  # 52/53-week years included, quarters and half-years left out


def _yearly(facts: object, duration: bool) -> dict[int, float]:
    """One tag's values from annual reports, by fiscal year. A later filing (a restatement) wins."""
    best: dict[int, tuple[str, str, float]] = {}  # year → (period end, filed, value)
    for f in facts if isinstance(facts, list) else []:
        if not isinstance(f, dict) or f.get("form") not in ANNUAL_FORMS or f.get("fp") != "FY":
            continue
        end, filed, val = f.get("end"), str(f.get("filed", "")), f.get("val")
        if not isinstance(end, str) or len(end) < 4 or not end[:4].isdigit():
            continue
        if isinstance(val, bool) or not isinstance(val, int | float) or (duration and not _is_full_year(f)):
            continue
        year = int(end[:4])
        if year not in best or (end, filed) > best[year][:2]:
            best[year] = (end, filed, float(val))
    return {y: v for y, (_, _, v) in best.items()}


def annual_facts(companyfacts: object) -> Annual:
    """EDGAR's companyfacts JSON reduced to the annual values MoatMine uses, by fiscal year."""
    gaap = companyfacts.get("facts", {}).get("us-gaap", {}) if isinstance(companyfacts, dict) else {}
    out: Annual = {}
    for groups, duration in ((DURATION_TAGS, True), (INSTANT_TAGS, False)):
        for field, tags in groups.items():
            for tag in tags:
                concept = gaap.get(tag)
                units = concept.get("units", {}) if isinstance(concept, dict) else {}
                for year, value in _yearly(units.get(UNITS.get(field, "USD")), duration).items():
                    out.setdefault(year, {}).setdefault(field, value)  # the earlier tag in the list wins
    return out


def _mil(v: float | None) -> float | None:
    return round(v / M, 1) if v is not None else None


def _gross_profit(row: dict[str, float]) -> float | None:
    if "gross_profit" in row:
        return row["gross_profit"]
    if "revenue" in row and "cost_of_revenue" in row:
        return row["revenue"] - row["cost_of_revenue"]
    return None


def _debt(row: dict[str, float]) -> float | None:
    """Total debt: the combined tag, else long-term debt (non-current) plus its current part."""
    if "debt" in row:
        return row["debt"]
    parts = [row[k] for k in ("long_term_debt", "debt_current") if k in row]
    return sum(parts) if parts else None


def _total_liabilities(row: dict[str, float]) -> float | None:
    if "total_liabilities" in row:
        return row["total_liabilities"]
    if "total_assets" in row and "equity" in row:  # many filers don't tag the total
        return row["total_assets"] - row["equity"]
    return None


def history_rows(annual: Annual) -> list[JSONDict]:
    """Up to 10 fiscal years with revenue, newest first, money in millions (MarketProvider.history)."""
    years = sorted((y for y, row in annual.items() if "revenue" in row), reverse=True)[:10]
    return [
        {
            "year": y,
            "revenue": _mil(annual[y].get("revenue")),
            "gross_profit": _mil(_gross_profit(annual[y])),
            "operating_income": _mil(annual[y].get("operating_income")),
            "net_income": _mil(annual[y].get("net_income")),
            "equity": _mil(annual[y].get("equity")),
            "debt": _mil(_debt(annual[y])),
            "cash": _mil(annual[y].get("cash")),
        }
        for y in years
    ]


def _statement(row: dict[str, float]) -> JSONDict:
    values: dict[str, float | None] = {
        "revenue": row.get("revenue"),
        "gross_profit": _gross_profit(row),
        "net_income": row.get("net_income"),
        "ebit": row.get("operating_income"),
        "operating_cash_flow": row.get("operating_cash_flow"),
        "total_assets": row.get("total_assets"),
        "current_assets": row.get("current_assets"),
        "current_liabilities": row.get("current_liabilities"),
        "total_liabilities": _total_liabilities(row),
        "long_term_debt": row.get("long_term_debt"),
        "retained_earnings": row.get("retained_earnings"),
        "shares": row.get("shares"),
    }
    return {k: _mil(values[k]) for k in STATEMENT_KEYS}


def _cagr_pct(now: float | None, then: float | None, years: int) -> float | None:
    if now is None or then is None or now <= 0 or then <= 0:
        return None
    growth: float = (now / then) ** (1 / years)  # float ** float is typed Any
    return round((growth - 1) * 100, 2)


def fundamentals_from(annual: Annual) -> JSONDict:
    """Valuation inputs (MarketProvider.fundamentals) from the latest two fiscal years with a revenue or profit figure."""
    years = sorted((y for y, row in annual.items() if "revenue" in row or "net_income" in row), reverse=True)
    if not years:
        return {"statements": None}
    cur = annual[years[0]]
    prior = annual[years[1]] if len(years) > 1 and years[1] == years[0] - 1 else None
    five_ago = annual.get(years[0] - 5, {})
    shares = cur.get("shares")

    def per_share(v: float | None) -> float | None:
        return round(v / shares, 4) if v is not None and shares else None

    ocf, capex = cur.get("operating_cash_flow"), cur.get("capex")
    oi, dep = cur.get("operating_income"), cur.get("depreciation")
    debt, cash = _debt(cur), cur.get("cash")
    dividends = cur.get("dividends_paid")
    return {
        "eps": cur.get("eps"),
        "bvps": per_share(cur.get("equity")),
        "fcf_per_share": per_share(ocf - capex) if ocf is not None and capex is not None else None,
        "dividend_per_share": per_share(abs(dividends)) if dividends is not None else None,
        "eps_growth_5y": _cagr_pct(cur.get("eps"), five_ago.get("eps"), 5),
        "revenue_growth_5y": _cagr_pct(cur.get("revenue"), five_ago.get("revenue"), 5),
        "shares_outstanding": _mil(shares),
        "ebitda": _mil(oi + dep) if oi is not None and dep is not None else None,
        "net_debt": _mil(debt - cash) if debt is not None and cash is not None else None,
        "roic_5y": None,
        "statements": {"current": _statement(cur), "prior": _statement(prior) if prior else None},
    }


@ttl_cache(24 * 3600)  # the SEC refreshes the table daily
async def _ciks(provider: "EdgarProvider") -> dict[str, int]:
    return await provider.fetch_ciks()


@ttl_cache(12 * 3600)  # a company files a 10-K once a year; the facts file is several MB
async def _annual(provider: "EdgarProvider", cik: int) -> Annual:
    return annual_facts(await provider.fetch_facts(cik))


class EdgarProvider:
    name = "edgar"

    def __init__(self, user_agent: str, transport: httpx.AsyncBaseTransport | None = None,
                 sleep: Sleep = asyncio.sleep):
        self._sleep = sleep  # injected so tests don't wait out the backoff
        self._client = httpx.AsyncClient(timeout=30, headers={"User-Agent": user_agent}, transport=transport)

    async def fetch_ciks(self) -> dict[str, int]:
        """Ticker → SEC company number (CIK), from the SEC's daily table."""
        r = await get_with_retry(self._client, TICKERS_URL, {}, self._sleep)
        rows: object = r.json()  # {"0": {"cik_str": 320193, "ticker": "AAPL", "title": "Apple Inc."}, ...}
        out: dict[str, int] = {}
        for row in rows.values() if isinstance(rows, dict) else []:
            if isinstance(row, dict) and isinstance(row.get("ticker"), str) and isinstance(row.get("cik_str"), int):
                out.setdefault(row["ticker"].upper(), row["cik_str"])
        return out

    async def fetch_facts(self, cik: int) -> object:
        """The raw companyfacts JSON for one company."""
        r = await get_with_retry(self._client, FACTS_URL.format(cik=cik), {}, self._sleep)
        facts: object = r.json()
        return facts

    async def _annual_for(self, symbol: str) -> Annual:
        # the SEC writes share classes with a dash (BRK-B) where quotes often use a dot (BRK.B)
        cik = (await _ciks(self)).get(symbol.upper().replace(".", "-"))
        if cik is None:
            return {}  # not an SEC filer, e.g. a Tel Aviv listing
        return await _annual(self, cik)

    async def fundamentals(self, symbol: str) -> JSONDict:
        return fundamentals_from(await self._annual_for(symbol))

    async def history(self, symbol: str) -> list[JSONDict]:
        return history_rows(await self._annual_for(symbol))
