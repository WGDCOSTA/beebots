"""The rehearsal with the bees: the engine writes live prices and requests in a folder, and a pretend broker fills them.
Nothing here counts for the demo stage: its bees have a floor of their own, which the stage does not accept."""

import json
import math
from collections.abc import Callable
from dataclasses import asdict
from pathlib import Path

from .book import Book
from .hours import day_of
from .operator import SAID, Operator, stage
from .rules import DAY_LOSS, MONTH_LOSS, QUOTE_MS
from .sim import SimTerminal
from .terminal import Answer, Deal, Position, Quote, Request, TerminalDown

FLOOR = "ensaio"
AHEAD_MS = 2_000
KEEP_MS = 60 * 86_400_000
ORDERS, EVENTS = 60, 40


def replace(path: Path, x: object) -> None:
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(x), "utf-8")
    tmp.replace(path)


class LiveBroker(SimTerminal):
    """The pretend broker at the real prices. What it holds is in a file, as a real one's is outside this computer."""

    def __init__(self, folder: Path, clock: Callable[[], int]):
        super().__init__(clock)
        self.prices, self.file, self.seen = folder / "cotacoes.json", folder / "corretora-simulada.json", 0
        self._unsaved = False
        if not self.file.exists():
            return
        try:
            x = json.loads(self.file.read_text("utf-8"))
            self._open = {p["symbol"]: Position(**p) for p in x["open"]}
            self._targets = {int(k): v for k, v in x["targets"].items()}
            self._deals = [Deal(**d) for d in x["deals"]]
            self._next = x["next"]
        except (ValueError, KeyError, TypeError, AttributeError) as err:
            # Starting from nothing would look like positions that vanished.
            raise RuntimeError(f"O arquivo {self.file.name} está estragado. Apague a pasta do ensaio para começar de novo.") from err

    def _save(self) -> None:
        self._deals = [d for d in self._deals if d.at >= self.clock() - KEEP_MS]
        held = {p.ticket for p in self._open.values()}
        self._unsaved = True
        try:
            replace(self.file, {"open": [asdict(p) for p in self._open.values()], "targets": {k: v for k, v in self._targets.items() if k in held}, "deals": [asdict(d) for d in self._deals], "next": self._next})
        except OSError as err:
            raise TerminalDown("a corretora simulada não conseguiu gravar") from err
        self._unsaved = False

    def _trade(self, *a) -> None:
        super()._trade(*a)
        self._save()

    def _fill(self, r: Request) -> None:
        super()._fill(r)
        self._save()

    def set_stop(self, ticket: int, stop: float) -> Answer:
        a = super().set_stop(ticket, stop)
        self._save()
        return a

    def read(self) -> None:
        """The last prices of the engine. A file that cannot be read, or that is not newer, is as if there were none."""
        if self._unsaved:
            self._save()
        try:
            x = json.loads(self.prices.read_text("utf-8"))
            at, quotes = x["em"], [(s, float(bid), float(ask)) for s, (bid, ask) in x["cotacoes"].items()]
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            return
        if type(at) is not int or not self.seen < at <= self.clock() + AHEAD_MS or self.clock() - at > QUOTE_MS:
            return
        self.seen = at
        for symbol, bid, ask in quotes:
            if math.isfinite(ask) and 0 < bid < ask:
                try:
                    self.price(symbol, bid, ask)
                finally:
                    self.quotes[symbol] = Quote(at, bid, ask)

    def _still(self, symbol: str) -> bool:
        q = self.quotes.get(symbol)
        return q is None or self.clock() - q.at > QUOTE_MS

    def send(self, request: Request) -> Answer:
        return Answer(False, "sem cotação agora") if self._still(request.symbol) else super().send(request)

    def close(self, ticket: int, volume: int) -> Answer:
        p = next((p for p in self._open.values() if p.ticket == ticket), None)
        return Answer(False, "sem cotação agora") if p and self._still(p.symbol) else super().close(ticket, volume)


class Rehearsal:
    def __init__(self, folder: Path, clock: Callable[[], int], say: Callable[[str], None] = print):
        self.folder, self.clock = folder, clock
        folder.mkdir(parents=True, exist_ok=True)
        self.book = Book(folder / "operador.sqlite")
        try:
            self.mt5 = LiveBroker(folder, clock)
        except RuntimeError:
            self.book.close()
            raise
        self.op = Operator(folder, self.mt5, self.book, self.mt5.id, clock, say, FLOOR)

    def close(self) -> None:
        self.book.close()

    def step(self) -> None:
        try:
            self.mt5.read()
        except TerminalDown as err:
            self.op.say(str(err))
        self.op.tick()
        try:
            replace(self.folder / "estado.json", self.state())
        except OSError:
            pass  # The panel is reading it: the next second writes it again.

    def state(self) -> dict:
        """All that the panel shows."""
        now = self.clock()
        day, month = self.book.result(now)
        # What is open counts at the price it could leave at.
        loose = self.op.loose()
        return {
            "at": now,
            "blocked": self.op.blocked,
            "stops": [{"kind": k, "text": SAID[k], "at": at} for k, at in self.book.stops().items()],
            "day": round(day + loose, 2),
            "month": round(month + loose, 2),
            "limits": {"day": DAY_LOSS, "month": MONTH_LOSS, "contracts": self.op.max_contracts},
            "sessions": len(self.book.sessions()),
            "today": day_of(now),
            "stage": stage(self.book),
            "open": self.book.open(),
            "orders": self.book.last(ORDERS),
            "refusals": self.book.refusals(),
            "events": self.book.events()[: -EVENTS - 1 : -1],
        }
