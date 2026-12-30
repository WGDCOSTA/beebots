"""The rehearsal: live prices that come in a file, a pretend broker that outlives the program, and a page that reads what happened."""

import json

from b3_operador.book import Book
from b3_operador.ensaio import FLOOR, Rehearsal
from b3_operador.rules import br

from .util import WIN, Clock, House, ms


class RehearsalTest(House):
    def setUp(self):
        super().setUp()
        self.op.book.close()
        self.floors({"bailarina": FLOOR, "ioio": "estagio"})
        self.begin()

    def begin(self):
        if hasattr(self, "r"):
            self.r.close()
        self.r = Rehearsal(self.dir, self.clock, say=lambda s: None)
        self.op = self.r.op
        self.addCleanup(self.r.close)

    def quotes(self, bid, at=None):
        (self.dir / "cotacoes.json").write_text(json.dumps({"em": at or self.clock.now, "cotacoes": {WIN: [bid, bid + 5]}}), "utf-8")

    def step(self, bid=None, seconds=1):
        self.clock.now += seconds * 1000
        if bid:
            self.quotes(bid)
        self.r.step()
        return json.loads((self.dir / "estado.json").read_text("utf-8"))

    def into(self):
        self.quotes(140_000)
        i = self.order()
        s = self.step(140_000)
        self.assertEqual([o["id"] for o in s["open"]], [i], s)
        return i

    def test_from_the_request_to_the_result(self):
        i = self.into()
        s = self.step(139_500)
        self.assertEqual((s["open"], s["at"], s["blocked"]), ([], self.clock.now, None))
        o = s["orders"][0]
        self.assertEqual((o["id"], o["state"], o["price"], o["out"], o["reais"]), (i, "fechada", 140_005, 139_500, -101.5))
        self.assertEqual([e["text"] for e in s["events"]], ["bailarina saiu de WING27 a 139.500: −R$ 101,50", "bailarina comprou 1 WING27 a 140.005, stop 139.500"])
        self.assertEqual([br(x) for x in (5_693.5, 170_505, 170_505.25, -3)], ["5.693,5", "170.505", "170.505,25", "−3"])
        self.assertEqual((s["day"], s["month"], s["limits"]), (-101.5, -101.5, {"day": 500, "month": 2000, "contracts": 1}))

    def test_only_the_bees_of_the_rehearsal_and_the_reasons_are_counted(self):
        self.quotes(140_000)
        i = self.order(abelha="ioio")
        s = self.step(140_000)
        self.assertEqual((self.state(i), s["refusals"]), ("recusada", [{"why": "a abelha não está no ensaio", "times": 1}]))

    def test_the_stage_does_not_take_a_bee_of_the_rehearsal(self):
        self.r.close()
        self.start()
        self.refused(self.order(), "não está no Estágio")

    def test_the_position_outlives_the_program_and_the_brokers_stop_still_works(self):
        i = self.into()
        self.begin()
        s = self.step(139_400)
        self.assertEqual((s["orders"][0]["id"], s["orders"][0]["state"], s["orders"][0]["out"]), (i, "fechada", 139_400))
        self.assertEqual(s["stage"]["incidentes"], 0)

    def test_without_fresh_prices_nothing_is_done_and_it_is_said_once(self):
        self.into()
        (self.dir / "PARAR").touch()
        for _ in range(20):
            s = self.step(seconds=6)
        self.assertEqual(len(s["open"]), 1)
        self.assertEqual(len([e for e in s["events"] if "não fechou" in e["text"]]), 1)
        i = self.order()
        self.step()
        self.assertEqual(self.state(i), "recusada")
        self.assertEqual(self.step(140_100, 4)["open"], [])

    def test_a_broken_or_old_file_of_prices_changes_nothing(self):
        i = self.into()
        for bad in ("{", "[]", '{"em": "x", "cotacoes": {}}', '{"em": 1, "cotacoes": {"WING27": [1]}}', json.dumps({"em": self.clock.now + 9e9, "cotacoes": {WIN: [1, 2]}}), json.dumps({"em": self.clock.now, "cotacoes": {WIN: [0, 0]}}), '{"em": 1, "cotacoes": {"WING27": [100000, 100005]}}'):
            (self.dir / "cotacoes.json").write_text(bad, "utf-8")
            self.step()
            self.assertEqual(self.state(i), "aberta", bad)

    def test_the_button_of_the_panel_and_switching_on_again(self):
        self.into()
        (self.dir / "PARAR").touch()
        s = self.step(140_100)
        self.assertEqual((s["open"], [x["kind"] for x in s["stops"]]), ([], ["botao"]))
        (self.dir / "RELIGAR").touch()  # the button was pressed again after it: it stays stopped
        self.assertEqual([x["kind"] for x in self.step(140_100)["stops"]], ["botao"])
        self.assertFalse((self.dir / "RELIGAR").exists())
        (self.dir / "PARAR").unlink()
        self.assertEqual([x["kind"] for x in self.step(140_100)["stops"]], ["botao"])
        (self.dir / "RELIGAR").touch()
        self.assertEqual(self.step(140_100)["stops"], [])
        self.into()

    def test_switching_on_with_the_stop_pressed_does_not_take_a_lock_away(self):
        self.op.book.stop("travado", self.clock.now)
        (self.dir / "PARAR").touch()
        (self.dir / "RELIGAR").touch()
        self.assertEqual({x["kind"] for x in self.step(140_000)["stops"]}, {"travado", "botao"})

    def test_the_prices_of_yesterday_do_not_hit_a_stop_today(self):
        i = self.into()
        self.quotes(139_000)
        self.clock.now += 60_000
        self.begin()
        self.r.step()
        self.assertEqual(self.state(i), "aberta")

    def test_the_month_opens_again_only_by_its_own_file(self):
        self.op.book.stop("mes", self.clock.now)
        (self.dir / "RELIGAR").touch()
        self.assertEqual([x["kind"] for x in self.step(140_000)["stops"]], ["mes"])
        (self.dir / "REABRIR").touch()
        self.assertEqual(self.step(140_000)["stops"], [])

    def test_a_day_without_prices_leaves_an_incident_and_closes_at_the_next_open(self):
        self.into()
        self.clock.now = ms("2027-01-05T09:01:00-03:00")
        s = self.step(139_900)
        self.assertEqual((s["open"], s["stage"]["incidentes"]), ([], 1))

    def test_the_state_that_cannot_be_written_does_not_stop_it(self):
        i = self.into()
        (self.dir / "estado.json").unlink()
        (self.dir / "estado.json").mkdir()
        self.clock.now += 1000
        self.quotes(139_500)
        self.r.step()
        self.assertEqual(self.state(i), "fechada")

    def test_the_broker_writes_later_what_it_could_not(self):
        self.into()
        tmp = self.dir / "corretora-simulada.tmp"
        tmp.mkdir()
        self.assertEqual(self.step(139_500)["orders"][0]["state"], "fechada")
        tmp.rmdir()
        self.step(139_500)
        self.begin()
        self.assertEqual((self.r.mt5.positions(), self.step(139_500)["blocked"]), ([], None))
        self.into()

    def test_a_broken_broker_file_is_not_taken_for_an_empty_account(self):
        self.into()
        self.r.close()
        (self.dir / "corretora-simulada.json").write_text("{", "utf-8")
        with self.assertRaisesRegex(RuntimeError, "corretora-simulada.json"):
            Rehearsal(self.dir, self.clock, say=lambda s: None)
        Book(self.dir / "operador.sqlite").close()  # and the folder is not left locked
