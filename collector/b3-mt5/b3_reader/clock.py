"""MT5 gives times as the broker's wall clock written as if it were UTC. These helpers find the real instant."""

from datetime import datetime, timezone
from functools import lru_cache
from zoneinfo import ZoneInfo

DEFAULT_TZ = "America/Sao_Paulo"
_HOUR_S = 3600


@lru_cache(maxsize=200_000)
def _offset_s(server_hour: int, tz: str) -> int:
    wall = datetime.fromtimestamp(server_hour * _HOUR_S, timezone.utc).replace(tzinfo=ZoneInfo(tz))
    return round(wall.utcoffset().total_seconds())


def server_to_utc_ms(server_epoch_ms: int, tz: str = DEFAULT_TZ) -> int:
    server_epoch_ms = int(server_epoch_ms)
    return server_epoch_ms - _offset_s(server_epoch_ms // 1000 // _HOUR_S, tz) * 1000


def utc_ms_to_server_s(utc_ms: int, tz: str = DEFAULT_TZ) -> int:
    seconds = int(utc_ms) // 1000
    return seconds + round(datetime.fromtimestamp(seconds, ZoneInfo(tz)).utcoffset().total_seconds())


class SkewMeter:
    """PC clock minus exchange clock. Quotes always arrive a little late, so the smallest gap is the best estimate."""

    WINDOW_MS = 60_000

    def __init__(self) -> None:
        self._samples: list[tuple[int, int]] = []

    def add(self, pc_ms: int, tick_utc_ms: int) -> None:
        """Call only when a tick changed: an old tick says nothing about the clock."""
        self._samples.append((pc_ms, pc_ms - tick_utc_ms))

    def value(self, pc_ms: int) -> int | None:
        self._samples = [s for s in self._samples if pc_ms - s[0] <= self.WINDOW_MS]
        return min((d for _, d in self._samples), key=abs, default=None)
