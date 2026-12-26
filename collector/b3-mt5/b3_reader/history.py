"""One-off download of every minute bar MT5 can still provide, oldest first. Run it at night."""

from collections.abc import Callable
from datetime import datetime
from zoneinfo import ZoneInfo

from .client import EngineDown
from .clock import DEFAULT_TZ

DAY_MS = 86_400_000
WINDOW_MS = 3 * DAY_MS  # 4,320 minutes at most: always fits one message of 5,000
BUSY = (8 * 60 + 45, 18 * 60 + 45)


class HistoryRefused(Exception):
    pass


def _refuse_session(now: int) -> None:
    local = datetime.fromtimestamp(now / 1000, ZoneInfo(DEFAULT_TZ))
    if local.weekday() < 5 and BUSY[0] <= local.hour * 60 + local.minute < BUSY[1]:
        raise HistoryRefused("Baixe o histórico fora do pregão (antes das 8h45 ou depois das 18h45). O que já foi baixado está guardado.")


def run_history(source, client, now_ms: Callable[[], int], days: int, log: Callable[[str], None] = print) -> list[tuple[str, int]]:
    now = now_ms()
    _refuse_session(now)
    if source.status() != "ok":
        raise HistoryRefused("Sem conexão com a fonte dos dados. Confira se o MetaTrader 5 está aberto e conectado, ou o login da Nelogica.")
    days = min(days, getattr(source, "max_days", days))
    windows = [(a, min(a + WINDOW_MS, now)) for a in range(now - days * DAY_MS, now, WINDOW_MS)]
    out = []
    for symbol in source.history_symbols():
        total = 0
        try:
            instrument = source.instrument(symbol, fill=True)
            if instrument is None:
                log(f"{symbol}: não existe nesta fonte")
            else:
                client.send("instruments", [instrument])
                pending = windows
                # The first request makes MT5 start downloading; the second pass picks up what was still missing.
                for _ in range(2):
                    empty = []
                    for a, b in pending:
                        _refuse_session(now_ms())
                        bars = source.bars_from(symbol, a, b)
                        if bars:
                            client.send("bars_m1", {"symbol": symbol, "bars": bars})
                            total += len(bars)
                        else:
                            empty.append((a, b))
                    pending = empty
                log(f"{symbol}: {total} candles de 1 minuto")
        except (EngineDown, HistoryRefused):
            raise
        except Exception as e:  # noqa: BLE001 - one broken contract must not lose the others
            log(f"{symbol}: {e}")
        out.append((symbol, total))
    return out
