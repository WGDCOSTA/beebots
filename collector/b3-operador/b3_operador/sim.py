"""A pretend MetaTrader: one net position for each contract, as at B3, and stops kept by the broker.
It also fails on purpose: `down`, `lose`, `refuse`, `partial`, `drop_stop`, `no_change`, `no_stops`, `lose_close`, `lose_change`, `slip`."""

from collections.abc import Callable
from dataclasses import replace

from .terminal import MAGIC, Account, Answer, Deal, Position, Quote, Request, TerminalDown


class SimTerminal:
    def __init__(self, clock: Callable[[], int]):
        self.clock = clock
        self.id, self.demo, self.trading = "SIM-1", True, True
        self.quotes: dict[str, Quote] = {}
        self.sent: list[Request] = []
        self.closes: list[int] = []
        self.down = self.drop_stop = self.no_change = self.no_stops = False
        self.lose: str | None = None  # the next answer: "before" it is done, or "after"
        self.refuse: str | None = None
        self.partial: int | None = None
        self.lose_close = 0
        self.lose_change = False
        self.slip = 0.0
        self._lost: Request | None = None
        self._open: dict[str, Position] = {}
        self._targets: dict[int, float | None] = {}
        self._deals: list[Deal] = []
        self._next = 1000

    # The market.

    def price(self, symbol: str, bid: float, ask: float) -> None:
        self.quotes[symbol] = Quote(self.clock(), bid, ask)
        p = self._open.get(symbol)
        if not p or self.no_stops:
            return
        out = bid if p.side > 0 else ask
        target = self._targets.get(p.ticket)
        if p.stop is not None and (out - p.stop) * p.side <= 0:
            self._trade(symbol, -p.side, p.volume, out, 0, "[sl]")
        elif target is not None and (out - target) * p.side >= 0:
            self._trade(symbol, -p.side, p.volume, target, 0, "[tp]")

    def manual(self, symbol: str, side: int, volume: int) -> None:
        """Someone trades by hand in the same account."""
        q = self.quotes[symbol]
        self._trade(symbol, side, volume, q.ask if side > 0 else q.bid, 0, "")

    def fill_lost(self) -> None:
        self._fill(self._lost)

    def _trade(self, symbol: str, side: int, volume: int, price: float, magic: int, comment: str) -> None:
        def deal(ticket: int, way: str, n: int) -> None:
            self._deals.append(Deal(ticket, symbol, self.clock(), way, n, price, magic, comment))

        p = self._open.get(symbol)
        if p is None:
            self._next += 1
            self._open[symbol] = Position(self._next, symbol, side, volume, price, None, magic, comment)
            deal(self._next, "in", volume)
        elif p.side == side:
            total = p.volume + volume
            self._open[symbol] = replace(p, volume=total, price=(p.price * p.volume + price * volume) / total)
            deal(p.ticket, "in", volume)
        else:
            out = min(volume, p.volume)
            deal(p.ticket, "out", out)
            if volume < p.volume:
                self._open[symbol] = replace(p, volume=p.volume - volume)
            elif volume == p.volume:
                del self._open[symbol]
            else:
                self._open[symbol] = replace(p, side=side, volume=volume - p.volume, price=price, stop=None, magic=magic, comment=comment)
                deal(p.ticket, "in", volume - p.volume)

    def _fill(self, r: Request) -> None:
        q = self.quotes[r.symbol]
        self._trade(r.symbol, r.side, min(r.volume, self.partial or r.volume), (q.ask if r.side > 0 else q.bid) + self.slip * r.side, r.magic, r.comment)
        p = self._open[r.symbol]
        self._open[r.symbol] = replace(p, stop=None if self.drop_stop else r.stop)
        self._targets[p.ticket] = r.target

    # The terminal.

    def _alive(self) -> None:
        if self.down:
            raise TerminalDown("terminal desligado")

    def account(self) -> Account:
        self._alive()
        return Account(self.id, self.demo, self.trading)

    def quote(self, symbol: str) -> Quote | None:
        self._alive()
        return self.quotes.get(symbol)

    def positions(self) -> list[Position]:
        self._alive()
        return list(self._open.values())

    def deals(self, since: int) -> list[Deal]:
        self._alive()
        return [d for d in self._deals if d.at >= since]

    def send(self, request: Request) -> Answer:
        self._alive()
        self.sent.append(request)
        if self.refuse:
            text, self.refuse = self.refuse, None
            return Answer(False, text)
        lose, self.lose = self.lose, None
        if lose == "before":
            self._lost = request
            raise TerminalDown("sem resposta")
        self._fill(request)
        if lose:
            raise TerminalDown("sem resposta")
        return Answer(True)

    def set_stop(self, ticket: int, stop: float) -> Answer:
        self._alive()
        if self.lose_change:
            raise TerminalDown("sem resposta")
        p = next((p for p in self._open.values() if p.ticket == ticket), None)
        if self.no_change or p is None:
            return Answer(False, "Stop inválido")
        self._open[p.symbol] = replace(p, stop=stop)
        return Answer(True)

    def close(self, ticket: int, volume: int) -> Answer:
        self._alive()
        self.closes.append(ticket)
        p = next((p for p in self._open.values() if p.ticket == ticket), None)
        if p is None or volume > p.volume:
            return Answer(False, "Posição não existe")
        self.lose_close -= 1
        if self.lose_close >= 1:
            raise TerminalDown("sem resposta")
        q = self.quotes[p.symbol]
        self._trade(p.symbol, -p.side, volume, q.bid if p.side > 0 else q.ask, MAGIC, "saída")
        if self.lose_close == 0:
            raise TerminalDown("sem resposta")
        return Answer(True)
