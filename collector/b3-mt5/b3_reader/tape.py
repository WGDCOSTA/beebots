"""The tape: each order that hit the market, in the order it happened. And the ladder of offers waiting in the book."""

from collections import deque
from collections.abc import Iterable

MOST_ORDERS = 2000  # waiting to be sent; in a flood the oldest go first
LEVELS = 10


class Tape:
    """One order often takes the offers of several others: trades of the same instant, side and broker are one line."""

    def __init__(self) -> None:
        self._orders: deque[dict] = deque(maxlen=MOST_ORDERS)

    def add(self, ts: int, side: int, quantity: float, price: float, broker: int | None = None) -> None:
        """`side`: 1 bought by hitting, -1 sold by hitting, 0 unknown. `broker` is the one that hit, when the source tells."""
        o = self._orders[-1] if self._orders else None
        if o and side and (o["ts"], o["side"], o["broker"]) == (ts, side, broker):
            o["quantity"] += quantity
            o["to"] = price
            o["trades"] += 1
            return
        self._orders.append({"ts": ts, "side": side, "quantity": quantity, "from": price, "to": price, "trades": 1, "broker": broker})

    def take(self) -> list[dict]:
        out = list(self._orders)
        self._orders.clear()
        return out


def ladder(levels: Iterable[tuple[float, float, int | None]], best_is_highest: bool) -> list[list]:
    """Best price first. The book can move while it is read: a price seen twice counts once."""
    found = {price: [price, quantity, orders] for price, quantity, orders in levels if price > 0 and quantity > 0}
    return [found[p] for p in sorted(found, reverse=best_is_highest)[:LEVELS]]
