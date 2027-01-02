import io
import unittest
from contextlib import redirect_stderr, redirect_stdout

from b3_reader.app import Reader
from b3_reader.client import EngineClient, EngineDown

from .fakes import MINUTE, STOCKS, Clock, FakeEngine, FakeSource
from .util import ms

NOON = ms("2026-12-28T12:00:30-03:00")


class ReaderTest(unittest.TestCase):
    def setUp(self):
        self.clock = Clock(NOON)
        self.source = FakeSource(self.clock)
        self.engine = FakeEngine()
        self.logs: list[str] = []
        self.reader = self.new_reader()

    def new_reader(self):
        return Reader(self.source, self.engine, self.clock, self.clock.sleep, self.logs.append)

    def run_for(self, seconds):
        end = self.clock.now + seconds * 1000
        while self.clock.now < end:
            self.reader.step()
            self.clock.now += 1000

    def assertNoGap(self, symbol, start, end):
        have = self.engine.bars[symbol]
        self.assertEqual([t for t in range(start // MINUTE * MINUTE, end, MINUTE) if t not in have], [])

    def test_first_steps(self):
        self.run_for(3)
        self.assertEqual(self.engine.active, {"WIN": "WING27", "WDO": "WDOF27"})
        self.assertEqual([q["symbol"] for q in self.engine.of("quotes")[-1]], ["WING27", "WDOF27", *STOCKS])
        self.assertEqual(self.engine.of("status")[0]["mt5"], "ok")
        self.assertNoGap("WING27", self.source.first_bar + MINUTE, self.clock.now - 2 * MINUTE)

    def test_sends_quotes_every_second_and_bars_every_minute(self):
        self.run_for(3)
        self.engine.sent.clear()
        self.run_for(60)
        self.assertEqual(len(self.engine.of("quotes")), 60)
        self.assertEqual(len(self.engine.of("bars_m1")), 7)
        self.assertGreaterEqual(len(self.engine.of("status")), 29)

    def test_brings_the_aggression_since_the_opening_in_pieces(self):
        self.run_for(60)
        opening = ms("2026-12-28T09:00:00-03:00")
        for symbol in ("WING27", "WDOF27"):
            have = self.engine.hits[symbol]
            self.assertEqual(have, list(range(opening, have[-1] + 1, 10_000)), "every ten seconds, once")
            self.assertGreater(have[-1], self.clock.now - 25_000)
        self.assertLessEqual(max(b - a for _, a, b in self.source.asked), 5 * MINUTE)
        self.assertNotIn("PETR4", self.engine.hits)

    def test_a_restart_continues_the_aggression_where_it_stopped(self):
        self.run_for(60)
        last = self.engine.hits["WING27"][-1]
        self.source.asked.clear()
        self.reader = self.new_reader()
        self.run_for(20)
        self.assertEqual(min(a for s, a, _ in self.source.asked if s == "WING27"), last + 10_000)

    def test_no_aggression_before_the_opening(self):
        self.clock.now = ms("2026-12-28T08:50:00-03:00")
        self.run_for(10)
        self.assertEqual(self.engine.hits, {})

    def test_sends_the_book_and_the_tape_of_the_futures_every_second(self):
        self.run_for(3)
        got = self.engine.of("tape")
        self.assertEqual([d["symbol"] for d in got[-2:]], ["WING27", "WDOF27"])
        self.assertEqual((got[-1]["ts"], got[-1]["book"], len(got[-1]["orders"])), (self.clock.now - 1000, {"bids": [[1.0, 5, 2]], "asks": [[2.0, 4, None]]}, 1))

    def test_a_source_without_a_book_still_sends_the_tape(self):
        def no_book(symbol):
            raise RuntimeError("sem book")
        self.source.book = no_book
        self.run_for(3)
        self.assertIsNone(self.engine.of("tape")[-1]["book"])
        self.assertEqual(len(self.engine.of("quotes")), 3)
        self.assertEqual(sum("sem book" in x for x in self.logs), 2, "said once for each contract")

    def test_a_flood_of_orders_keeps_the_newest(self):
        self.source.tape = lambda s: [{"ts": i} for i in range(5000)]
        self.run_for(1)
        orders = self.engine.of("tape")[0]["orders"]
        self.assertEqual((len(orders), orders[-1]["ts"]), (2000, 4999))

    def test_restart_keeps_todays_contract(self):
        self.engine.active = {"WIN": "WING27"}
        self.source.volume = {"WING27": 5, "WINJ27": 100, "WDOF27": 1}
        self.run_for(3)
        self.assertEqual(self.engine.active["WIN"], "WING27")
        self.assertEqual(self.engine.of("quotes")[-1][0]["symbol"], "WING27")

    def test_new_day_chooses_again(self):
        self.run_for(3)
        self.source.volume = {"WING27": 5, "WINJ27": 100, "WDOF27": 1}
        self.run_for(3)
        self.assertEqual(self.engine.of("quotes")[-1][0]["symbol"], "WING27")
        self.clock.now = ms("2026-12-29T00:00:05-03:00")
        self.engine.active = {}
        self.run_for(3)
        self.assertEqual(self.engine.of("quotes")[-1][0]["symbol"], "WINJ27")

    def test_waits_for_volumes_before_guessing_the_contract(self):
        # Right after MT5 opens, its daily candles may still be loading and every volume reads zero.
        self.source.volume = {"WING27": 0, "WINJ27": 0, "WDOF27": 9}
        self.run_for(10)
        self.assertNotIn("WIN", self.engine.active)
        self.assertEqual(self.engine.of("quotes")[-1][0]["symbol"], "WDOF27")
        self.source.volume["WINJ27"] = 50
        self.run_for(10)
        self.assertEqual(self.engine.active["WIN"], "WINJ27")

    def test_waits_until_every_contract_has_loaded(self):
        self.source.volume = {"WING27": 0, "WINJ27": 900, "WDOF27": 9}
        self.source.not_loaded = {"WING27"}
        self.run_for(200)
        self.assertNotIn("WIN", self.engine.active)
        self.source.volume["WING27"] = 9_000_000
        self.source.not_loaded = set()
        self.run_for(10)
        self.assertEqual(self.engine.active["WIN"], "WING27")

    def test_a_far_contract_that_never_loads_costs_only_a_short_wait(self):
        self.source.not_loaded = {"WINJ27"}
        self.run_for(60)
        self.assertEqual(self.engine.active["WIN"], "WING27")

    def test_settles_in_the_end_when_the_nearest_never_loads(self):
        self.source.not_loaded = {"WING27"}
        self.source.volume = {"WING27": 0, "WINJ27": 900, "WDOF27": 9}
        self.run_for(400)
        self.assertEqual(self.engine.active["WIN"], "WINJ27")

    def test_settles_for_the_nearest_when_volumes_never_come(self):
        self.source.volume = {"WING27": 0, "WINJ27": 0, "WDOF27": 9}
        self.run_for(60)
        self.assertEqual(self.engine.active["WIN"], "WING27")

    def test_backfills_after_sleep(self):
        self.run_for(3)
        self.clock.now += 47 * MINUTE
        self.run_for(3)
        for s in ("WING27", "PETR4"):
            self.assertNoGap(s, NOON - 10 * MINUTE, self.clock.now - 2 * MINUTE)

    def test_repairs_minutes_mt5_delivers_late(self):
        self.run_for(3)
        self.source.hidden["WING27"] = (NOON + 5 * MINUTE, NOON + 40 * MINUTE)
        self.clock.now += 47 * MINUTE
        self.run_for(3)
        self.source.hidden.clear()
        self.run_for(11 * 60)
        self.assertNoGap("WING27", NOON - 10 * MINUTE, self.clock.now - 2 * MINUTE)

    def test_does_not_download_the_past_over_and_over_after_the_close(self):
        self.run_for(3)
        closed = {s: (self.clock.now - MINUTE, self.clock.now + 10**9) for s in ["WING27", "WDOF27", *STOCKS]}
        self.source.hidden = closed
        self.run_for(40 * 60)
        asked = []
        real = self.source.bars_from
        self.source.bars_from = lambda s, a, b: asked.append(b - a) or real(s, a, b)
        self.run_for(30 * 60)
        self.assertLess(max(asked), 80 * MINUTE)

    def test_does_not_advance_when_the_engine_is_down(self):
        self.run_for(3)
        self.engine.down = True
        self.run_for(10 * 60)
        self.engine.down = False
        self.run_for(35)
        self.assertNoGap("WING27", NOON - 10 * MINUTE, self.clock.now - 2 * MINUTE)
        self.assertLess(len(self.logs), 30)
        self.assertEqual(max(self.clock.slept), 30)

    def test_introduces_itself_again_to_a_restarted_engine(self):
        self.run_for(3)
        self.engine.down = True
        self.run_for(3)
        self.engine.down = False
        self.engine.sent.clear()
        self.run_for(10)
        self.assertTrue(self.engine.of("instruments"))

    def test_keeps_running_with_mt5_closed(self):
        self.source.mt5 = "not_running"
        self.run_for(60)
        self.assertEqual({s["mt5"] for s in self.engine.of("status")}, {"not_running"})
        self.assertGreaterEqual(len(self.engine.of("status")), 29)
        self.assertEqual(self.engine.of("quotes"), [])
        self.source.mt5 = "ok"
        self.run_for(8)
        self.assertTrue(self.engine.of("quotes"))

    def test_one_bad_symbol_does_not_stop_the_others(self):
        self.source.broken = {"VALE3"}
        self.run_for(5)
        self.assertEqual(len(self.engine.of("quotes")[-1]), 6)
        self.assertIn("BBAS3", self.engine.bars)
        self.assertLess(len([x for x in self.logs if "VALE3" in x]), 5)

    def test_measures_the_clock_only_on_new_ticks(self):
        self.source.late_ms = 5 * 3_600_000  # started at night: the last tick is hours old and does not move
        frozen = self.clock.now - self.source.late_ms
        self.source.quote = lambda s: {"symbol": s, "ts": frozen}
        self.run_for(5)
        self.assertIsNone(self.engine.of("status")[-1]["clockSkewMs"])
        del self.source.quote
        self.source.late_ms = 300
        self.run_for(5)
        self.assertEqual(self.engine.of("status")[-1]["clockSkewMs"], 300)

    def test_refreshes_the_daily_price_limits(self):
        self.run_for(3)
        self.engine.sent.clear()
        self.run_for(120)
        self.assertGreaterEqual(len(self.engine.of("instruments")), 2)

    def test_skips_bars_and_quotes_when_instrument_fails(self):
        orig = self.source.instrument
        self.source.instrument = lambda s, fill=False: (_ for _ in ()).throw(OSError("Errno 22")) if s == "PETR4" else orig(s, fill)
        self.run_for(5)
        self.assertNotIn("PETR4", self.engine.bars)
        self.assertNotIn("PETR4", [q["symbol"] for q in self.engine.of("quotes")[-1]])
        self.assertIn("VALE3", self.engine.bars)

    def test_stops_resending_bars_when_engine_rejects_symbol(self):
        orig_send = self.engine.send
        rejected_petr4 = []

        def send(type, data, **extra):
            if type == "bars_m1" and data["symbol"] == "PETR4":
                rejected_petr4.append(len(data["bars"]))
                return {"ok": True, "duplicate": False, "rejected": len(data["bars"])}
            return orig_send(type, data, **extra)

        self.engine.send = send
        self.run_for(180)
        self.assertEqual(len(rejected_petr4), 1)


class Mt5SourceTest(unittest.TestCase):
    def test_stock_with_year_9999_expiry_returns_none_expires_at(self):
        from unittest.mock import patch
        from .fakes import symbol_info
        import b3_reader.mt5_source as mod

        info = symbol_info("PETR4", trade_tick_value=0.01, trade_tick_size=0.01, volume_min=100.0, expiration_time=253402300799)
        src = mod.Mt5Source()
        with patch.object(mod.mt5, "symbol_select", return_value=True), patch.object(mod.mt5, "symbol_info", return_value=info):
            got = src.instrument("PETR4")
        self.assertIsNotNone(got)
        self.assertIsNone(got["expiresAt"])
        self.assertEqual((got["pointValue"], got["tickSize"], got["lot"]), (1.0, 0.01, 100.0))


class ClientTest(unittest.TestCase):
    def test_talks_only_to_this_computer(self):
        for base in ("http://example.com:8095", "https://127.0.0.1:8095", "http://127.0.0.1.evil.test:80", "http://127.0.0.1:8095/x"):
            with self.assertRaises(ValueError):
                EngineClient(base, "t")

    def test_token_is_never_logged(self):
        token = "segredo-do-leitor"
        clock = Clock(NOON)
        logs: list[str] = []
        client = EngineClient("http://127.0.0.1:9", token, clock)
        out = io.StringIO()
        with redirect_stdout(out), redirect_stderr(out):
            Reader(FakeSource(clock), client, clock, clock.sleep, logs.append).step()
            with self.assertRaises(EngineDown) as e:
                client.state()
        self.assertTrue(logs)
        self.assertNotIn(token, " ".join(logs) + out.getvalue() + str(e.exception) + repr(client))
