"""The live loop: once a second, what the source (MT5 or ProfitDLL) knows goes to the engine. Every failure is retried; nothing stops it."""

from collections.abc import Callable
from datetime import datetime
from zoneinfo import ZoneInfo

from . import __version__
from .aggression import LATE_MS, STEP_MS
from .bars import MINUTE_MS, SETTLE_MS
from .client import EngineDown
from .clock import DEFAULT_TZ, SkewMeter
from .contracts import FUTURES, STOCKS, pick_active
from .tape import MOST_ORDERS

DAY_MS = 86_400_000
STATUS_EVERY_MS = 2000
RETRY_MS = 5000
VOLUME_TRIES = 6
NEAREST_TRIES = 60  # the nearest contract is usually the one in force: a wrong guess would last all day
FIRST_LOAD_MS = 30 * DAY_MS
WINDOW_MS = 3 * DAY_MS  # 4,320 minutes at most: always fits one message of 5,000
GAP_MS = 5 * MINUTE_MS
OVERLAP_MS = 3 * MINUTE_MS
RECHECK_EVERY = 10  # minutes
RECHECK_TIMES = 3
MAX_WAIT_S = 30
OPENING_MS = 9 * 60 * MINUTE_MS
CATCH_UP_MS = 5 * MINUTE_MS  # of trades in one second of work: the morning comes in pieces, between the quotes


