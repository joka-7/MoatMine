import asyncio
import re
import time
from collections.abc import Sequence
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import current_user
from app.crises import bad_times
from app.db import get_db
from app.jsontypes import JSONDict
from app.market import get_provider
from app.market.base import RESOLUTION_SECONDS, Candle, FxHistory, FxRates, MarketProvider, NewsItem, Quote
from app.market.sources import source_label, track_sources
from app.models import StockNote
from app.ratelimit import rate_limited
from app.research import news_feed, news_summary, valuation
from app.research import ratios as research_ratios
from app.schemas import CandleOut, FxHistoryOut, FxOut, NoteIn, NoteOut, QuoteOut, RatiosOut
from app.valuation import Assumptions

# every market-data route spends the server's provider quota: signed-in users only, rate-limited
router = APIRouter(prefix="/stocks", tags=["stocks"], dependencies=[Depends(rate_limited("market"))])
feed_router = APIRouter(tags=["news"], dependencies=[Depends(rate_limited("market"))])

MAX_CANDLES = 10_000  # a year of hourly bars; bounds the work one request can ask for


# letters, digits and the punctuation tickers use: BRK.B, TEVA.TA, BTC-USD, ^GSPC, EURUSD=X, BINANCE:BTCUSDT
_TICKER = re.compile(r"[A-Z0-9.^=:\-]{1,24}")


def _sym(symbol: str) -> str:
    """The ticker in upper case.

    Raises:
        HTTPException: 422 when it can't be a ticker, so arbitrary text never reaches a provider's URL.
    """
    sym = symbol.strip().upper()
    if not _TICKER.fullmatch(sym):
        raise HTTPException(422, "not a valid symbol")
    return sym


@router.get("/search")
async def search(q: str = Query(min_length=1, max_length=80), provider: MarketProvider = Depends(get_provider)) -> list[JSONDict]:
    return await provider.search(q)


@router.get("/{symbol}/quote", response_model=QuoteOut)
async def quote(symbol: str, response: Response, provider: MarketProvider = Depends(get_provider)) -> Quote:
    response.headers["X-Data-Source"] = provider.name
    return await provider.quote(_sym(symbol))


@router.get("/{symbol}/candles", response_model=list[CandleOut])
async def candles(
    symbol: str,
    response: Response,
    resolution: str = Query("D"),
    start: int | None = None,
    end: int | None = None,
    provider: MarketProvider = Depends(get_provider),
) -> list[Candle]:
    if resolution not in RESOLUTION_SECONDS:
        raise HTTPException(422, f"resolution must be one of {list(RESOLUTION_SECONDS)}")
    if end is None:
        end = int(time.time())
    if start is None:  # default: a year, or as much as fits in MAX_CANDLES at fine resolutions
        start = end - min(365 * 86400, MAX_CANDLES * RESOLUTION_SECONDS[resolution])
    if end <= start or (end - start) / RESOLUTION_SECONDS[resolution] > MAX_CANDLES:
        raise HTTPException(422, f"range must be positive and at most {MAX_CANDLES} bars at this resolution")
    with track_sources() as used:
        bars = await provider.candles(_sym(symbol), resolution, start, end)
    response.headers["X-Data-Source"] = source_label(provider.name, used)
    return bars


@router.get("/{symbol}/profile")
async def profile(symbol: str, provider: MarketProvider = Depends(get_provider)) -> JSONDict:
    return await provider.profile(_sym(symbol))


@router.get("/{symbol}/ratios", response_model=RatiosOut)
async def ratios(symbol: str, lookback_days: int = Query(365, ge=30, le=3650), provider: MarketProvider = Depends(get_provider)) -> JSONDict:
    return await research_ratios(provider, _sym(symbol), lookback_days)


@router.get("/{symbol}/news")
async def news(symbol: str, days: int = Query(14, ge=1, le=90), provider: MarketProvider = Depends(get_provider)) -> list[NewsItem]:
    return await provider.news(_sym(symbol), days)


# --- user's own notes / news / thesis per stock ---


@router.get("/{symbol}/notes", response_model=list[NoteOut])
def list_notes(symbol: str, user: str = Depends(current_user), db: Session = Depends(get_db)) -> Sequence[StockNote]:
    q = select(StockNote).where(StockNote.user_id == user, StockNote.symbol == _sym(symbol))
    return db.scalars(q.order_by(StockNote.created_at.desc())).all()


@router.post("/{symbol}/notes", response_model=NoteOut, status_code=201)
def add_note(symbol: str, body: NoteIn, user: str = Depends(current_user), db: Session = Depends(get_db)) -> StockNote:
    n = StockNote(user_id=user, symbol=_sym(symbol), **body.model_dump())
    db.add(n)
    db.commit()
    return n


