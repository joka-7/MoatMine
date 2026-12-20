"""Annual financial statements in the shape MoatMine uses, and what is derived from them.

A source fills an `Annual` table (fiscal year → field → value in raw currency units) and these pure
functions turn it into `MarketProvider.history` rows and `MarketProvider.fundamentals` inputs.
Fields: revenue, cost_of_revenue, gross_profit, operating_income, net_income, operating_cash_flow,
capex and dividends_paid (both positive), depreciation, eps, shares, total_assets, current_assets,
current_liabilities, total_liabilities, equity, long_term_debt, debt, debt_current, cash,
retained_earnings. Any may be missing.
"""

from app.jsontypes import JSONDict
from app.market.base import STATEMENT_KEYS

M = 1_000_000  # sources report raw currency units; the app works in millions

Annual = dict[int, dict[str, float]]  # fiscal year (the year its period ends) → field → value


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
