"""python -m b3_operador demonstrar     shows, with a pretend MetaTrader, what is done with each kind of request
python -m b3_operador ensaiar          works for the bees at the live prices, with a pretend broker, until it is closed"""

import argparse
import json
import sys
import tempfile
import time
from datetime import datetime
from pathlib import Path

from .book import Book
from .ensaio import Rehearsal
from .hours import TZ
from .operator import Operator
from .sim import SimTerminal

START = "2027-01-04T10:00:00"


class Show:
    def __init__(self, folder: Path):
        self.now = round(datetime.fromisoformat(START).replace(tzinfo=TZ).timestamp() * 1000)
        self.folder, self.n = folder, 0
        self.mt5 = SimTerminal(lambda: self.now)
        self.price(140_000)
        (folder / "pedidos").mkdir()
        (folder / "andares.json").write_text(json.dumps({"abelhas": {"bailarina": "estagio", "mola": "escola"}}), "utf-8")
        self.book = Book(folder / "operador.sqlite")
        self.op = Operator(folder, self.mt5, self.book, "SIM-1", lambda: self.now, lambda s: print(f"    {s}"))

    def price(self, bid: float) -> None:
        self.now += 1000
        self.mt5.price("WING27", bid, bid + 5)

    def ask(self, title: str, **over) -> None:
        print(f"\n{title}")
        self.n += 1
        o = {"tipo": "entrar", "id": f"pedido-{self.n:04d}", "abelha": "bailarina", "ativo": "WIN", "contrato": "WING27", "lado": 1, "contratos": 1,
             "preco": 140_005, "stop": 139_500, "alvo": 141_000, "feito": self.now, "validade": self.now + 10_000, **over}
        (self.folder / "pedidos" / "p.json").write_text(json.dumps(o), "utf-8")
        self.op.tick()

    def then(self, title: str, bid: float) -> None:
        if title:
            print(f"  {title}")
        self.price(bid)
        self.op.tick()


def demonstrate() -> None:
    print("Tudo aqui é simulado: nenhum MetaTrader, nenhuma conta, nenhum dinheiro.")
    with tempfile.TemporaryDirectory() as tmp:
        s = Show(Path(tmp))
        s.ask("1. Uma abelha do Estágio pede uma compra")
        s.then("O preço cai até o stop, que está na corretora", 139_500)
        s.price(140_000)
        s.ask("2. O mesmo pedido chega de novo", id="pedido-0001")
        s.ask("3. Uma abelha que ainda está na Escola", abelha="mola")
        s.ask("4. Um pedido sem stop", stop=None)
        s.ask("5. Uma perda que não cabe no dia", stop=137_500)
        s.mt5.demo = False
        s.ask("6. O terminal está em uma conta real")
        s.mt5.demo = True
        s.mt5.lose = "after"
        s.ask("7. A resposta da corretora se perde")
        s.then("Em vez de mandar outra, ele procura a ordem", 140_000)
        print("\n8. O dono aperta o botão de parar")
        (s.folder / "PARAR").touch()
        s.then("", 140_100)
        s.ask("9. Um pedido depois do botão")
        day, _ = s.book.result(s.now)
        print(f"\nPosições abertas: {len(s.mt5.positions())}. Ordens enviadas: {len(s.mt5.sent)}. Resultado do dia: R$ {f'{day:.2f}'.replace('.', ',')}")
        s.book.close()


def rehearse(folder: Path) -> int:
    print("Ensaio com preços ao vivo: corretora simulada, nenhuma conta, nenhum dinheiro.")
    print(f"Pasta: {folder}. Para desligar, feche esta janela.")
    try:
        r = Rehearsal(folder, lambda: time.time_ns() // 1_000_000, lambda s: print(f"{datetime.now(TZ):%H:%M:%S} (Brasília) {s}", flush=True))
    except RuntimeError as err:
        print(err)
        # Opened twice is not a mistake: the first one goes on.
        return 0 if "Já há" in str(err) else 1
    try:
        while True:
            r.step()
            time.sleep(1)
    except KeyboardInterrupt:
        return 0
    finally:
        r.close()


def main() -> int:
    for out in (sys.stdout, sys.stderr):
        out.reconfigure(encoding="utf-8", errors="replace")
    p = argparse.ArgumentParser(prog="b3_operador", description="Operador do Beebots B3. Esta versão só funciona com um MetaTrader simulado.")
    p.add_argument("comando", choices=["demonstrar", "ensaiar"])
    p.add_argument("--pasta", type=Path, default=Path(__file__).resolve().parents[3] / "data" / "b3" / "operador-ensaio", help="a pasta que o motor usa (dentro de B3_DIR)")
    a = p.parse_args()
    if a.comando == "ensaiar":
        return rehearse(a.pasta)
    demonstrate()
    return 0


if __name__ == "__main__":
    sys.exit(main())
