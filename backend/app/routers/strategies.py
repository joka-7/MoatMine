import json
from collections.abc import Sequence

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import current_user
from app.db import get_db
from app.market import get_provider
from app.market.base import MarketProvider
from app.models import Strategy
from app.ratelimit import rate_limited
from app.schemas import BacktestIn, BacktestOut, StrategyIn, StrategyOut, StrategyRules
from app.strategies import backtest

router = APIRouter(prefix="/strategies", tags=["strategies"])


def _own(db: Session, strategy_id: int, user: str) -> Strategy:
    found = db.get(Strategy, strategy_id)
    if not found or found.user_id != user:
        raise HTTPException(404, "not found")
    return found


def _out(row: Strategy) -> StrategyOut:
    return StrategyOut(id=row.id, name=row.name, rules=StrategyRules(**json.loads(row.rules_json)))


@router.get("", response_model=list[StrategyOut])
def list_strategies(user: str = Depends(current_user), db: Session = Depends(get_db)) -> list[StrategyOut]:
    rows: Sequence[Strategy] = db.scalars(select(Strategy).where(Strategy.user_id == user).order_by(Strategy.id)).all()
    return [_out(r) for r in rows]


@router.post("", response_model=StrategyOut, status_code=201)
def create_strategy(body: StrategyIn, user: str = Depends(current_user), db: Session = Depends(get_db)) -> StrategyOut:
    row = Strategy(user_id=user, name=body.name, rules_json=body.rules.model_dump_json())
    db.add(row)
    db.commit()
    return _out(row)


@router.put("/{strategy_id}", response_model=StrategyOut)
def update_strategy(strategy_id: int, body: StrategyIn, user: str = Depends(current_user), db: Session = Depends(get_db)) -> StrategyOut:
    row = _own(db, strategy_id, user)
    row.name, row.rules_json = body.name, body.rules.model_dump_json()
    db.commit()
    return _out(row)


@router.delete("/{strategy_id}", status_code=204)
def delete_strategy(strategy_id: int, user: str = Depends(current_user), db: Session = Depends(get_db)) -> None:
    db.delete(_own(db, strategy_id, user))
    db.commit()


@router.post("/backtest", response_model=BacktestOut, dependencies=[Depends(rate_limited("market"))])
async def test_on_the_past(body: BacktestIn, provider: MarketProvider = Depends(get_provider)) -> BacktestOut:
    """What the rules would have done on past prices. Nothing is stored, and the user's amount isn't sent."""
    return await backtest(provider, body)
