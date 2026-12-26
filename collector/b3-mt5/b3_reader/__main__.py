"""python -m b3_reader                          live quotes and bars
python -m b3_reader historico --dias 1500     download the past (outside trading hours)
python -m b3_reader configurar                 ProfitDLL only: where the library is, activation key and user

The source is MetaTrader 5, or ProfitDLL with --fonte profit (or the environment variable B3_FONTE=profit)."""

import argparse
import getpass
import json
import os
import socket
import sys
import time
from collections.abc import Callable
from datetime import datetime
from pathlib import Path

from .app import Reader
from .client import EngineClient, EngineDown, pc_now_ms
from .history import HistoryRefused, run_history


def log(text: str) -> None:
    print(f"{datetime.now():%H:%M:%S} {text}", flush=True)


def only_copy(port: int) -> socket.socket | None:
    """Held for the life of the process. The system frees it even after a crash, unlike a lock file."""
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            s.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        s.bind(("127.0.0.1", port))
    except OSError:
        s.close()
        return None
    return s


def configure_profit(folder: Path, ask: Callable[[str], str], exists: Callable[[str], bool]) -> None:
    dll = ask("Caminho completo do arquivo ProfitDLL.dll da pasta Win64: ").strip().strip('"')
    if not exists(dll):
        raise ValueError("Não encontrei esse arquivo. Use o ProfitDLL.dll da pasta Win64, depois de descompactar o ProfitDLL.zip.")
    data = {"dll": dll, "key": ask("Chave de ativação da ProfitDLL: ").strip(), "user": ask("Usuário da Nelogica: ").strip()}
    folder.mkdir(parents=True, exist_ok=True)
    with open(os.open(folder / "profit.json", os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as f:
        json.dump(data, f)


def load_profit(folder: Path) -> dict | None:
    try:
        data = json.loads((folder / "profit.json").read_text("utf-8"))
        return {k: str(data[k]) for k in ("dll", "key", "user")}
    except (OSError, ValueError, KeyError):
        return None


def open_profit(folder: Path, block: bool):
    """Asks for the Nelogica password in this window. It is used once and never stored."""
    cfg = load_profit(folder)
    if cfg is None:
        log("Configure a ProfitDLL primeiro: python -m b3_reader configurar --fonte profit")
        return None
    if os.name != "nt":
        log("A ProfitDLL só existe para Windows.")
        return None
    from .profit_dll import ProfitDll, load
    from .profit_source import ProfitSource

    source = ProfitSource(ProfitDll(load(cfg["dll"])), pc_now_ms, time.sleep, block=block)
    refused = source.connect(cfg["key"], cfg["user"], getpass.getpass("Senha da Nelogica (a mesma do Profit; ela não será gravada): "))
    if refused:
        log(f"{refused} Corrija e abra o leitor de novo.")
        return None
    return source


def main() -> int:
    ap = argparse.ArgumentParser(prog="b3_reader", description="Leitor de cotações para o Beebots B3. Somente consulta.")
    ap.add_argument("modo", nargs="?", choices=["ao-vivo", "historico", "configurar"], default="ao-vivo")
    ap.add_argument("--fonte", choices=["mt5", "profit"], default=os.environ.get("B3_FONTE") or "mt5")
    ap.add_argument("--dias", type=int, default=1500)
    args = ap.parse_args()

    folder = Path(os.environ.get("B3_DIR") or Path(__file__).resolve().parents[3] / "data" / "b3")
    if args.modo == "configurar":
        try:
            configure_profit(folder, input, os.path.isfile)
        except ValueError as e:
            log(str(e))
            return 1
        log("Configuração da ProfitDLL gravada. A senha será pedida a cada abertura do leitor.")
        return 0
    try:
        token = json.loads((folder / "auth.json").read_text("utf-8"))["ingestToken"]
    except (OSError, ValueError, KeyError):
        log("Crie a senha primeiro: pnpm b3:cli senha")
        return 1
    port = int(os.environ.get("B3_PORT") or 8095)
    client = EngineClient(f"http://127.0.0.1:{port}", token)
    lock = only_copy(port + 1) if args.modo == "ao-vivo" else None
    if args.modo == "ao-vivo" and lock is None:
        log("O leitor já está aberto em outra janela.")
        return 0

    if args.fonte == "profit":
        source = open_profit(folder, block=args.modo == "historico")
        if source is None:
            return 1
    else:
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
    finally:
        if args.fonte == "profit":
            source.close()


if __name__ == "__main__":
    sys.exit(main())
