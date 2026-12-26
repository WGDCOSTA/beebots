"""Which WIN or WDO contract is the one being traded?"""

import re
from dataclasses import dataclass
from datetime import date, datetime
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
