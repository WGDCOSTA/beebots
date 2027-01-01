import unittest
from datetime import date

from b3_reader.app import Reader
from b3_reader.contracts import listed
from b3_reader.history import HistoryRefused, run_history
from b3_reader.profit_source import NotReady, ProfitSource

from .fakes import MINUTE, STOCKS, Clock, FakeEngine
from .util import ms

NOON = ms("2026-12-28T12:00:30-03:00")
BRT = 3 * 3_600_000


class FakeDll:
    """A market with one trade a second in every subscribed ticker, and history that arrives when told to."""

    def __init__(self, clock):
        self.clock = clock
        self.logins = 0
        self.after_login = [(0, 0), (2, 4), (3, 0)]
        self.subscribed: dict[str, str] = {}
        self.requests: list[tuple[str, str, str, str]] = []
        self.auto = True
        self.code = 0
        self.book = {0: (99.0, False), 1: (101.0, False)}
        self.depth = {0: [(99.0, 5, 2), (98.0, 7, 3)], 1: [(101.0, 4, 1)]}
        self.volume = lambda ticker, ts: 1
        self.step = 1000

    def connect(self, key, user, secret, on):
        self.logins += 1
        self.on = on
        for s in self.after_login:
            on.state(*s)
        return 0

    def subscribe(self, ticker, exchange):
        self.subscribed[ticker] = exchange
        return 0

    def top(self, ticker, exchange, side):
        return self.book.get(side)

    def levels(self, ticker, exchange, side, most):
        return None if self.book.get(side, (0, True))[1] else self.depth[side][:most]

    def request_history(self, ticker, exchange, start, end):
        self.requests.append((ticker, exchange, start, end))
        if self.auto and not self.code:
            self.deliver(self.requests[-1])
        return self.code

    def deliver(self, req, last=True):
        ticker, _, start, end = req
        parse = lambda s: ms(f"{s[6:10]}-{s[3:5]}-{s[:2]}T{s[11:]}Z")  # noqa: E731
        for i, t in enumerate(range(parse(start), parse(end) + 1, self.step)):
            q = self.volume(ticker, t + BRT)
            if q:
                self.on.history(ticker, t, 100.0 + i % 7, q, i, 2, False, False)
        if last:
            self.on.progress(ticker, 100)

    def tick(self, price=100.0, kind=2, edit=False):
        for t in self.subscribed:
            self.on.trade(t, self.clock.now - BRT - 200, price, 1, self.clock.now // 1000, kind, edit)

    def close(self):
        pass


class ListedTest(unittest.TestCase):
    def test_contracts_and_expiries(self):
        d = date
        self.assertEqual(listed("WIN", d(2026, 12, 28), 2), [("WING27", d(2027, 2, 17)), ("WINJ27", d(2027, 4, 14))])
        self.assertEqual(listed("WIN", d(2026, 12, 16), 1), [("WING27", d(2027, 2, 17))])
        self.assertEqual(listed("WDO", d(2026, 12, 28), 2), [("WDOF27", d(2027, 1, 4)), ("WDOG27", d(2027, 2, 1))])
        self.assertEqual(listed("WDO", d(2026, 12, 28), 1, back_days=30)[0], ("WDOZ26", d(2026, 12, 1)))


class SourceTest(unittest.TestCase):
    def setUp(self):
        self.clock = Clock(NOON)
        self.dll = FakeDll(self.clock)
        self.source = ProfitSource(self.dll, self.clock, self.clock.sleep)

    def connect(self):
        self.assertIsNone(self.source.connect("k", "u", "s"))

    def test_connects_once_and_reports_state(self):
        self.connect()
        self.assertEqual(self.source.status(), "ok")
        self.dll.on.state(2, 1)
        self.assertEqual(self.source.status(), "not_connected")
        self.dll.on.state(2, 4)
        self.assertEqual(self.source.status(), "ok")
        self.assertEqual(self.dll.logins, 1)

    def test_a_refused_login_is_explained_and_never_repeated(self):
        for state, text in (((0, 2), "Senha"), ((0, 1), "Usuário"), ((0, 3), "bloqueada"), ((3, 1), "ativação")):
            self.dll.after_login = [state]
            before = self.dll.logins
            source = ProfitSource(self.dll, self.clock, self.clock.sleep)
            self.assertIn(text, source.connect("k", "u", "s"))
            source.status()
            self.assertEqual(self.dll.logins, before + 1)

    def test_quote_joins_last_trade_and_top_of_book(self):
        self.connect()
        self.assertIsNone(self.source.quote("PETR4"))
        self.assertEqual(self.dll.subscribed, {"PETR4": "B"})
        self.dll.tick(41.5)
        self.assertEqual(self.source.quote("PETR4"), {"symbol": "PETR4", "ts": NOON - 200, "bid": 99.0, "ask": 101.0, "last": 41.5, "volume": 1.0})
        self.dll.book = {0: (100.0, True), 1: (100.0, True)}
        self.assertEqual([self.source.quote("PETR4")[k] for k in ("bid", "ask")], [0.0, 0.0])
        self.dll.book = {}
        self.assertEqual(self.source.quote("PETR4")["bid"], 0.0)

    def test_ignores_trades_that_did_not_happen_in_the_session_book(self):
        self.connect()
        self.source.quote("WING27")
        self.assertEqual(self.dll.subscribed, {"WING27": "F"})
        self.dll.tick(50.0, kind=8)
        self.dll.tick(50.0, edit=True)
        self.assertIsNone(self.source.quote("WING27"))

    def test_daily_limits(self):
        self.connect()
        self.dll.on.daily("WING27", "28/12/2026 11:59:00.000", 170000.0, 150000.0)
        i = self.source.instrument("WING27")
        self.assertEqual((i["pointValue"], i["tickSize"], i["lot"], i["limitLow"], i["limitHigh"]), (0.2, 5.0, 1.0, 150000.0, 170000.0))
        self.dll.on.daily("WING27", "23/12/2026 18:00:00.000", 1.0, 1.0)
        self.assertIsNone(self.source.instrument("WING27")["limitLow"])

    def test_builds_bars_from_history_in_any_order(self):
        self.connect()
        self.dll.auto = False
        a = ms("2026-12-28T10:00:00-03:00")
        with self.assertRaises(NotReady):
            self.source.bars_from("PETR4", a, a + 2 * MINUTE)
        h = lambda sec, price, n: self.dll.on.history("PETR4", a - BRT + sec * 1000, price, 100, n, 2, False, False)  # noqa: E731
        for args in ((59, 12.0, 9), (1, 10.0, 1), (1, 11.0, 2), (30, 9.0, 5), (61, 20.0, 10), (500, 1.0, 11)):
            h(*args)
        self.dll.on.progress("PETR4", 100)
        with self.assertRaises(NotReady):
            self.source.bars_from("PETR4", a, a + 2 * MINUTE)
        self.clock.now += 3000
        self.assertEqual(self.source.bars_from("PETR4", a, a + 2 * MINUTE), [
            {"ts": a, "o": 10.0, "h": 12.0, "l": 9.0, "c": 12.0, "vol": 400.0, "trades": 4},
            {"ts": a + MINUTE, "o": 20.0, "h": 20.0, "l": 20.0, "c": 20.0, "vol": 100.0, "trades": 1},
        ])
        self.assertEqual(self.dll.requests, [("PETR4", "B", "28/12/2026 10:00:00", "28/12/2026 10:01:59")])

    def test_asks_again_when_history_stalls_or_is_refused(self):
        self.connect()
        self.dll.auto = False
        a = NOON - 10 * MINUTE
        for wait in (0, 60_000, 70_000):
            self.clock.now += wait
            with self.assertRaises(NotReady):
                self.source.bars_from("PETR4", a, a + MINUTE)
        self.assertEqual(len(self.dll.requests), 2)
        self.dll.code = -5
        with self.assertRaisesRegex(RuntimeError, "histórico"):
            self.source.bars_from("VALE3", a, a + MINUTE)

    def test_picks_volume_from_the_last_session(self):
        self.connect()
        # Friday 25 was Christmas and Thursday 24 had no session: the last one was Wednesday 23.
        wed = ms("2026-12-23T00:00:00-03:00")
        self.dll.volume = lambda t, ts: {"WING27": 9, "WINJ27": 1}.get(t, 0) if wed <= ts < wed + 86_400_000 else 0
        for _ in range(20):
            got = self.source.candidates("WIN", date(2026, 12, 28))
            self.clock.now += 5000
        self.assertEqual([(c.symbol, c.loaded) for c in got], [("WING27", True), ("WINJ27", True)])
        self.assertGreater(got[0].prev_volume, got[1].prev_volume)
        self.assertGreater(got[1].prev_volume, 0)


class LiveTest(unittest.TestCase):
    def setUp(self):
        self.clock = Clock(NOON)
        self.dll = FakeDll(self.clock)
        self.source = ProfitSource(self.dll, self.clock, self.clock.sleep)
        self.source.connect("k", "u", "s")
        self.engine = FakeEngine()
        self.logs = []
        self.reader = Reader(self.source, self.engine, self.clock, self.clock.sleep, self.logs.append)

    def run_for(self, seconds):
        end = self.clock.now + seconds * 1000
        while self.clock.now < end:
            self.dll.tick()
            self.reader.step()
            self.clock.now += 1000

    def assertNoGap(self, start):
        for s in ("WING27", "PETR4"):
            have = self.engine.bars[s]
            self.assertEqual([t for t in range(start // MINUTE * MINUTE, self.clock.now - 3 * MINUTE, MINUTE) if t not in have], [], s)

    def test_live_loop_with_the_same_reader(self):
        self.run_for(6 * 60)
        self.assertEqual(self.engine.active, {"WIN": "WING27", "WDO": "WDOF27"})
        self.assertEqual(len(self.engine.of("quotes")[-1]), 7)
        self.assertEqual(self.engine.of("status")[-1]["source"], "profit")
        self.assertNoGap(ms("2026-12-28T09:00:00-03:00"))
        full = next(b for d in reversed(self.engine.of("bars_m1")) if d["symbol"] == "PETR4" for b in d["bars"])
        self.assertEqual(full["trades"], 60)

    def test_fills_the_hole_after_a_lost_connection(self):
        self.run_for(5 * 60)
        self.dll.on.state(2, 0)
        for _ in range(20 * 60):  # no trades meanwhile
            self.reader.step()
            self.clock.now += 1000
        self.dll.on.state(2, 4)
        self.run_for(5 * 60)
        self.assertNoGap(NOON)

    def test_fills_the_hole_after_the_computer_slept(self):
        self.run_for(5 * 60)
        self.clock.now += 47 * MINUTE
        self.run_for(5 * 60)
        self.assertNoGap(NOON)

    def test_a_minute_seen_only_in_part_is_never_sent(self):
        self.run_for(5 * 60)
        for d in self.engine.of("bars_m1"):
            for b in d["bars"]:
                self.assertGreaterEqual(b["trades"], 59, (d["symbol"], b))


class AggressionTest(unittest.TestCase):
    def test_history_and_live_trades_join(self):
        clock = Clock(NOON)
        dll = FakeDll(clock)
        source = ProfitSource(dll, clock, clock.sleep)
        source.connect("k", "u", "s")
        source.quote("WING27")
        for _ in range(6 * 60):
            clock.now += 1000
            now = clock.now - BRT - 200
            for n, kind in ((1, 2), (2, 3), (3, 3), (4, 13), (5, 8)):  # RLP names no aggressor; over the counter is not in the book
                dll.on.trade("WING27", now, 100.0, 1, n, kind, False)
        end = clock.now // 10_000 * 10_000 - 10_000
        start = end - 5 * MINUTE - 30_000
        got = None
        for _ in range(20):
            try:
                got = source.aggression_from("WING27", start, end)
                break
            except NotReady:
                clock.now += 1000
        self.assertEqual([s["ts"] for s in got], list(range(start, end, 10_000)))
        self.assertEqual({k: got[-1][k] for k in ("buy", "sell", "other", "price")}, {"buy": 10.0, "sell": 20.0, "other": 10.0, "price": 100.0})
        self.assertEqual(got[0]["sell"], 0.0)  # the stand-in's history has only buys


class TapeTest(unittest.TestCase):
    def setUp(self):
        self.clock = Clock(NOON)
        self.dll = FakeDll(self.clock)
        self.source = ProfitSource(self.dll, self.clock, self.clock.sleep)
        self.source.connect("k", "u", "s")

    def trade(self, price, quantity, kind, buyer, seller, ms_ago=200):
        self.dll.on.trade("WING27", self.clock.now - BRT - ms_ago, price, quantity, 1, kind, False, buyer, seller)

    def test_names_the_broker_that_hit(self):
        self.assertEqual(self.source.tape("WING27"), [])
        self.trade(100.0, 2, 2, 3, 8)
        self.trade(105.0, 1, 2, 3, 85)
        self.trade(105.0, 1, 2, 85, 8)
        self.trade(100.0, 4, 3, 3, 8)
        self.trade(100.0, 9, 13, 3, 3)
        self.trade(100.0, 1, 2, 0, 0, 100)
        got = self.source.tape("WING27")
        self.assertEqual([(o["side"], o["quantity"], o["from"], o["to"], o["trades"], o["broker"]) for o in got], [
            (1, 3, 100.0, 105.0, 2, 3), (1, 1, 105.0, 105.0, 1, 85), (-1, 4, 100.0, 100.0, 1, 8), (0, 9, 100.0, 100.0, 1, None), (1, 1, 100.0, 100.0, 1, None)])
        self.assertEqual(self.source.tape("WING27"), [])

    def test_the_book_and_the_auction(self):
        self.assertEqual(self.source.book("WING27"), {"bids": [[99.0, 5, 2], [98.0, 7, 3]], "asks": [[101.0, 4, 1]]})
        self.dll.book = {0: (100.0, True), 1: (100.0, True)}
        self.assertIsNone(self.source.book("WING27"))


class HistoryTest(unittest.TestCase):
    def test_history_waits_for_the_data_and_stays_within_30_days(self):
        clock = Clock(ms("2026-12-28T21:00:00-03:00"))
        dll = FakeDll(clock)
        dll.step = 600_000
        source = ProfitSource(dll, clock, clock.sleep, block=True)
        source.connect("k", "u", "s")
        engine = FakeEngine()
        n = dict(run_history(source, engine, clock, 1500, lambda _: None))
        self.assertEqual(list(n), ["WDOZ26", "WDOF27", "WDOG27", "WINZ26", "WING27", "WINJ27", *STOCKS] if list(n)[0].startswith("WDO") else ["WINZ26", "WING27", "WINJ27", "WDOZ26", "WDOF27", "WDOG27", *STOCKS])
        self.assertTrue(all(n.values()), n)
        self.assertEqual(dll.subscribed, {})
        self.assertGreaterEqual(min(ms(f"{r[2][6:10]}-{r[2][3:5]}-{r[2][:2]}T{r[2][11:]}-03:00") for r in dll.requests), clock.now - 30 * 86_400_000)

    def test_history_gives_up_on_a_silent_server(self):
        clock = Clock(ms("2026-12-28T21:00:00-03:00"))
        dll = FakeDll(clock)
        dll.auto = False
        source = ProfitSource(dll, clock, clock.sleep, block=True)
        source.connect("k", "u", "s")
        with self.assertRaisesRegex(TimeoutError, "Nelogica"):
            source.bars_from("PETR4", clock.now - 86_400_000, clock.now)
        self.assertTrue(HistoryRefused)
