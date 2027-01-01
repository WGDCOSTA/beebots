"""Which WIN or WDO contract is the one being traded?"""

import re
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from .clock import DEFAULT_TZ


@dataclass(frozen=True)
class Candidate:
    symbol: str
    expires_utc_ms: int | None
    prev_volume: float
    # False while the source is still downloading this contract's previous session.
    loaded: bool = True


def is_contract(root: str, symbol: str) -> bool:
    return re.fullmatch(rf"{re.escape(root)}[FGHJKMNQUVXZ]\d{{2}}", symbol) is not None


def pick_active(cands: list[Candidate], today: date) -> str | None:
    """Most volume in the previous session, among those that do not expire today; the nearest expiry breaks ties."""

    def expires_later(c: Candidate) -> bool:
        return c.expires_utc_ms is None or datetime.fromtimestamp(c.expires_utc_ms / 1000, ZoneInfo(DEFAULT_TZ)).date() > today

    alive = [c for c in cands if expires_later(c)]
    if not alive:
        return None
    return min(alive, key=lambda c: (-c.prev_volume, c.expires_utc_ms if c.expires_utc_ms is not None else float("inf"), c.symbol)).symbol


FUTURES = ("WIN", "WDO")
STOCKS = ("PETR4", "VALE3", "ITUB4", "BBDC4", "BBAS3")

# (R$ per point, smallest price step, smallest lot). The engine holds the same table and refuses anything else.
_STOCK_SPEC = (1.0, 0.01, 100.0)
SPECS = {"WIN": (0.2, 5.0, 1.0), "WDO": (10.0, 0.5, 1.0), **{s: _STOCK_SPEC for s in STOCKS}}


def spec_of(symbol: str) -> tuple[float, float, float] | None:
    return SPECS.get(symbol) or SPECS.get(symbol[:3])

_MONTHS = "FGHJKMNQUVXZ"


def _expiry(root: str, year: int, month: int) -> date:
    if root == "WIN":  # the Wednesday closest to the 15th
        return next(d for d in (date(year, month, n) for n in range(12, 19)) if d.weekday() == 2)
    first = date(year, month, 2 if month == 1 else 1)  # the month's first working day
    return first + timedelta(days=max(0, 7 - first.weekday()) if first.weekday() > 4 else 0)


def listed(root: str, today: date, count: int, back_days: int = 0) -> list[tuple[str, date]]:
    """The `count` nearest contracts that do not expire today, for sources that cannot list them, plus any that expired
    in the last `back_days`. Holidays may move the real expiry by a day or so; the volume rule is not affected."""
    out = []
    ahead = 0
    y, m = today.year, today.month - 1
    if m == 0:
        y, m = y - 1, 12
    while ahead < count:
        if root != "WIN" or m % 2 == 0:
            end = _expiry(root, y, m)
            if end > today:
                ahead += 1
            if end > today or (back_days and end >= today - timedelta(days=back_days)):
                out.append((f"{root}{_MONTHS[m - 1]}{y % 100:02d}", end))
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out
