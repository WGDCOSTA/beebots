"""Stand-ins for the parts that need Windows or a running engine."""

import sys
import types
from types import SimpleNamespace

from b3_reader.client import EngineDown
from b3_reader.contracts import Candidate

MINUTE = 60_000
STOCKS = ["PETR4", "VALE3", "ITUB4", "BBDC4", "BBAS3"]


class Clock:
    def __init__(self, now: int):
        self.now = now
        self.slept: list[float] = []

    def __call__(self) -> int:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.slept.append(seconds)
        self.now += round(seconds * 1000)


class FakeSource:
    """A market that prints one bar every minute, day and night."""

    def __init__(self, clock: Clock):
        self.clock = clock
        self.mt5 = "ok"
        self.volume = {"WING27": 100, "WINJ27": 5, "WDOF27": 100}
        self.not_loaded: set[str] = set()
        self.broken: set[str] = set()
        self.hidden: dict[str, tuple[int, int]] = {}
        self.late_ms = 300
        self.asked: list[tuple[str, int, int]] = []
        self.first_bar = clock.now - 90 * MINUTE

    def status(self):
        return self.mt5

    def candidates(self, root, today):
        return [Candidate(s, None, v, s not in self.not_loaded) for s, v in self.volume.items() if s.startswith(root)]

    def instrument(self, symbol, fill=False):
        if symbol in self.broken:
            raise RuntimeError(f"{symbol} is broken")
        return {"symbol": symbol}

    def quote(self, symbol):
        if symbol in self.broken:
            raise RuntimeError(f"{symbol} is broken")
        return {"symbol": symbol, "ts": self.clock.now - self.late_ms, "bid": 1.0, "ask": 2.0, "last": 1.0, "volume": 1.0}

    def bars_from(self, symbol, start, end):
        if symbol in self.broken:
            raise RuntimeError(f"{symbol} is broken")
        a, b = self.hidden.get(symbol, (0, 0))
        first = max(start, self.first_bar) // MINUTE * MINUTE
        return [{"ts": t} for t in range(first, end, MINUTE) if t >= start and t + MINUTE + 1000 <= self.clock.now and not a <= t < b]

    def aggression_from(self, symbol, start, end):
        if symbol in self.broken:
            raise RuntimeError(f"{symbol} is broken")
        self.asked.append((symbol, start, end))
        return [{"ts": t, "buy": 3.0, "sell": 2.0, "other": 0.0, "price": 10.0} for t in range(start, end, 10_000)]

    def book(self, symbol):
        if symbol in self.broken:
            raise RuntimeError(f"{symbol} is broken")
        return {"bids": [[1.0, 5, 2]], "asks": [[2.0, 4, None]]}

    def tape(self, symbol):
        if symbol in self.broken:
            raise RuntimeError(f"{symbol} is broken")
        return [{"ts": self.clock.now - self.late_ms, "side": 1, "quantity": 3, "from": 1.0, "to": 2.0, "trades": 2, "broker": None}]

    def history_symbols(self):
        return ["WINZ26", "WIN$N", *STOCKS]


class FakeEngine:
    """Keeps what the real engine would keep."""

    def __init__(self):
        self.down = False
        self.sent: list[tuple[str, object, dict]] = []
        self.active: dict[str, str] = {}
        self.bars: dict[str, set[int]] = {}
        self.hits: dict[str, list[int]] = {}

    def state(self):
        if self.down:
            raise EngineDown("down")
        return {"active": dict(self.active), "lastBar": {s: max(b) for s, b in self.bars.items() if b}, "lastHit": {s: max(h) for s, h in self.hits.items()}}

    def send(self, type, data, **extra):
        if self.down:
            raise EngineDown("down")
        self.sent.append((type, data, extra))
        for root, symbol in extra.get("active", {}).get("symbols", {}).items():
            self.active.setdefault(root, symbol)
        if type == "bars_m1":
            self.bars.setdefault(data["symbol"], set()).update(b["ts"] for b in data["bars"])

        if type == "aggression":
            self.hits.setdefault(data["symbol"], []).extend(h["ts"] for h in data["steps"])

    def of(self, type):
        return [d for t, d, _ in self.sent if t == type]


def symbol_info(name="WING27", **x):
    return SimpleNamespace(**{
        "name": name, "trade_tick_value": 1.0, "trade_tick_size": 5.0, "volume_min": 1.0, "expiration_time": 0,
        "session_price_limit_min": 0.0, "session_price_limit_max": 0.0, **x,
    })


def install_fake_mt5() -> types.ModuleType:
    """Must run before b3_reader.mt5_source is imported."""
    m = types.ModuleType("MetaTrader5")
    m.TIMEFRAME_M1, m.TIMEFRAME_D1 = 1, 16408
    m.infos, m.daily, m.asked = {}, {}, []
    m.up, m.connected, m.tick, m.minutes, m.ticks = True, True, None, None, None
    m.COPY_TICKS_ALL = -1
    m.BOOK_TYPE_SELL, m.BOOK_TYPE_BUY, m.BOOK_TYPE_SELL_MARKET, m.BOOK_TYPE_BUY_MARKET = 1, 2, 3, 4
    m.levels, m.book_ok = (), True
    m.market_book_add = lambda s: m.asked.append(("book", s)) or m.book_ok
    m.market_book_get = lambda s: m.levels
    m.initialize = lambda *a, **k: m.asked.append(("initialize", a, k)) or m.up
    m.shutdown = lambda: None
    m.terminal_info = lambda: SimpleNamespace(connected=m.connected) if m.up else None
    m.symbols_get = lambda group="*": tuple(i for n, i in m.infos.items() if n.startswith(group.rstrip("*")))
    m.symbol_info = lambda s: m.infos.get(s)
    m.symbol_select = lambda s, on=True: s in m.infos
    m.symbol_info_tick = lambda s: m.tick
    m.copy_rates_from_pos = lambda s, tf, pos, n: m.daily.get(s)
    m.copy_rates_range = lambda s, tf, a, b: m.asked.append(("range", a, b)) or m.minutes
    m.copy_ticks_range = lambda s, a, b, what: m.asked.append(("ticks", a, b)) or m.ticks
    sys.modules["MetaTrader5"] = m
    return m
