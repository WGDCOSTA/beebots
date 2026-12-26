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
