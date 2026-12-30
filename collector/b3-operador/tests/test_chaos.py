"""Hundreds of made-up mornings where things fail at random. Whatever happens, four promises hold."""

import random
from collections import Counter

from .util import WDO, WIN, House


class ChaosTest(House):
    def morning(self, seed: int) -> int:
        r = random.Random(seed)
        self.setUp()
        m, bid, entries, bare = self.mt5, {WIN: 140_000.0, WDO: 5_500.0}, [], 0
        for _ in range(40):
            m.down = r.random() < 0.1
            m.lose = r.choice([None, None, None, "before", "after"])
            m.lose_close = r.choice([0, 0, 0, 1, 2])
            m.drop_stop, m.no_change, m.lose_change = (r.random() < 0.15 for _ in range(3))
            m.refuse = "leilão" if r.random() < 0.05 else None
            for s, step in ((WIN, 5), (WDO, 0.5)):
                bid[s] += step * r.randint(-40, 40)
                self.price(s, bid[s])
            a = r.random()
            side = r.choice([1, -1])
            if a < 0.3:
                entries.append(self.order(lado=side, preco=bid[WIN], stop=bid[WIN] - side * 5 * r.randint(-5, 200), alvo=None))
            elif a < 0.6:
                entries.append(self.dollar(lado=side, preco=bid[WDO], stop=bid[WDO] - side * 0.5 * r.randint(-5, 60), alvo=None))
            elif a < 0.7 and entries:
                self.count += 1
                self.drop({"tipo": "sair", "id": f"pedido-{self.count:04d}", "entrada": r.choice(entries)})
            elif a < 0.75 and entries:
                self.order(id=r.choice(entries))
            if r.random() < 0.05:
                self.start()
            if r.random() < 0.05:
                self.op.rearm()
            self.op.tick()
            # 1. No request is ever sent twice, and nobody holds more than one contract.
            self.assertLessEqual(max(Counter(x.comment for x in m.sent).values(), default=0), 1)
            self.assertTrue(all(p.volume == 1 for p in m._open.values()))
            # 2. Nothing stays without a stop while the terminal answers.
            naked = [p for p in m._open.values() if p.stop is None]
            bare = bare + 1 if naked and not m.down and not m.lose_change and m.lose_close == 0 else 0
            self.assertLess(bare, 4, "a position without a stop")
            self.clock.now += r.randint(500, 9_000)
        # 3. Once the terminal is back, the button leaves nothing open.
        m.down = m.no_change = m.lose_change = m.drop_stop = False
        m.lose_close, m.lose, m.refuse = 0, None, None
        (self.dir / "PARAR").touch()
        for _ in range(4):
            self.op.tick()
            self.later(4)
        self.assertEqual((m.positions(), self.op.book.open()), ([], []))
        # 4. The book says what the broker did.
        done = Counter(d.comment for d in m._deals if d.way == "in")
        self.assertEqual({o["id"] for o in self.op.book.closed()}, set(done))
        return len(done)

    def test_mornings(self):
        self.assertGreater(sum(self.morning(seed) for seed in range(100)), 200)
