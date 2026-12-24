"""Exchange rates: the bank's file, conversion, and every place money in two currencies meets."""

import asyncio
from datetime import date

import httpx
import pytest

from app import cache
from app.db import SessionLocal
from app.errors import ExchangeRateError
from app.market import get_provider
from app.market.fx import EcbRates, convert, currency_of, parse_ecb, parse_ecb_days
from app.market.mock import MockProvider
from app.worker import _alerts_for_user
from tests.conftest import auth
from tests.server_text import translate
from tests.test_portfolio import LOOSE_RULES

ILS = 0.27  # the sample rate


def _ecb(day: str = "2026-12-23", usd: str = "1.2000", ils: str = "4.0000") -> str:
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">'
        "<gesmes:subject>Reference rates</gesmes:subject>"
        f"<Cube><Cube time='{day}'><Cube currency='USD' rate='{usd}'/><Cube currency='GBP' rate='0.8000'/>"
        f"<Cube currency='ILS' rate='{ils}'/></Cube></Cube></gesmes:Envelope>"
    )


def test_parse_ecb_turns_units_per_euro_into_dollars_per_unit():
    out = parse_ecb(_ecb())
    assert (out["as_of"], out["source"]) == ("2026-12-23", "ecb")
    assert out["rates"] == pytest.approx({"USD": 1.0, "ILS": 0.3, "EUR": 1.2, "GBP": 1.5})


def test_parse_ecb_days_orders_a_history_file_oldest_first():
    older = "<Cube time='2026-12-22'><Cube currency='USD' rate='1.0'/><Cube currency='GBP' rate='0.8'/><Cube currency='ILS' rate='4.0'/></Cube>"
    days = parse_ecb_days(_ecb().replace("</Cube></Cube>", f"</Cube>{older}</Cube>"))
    assert [d["as_of"] for d in days] == ["2026-12-22", "2026-12-23"]
    assert [d["rates"]["ILS"] for d in days] == pytest.approx([0.25, 0.3])


@pytest.mark.parametrize("xml", [
    "<html>", "", _ecb(ils="0"), _ecb(ils="nan"), _ecb(ils="N/A"), _ecb(day="soon"), _ecb().replace("ILS", "XXX"),
])
def test_parse_ecb_rejects_what_it_cannot_trust(xml):
    with pytest.raises(ExchangeRateError):
        parse_ecb(xml)


@pytest.mark.parametrize(("symbol", "currency"), [("AAPL", "USD"), ("TEVA.TA", "ILS"), ("teva.ta", "ILS"), ("BRK.B", "USD")])
def test_currency_of(symbol, currency):
    assert currency_of(symbol) == currency


@pytest.mark.parametrize(("source", "target", "expected"), [("ILS", "USD", 25), ("USD", "ILS", 400), ("ILS", "EUR", 20), ("GBP", "GBP", 100)])
def test_convert(source, target, expected):
    assert convert(100, source, target, {"ILS": 0.25, "EUR": 1.25}) == pytest.approx(expected)


async def _no_sleep(_s: float) -> None:
    return None


@pytest.mark.parametrize(("today", "usable"), [(date(2026, 12, 30), True), (date(2026, 12, 31), False)])
def test_ecb_rates_reuses_the_last_rates_for_a_week_only(today, usable):
    replies = iter([httpx.Response(200, text=_ecb()), httpx.Response(404)])
    source = EcbRates(httpx.MockTransport(lambda _: next(replies)), _no_sleep, lambda: today)

    async def twice():
        first = await source.latest()
        return first, await source.latest()

    if usable:
        first, second = asyncio.run(twice())
        assert second == first
    else:
        with pytest.raises(ExchangeRateError, match="not available"):
            asyncio.run(twice())


def test_ecb_history_reads_the_90_day_file_and_says_when_it_cannot():
    asked: list[str] = []

    def reply(request: httpx.Request) -> httpx.Response:
        asked.append(request.url.path)
        return httpx.Response(200, text=_ecb()) if len(asked) == 1 else httpx.Response(404)

    source = EcbRates(httpx.MockTransport(reply), _no_sleep)

    async def run():
        out = await source.history()
        with pytest.raises(ExchangeRateError, match="not available"):
            await source.history()
        return out

    assert [d["as_of"] for d in asyncio.run(run())["days"]] == ["2026-12-23"]
    assert asked[0].endswith("eurofxref-hist-90d.xml")


def test_ecb_rates_fails_when_it_never_had_any():
    source = EcbRates(httpx.MockTransport(lambda _: httpx.Response(500)), _no_sleep)
    with pytest.raises(ExchangeRateError):
        asyncio.run(source.latest())


# ---------- the API on sample rates ----------


def _account(client, who, **fields) -> int:
    client.put("/safety/profile", json=LOOSE_RULES, headers=who)
    r = client.post("/accounts", json={"name": "A", **fields}, headers=who)
    assert r.status_code == 201, r.text
    acc: int = r.json()["id"]
    return acc


def test_accounts_take_only_supported_currencies(client):
    who = auth("fx-currency")
    assert client.post("/accounts", json={"name": "A", "currency": "ils"}, headers=who).json()["currency"] == "ILS"
    assert client.post("/accounts", json={"name": "A", "currency": "JPY"}, headers=who).status_code == 422