class Reader:
    def __init__(self, source, client, now_ms: Callable[[], int], sleep: Callable[[float], None], log: Callable[[str], None] = print) -> None:
        self._source, self._client = source, client
        self._now, self._sleep, self._log = now_ms, sleep, log
        self._skew = SkewMeter()
        self._mt5: str | None = None
        self._status_at = self._try_mt5_at = 0
        self._day: str | None = None
        self._symbols: dict[str, str] = {}
        self._choose_at = self._choose_tries = 0
        self._confirmed: dict[str, int] = {}
        self._recheck: dict[str, tuple[int, int]] = {}
        self._hit_to: dict[str, int] = {}
        self._minute: int | None = None
        self._tick_ts: dict[str, int] = {}
        self._wait_s = 1
        self._said: dict[str, str] = {}
        self._registered: set[str] = set()
        self._instruments_sent = False
        self._rejected_bars: set[str] = set()

    def step(self) -> None:
        """One second of work."""
        try:
            self._work(self._now())
            self._wait_s = 1
        except Exception as e:  # noqa: BLE001 - the loop must outlive any single failure
            self._log(f"{e} Nova tentativa em {self._wait_s} s." if isinstance(e, EngineDown) else f"falha inesperada: {type(e).__name__}: {e}")
            # The engine may have restarted: ask it again where it stands before sending more bars.
            self._day = None
            self._sleep(self._wait_s)
            self._wait_s = min(self._wait_s * 2, MAX_WAIT_S)

    def _work(self, now: int) -> None:
        if not self._report_status(now):
            return
        day = datetime.fromtimestamp(now / 1000, ZoneInfo(DEFAULT_TZ)).date()
        if self._day != day.isoformat():
            self._start_day(day.isoformat())
        if any(r not in self._symbols for r in FUTURES) and now >= self._choose_at:
            self._choose(day, now)
        self._send_quotes(now)
        minute = (now - SETTLE_MS) // MINUTE_MS
        if minute != self._minute:
            self._send_instruments()  # the exchange sets new price limits every day, and may widen them
            for symbol in self._in_order():
                self._send_bars(symbol, now, minute)
            self._minute = minute
        for root in FUTURES:
            if root in self._symbols:
                self._send_aggression(self._symbols[root], day, now)
                self._send_tape(self._symbols[root], now)

    def _in_order(self) -> list[str]:
        return [self._symbols[r] for r in (*FUTURES, *STOCKS) if r in self._symbols]

    def _report_status(self, now: int) -> bool:
        before = self._mt5
        if self._mt5 == "ok" or now >= self._try_mt5_at:
            self._mt5 = self._source.status()
            self._try_mt5_at = now + RETRY_MS
        if self._mt5 != before or now - self._status_at >= STATUS_EVERY_MS:
            self._client.send("status", {"mt5": self._mt5, "clockSkewMs": self._skew.value(now), "version": __version__, "source": getattr(self._source, "name", "mt5")})
            self._status_at = now
        return self._mt5 == "ok"

    def _start_day(self, day: str) -> None:
        state = self._client.state()
        self._symbols = {**{r: s for r, s in state["active"].items() if r in FUTURES}, **{s: s for s in STOCKS}}
        self._confirmed = dict(state["lastBar"])
        self._hit_to = {s: ts + STEP_MS for s, ts in state["lastHit"].items()}
        self._choose_at = self._choose_tries = 0
        self._minute = None
        self._registered = set()
        self._instruments_sent = False
        self._rejected_bars = set()
        self._day = day

    def _choose(self, day, now: int) -> None:
        """Contracts still missing for the day (candidates come nearest first). Missing volumes usually mean MT5 is still loading: wait a little."""
        self._choose_at = now + RETRY_MS
        self._choose_tries += 1
        chosen = {}
        for root in FUTURES:
            if root in self._symbols:
                continue
            cands = self._guard(root, lambda r=root: self._source.candidates(r, day)) or []
            ready = all(c.loaded for c in cands) and any(c.prev_volume > 0 for c in cands)
            patience = VOLUME_TRIES if not cands or cands[0].loaded else NEAREST_TRIES
            if not ready and self._choose_tries < patience:
                continue
            symbol = pick_active(cands, day)
            if symbol:
                chosen[root] = symbol
            else:
                self._once(root, f"nenhum contrato de {root} encontrado")
        if chosen:
            self._symbols.update(chosen)
            self._send_instruments(chosen)
            self._log("contratos de hoje: " + ", ".join(chosen.values()))
            self._minute = None

    def _send_instruments(self, chosen: dict[str, str] | None = None) -> None:
        found = [self._guard(s, lambda s=s: self._source.instrument(s)) for s in self._in_order()]
        data = [i for i in found if i]
        if chosen is None:
            self._registered = {i["symbol"] for i in data}
            self._instruments_sent = True
        else:
            self._registered.update(i["symbol"] for i in data)
        extra = {}
        if chosen:
            known = {i["symbol"] for i in data}
            extra["active"] = {"date": self._day, "symbols": {r: s for r, s in chosen.items() if s in known}}
        self._client.send("instruments", data, **extra)

    def _send_quotes(self, now: int) -> None:
        quotes = []
        for s in self._in_order():
            if self._instruments_sent and s not in self._registered:
                continue
            q = self._guard(s, lambda s=s: self._source.quote(s))
            if not q:
                continue
            seen = self._tick_ts.get(s)
            if seen is not None and q["ts"] > seen:
                self._skew.add(self._now(), q["ts"])
            self._tick_ts[s] = q["ts"]
            quotes.append(q)
        if quotes:
            self._client.send("quotes", quotes)

    def _send_bars(self, symbol: str, now: int, minute: int) -> None:
        if (self._instruments_sent and symbol not in self._registered) or symbol in self._rejected_bars:
            return
        last = self._confirmed.get(symbol)
        gap = last is None or now - last > GAP_MS
        first = start = now - getattr(self._source, "first_load_ms", FIRST_LOAD_MS) if last is None else last - OVERLAP_MS
        if minute % RECHECK_EVERY == 0 and symbol in self._recheck:
            again, left = self._recheck.pop(symbol)
            start = min(start, again)
            if left > 1:
                self._recheck[symbol] = (again, left - 1)
        while start < now:
            end = min(start + WINDOW_MS, now)
            bars = self._guard(symbol, lambda a=start, b=end: self._source.bars_from(symbol, a, b))
            if bars is None:
                return
            if bars:
                res = self._client.send("bars_m1", {"symbol": symbol, "bars": bars})
                if isinstance(res, dict) and res.get("rejected", 0) >= len(bars):
                    self._rejected_bars.add(symbol)
                    self._once(f"{symbol} recusado", f"{symbol}: o motor recusou os candles")
                    return
                self._confirmed[symbol] = max(self._confirmed.get(symbol, 0), bars[-1]["ts"])
            start = end
        if gap and self._confirmed.get(symbol) != last:
            # A long stretch just arrived. MT5 may still be downloading parts of it, so look at it again a few times.
            self._recheck[symbol] = (min(first, self._recheck.get(symbol, (first, 0))[0]), RECHECK_TIMES)

    def _send_aggression(self, symbol: str, day, now: int) -> None:
        """The ten seconds that ended, from the opening on; those already sent are not asked for again."""
        opening = round(datetime(day.year, day.month, day.day, tzinfo=ZoneInfo(DEFAULT_TZ)).timestamp() * 1000) + OPENING_MS
        start = max(self._hit_to.get(symbol, 0), opening)
        end = min(start + CATCH_UP_MS, (now - LATE_MS) // STEP_MS * STEP_MS)
        if end <= start:
            return
        steps = self._guard(f"{symbol} agressão", lambda: self._source.aggression_from(symbol, start, end))
        if steps is None:
            return
        if steps:
            self._client.send("aggression", {"symbol": symbol, "steps": steps})
        self._hit_to[symbol] = end

    def _send_tape(self, symbol: str, now: int) -> None:
        """The book as it is and the orders since the last look. Seen live or never: nothing here is asked for again."""
        book = self._guard(f"{symbol} book", lambda: self._source.book(symbol))
        orders = self._guard(f"{symbol} negócios", lambda: self._source.tape(symbol))
        if book is None and orders is None:
            return
        self._client.send("tape", {"symbol": symbol, "ts": now, "book": book, "orders": (orders or [])[-MOST_ORDERS:]})

    def _guard(self, what: str, fn):
        """One bad symbol must not stop the others."""
        try:
            return fn()
        except Exception as e:  # noqa: BLE001
            self._once(what, f"{what}: {e}")
            return None

    def _once(self, key: str, text: str) -> None:
        if self._said.get(key) != text:
            self._said[key] = text
            self._log(text)
