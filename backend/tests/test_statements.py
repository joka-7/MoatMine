"""Annual statements → history rows and valuation inputs, with hand-checkable numbers."""

from app.market.statements import Annual, fundamentals_from, history_rows

B = 1_000_000_000

COMPANY: Annual = {
    2024: {
        "revenue": 400 * B, "cost_of_revenue": 220 * B, "operating_income": 120 * B, "net_income": 100 * B,
        "operating_cash_flow": 115 * B, "capex": 10 * B, "dividends_paid": 15 * B, "depreciation": 10 * B,
        "eps": 6.5, "shares": 15 * B, "total_assets": 350 * B, "equity": 60 * B,
        "long_term_debt": 90 * B, "debt_current": 10 * B, "cash": 30 * B,
    },
    2023: {"revenue": 380 * B, "operating_income": 110 * B, "net_income": 90 * B, "total_assets": 340 * B, "equity": 62 * B},
    2019: {"revenue": 200 * B, "eps": 3.25},
}


def test_fundamentals_in_millions_and_per_share():
    f = fundamentals_from(COMPANY)
    assert f["eps"] == 6.5 and f["shares_outstanding"] == 15_000.0
    assert f["bvps"] == 4.0  # 60B equity / 15B shares
    assert f["fcf_per_share"] == 7.0  # (115B operating cash flow - 10B capex) / 15B shares
    assert f["dividend_per_share"] == 1.0
    assert f["ebitda"] == 130_000.0  # 120B operating income + 10B depreciation
    assert f["net_debt"] == 70_000.0  # 90B + 10B debt - 30B cash
    assert f["eps_growth_5y"] == 14.87 and f["revenue_growth_5y"] == 14.87  # both doubled in 5 years: 2^(1/5) - 1
    cur = f["statements"]["current"]
    assert cur["revenue"] == 400_000.0 and cur["gross_profit"] == 180_000.0  # revenue - cost of revenue
    assert cur["total_liabilities"] == 290_000.0  # assets - equity when the total isn't reported
    assert f["statements"]["prior"]["revenue"] == 380_000.0


def test_growth_needs_a_year_five_years_back():
    f = fundamentals_from({2024: {"revenue": 2.0, "eps": 2.0}, 2021: {"revenue": 1.0, "eps": 1.0}})
    assert f["eps_growth_5y"] is None and f["revenue_growth_5y"] is None


def test_a_gap_year_leaves_no_prior_statement():
    assert fundamentals_from({2024: {"revenue": 2.0}, 2022: {"revenue": 1.0}})["statements"]["prior"] is None


def test_fundamentals_without_statements():
    assert fundamentals_from({}) == {"statements": None}


def test_history_is_newest_first_with_revenue_years_only():
    rows = history_rows({**COMPANY, 2020: {"net_income": 1.0}})
    assert [r["year"] for r in rows] == [2024, 2023, 2019]
    assert rows[0] == {"year": 2024, "revenue": 400_000.0, "gross_profit": 180_000.0, "operating_income": 120_000.0,
                       "net_income": 100_000.0, "equity": 60_000.0, "debt": 100_000.0, "cash": 30_000.0}


def test_a_reported_total_debt_wins_over_the_parts():
    assert history_rows({2024: {"revenue": 1.0, "debt": 5 * B, "long_term_debt": 1 * B}})[0]["debt"] == 5_000.0
