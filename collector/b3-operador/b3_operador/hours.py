"""When each market trades. The same table as the engine's src/b3/calendar-data.ts: a test compares them.
A date without a rule is unknown, and in doubt nobody goes in."""

from dataclasses import dataclass
from datetime import datetime
from zoneinfo import ZoneInfo

TZ = ZoneInfo("America/Sao_Paulo")

HOURS = [("2026-11-03", "2027-03-12", {"WIN": ("09:00", "18:25"), "WDO": ("09:00", "18:30")})]
CLOSED = {
    "2026-12-24", "2026-12-25", "2026-12-31", "2027-01-01", "2027-02-08", "2027-02-09", "2027-03-26", "2027-04-21", "2027-05-27",
    "2027-09-07", "2027-10-12", "2027-11-02", "2027-11-15", "2027-12-24", "2027-12-31",
}
LATE_OPEN = {"2027-02-10": "13:00"}

_MINUTE = 60_000
# The same margins as the simulator's.
NO_ENTRY_MS = 30 * _MINUTE
FLAT_MS = 15 * _MINUTE


@dataclass(frozen=True)
class Session:
    status: str  # "aberto", "fechado" or "desconhecido"
    open: int = 0
    close: int = 0

    def now(self, at: int) -> bool:
        return self.status == "aberto" and self.open <= at < self.close


def day_of(at: int) -> str:
    return datetime.fromtimestamp(at / 1000, TZ).strftime("%Y-%m-%d")


def _ms(day: str, clock: str) -> int:
    return round(datetime.fromisoformat(f"{day}T{clock}:00").replace(tzinfo=TZ).timestamp() * 1000)


def session(asset: str, day: str) -> Session:
    if day in CLOSED or datetime.fromisoformat(day).weekday() > 4:
        return Session("fechado")
    for a, b, by_asset in HOURS:
        if a <= day <= b:
            start, end = by_asset[asset]
            return Session("aberto", _ms(day, LATE_OPEN.get(day, start)), _ms(day, end))
    return Session("desconhecido")
