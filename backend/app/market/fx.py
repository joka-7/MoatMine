"""Exchange rates: which currency a symbol trades in, and what each currency is worth in dollars.

Totals, weights and risk rules are in US dollars (`BASE_CURRENCY`). Real rates are the European
Central Bank's daily reference rates (free, no key), quoted per euro and turned into dollars here.
"""

import asyncio
import logging
import math
import xml.etree.ElementTree as ET
from collections.abc import Callable, Mapping
from datetime import UTC, date, datetime

import httpx

from app.errors import ExchangeRateError
from app.market.base import FxDay, FxHistory, FxRates
from app.market.retry import Sleep, get_with_retry
from app.market.yahoo import is_tase

logger = logging.getLogger(__name__)

BASE_CURRENCY = "USD"
CURRENCIES = ("USD", "ILS", "EUR", "GBP")

ECB_URL = "https://www.ecb.europa.eu"
ECB_DAILY = "/stats/eurofxref/eurofxref-daily.xml"
ECB_90_DAYS = "/stats/eurofxref/eurofxref-hist-90d.xml"
MAX_AGE_DAYS = 7  # the bank publishes on working days; its longest holiday gap is shorter than this


def currency_of(symbol: str) -> str:
    """The currency the app's prices for `symbol` are in: shekels for Tel Aviv listings, else dollars."""
    return "ILS" if is_tase(symbol) else BASE_CURRENCY


def usd_rate(currency: str, rates: Mapping[str, float]) -> float:
    """US dollars per one unit of `currency`.

    Raises:
        ExchangeRateError: there is no rate; an amount is never counted as if it were dollars.
    """
    if currency == BASE_CURRENCY:
        return 1.0
    if currency not in rates:
        raise ExchangeRateError(f"No exchange rate for {currency} right now, so amounts can't be added up.")
    return rates[currency]


def convert(amount: float, source: str, target: str, rates: Mapping[str, float]) -> float:
    """`amount` of the `source` currency in the `target` currency."""
    return amount if source == target else amount * usd_rate(source, rates) / usd_rate(target, rates)


def parse_ecb_days(xml: str) -> list[FxDay]:
    """The bank's file (units of each currency per euro, by day) as dollars per unit, oldest day first.

    Raises:
        ExchangeRateError: the file isn't in the expected form or a day lacks a currency the app needs.
    """
    try:
        dated = [c for c in ET.fromstring(xml).iter() if c.tag.endswith("Cube") and "time" in c.attrib]
        days = [_day(c.attrib["time"], {r.attrib["currency"]: float(r.attrib["rate"]) for r in c}) for c in dated]
    except (ET.ParseError, KeyError, ValueError) as e:
        raise ExchangeRateError("The exchange rates could not be read.") from e
    if not days:
        raise ExchangeRateError("The exchange rates could not be read.")
    return sorted(days, key=lambda d: d["as_of"])


def _day(as_of: str, per_euro: dict[str, float]) -> FxDay:
    needed = {c: {"EUR": 1.0, **per_euro}[c] for c in CURRENCIES}
    if not all(math.isfinite(r) and r > 0 for r in needed.values()):
        raise ValueError("a rate must be a positive number")
    return {"as_of": date.fromisoformat(as_of).isoformat(), "rates": {c: needed[BASE_CURRENCY] / r for c, r in needed.items()}}


def parse_ecb(xml: str) -> FxRates:
    """The newest day of the bank's file.

    Raises:
        ExchangeRateError: as for `parse_ecb_days`.
    """
    newest = parse_ecb_days(xml)[-1]
    return {"as_of": newest["as_of"], "source": "ecb", "rates": newest["rates"]}


def _today() -> date:
    return datetime.now(UTC).date()


class EcbRates:
    """The bank's latest rates. When it can't be reached, the last rates read are used for up to a week."""

    def __init__(self, transport: httpx.AsyncBaseTransport | None = None, sleep: Sleep = asyncio.sleep,
                 today: Callable[[], date] = _today):
        self._client = httpx.AsyncClient(base_url=ECB_URL, timeout=10, transport=transport)
        self._sleep = sleep
        self._today = today
        self._last: FxRates | None = None

    async def latest(self) -> FxRates:
        """The newest rates available.

        Raises:
            ExchangeRateError: they can't be read and there are none from the last week.
        """
        try:
            rates = parse_ecb((await get_with_retry(self._client, ECB_DAILY, {}, self._sleep)).text)
        except (httpx.HTTPError, ExchangeRateError) as e:
            last = self._last
            if last is None or (self._today() - date.fromisoformat(last["as_of"])).days > MAX_AGE_DAYS:
                raise ExchangeRateError("The exchange rates are not available right now. Try again in a few minutes.") from e
            logger.warning("exchange rates failed; using the last ones", extra={"error": type(e).__name__, "as_of": last["as_of"]})
            return last
        self._last = rates
        return rates

    async def history(self) -> FxHistory:
        """The rates of each working day in the last 90 days.

        Raises:
            ExchangeRateError: they can't be read.
        """
        try:
            xml = (await get_with_retry(self._client, ECB_90_DAYS, {}, self._sleep)).text
        except httpx.HTTPError as e:
            raise ExchangeRateError("The exchange rates are not available right now. Try again in a few minutes.") from e
        return {"source": "ecb", "days": parse_ecb_days(xml)}