@router.delete("/{symbol}/notes/{note_id}", status_code=204)
def delete_note(symbol: str, note_id: int, user: str = Depends(current_user), db: Session = Depends(get_db)) -> None:
    n = db.get(StockNote, note_id)
    if not n or n.user_id != user:
        raise HTTPException(404, "note not found")
    db.delete(n)
    db.commit()


# --- company & research ---


@router.get("/{symbol}/company")
async def company(symbol: str, provider: MarketProvider = Depends(get_provider)) -> JSONDict:
    sym = _sym(symbol)
    prof, comp = await asyncio.gather(provider.profile(sym), provider.company(sym))
    return {**prof, **{k: v for k, v in comp.items() if v not in (None, "")}}


@router.get("/{symbol}/earnings")
async def earnings(symbol: str, provider: MarketProvider = Depends(get_provider)) -> list[JSONDict]:
    return await provider.earnings(_sym(symbol))


@router.get("/{symbol}/analysts")
async def analysts(symbol: str, provider: MarketProvider = Depends(get_provider)) -> JSONDict:
    sym = _sym(symbol)
    recs, target, q = await asyncio.gather(provider.recommendations(sym), provider.price_target(sym), provider.quote(sym))
    if target and target.get("mean") and q["price"]:
        target["upside_pct"] = round((target["mean"] / q["price"] - 1) * 100, 1)
    return {"recommendations": recs, "price_target": target, "price": q["price"]}


@router.get("/{symbol}/dividends")
async def dividends(symbol: str, provider: MarketProvider = Depends(get_provider)) -> JSONDict:
    sym = _sym(symbol)
    divs, splits = await asyncio.gather(provider.dividends(sym), provider.splits(sym))
    return {"dividends": divs, "splits": splits}


@router.get("/{symbol}/valuation")
async def stock_valuation(
    symbol: str,
    discount_rate: float = Query(9.0, gt=0, le=40),
    growth_rate: float | None = Query(None, ge=-20, le=60),
    terminal_growth: float = Query(2.5, ge=-2, le=6),
    years: int = Query(10, ge=1, le=30),
    margin_of_safety: float = Query(25.0, ge=0, le=90),
    bond_yield: float = Query(4.5, gt=0, le=20),
    pe_multiple: float = Query(18.0, gt=0, le=100),
    ev_ebitda_multiple: float = Query(12.0, gt=0, le=60),
    dividend_growth: float = Query(4.0, ge=-10, le=20),
    provider: MarketProvider = Depends(get_provider),
) -> JSONDict:
    """Fair value from several models, valuation indicators and quality scores. All assumptions are overridable."""
    a = Assumptions(discount_rate, growth_rate, terminal_growth, years, margin_of_safety, bond_yield,
                    pe_multiple, ev_ebitda_multiple, dividend_growth)
    return await valuation(provider, _sym(symbol), a)


@router.get("/{symbol}/crises")
async def crises(symbol: str, benchmark: str = Query("SPY", min_length=1, max_length=16), provider: MarketProvider = Depends(get_provider)) -> JSONDict:
    """How the stock behaved in past market crises vs a benchmark, plus its own worst drawdowns."""
    return await bad_times(provider, _sym(symbol), _sym(benchmark))


@router.get("/{symbol}/news/summary")
async def summarize_news(
    symbol: str, days: int = Query(7, ge=1, le=90), language: Literal["en", "he"] = "en", user: str = Depends(current_user),
    db: Session = Depends(get_db), provider: MarketProvider = Depends(get_provider),
) -> JSONDict:
    """AI digest of recent headlines with a sentiment label (fast model, cached 1h)."""
    return await news_summary(db, user, provider, _sym(symbol), days, language)


@feed_router.get("/fx", response_model=FxOut)
async def exchange_rates(provider: MarketProvider = Depends(get_provider)) -> FxRates:
    """US dollars per unit of each supported currency, for totals worked out on the device."""
    return await provider.fx_rates()


@feed_router.get("/fx/history", response_model=FxHistoryOut)
async def exchange_rate_history(provider: MarketProvider = Depends(get_provider)) -> FxHistory:
    """US dollars per unit of each supported currency, for each published day of the last 90."""
    return await provider.fx_history()


@feed_router.get("/news/feed")
async def feed(days: int = Query(7, ge=1, le=30), user: str = Depends(current_user), db: Session = Depends(get_db), provider: MarketProvider = Depends(get_provider)) -> list[JSONDict]:
    """News across everything you hold or watch."""
    return await news_feed(db, user, provider, days)
