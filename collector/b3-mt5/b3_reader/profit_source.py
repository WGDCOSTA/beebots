"""ProfitDLL as a data source. Unlike MT5, it only delivers trades: the minute bars are built here. A minute watched from
start to end comes from the live trades; any other is rebuilt from the trade history, which goes back 30 days."""

import threading
from collections.abc import Callable
from datetime import date, datetime, timedelta, timezone

from .aggression import Steps
from .bars import MINUTE_MS, SETTLE_MS
from .clock import DEFAULT_TZ, server_to_utc_ms, utc_ms_to_server_s
from .contracts import FUTURES, STOCKS, Candidate, listed, spec_of
from .tape import LEVELS, Tape, ladder

DAY_MS = 86_400_000
MAX_DAYS = 29  # the server refuses a start older than 30 days
STALL_MS = 120_000
QUIET_MS = 2000
HISTORY_LAG_MS = 15_000
SLEPT_MS = 60_000
CONNECT_S = 60
PROBE = (15 * 60, 5)  # minute of the day, length: enough to tell which contract is the busy one
PROBE_BACK = 7

LOGIN, MARKET, ACTIVATION = 0, 2, 3
MARKET_OK = (4, 5)  # connected; connected with a performance warning
REFUSED = {
    (LOGIN, 1): "Usuário da Nelogica inválido.",
    (LOGIN, 2): "Senha da Nelogica inválida.",
    (LOGIN, 3): "Senha da Nelogica bloqueada. Desbloqueie no site da Nelogica.",
    (LOGIN, 4): "Senha da Nelogica expirada. Troque no site da Nelogica.",
    (LOGIN, 200): "Erro interno no login da Nelogica.",
    (ACTIVATION, 1): "Chave de ativação da ProfitDLL inválida.",
}
# Surveillance, block and over-the-counter deals, exercises, forwards, index, lending, on behalf, at close, at average,
# record updates and off-exchange: they do not happen at the price of the moment, so they stay out of quotes and bars.
NOT_IN_BOOK = frozenset({5, 6, 7, 8, 9, 10, 11, 12, 17, 18, 33, 35})

# The manual's kinds of trade: 2 is a buy that hit the offer, 3 a sale that hit the bid.
SIDE = {2: 1, 3: -1}


class NotReady(Exception):
    """The data was requested and is on its way: ask again."""


class _Minutes:
    """Minute bars, and who hit, from trades in any order."""

    def __init__(self) -> None:
        self.bars: dict[int, list] = {}
        self.hits = Steps()

    def add(self, ts: int, price: float, quantity: int, number: int, kind: int) -> None:
        self.hits.add(ts, price, quantity, number, SIDE.get(kind, 0))
        minute = ts - ts % MINUTE_MS
        at = (ts, number)
        b = self.bars.get(minute)
        if b is None:
            self.bars[minute] = [at, price, price, price, at, price, quantity, 1]
            return
        if at < b[0]:
            b[0], b[1] = at, price
        if price > b[2]:
            b[2] = price
        if price < b[3]:
            b[3] = price
        if at >= b[4]:
            b[4], b[5] = at, price
        b[6] += quantity
        b[7] += 1

    def between(self, start: int, end: int) -> list[dict]:
        return [
            {"ts": m, "o": b[1], "h": b[2], "l": b[3], "c": b[5], "vol": float(b[6]), "trades": b[7]}
            for m, b in sorted(self.bars.items())
            if start <= m < end
        ]


class _Request:
    def __init__(self, start: int, end: int, now: int, probe: date | None) -> None:
        self.start, self.end, self.probe = start, end, probe
        self.minutes = _Minutes()
        self.moved_at = now
        self.complete = self.last = False

    def done(self, now: int) -> bool:
        return self.last or (self.complete and now - self.moved_at >= QUIET_MS)


