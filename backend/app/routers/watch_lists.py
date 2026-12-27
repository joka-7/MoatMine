from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import current_user
from app.db import get_db
from app.models import WatchItem, WatchList, WatchListItem
from app.schemas import WatchListIn, WatchListOut
from app.watch_lists import symbols_by_list

router = APIRouter(prefix="/watch-lists", tags=["watchlist"])

Symbol = Annotated[str, Path(pattern=r"^[A-Za-z0-9.^=:\-]{1,16}$")]


def _own_list(db: Session, list_id: int, user: str) -> WatchList:
    found = db.get(WatchList, list_id)
    if not found or found.user_id != user:
        raise HTTPException(404, "not found")
    return found


def _commit_name(db: Session, name: str) -> None:
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, f"You already have a list called {name}") from None


def _out(db: Session, row: WatchList, user: str) -> WatchListOut:
    return WatchListOut(id=row.id, name=row.name, symbols=symbols_by_list(db, user).get(row.id, []))


@router.get("", response_model=list[WatchListOut])
def list_lists(user: str = Depends(current_user), db: Session = Depends(get_db)) -> list[WatchListOut]:
    listed = symbols_by_list(db, user)
    rows = db.scalars(select(WatchList).where(WatchList.user_id == user).order_by(WatchList.id)).all()
    return [WatchListOut(id=r.id, name=r.name, symbols=listed.get(r.id, [])) for r in rows]


@router.post("", response_model=WatchListOut, status_code=201)
def create_list(body: WatchListIn, user: str = Depends(current_user), db: Session = Depends(get_db)) -> WatchListOut:
    row = WatchList(user_id=user, name=body.name)
    db.add(row)
    _commit_name(db, body.name)
    return _out(db, row, user)


@router.put("/{list_id}", response_model=WatchListOut)
def rename_list(list_id: int, body: WatchListIn, user: str = Depends(current_user), db: Session = Depends(get_db)) -> WatchListOut:
    row = _own_list(db, list_id, user)
    row.name = body.name
    _commit_name(db, body.name)
    return _out(db, row, user)


@router.delete("/{list_id}", status_code=204)
def delete_list(list_id: int, user: str = Depends(current_user), db: Session = Depends(get_db)) -> None:
    """Delete the list only: its stocks stay on the watchlist."""
    row = _own_list(db, list_id, user)
    db.execute(delete(WatchListItem).where(WatchListItem.list_id == row.id))
    db.delete(row)
    db.commit()


@router.put("/{list_id}/symbols/{symbol}", status_code=204)
def add_symbol(list_id: int, symbol: Symbol, user: str = Depends(current_user), db: Session = Depends(get_db)) -> None:
    """Put a stock on the list, watching it first if it isn't watched yet. Repeating it changes nothing."""
    row = _own_list(db, list_id, user)
    sym = symbol.upper()
    item = db.scalar(select(WatchItem).where(WatchItem.user_id == user, WatchItem.symbol == sym))
    if item is None:
        item = WatchItem(user_id=user, symbol=sym)
        db.add(item)
    elif db.scalar(select(WatchListItem.id).where(WatchListItem.list_id == row.id, WatchListItem.item_id == item.id)):
        return
    try:
        db.flush()
        db.add(WatchListItem(user_id=user, list_id=row.id, item_id=item.id))
        db.commit()
    except IntegrityError:  # the same stock was added by another request in between
        db.rollback()
        raise HTTPException(409, f"{sym} already on watchlist") from None


@router.delete("/{list_id}/symbols/{symbol}", status_code=204)
def remove_symbol(list_id: int, symbol: Symbol, user: str = Depends(current_user), db: Session = Depends(get_db)) -> None:
    """Take a stock off the list; it stays on the watchlist."""
    row = _own_list(db, list_id, user)
    item_id = select(WatchItem.id).where(WatchItem.user_id == user, WatchItem.symbol == symbol.upper()).scalar_subquery()
    db.execute(delete(WatchListItem).where(WatchListItem.list_id == row.id, WatchListItem.item_id == item_id))
    db.commit()
