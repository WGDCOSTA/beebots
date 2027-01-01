"""End to end against the real engine, which is stopped and restarted halfway: python3 -m tests.e2e_fake (from collector/b3-mt5)."""

import json
import os
import signal
import sqlite3
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from b3_reader.app import Reader
from b3_reader.client import EngineClient, EngineDown, pc_now_ms
from b3_reader.contracts import spec_of

from .fakes import FakeSource

ROOT = Path(__file__).resolve().parents[3]
PORT = 8397


class LiveClock:
    now = property(lambda self: pc_now_ms())


class Source(FakeSource):
    def instrument(self, symbol, fill=False):
        point, tick, lot = spec_of(symbol)
        return {"symbol": symbol, "pointValue": point, "tickSize": tick, "lot": lot, "expiresAt": None, "limitLow": None, "limitHigh": None}

    def bars_from(self, symbol, start, end):
        return [{"ts": b["ts"], "o": 10.0, "h": 11.0, "l": 9.0, "c": 10.5, "vol": 5.0, "trades": 2} for b in super().bars_from(symbol, start, end)]

    def book(self, symbol):
        return {"bids": [[10.0, 5, 2]], "asks": [[15.0, 4, None]]}

    def tape(self, symbol):
        return [{**super().tape(symbol)[0], "from": 10.0, "to": 15.0}]


def main() -> int:
    with tempfile.TemporaryDirectory() as folder:
        env = {**os.environ, "B3_DIR": folder, "B3_PORT": str(PORT)}
        tsx = str(ROOT / "node_modules" / ".bin" / "tsx")
        subprocess.run([tsx, "-e", f"import('{ROOT}/src/b3/auth.ts').then((m) => m.writeAuth({json.dumps(folder)}, 'senha-de-teste'))"], check=True, cwd=ROOT, env=env)
        token = json.loads(Path(folder, "auth.json").read_text())["ingestToken"]
        client = EngineClient(f"http://127.0.0.1:{PORT}", token)

        def engine():
            p = subprocess.Popen([tsx, "src/b3/main.ts"], cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
            for _ in range(100):
                try:
                    client.state()
                    return p
                except EngineDown:
                    time.sleep(0.1)
            raise RuntimeError("engine did not start")

        logs: list[str] = []
        source = Source(LiveClock())
        reader = Reader(source, client, pc_now_ms, time.sleep, logs.append)

        def run(seconds):
            end = time.monotonic() + seconds
            while time.monotonic() < end:
                reader.step()
                time.sleep(0.2)

        proc = engine()
        try:
            # Hold back the newest minutes, so there is something left to deliver after the restart.
            cut = pc_now_ms() - 10 * 60_000
            symbols = ["WING27", "WDOF27", "PETR4", "VALE3", "ITUB4", "BBDC4", "BBAS3"]
            source.hidden = {s: (cut, 10**15) for s in symbols}
            run(4)
            before = client.state()
            os.killpg(proc.pid, signal.SIGKILL)
            proc.wait()
            source.hidden = {}
            run(2)
            proc = engine()
            run(5)
            after = client.state()
        finally:
            os.killpg(proc.pid, signal.SIGTERM)
            proc.wait()
        refused = sqlite3.connect(Path(folder, "b3.sqlite")).execute("SELECT reason FROM rejects WHERE kind = 'tape'").fetchall()
    ok = (
        sorted(before["lastBar"]) == sorted(symbols)
        and all(after["lastBar"][s] > before["lastBar"][s] for s in symbols)
        and after["active"] == before["active"] == {"WIN": "WING27", "WDO": "WDOF27"}
        and not refused
        and not any("recusou" in x or "inesperada" in x for x in logs)
    )
    print("\n".join(logs))
    print("OK" if ok else f"FALHOU: {before} -> {after}")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
