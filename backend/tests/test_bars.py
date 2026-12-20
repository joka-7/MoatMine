"""Daily bars rolled up to weeks and months."""

import copy
from datetime import UTC, datetime

import pytest

from app.market.bars import regroup
from app.market.base import Candle


def _ts(date: str) -> int:
    return int(datetime.fromisoformat(date).replace(tzinfo=UTC).timestamp())


def _bar(date: str, o: float, h: float, lo: float, c: float, v: float) -> Candle:
    return {"t": _ts(date), "o": o, "h": h, "l": lo, "c": c, "v": v}


DAYS = [  # oldest first
    _bar("2023-12-29", 7, 9, 6, 8, 60),  # Fri, December
    _bar("2024-01-02", 8, 11, 7, 10, 50),  # Tue, week 1
    _bar("2024-01-05", 10, 12, 9, 11, 40),  # Fri, week 1
    _bar("2024-01-09", 11, 13, 10, 12, 20),  # Tue, week 2
    _bar("2024-01-10", 12, 15, 11, 14, 30),  # Wed, week 2
]


@pytest.mark.parametrize(
    ("resolution", "expected"),
    [
        ("D", [(b["t"], b["o"], b["h"], b["l"], b["c"], b["v"]) for b in DAYS]),
        # a week opens with its first day, closes with its last, and adds up the volume
        ("W", [(_ts("2023-12-29"), 7, 9, 6, 8, 60), (_ts("2024-01-02"), 8, 12, 7, 11, 90), (_ts("2024-01-09"), 11, 15, 10, 14, 50)]),
        ("M", [(_ts("2023-12-29"), 7, 9, 6, 8, 60), (_ts("2024-01-02"), 8, 15, 7, 14, 140)]),
    ],
)
def test_regroup_rolls_daily_bars_up_without_changing_the_input(resolution, expected):
    days = copy.deepcopy(DAYS)
    out = regroup(days, resolution)
    assert [(b["t"], b["o"], b["h"], b["l"], b["c"], b["v"]) for b in out] == expected
    assert days == DAYS  # the daily bars are cached and reused, so they must not be modified


def test_regroup_of_no_bars_is_empty():
    assert regroup([], "W") == []
