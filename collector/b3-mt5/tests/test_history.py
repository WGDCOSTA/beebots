import unittest
from datetime import date
from types import SimpleNamespace

from .fakes import MINUTE, STOCKS, Clock, FakeEngine, FakeSource, install_fake_mt5, symbol_info
from .util import ms

mt5 = install_fake_mt5()

from b3_reader.history import HistoryRefused, run_history  # noqa: E402
from b3_reader.mt5_source import Mt5Source  # noqa: E402

NIGHT = ms("2026-12-28T21:00:00-03:00")


class HistoryTest(unittest.TestCase):
    def setUp(self):
        self.clock = Clock(NIGHT)
        self.source = FakeSource(self.clock)
        self.source.first_bar = NIGHT - 12 * 1440 * MINUTE
        self.engine = FakeEngine()

    def run_it(self, days=20):
        return dict(run_history(self.source, self.engine, self.clock, days, lambda _: None))

    def test_sends_everything_instrument_first(self):
        n = self.run_it()
        self.assertEqual(set(n), {"WINZ26", "WIN$N", *STOCKS})
        self.assertEqual(n["PETR4"], len(self.engine.bars["PETR4"]))
        self.assertGreater(n["PETR4"], 11 * 1440)
        self.assertEqual(self.engine.sent[0][0], "instruments")
        self.assertLessEqual(max(len(d["bars"]) for d in self.engine.of("bars_m1")), 5000)
        self.assertFalse(any("active" in x for _, _, x in self.engine.sent))

    def test_goes_on_after_a_failure(self):
        self.source.broken = {"WINZ26"}
        n = self.run_it()
        self.assertEqual(n["WINZ26"], 0)
        self.assertGreater(n["PETR4"], 0)

    def test_asks_again_for_windows_mt5_was_still_downloading(self):
        real, seen = self.source.bars_from, set()

        def slow(symbol, a, b):
            if (symbol, a) not in seen:
                seen.add((symbol, a))
                return []
            return real(symbol, a, b)

        self.source.bars_from = slow
        self.assertGreater(self.run_it()["PETR4"], 11 * 1440)

    def test_refuses_market_hours(self):
        for when, ok in (("2026-12-28T08:44:59", True), ("2026-12-28T08:45:00", False), ("2026-12-28T18:44:59", False), ("2026-12-28T18:45:00", True), ("2026-12-27T12:00:00", True)):
            self.clock.now = ms(when + "-03:00")
            if ok:
                self.run_it(1)
            else:
                with self.assertRaises(HistoryRefused):
                    self.run_it(1)

    def test_stops_when_the_session_is_about_to_open(self):
        self.clock.now = ms("2026-12-28T08:40:00-03:00")
        real = self.source.bars_from

        def slow(symbol, a, b):
            self.clock.now += 2 * MINUTE
            return real(symbol, a, b)

        self.source.bars_from = slow
        with self.assertRaises(HistoryRefused):
            self.run_it()
        self.assertLess(self.clock.now, ms("2026-12-28T08:50:00-03:00"))

    def test_needs_mt5(self):
        self.source.mt5 = "not_connected"
        with self.assertRaises(HistoryRefused):
            self.run_it()


BRT = 3 * 3_600_000
A = ms("2026-12-28T10:00:00-03:00")


