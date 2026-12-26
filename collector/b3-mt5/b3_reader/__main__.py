"""python -m b3_reader                          live quotes and bars
python -m b3_reader historico --dias 1500     download the past (outside trading hours)"""

import argparse
import json
import os
import sys
import time
from datetime import datetime
from pathlib import Path

from .app import Reader
from .client import EngineClient, EngineDown, pc_now_ms
from .history import HistoryRefused, run_history


def log(text: str) -> None:
    print(f"{datetime.now():%H:%M:%S} {text}", flush=True)


def main() -> int:
    ap = argparse.ArgumentParser(prog="b3_reader", description="Leitor do MetaTrader 5 para o Beebots B3. Somente consulta.")
    ap.add_argument("modo", nargs="?", choices=["ao-vivo", "historico"], default="ao-vivo")
    ap.add_argument("--dias", type=int, default=1500)
    args = ap.parse_args()

    folder = Path(os.environ.get("B3_DIR") or Path(__file__).resolve().parents[3] / "data" / "b3")
    try:
        token = json.loads((folder / "auth.json").read_text("utf-8"))["ingestToken"]
    except (OSError, ValueError, KeyError):
        log("Crie a senha primeiro: pnpm b3:cli senha")
        return 1
    client = EngineClient(f"http://127.0.0.1:{int(os.environ.get('B3_PORT') or 8095)}", token)

    try:
        from .mt5_source import Mt5Source
    except ImportError:
        log("O pacote MetaTrader5 não está instalado. Ele só existe para Windows; rode scripts/b3/instalar.ps1.")
        return 1
    source = Mt5Source(path=os.environ.get("B3_MT5_PATH") or None)

    try:
        if args.modo == "historico":
            run_history(source, client, pc_now_ms, args.dias, log)
            return 0
        reader = Reader(source, client, pc_now_ms, time.sleep, log)
        log("Leitor ligado. Somente consulta: não envia ordens. Feche esta janela para parar.")
        while True:
            started = time.monotonic()
            reader.step()
            time.sleep(max(0.0, 1 - (time.monotonic() - started)))
    except (HistoryRefused, EngineDown) as e:
        log(str(e))
        return 1
    except KeyboardInterrupt:
        return 0


if __name__ == "__main__":
    sys.exit(main())
