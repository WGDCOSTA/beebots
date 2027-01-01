"""A house with one bee in the demo stage, a pretend MetaTrader and a clock that only moves when told."""

import json
import tempfile
import unittest
from datetime import datetime
from pathlib import Path

from b3_operador.book import Book
from b3_operador.operator import Operator
from b3_operador.sim import SimTerminal

WIN, WDO = "WING27", "WDOG27"


def ms(iso: str) -> int:
    return round(datetime.fromisoformat(iso).timestamp() * 1000)


class Clock:
    def __init__(self, now: int):
        self.now = now

    def __call__(self) -> int:
        return self.now


class House(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)
        self.clock = Clock(ms("2027-01-04T10:00:00-03:00"))
        self.mt5 = SimTerminal(self.clock)
        self.count = 0
        self.floors({"bailarina": "estagio", "ioio": "estagio"})
        self.price(WIN, 140_000)
        self.price(WDO, 5_500)
        self.start()

    def start(self):
        """Also what happens after a crash: a new program over the same folder and the same terminal."""
        if hasattr(self, "op"):
            self.op.book.close()
        self.op = Operator(self.dir, self.mt5, Book(self.dir / "operador.sqlite"), account="SIM-1", clock=self.clock, say=lambda s: None)
        self.addCleanup(self.op.book.close)

    def floors(self, bees):
        (self.dir / "andares.json").write_text(json.dumps({"abelhas": bees}), "utf-8")

    def price(self, symbol, bid):
        self.mt5.price(symbol, bid, bid + (5 if symbol.startswith("WIN") else 0.5))

    def order(self, **over) -> str:
        self.count += 1
        o = {"tipo": "entrar", "id": f"pedido-{self.count:04d}", "abelha": "bailarina", "ativo": "WIN", "contrato": WIN, "lado": 1, "contratos": 1,
             "preco": 140_005, "stop": 139_500, "alvo": 141_000, "feito": self.clock.now, "validade": self.clock.now + 10_000, **over}
        return self.drop({k: v for k, v in o.items() if v != "tirar"})

    def dollar(self, **over) -> str:
        return self.order(**{"abelha": "ioio", "ativo": "WDO", "contrato": WDO, "preco": 5_500.5, "stop": 5_480, "alvo": 5_540, **over})

    def drop(self, o) -> str:
        (self.dir / "pedidos").mkdir(exist_ok=True)
        name = o["id"] if isinstance(o, dict) else "solto"
        (self.dir / "pedidos" / f"{name}.json").write_text(o if isinstance(o, str) else json.dumps(o), "utf-8")
        return name

    def later(self, seconds):
        self.clock.now += round(seconds * 1000)
        for s, q in list(self.mt5.quotes.items()):
            self.mt5.price(s, q.bid, q.ask)

    def enter(self, **over) -> str:
        i = self.order(**over)
        self.op.tick()
        self.assertEqual(self.state(i), "aberta", self.why(i))
        return i

    def state(self, i):
        return self.op.book.order(i)["state"]

    def why(self, i):
        return self.op.book.order(i)["why"]

    def refused(self, i, text):
        self.op.tick()
        self.assertEqual(self.state(i), "recusada")
        self.assertIn(text, self.why(i))
        self.assertEqual(self.mt5.sent, [])

    def events(self, kind):
        return [e["text"] for e in self.op.book.events() if e["kind"] == kind]