def tick(sec, flags, volume, last=168000.0):
    server = A - BRT + round(sec * 1000)
    return {"time": server // 1000, "time_msc": server, "bid": 1.0, "ask": 2.0, "last": last, "volume": int(volume), "volume_real": float(volume), "flags": flags}


class Mt5SourceTest(unittest.TestCase):
    def setUp(self):
        mt5.infos, mt5.daily, mt5.up, mt5.connected, mt5.tick, mt5.minutes = {}, {}, True, True, None, None
        mt5.asked.clear()
        self.open = True
        self.source = Mt5Source(running=lambda: self.open)

    def test_reads_the_contract_spec(self):
        mt5.infos["WING27"] = symbol_info(expiration_time=ms("2027-02-17T18:00:00Z") // 1000, session_price_limit_min=150000.0, session_price_limit_max=170000.0)
        self.assertEqual(self.source.instrument("WING27"), {
            "symbol": "WING27", "pointValue": 0.2, "tickSize": 5.0, "lot": 1.0,
            "expiresAt": ms("2027-02-17T18:00:00-03:00"), "limitLow": 150000.0, "limitHigh": 170000.0,
        })
        self.assertIsNone(self.source.instrument("WINJ27"))

    def test_fills_a_zeroed_expired_spec_only_for_history(self):
        mt5.infos["WINZ26"] = symbol_info("WINZ26", trade_tick_value=0.0)
        self.assertEqual(self.source.instrument("WINZ26", fill=True)["pointValue"], 0.2)
        with self.assertRaisesRegex(ValueError, "trade_tick_value"):
            self.source.instrument("WINZ26")

    def test_does_not_hide_a_wrong_spec_in_history(self):
        mt5.infos["WINZ26"] = symbol_info("WINZ26", trade_tick_value=50.0)
        self.assertEqual(self.source.instrument("WINZ26", fill=True)["pointValue"], 10.0)

    def test_missing_mt5_field_names_the_field(self):
        info = symbol_info()
        del info.volume_min
        mt5.infos["WING27"] = info
        with self.assertRaisesRegex(ValueError, "volume_min"):
            self.source.instrument("WING27")

    def test_candidates_use_the_previous_session(self):
        day = lambda iso, vol: {"time": ms(iso + "T00:00:00Z") // 1000, "real_volume": vol}  # noqa: E731
        exp = lambda iso: ms(iso + "T18:00:00Z") // 1000  # noqa: E731
        mt5.infos = {
            "WINZ26": symbol_info("WINZ26", expiration_time=exp("2026-12-16")),
            "WING27": symbol_info("WING27", expiration_time=exp("2027-02-17")),
            "WIN$N": symbol_info("WIN$N"),
        }
        mt5.daily["WING27"] = [day("2026-12-23", 70), day("2026-12-28", 3)]
        got = self.source.candidates("WIN", date(2026, 12, 28))
        self.assertEqual([(c.symbol, c.prev_volume) for c in got], [("WING27", 70.0)])

    def test_candidates_say_which_ones_have_not_loaded(self):
        day = lambda iso, vol: {"time": ms(iso + "T00:00:00Z") // 1000, "real_volume": vol}  # noqa: E731
        exp = lambda iso: ms(iso + "T18:00:00Z") // 1000  # noqa: E731
        mt5.infos = {n: symbol_info(n, expiration_time=exp(d)) for n, d in (("WING27", "2027-02-17"), ("WINJ27", "2027-04-14"), ("WINM27", "2027-06-16"))}
        mt5.daily = {"WING27": [day("2026-12-22", 70)], "WINJ27": [day("2026-12-23", 9)]}
        got = self.source.candidates("WIN", date(2026, 12, 28))
        self.assertEqual([(c.symbol, c.prev_volume, c.loaded) for c in got], [("WING27", 70.0, False), ("WINJ27", 9.0, True), ("WINM27", 0.0, False)])

    def test_never_opens_mt5_by_itself(self):
        self.open = False
        self.assertEqual(self.source.status(), "not_running")
        self.assertEqual(mt5.asked, [])
        self.open = True
        self.assertEqual(self.source.status(), "ok")

    def test_quote_time_is_converted(self):
        self.assertIsNone(self.source.quote("PETR4"))
        mt5.tick = symbol_info(time_msc=ms("2026-12-28T12:00:00Z") + 5, bid=1, ask=2, last=1.5, volume=100, volume_real=200.0)
        self.assertEqual(self.source.quote("PETR4"), {"symbol": "PETR4", "ts": ms("2026-12-28T12:00:00-03:00") + 5, "bid": 1.0, "ask": 2.0, "last": 1.5, "volume": 200.0})

    def test_asks_for_bars_in_server_time(self):
        a, b = ms("2026-12-28T12:00:00-03:00"), ms("2026-12-28T12:05:00-03:00")
        self.assertEqual(self.source.bars_from("PETR4", a, b), [])
        self.assertEqual(mt5.asked[-1], ("range", ms("2026-12-28T12:00:00Z") // 1000, ms("2026-12-28T12:05:00Z") // 1000))

    def test_adds_up_who_hit_by_ten_seconds(self):
        mt5.ticks = [
            tick(-1, 32 | 24, 99),  # before
            tick(0, 32 | 24, 5), tick(3, 64 | 24, 2, 167995.0), tick(4, 6, 50),  # only the book moved
            tick(9.9, 24, 1), tick(12, 32 | 64 | 24, 4), tick(13, 32, 3, 168005.0),
            tick(20, 32 | 24, 99),  # after
        ]
        self.assertEqual(self.source.aggression_from("WING27", A, A + 20_000), [
            {"ts": A, "buy": 5.0, "sell": 2.0, "other": 1.0, "price": 168000.0},
            {"ts": A + 10_000, "buy": 3.0, "sell": 0.0, "other": 4.0, "price": 168005.0},
        ])
        self.assertEqual(mt5.asked[-1], ("ticks", (A - BRT) // 1000, (A - BRT) // 1000 + 20))

    def test_no_answer_is_not_a_quiet_market(self):
        mt5.ticks = None
        with self.assertRaises(RuntimeError):
            self.source.aggression_from("WING27", A, A + 20_000)
        mt5.ticks = []
        self.assertEqual(self.source.aggression_from("WING27", A, A + 20_000), [])

    def test_reads_the_book_best_first(self):
        level = lambda kind, price, q: SimpleNamespace(type=kind, price=price, volume=int(q), volume_dbl=float(q))  # noqa: E731
        mt5.levels = (level(1, 168010.0, 7), level(1, 168005.0, 4), level(3, 0.0, 9), level(2, 168000.0, 5), level(2, 167995.0, 0), level(2, 167990.0, 6))
        self.assertEqual(self.source.book("WING27"), {"bids": [[168000.0, 5.0, None], [167990.0, 6.0, None]], "asks": [[168005.0, 4.0, None], [168010.0, 7.0, None]]})
        self.source.book("WING27")
        self.assertEqual(mt5.asked.count(("book", "WING27")), 1)
        mt5.levels = ()
        self.assertIsNone(self.source.book("WING27"), "an empty book is no book")

    def test_a_refused_book_says_so_and_is_asked_again(self):
        mt5.book_ok = False
        with self.assertRaisesRegex(RuntimeError, "book"):
            self.source.book("WING27")
        mt5.book_ok, mt5.levels = True, None
        with self.assertRaisesRegex(RuntimeError, "book"):
            self.source.book("WING27")

    def test_the_tape_joins_the_trades_of_one_order_and_never_repeats(self):
        now = [A + 5000]
        source = Mt5Source(running=lambda: True, now_ms=lambda: now[0])
        buy, sell = 32 | 24, 64 | 24
        mt5.ticks = [tick(1, buy, 5), tick(1, buy, 2, 168005.0), tick(1, sell, 1), tick(2, 6, 50), tick(4, sell, 3)]
        got = source.tape("WING27")
        self.assertEqual(got[0], {"ts": A + 1000, "side": 1, "quantity": 7.0, "from": 168000.0, "to": 168005.0, "trades": 2, "broker": None})
        self.assertEqual([(o["side"], o["quantity"]) for o in got[1:]], [(-1, 1.0), (-1, 3.0)])
        self.assertEqual(source.tape("WING27"), [])
        mt5.ticks = [*mt5.ticks, tick(4, sell, 8), tick(4.5, buy, 1)]  # one more of the very same instant arrived later
        self.assertEqual([o["quantity"] for o in source.tape("WING27")], [8.0, 1.0])

    def test_the_tape_opens_with_what_just_happened_only(self):
        source = Mt5Source(running=lambda: True, now_ms=lambda: A + 30_000)
        mt5.ticks = [tick(1, 32 | 24, 5), tick(28, 32 | 24, 2)]
        self.assertEqual([o["quantity"] for o in source.tape("WING27")], [2.0], "a reader opened again must not repeat a minute")

    def test_status(self):
        self.assertEqual(self.source.status(), "ok")
        mt5.connected = False
        self.assertEqual(self.source.status(), "not_connected")
        mt5.up = False
        self.assertEqual(self.source.status(), "not_running")
        mt5.up = mt5.connected = True
        self.assertEqual(self.source.status(), "ok")
        self.assertTrue(all("login" not in k and "password" not in k for name, _, k in mt5.asked if name == "initialize"))

    def test_history_symbols(self):
        mt5.infos = {n: symbol_info(n) for n in ("WINZ25", "WING27", "WIN$N", "WINFUT", "WDOF27")}
        self.assertEqual(self.source.history_symbols(), ["WINZ25", "WING27", "WIN$N", "WDOF27", "WDO$N", *STOCKS])