class ProfitSource:
    name = "profit"
    max_days = MAX_DAYS
    # Millions of trades a day: on a first start only today is worth the wait. "historico" brings the rest at night.
    first_load_ms = DAY_MS

    def __init__(self, dll, now_ms: Callable[[], int], sleep: Callable[[float], None], tz: str = DEFAULT_TZ, block: bool = False) -> None:
        """`block` makes bars_from wait for the history (for the night download) instead of raising NotReady."""
        self._dll, self._now, self._sleep, self._tz, self._block = dll, now_ms, sleep, tz, block
        self._lock = threading.Lock()  # callbacks come from the library's own thread
        self._states: dict[int, int] = {}
        self._refused: str | None = None
        self._was_ok = False
        self._checked_at = 0
        self._last: dict[str, tuple[int, float, int]] = {}
        self._live: dict[str, _Minutes] = {}
        self._live_from: dict[str, int] = {}
        self._tapes: dict[str, Tape] = {}
        self._past: dict[str, _Minutes] = {}
        self._covered: dict[str, tuple[int, int]] = {}
        self._requests: dict[str, _Request] = {}
        self._volumes: dict[tuple[str, date], float] = {}
        self._probe_day: dict[str, tuple[date, date]] = {}
        self._limits: dict[str, tuple[str, float, float]] = {}
        self._offsets: dict[int, int] = {}

    # --- connection ---

    def connect(self, key: str, user: str, secret: str) -> str | None:
        """Logs in once; the library reconnects by itself. Returns why it was refused, if it was. Never repeated:
        insisting with a wrong password would block the account."""
        code = self._dll.connect(key, user, secret, self)
        if code:
            return f"A ProfitDLL recusou o início (código {code & 0xFFFFFFFF:#x})."
        waited = 0.0
        while not self._refused and not self._ready() and waited < CONNECT_S:
            self._sleep(0.5)
            waited += 0.5
        return self._refused

    def close(self) -> None:
        self._dll.close()

    def _ready(self) -> bool:
        s = self._states
        return s.get(LOGIN) == 0 and s.get(MARKET) in MARKET_OK and s.get(ACTIVATION) == 0

    def status(self) -> str:
        now = self._now()
        ok = self._ready()
        if ok and (not self._was_ok or now - self._checked_at > SLEPT_MS):
            # Trades were missed while disconnected or asleep: what is live starts again, the hole comes from history.
            for symbol in self._live_from:
                self._live_from[symbol] = self._next_whole_minute(now)
        self._was_ok, self._checked_at = ok, now
        return "ok" if ok else "not_running" if self._refused else "not_connected"

    @staticmethod
    def _next_whole_minute(now: int) -> int:
        return (now + MINUTE_MS // 2) // MINUTE_MS * MINUTE_MS + MINUTE_MS  # half a minute of slack for the PC clock

    # --- called by the library ---

    def state(self, kind: int, result: int) -> None:
        self._states[kind] = result
        why = REFUSED.get((kind, result))
        if why:
            self._refused = why
        elif kind == LOGIN and result == 0:
            self._refused = None

    def daily(self, ticker: str, day: str, high: float, low: float) -> None:
        self._limits[ticker] = (f"{day[6:10]}-{day[3:5]}-{day[:2]}", low, high)

    def progress(self, ticker: str, percent: int) -> None:
        with self._lock:
            r = self._requests.get(ticker)
            if r:
                r.moved_at = self._now()
                r.complete = r.complete or percent >= 100

    def trade(self, ticker: str, local_ms: int, price: float, quantity: int, number: int, kind: int, edited: bool, buyer: int = 0, seller: int = 0) -> None:
        if edited or kind in NOT_IN_BOOK or price <= 0:
            return
        ts = self._utc(local_ms)
        with self._lock:
            last = self._last.get(ticker)
            if last is None or ts >= last[0]:
                self._last[ticker] = (ts, price, quantity)
            if ticker in self._live:
                self._live[ticker].add(ts, price, quantity, number, kind)
                if ticker not in STOCKS:
                    side = SIDE.get(kind, 0)
                    self._tapes.setdefault(ticker, Tape()).add(ts, side, quantity, price, (buyer if side > 0 else seller if side < 0 else 0) or None)

    def history(self, ticker: str, local_ms: int, price: float, quantity: int, number: int, kind: int, edited: bool, last: bool) -> None:
        with self._lock:
            r = self._requests.get(ticker)
            if r is None:
                return
            r.moved_at = self._now()
            r.last = r.last or last
            if edited or kind in NOT_IN_BOOK or price <= 0:
                return
            ts = self._utc(local_ms)
            if r.start <= ts < r.end:
                r.minutes.add(ts, price, quantity, number, kind)

    def _utc(self, local_ms: int) -> int:
        hour = local_ms // 3_600_000
        off = self._offsets.get(hour)
        if off is None:
            off = self._offsets[hour] = server_to_utc_ms(local_ms, self._tz) - local_ms
        return local_ms + off

    # --- called by the reader ---

    def candidates(self, root: str, today: date) -> list[Candidate]:
        """Volume of the same five minutes of the last session, in each of the two nearest contracts."""
        names = listed(root, today, 2)
        began, day = self._probe_day.get(root, (None, today))
        if began != today:
            day = _weekday_before(today)
            self._probe_day[root] = (today, day)
        volumes = [self._volume(name, day) for name, _ in names]
        loaded = [v is not None for v in volumes]
        if all(loaded) and not any(volumes) and (today - day).days < PROBE_BACK:
            self._probe_day[root] = (today, _weekday_before(day))  # a holiday
            loaded = [False] * len(names)
        return [
            Candidate(name, self._utc_of(end, 18 * 60), v or 0.0, ok)
            for (name, end), v, ok in zip(names, volumes, loaded)
        ]

    def instrument(self, symbol: str, fill: bool = False) -> dict | None:
        """The contract specs are the published ones: the library sends no value per point to check them against."""
        spec = spec_of(symbol)
        if spec is None:
            return None
        if not fill:
            self._follow(symbol)
        today = datetime.fromtimestamp(utc_ms_to_server_s(self._now(), self._tz), timezone.utc).date().isoformat()
        day, low, high = self._limits.get(symbol, ("", 0.0, 0.0))
        fresh = day == today
        return {
            "symbol": symbol, "pointValue": spec[0], "tickSize": spec[1], "lot": spec[2], "expiresAt": None,
            "limitLow": (low or None) if fresh else None, "limitHigh": (high or None) if fresh else None,
        }

    def quote(self, symbol: str) -> dict | None:
        self._follow(symbol)
        last = self._last.get(symbol)
        if last is None:
            return None
        ts, price, quantity = last
        sides = [self._dll.top(symbol, _exchange(symbol), side) for side in (0, 1)]
        # The theoretical price of an auction is no offer: without a real book, the page shows "Leilão".
        bid, ask = (0.0, 0.0) if any(s and s[1] for s in sides) else (s[0] if s else 0.0 for s in sides)
        return {"symbol": symbol, "ts": ts, "bid": bid, "ask": ask, "last": price, "volume": float(quantity)}

    def bars_from(self, symbol: str, from_utc_ms: int, to_utc_ms: int) -> list[dict]:
        if not self._block:
            self._follow(symbol)
        now = self._now()
        # Whole minutes only: a minute cut by the edge of a request would come out as a wrong bar.
        start = max(from_utc_ms, now - MAX_DAYS * DAY_MS) // MINUTE_MS * MINUTE_MS
        out = self._between(symbol, start, -(-to_utc_ms // MINUTE_MS) * MINUTE_MS, lambda m: m)
        return [b for b in out if b["ts"] + MINUTE_MS + SETTLE_MS <= now]

    def aggression_from(self, symbol: str, from_utc_ms: int, to_utc_ms: int) -> list[dict]:
        self._follow(symbol)
        return self._between(symbol, from_utc_ms, to_utc_ms, lambda m: m.hits)

    def tape(self, symbol: str) -> list[dict]:
        """The orders since the last call, with the code of the broker that hit."""
        self._follow(symbol)
        with self._lock:
            return self._tapes[symbol].take() if symbol in self._tapes else []

    def book(self, symbol: str) -> dict | None:
        self._follow(symbol)
        sides = [self._dll.levels(symbol, _exchange(symbol), side, LEVELS) for side in (0, 1)]
        if None in sides:
            return None  # an auction
        bids, asks = ladder(sides[0], True), ladder(sides[1], False)
        return {"bids": bids, "asks": asks} if bids or asks else None

    def history_symbols(self) -> list[str]:
        today = datetime.fromtimestamp(utc_ms_to_server_s(self._now(), self._tz), timezone.utc).date()
        return [name for root in FUTURES for name, _ in listed(root, today, 2, back_days=MAX_DAYS)] + list(STOCKS)

    # --- inside ---

    def _between(self, symbol: str, start: int, end: int, what: Callable) -> list[dict]:
        """From the history up to the first minute watched from its start; from the live trades after it."""
        live_from = self._live_from.get(symbol, end)
        split = min(end, live_from)
        out = []
        if start < split:
            if split == self._live_from.get(symbol) and self._now() < split + HISTORY_LAG_MS:
                raise NotReady("esperando o primeiro minuto completo")
            self._load(symbol, start // MINUTE_MS * MINUTE_MS, -(-split // MINUTE_MS) * MINUTE_MS)
            out = what(self._past[symbol]).between(start, split)
        if split < end and symbol in self._live:
            with self._lock:
                out += what(self._live[symbol]).between(max(start, split), end)
        return out

    def _follow(self, symbol: str) -> None:
        if symbol in self._live:
            return
        self._live[symbol] = _Minutes()
        self._live_from[symbol] = self._next_whole_minute(self._now())
        code = self._dll.subscribe(symbol, _exchange(symbol))
        if code:
            del self._live[symbol], self._live_from[symbol]
            raise RuntimeError(f"a Nelogica recusou a assinatura (código {code & 0xFFFFFFFF:#x})")

    def _load(self, symbol: str, start: int, end: int) -> None:
        """Returns once the past of [start, end) is here."""
        while True:
            self._collect(symbol)
            have = self._covered.get(symbol)
            if have and have[0] <= start and end <= have[1]:
                return
            if symbol not in self._requests:
                self._request(symbol, have[1] if have and have[0] <= start <= have[1] else start, end)
            if not self._block:
                raise NotReady("baixando os negócios que faltam")
            self._sleep(1)

    def _volume(self, symbol: str, day: date) -> float | None:
        self._collect(symbol)
        if (symbol, day) not in self._volumes and symbol not in self._requests:
            start = self._utc_of(day, PROBE[0])
            self._request(symbol, start, start + PROBE[1] * MINUTE_MS, probe=day)
        return self._volumes.get((symbol, day))

    def _request(self, symbol: str, start: int, end: int, probe: date | None = None) -> None:
        with self._lock:
            self._requests[symbol] = _Request(start, end, self._now(), probe)
        code = self._dll.request_history(symbol, _exchange(symbol), self._stamp(start), self._stamp(end - 1000))
        if code:
            del self._requests[symbol]
            raise RuntimeError(f"a Nelogica recusou o pedido de histórico (código {code & 0xFFFFFFFF:#x})")

    def _collect(self, symbol: str) -> None:
        now = self._now()
        with self._lock:
            r = self._requests.get(symbol)
            if r is None:
                return
            if not r.done(now):
                if now - r.moved_at < STALL_MS:
                    return
                del self._requests[symbol]
                if self._block:
                    raise TimeoutError("a Nelogica parou de responder ao pedido de histórico")
                return
            del self._requests[symbol]
        if r.probe:
            self._volumes[symbol, r.probe] = sum(b["vol"] for b in r.minutes.between(r.start, r.end))
            return
        have = self._covered.get(symbol)
        joins = have is not None and r.start <= have[1] and have[0] <= r.end
        if not joins:
            self._past[symbol] = _Minutes()
        self._past[symbol].bars.update(r.minutes.bars)
        self._past[symbol].hits.steps.update(r.minutes.hits.steps)
        self._covered[symbol] = (min(have[0], r.start), max(have[1], r.end)) if joins else (r.start, r.end)

    def _stamp(self, utc_ms: int) -> str:
        return f"{datetime.fromtimestamp(utc_ms_to_server_s(utc_ms, self._tz), timezone.utc):%d/%m/%Y %H:%M:%S}"

    def _utc_of(self, day: date, minute: int) -> int:
        return server_to_utc_ms(int(datetime(day.year, day.month, day.day, tzinfo=timezone.utc).timestamp()) * 1000 + minute * MINUTE_MS, self._tz)


def _exchange(symbol: str) -> str:
    return "B" if symbol in STOCKS else "F"


def _weekday_before(day: date) -> date:
    day -= timedelta(days=1)
    while day.weekday() > 4:
        day -= timedelta(days=1)
    return day
