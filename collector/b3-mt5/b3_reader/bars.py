"""MT5 minute rows to the engine's bar format."""

from .clock import server_to_utc_ms

MINUTE_MS = 60_000
SETTLE_MS = 1000


def closed_bars(rates, now_utc_ms: int, tz: str) -> list[dict]:
    """Every row except the minute still forming. A minute counts as closed one second after it ends."""
    out = []
    for r in rates if rates is not None else []:
        ts = server_to_utc_ms(int(r["time"]) * 1000, tz)
        if ts + MINUTE_MS + SETTLE_MS > now_utc_ms:
            continue
        # Plain numbers: MT5 rows hold numpy types, which json refuses.
        out.append({
            "ts": ts,
            "o": float(r["open"]),
            "h": float(r["high"]),
            "l": float(r["low"]),
            "c": float(r["close"]),
            "vol": float(r["real_volume"]),
            "trades": int(r["tick_volume"]),
        })
    return out
