"""Who hit the market, ten seconds at a time: contracts that took the offers, contracts that took the bids."""

STEP_MS = 10_000
# A trade can reach the terminal a little after its own time.
LATE_MS = 2000


class Steps:
    """Trades in any order, added up."""

    def __init__(self) -> None:
        self.steps: dict[int, list] = {}

    def add(self, ts: int, price: float, quantity: float, number: int, side: int) -> None:
        """`side`: 1 bought by hitting, -1 sold by hitting, 0 unknown."""
        s = self.steps.setdefault(ts - ts % STEP_MS, [0.0, 0.0, 0.0, (-1, -1), 0.0])
        s[0 if side > 0 else 1 if side < 0 else 2] += quantity
        if (ts, number) >= s[3]:
            s[3], s[4] = (ts, number), price

    def between(self, start: int, end: int) -> list[dict]:
        return [{"ts": t, "buy": s[0], "sell": s[1], "other": s[2], "price": s[4]} for t, s in sorted(self.steps.items()) if start <= t < end]
