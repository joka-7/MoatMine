"""Rolling daily bars up to weeks and months, for sources that only have end-of-day history."""

from datetime import UTC, datetime, timedelta

from app.market.base import Candle

EOD_RESOLUTIONS = ("D", "W", "M")


def regroup(bars: list[Candle], resolution: str) -> list[Candle]:
    """Daily bars (oldest first) rolled up to weeks (starting Monday) or months; "D" is returned as it is."""
    if resolution == "D":
        return bars

    def period(bar: Candle) -> tuple[int, int]:
        day = datetime.fromtimestamp(bar["t"], UTC).date()
        if resolution == "W":
            monday = day - timedelta(days=day.weekday())
            return (monday.year, monday.toordinal())
        return (day.year, day.month)

    out: list[Candle] = []
    last: tuple[int, int] | None = None
    for bar in bars:
        key = period(bar)
        if key == last:
            cur = out[-1]
            cur["h"], cur["l"], cur["c"], cur["v"] = max(cur["h"], bar["h"]), min(cur["l"], bar["l"]), bar["c"], cur["v"] + bar["v"]
        else:
            out.append(dict(bar))  # type: ignore[arg-type]
            last = key
    return out
