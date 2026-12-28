"""The only module that touches MetaTrader 5, and only to look. It uses no order, position or account function, and it
never logs in: the owner signs in inside MT5. tests/test_readonly.py fails if any of that changes."""

import subprocess
from collections.abc import Callable
from datetime import date, datetime, timezone

import MetaTrader5 as mt5

from .aggression import Steps
from .bars import closed_bars
from .clock import DEFAULT_TZ, server_to_utc_ms, utc_ms_to_server_s
from .contracts import FUTURES, STOCKS, Candidate, is_contract, spec_of

CONNECT_TIMEOUT_MS = 3000
NEAREST = 3
# Bits of a tick, as MetaQuotes documents them. Only a trade changes the last price or the volume.
CHANGED_LAST, CHANGED_VOLUME, BUY, SELL = 8, 16, 32, 64


def _field(info, name: str):
    if not hasattr(info, name):
        raise ValueError(f"o MT5 não informou o campo {name}")
    return getattr(info, name)


def _server_day(epoch_s: int) -> date:
    return datetime.fromtimestamp(int(epoch_s), timezone.utc).date()


def terminal_running() -> bool:
    try:
        out = subprocess.run(["tasklist", "/FI", "IMAGENAME eq terminal64.exe"], capture_output=True, timeout=5, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except (OSError, subprocess.SubprocessError):
        return True  # cannot tell: better to try
    return b"terminal64.exe" in out.stdout.lower()


class Mt5Source:
    def __init__(self, tz: str = DEFAULT_TZ, path: str | None = None, running: Callable[[], bool] = terminal_running) -> None:
        self._running = running
        self._tz = tz
        self._path = [path] if path else []
        self._up = False

    def status(self) -> str:
        if not self._up:
            # initialize() would open MT5 by itself, maybe the wrong one, and against the owner's wish to keep it closed.
            self._up = self._running() and bool(mt5.initialize(*self._path, timeout=CONNECT_TIMEOUT_MS))
        info = mt5.terminal_info() if self._up else None
        if info is None:
            if self._up:
                mt5.shutdown()
            self._up = False
            return "not_running"
        return "ok" if info.connected else "not_connected"

    def instrument(self, symbol: str, fill: bool = False) -> dict | None:
        """`fill` replaces zeroed fields of expired contracts with the known spec; a wrong value is never replaced."""
        if not fill:
            mt5.symbol_select(symbol, True)  # quotes only flow for symbols in Market Watch
        info = mt5.symbol_info(symbol)
        if info is None:
            return None
        names = ("trade_tick_value", "trade_tick_size", "volume_min")
        value, size, lot = (float(_field(info, n)) for n in names)
        known = spec_of(symbol) if fill else None
        if known:
            size = size or known[1]
            value = value or known[0] * size
            lot = lot or known[2]
        for name, x in zip(names, (value, size, lot)):
            if x <= 0:
                raise ValueError(f"o MT5 informou {name} zerado")
        expires = int(_field(info, "expiration_time"))
        return {
            "symbol": symbol,
            "pointValue": round(value / size, 9),
            "tickSize": size,
            "lot": lot,
            "expiresAt": server_to_utc_ms(expires * 1000, self._tz) if expires else None,
            "limitLow": float(_field(info, "session_price_limit_min")) or None,
            "limitHigh": float(_field(info, "session_price_limit_max")) or None,
        }

    def candidates(self, root: str, today: date) -> list[Candidate]:
        found = []
        for info in mt5.symbols_get(f"{root}*") or ():
            if not is_contract(root, info.name):
                continue
            expires = int(_field(info, "expiration_time"))
            if expires and _server_day(expires) <= today:
                continue
            found.append((expires or float("inf"), info.name))
        rows = []
        for expires, name in sorted(found)[:NEAREST]:
            mt5.symbol_select(name, True)
            daily = mt5.copy_rates_from_pos(name, mt5.TIMEFRAME_D1, 0, 5)
            before = [r for r in (daily if daily is not None else []) if _server_day(r["time"]) < today]
            rows.append((name, expires, before[-1] if before else None))
        latest = max((_server_day(r["time"]) for _, _, r in rows if r is not None), default=None)
        return [
            Candidate(
                name,
                None if expires == float("inf") else server_to_utc_ms(expires * 1000, self._tz),
                float(r["real_volume"]) if r is not None else 0.0,
                r is not None and _server_day(r["time"]) == latest,
            )
            for name, expires, r in rows
        ]

    def quote(self, symbol: str) -> dict | None:
        t = mt5.symbol_info_tick(symbol)
        if t is None:
            return None
        return {
            "symbol": symbol,
            "ts": server_to_utc_ms(t.time_msc, self._tz),
            "bid": float(t.bid),
            "ask": float(t.ask),
            "last": float(t.last),
            "volume": float(t.volume_real),
        }

    def bars_from(self, symbol: str, from_utc_ms: int, to_utc_ms: int) -> list[dict]:
        rates = mt5.copy_rates_range(symbol, mt5.TIMEFRAME_M1, utc_ms_to_server_s(from_utc_ms, self._tz), utc_ms_to_server_s(to_utc_ms, self._tz))
        return closed_bars(rates, to_utc_ms, self._tz)

    def aggression_from(self, symbol: str, from_utc_ms: int, to_utc_ms: int) -> list[dict]:
        ticks = mt5.copy_ticks_range(symbol, utc_ms_to_server_s(from_utc_ms, self._tz), utc_ms_to_server_s(to_utc_ms, self._tz), mt5.COPY_TICKS_ALL)
        if ticks is None:
            raise RuntimeError("o MT5 não entregou os negócios")
        out = Steps()
        for number, t in enumerate(ticks):
            flags = int(t["flags"])
            ts = server_to_utc_ms(t["time_msc"], self._tz)
            if not flags & (CHANGED_LAST | CHANGED_VOLUME | BUY | SELL) or t["last"] <= 0 or not from_utc_ms <= ts < to_utc_ms:
                continue
            side = bool(flags & BUY) - bool(flags & SELL)
            out.add(ts, float(t["last"]), float(t["volume_real"]), number, side)
        return out.between(from_utc_ms, to_utc_ms)

    def history_symbols(self) -> list[str]:
        out = []
        for root in FUTURES:
            contracts = [i for i in mt5.symbols_get(f"{root}*") or () if is_contract(root, i.name)]
            out += [i.name for i in sorted(contracts, key=lambda i: int(_field(i, "expiration_time")))]
            out.append(f"{root}$N")
        return [*out, *STOCKS]
