"""Reading the user's watch lists, shared by the lists API and the data export."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import WatchItem, WatchListItem


def symbols_by_list(db: Session, user: str) -> dict[int, list[str]]:
    """The symbols on each of the user's lists, alphabetically; an empty list has no entry."""
    rows = db.execute(
        select(WatchListItem.list_id, WatchItem.symbol)
        .join(WatchItem, WatchItem.id == WatchListItem.item_id)
        .where(WatchListItem.user_id == user)
        .order_by(WatchItem.symbol)
    ).all()
    out: dict[int, list[str]] = {}
    for list_id, symbol in rows:
        out.setdefault(list_id, []).append(symbol)
    return out