def test_fx_endpoint_labels_sample_rates(client):
    out = client.get("/fx", headers=auth("fx-rates")).json()
    assert out["source"] == "mock" and out["rates"]["ILS"] == ILS


def test_fx_history_endpoint_ends_at_the_current_sample_rates(client):
    out = client.get("/fx/history", headers=auth("fx-rates")).json()
    assert out["source"] == "mock" and len(out["days"]) > 60
    assert out["days"][-1]["rates"] == client.get("/fx", headers=auth("fx-rates")).json()["rates"]


def test_portfolio_and_history_add_shekels_up_in_dollars(client):
    who = auth("fx-real")
    acc = _account(client, who, cash=1_000, currency="ILS")
    assert client.post("/holdings", json={"account_id": acc, "symbol": "TEVA.TA", "quantity": 10, "avg_cost": 50}, headers=who).status_code == 201
    price = client.get("/stocks/TEVA.TA/quote", headers=who).json()["price"]
    p = client.get("/portfolio", headers=who).json()
    assert p["holdings"][0]["price"] == pytest.approx(price) and p["holdings"][0]["currency"] == "ILS"
    assert p["totals"]["net_worth"] == pytest.approx((1_000 + 10 * price) * ILS, abs=0.02)
    last = client.get("/portfolio/history?days=30", headers=who).json()[-1]
    close = client.get("/stocks/TEVA.TA/candles?resolution=D", headers=who).json()[-1]["c"]
    assert last["value"] == pytest.approx(10 * close * ILS, abs=0.02)


@pytest.mark.parametrize(("currency", "symbol", "rate"), [("USD", "TEVA.TA", ILS), ("ILS", "TEVA.TA", 1), ("ILS", "AAPL", 1 / ILS)])
def test_paper_cash_moves_in_the_accounts_currency(client, currency, symbol, rate):
    who = auth(f"fx-paper-{currency}-{symbol}")
    acc = _account(client, who, cash=100_000, currency=currency, broker="paper")

    def cash() -> float:
        out: float = client.get("/accounts", headers=who).json()[0]["cash"]
        return out

    price = client.get(f"/stocks/{symbol}/quote", headers=who).json()["price"]
    bought = client.post("/holdings", json={"account_id": acc, "symbol": symbol, "quantity": 2, "avg_cost": 0}, headers=who)
    assert bought.status_code == 201, bought.text
    assert cash() == pytest.approx(100_000 - 2 * price * rate, abs=0.01)
    assert client.delete(f"/holdings/{bought.json()['id']}", headers=who).status_code == 204
    assert cash() == pytest.approx(100_000, abs=0.01)
    plan = client.post("/plans", json={"account_id": acc, "symbol": symbol, "quantity": 2, "note": "Practice buy in another currency."}, headers=who).json()
    assert client.post(f"/plans/{plan['id']}/execute", headers=who).status_code == 200
    assert cash() == pytest.approx(100_000 - 2 * price * rate, abs=0.01)


def test_safety_check_sizes_a_shekel_buy_in_dollars(client):
    who = auth("fx-check")
    _account(client, who, cash=10_000)
    out = client.post("/safety/check", json={"symbol": "TEVA.TA", "quantity": 10}, headers=who).json()
    assert out["amount"] == pytest.approx(10 * out["price"] * ILS, abs=0.01)


def test_stock_safety_holds_dollar_limits_against_dollars(client):
    who = auth("fx-facts")
    facts = client.get("/stocks/TEVA.TA/safety", headers=who).json()["facts"]
    profile = client.get("/stocks/TEVA.TA/company", headers=who).json()
    quote = client.get("/stocks/TEVA.TA/quote", headers=who).json()
    assert facts["market_cap_m"] == pytest.approx(profile["market_cap"] * ILS)
    assert facts["price"] == pytest.approx(quote["price"] * ILS)


@pytest.fixture
def no_rates(monkeypatch):
    async def fail(_self):
        raise ExchangeRateError("The exchange rates are not available right now. Try again in a few minutes.")

    monkeypatch.setattr(MockProvider, "fx_rates", fail)
    cache.clear()
    yield
    cache.clear()


def test_without_rates_only_mixed_books_fail_and_they_say_why(client, no_rates):
    dollars, mixed = auth("fx-down-usd"), auth("fx-down-ils")
    _account(client, dollars, cash=100)
    _account(client, mixed, cash=100, currency="ILS")
    assert client.get("/portfolio", headers=dollars).json()["totals"]["net_worth"] == 100
    r = client.get("/portfolio", headers=mixed)
    assert r.status_code == 502
    assert translate(r.json()["detail"]) != r.json()["detail"]


def test_watch_alerts_still_go_out_without_rates(client, no_rates):
    who = auth("fx-down-watch")
    _account(client, who, cash=100, currency="ILS")
    client.post("/watchlist", json={"symbol": "AAPL", "alert_above": 0.01}, headers=who)
    with SessionLocal() as db:
        assert asyncio.run(_alerts_for_user(db, "fx-down-watch", get_provider(), profiled=True)) == 1
        db.rollback()
