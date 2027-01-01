"""What it does with an order that is already out there, whatever goes wrong."""

import json
import sqlite3

from b3_operador.book import Book
from b3_operador.operator import stage
from b3_operador.terminal import MAGIC

from .util import WDO, WIN, House, ms


class LifeTest(House):
    def close_all(self):
        self.op.tick()
        self.assertEqual(self.mt5.positions(), [])

    def test_the_brokers_stop_and_target_close_it_and_the_result_is_right(self):
        i = self.enter()
        self.price(WIN, 139_490)
        self.op.tick()
        o = self.op.book.order(i)
        # 140005 to 139490, at R$ 0.20 a point, and R$ 0.25 each way.
        self.assertEqual((o["state"], o["reais"]), ("fechada", -103.5))
        i = self.dollar()
        self.op.tick()
        self.price(WDO, 5_540)
        self.op.tick()
        self.assertEqual(self.op.book.order(i)["reais"], 392.6)

    def test_the_stop_works_with_the_operator_dead(self):
        i = self.enter()
        self.price(WIN, 139_490)
        self.start()
        self.op.tick()
        self.assertEqual(self.state(i), "fechada")

    def test_the_stop_only_moves_in_favour(self):
        i = self.enter()
        self.price(WIN, 140_600)
        self.drop({"tipo": "stop", "id": "mover-0001", "entrada": i, "stop": 140_100})
        self.op.tick()
        self.assertEqual(self.mt5.positions()[0].stop, 140_100)
        self.drop({"tipo": "stop", "id": "mover-0002", "entrada": i, "stop": 139_000})
        self.op.tick()
        self.assertEqual((self.mt5.positions()[0].stop, self.state("mover-0002")), (140_100, "recusada"))
        self.drop({"tipo": "stop", "id": "mover-0003", "entrada": i, "stop": 140_700})
        self.op.tick()
        self.assertEqual((self.mt5.positions(), self.state(i)), ([], "fechada"))  # the price was already past it

    def test_leaving_when_the_bee_asks_even_with_the_house_stopped_or_the_order_late(self):
        i = self.enter()
        self.op.book.stop("travado", self.clock.now)
        self.drop({"tipo": "sair", "id": "sair-00001", "entrada": i})
        self.later(3_600)
        self.close_all()
        self.drop({"tipo": "sair", "id": "sair-00002", "entrada": i})
        self.op.tick()
        self.assertEqual((self.state("sair-00002"), len(self.mt5.closes)), ("recusada", 1))

    def test_closes_before_the_session_ends(self):
        self.enter()
        self.clock.now = ms("2027-01-04T18:09:59-03:00")
        self.later(0)
        self.op.tick()
        self.assertEqual(len(self.mt5.positions()), 1)
        self.later(1)
        self.close_all()

    def test_a_position_left_from_another_day_is_closed_as_soon_as_it_can_be(self):
        self.enter()
        self.clock.now = ms("2027-01-05T09:00:01-03:00")
        self.later(0)
        self.close_all()
        self.assertTrue(self.events("incidente"))

    def test_partial_fill(self):
        self.mt5.partial = 1
        self.op.max_contracts = 3
        i = self.enter(contratos=3)
        self.assertEqual(self.op.book.order(i)["volume"], 1)
        self.price(WIN, 139_490)
        self.op.tick()
        self.assertEqual(self.op.book.order(i)["reais"], -103.5)
        self.assertEqual(self.op.book.stops(), {})


class DoubtTest(House):
    def test_the_answer_was_lost_but_the_order_was_done(self):
        self.mt5.lose = "after"
        i = self.order()
        self.op.tick()
        self.later(1)
        self.op.tick()
        self.assertEqual((self.state(i), len(self.mt5.sent)), ("aberta", 1))

    def test_the_answer_was_lost_and_nothing_was_done(self):
        self.mt5.lose = "before"
        i = self.order()
        self.op.tick()
        self.assertEqual(self.state(i), "enviando")
        j = self.dollar()
        self.op.tick()
        self.assertIn("sem resposta", self.why(j))
        self.later(61)
        self.op.tick()
        self.assertEqual((self.state(i), len(self.mt5.sent), list(self.op.book.stops())), ("duvida", 1, ["travado"]))
        self.assertEqual(self.op.rearm(), None)
        j = self.dollar()
        self.op.tick()
        self.assertEqual(self.state(j), "aberta")

    def test_a_crash_between_writing_and_sending_never_sends_again(self):
        i = self.order()
        self.mt5.send = lambda request: (_ for _ in ()).throw(KeyboardInterrupt())
        with self.assertRaises(KeyboardInterrupt):
            self.op.tick()
        del self.mt5.send
        self.start()
        self.op.tick()
        self.assertEqual((self.state(i), self.mt5.sent), ("enviando", []))

    def test_what_cannot_be_written_is_not_sent(self):
        i = self.order()
        self.op.book.begin = lambda *a, **k: (_ for _ in ()).throw(sqlite3.OperationalError("disk full"))
        self.op.tick()
        self.assertEqual((self.mt5.sent, self.op.book.order(i)), ([], None))

    def test_a_late_fill_is_found_and_protected(self):
        self.mt5.lose = "before"
        i = self.order()
        self.op.tick()
        self.later(61)
        self.op.tick()
        self.op.rearm()
        self.mt5.fill_lost()
        self.op.tick()
        self.assertEqual(self.state(i), "aberta")
        (self.dir / "PARAR").touch()
        self.op.tick()
        self.assertEqual(self.mt5.positions(), [])

    def test_the_broker_dropped_the_stop(self):
        self.mt5.drop_stop = True
        i = self.enter()
        self.op.tick()
        self.assertEqual(self.mt5.positions()[0].stop, 139_500)
        self.assertEqual(self.state(i), "aberta")

    def test_no_way_to_have_a_stop_means_out_and_locked(self):
        self.mt5.drop_stop = self.mt5.no_change = True
        i = self.order()
        self.op.tick()
        self.op.tick()
        self.assertEqual((self.mt5.positions(), self.state(i), list(self.op.book.stops())), ([], "fechada", ["travado"]))
        self.assertTrue(self.events("incidente"))

    def test_no_answer_about_the_stop_also_means_out(self):
        self.mt5.drop_stop = self.mt5.lose_change = True
        self.enter()
        for _ in range(3):
            self.later(3)
            self.op.tick()
        self.assertEqual((self.mt5.positions(), list(self.op.book.stops())), ([], ["travado"]))

    def test_the_rest_of_an_order_that_arrives_later(self):
        self.mt5.partial = 1
        self.op.max_contracts = 3
        i = self.enter(contratos=3)
        self.mt5._trade(WIN, 1, 2, 140_010, MAGIC, i)
        self.op.tick()
        o = self.op.book.order(i)
        self.assertEqual((o["volume"], round(o["price"], 2), self.op.book.stops()), (3, 140_008.33, {}))
        (self.dir / "PARAR").touch()
        self.op.tick()
        self.assertEqual(self.mt5.positions(), [])

    def test_with_the_book_broken_only_its_own_contract_goes(self):
        self.enter()
        self.mt5.manual(WIN, 1, 2)
        self.op.book.stop = lambda *a: (_ for _ in ()).throw(sqlite3.OperationalError("disk full"))
        (self.dir / "PARAR").touch()
        for _ in range(3):
            self.op.tick()
            self.later(4)
        self.assertEqual([p.volume for p in self.mt5.positions()], [2])

    def test_a_close_without_answer_is_tried_again_and_never_turns_the_position(self):
        self.enter()
        self.mt5.lose_close = 2
        (self.dir / "PARAR").touch()
        for _ in range(5):
            self.op.tick()
            self.later(4)
        self.assertEqual((self.mt5.positions(), self.op.book.open()), ([], []))
        self.assertEqual(len(self.mt5.deals(0)), 2)

    def test_someone_traded_on_top_of_it(self):
        i = self.enter()
        self.mt5.manual(WIN, 1, 2)
        self.op.tick()
        self.assertEqual(list(self.op.book.stops()), ["travado"])
        (self.dir / "PARAR").touch()
        self.op.tick()
        [p] = self.mt5.positions()  # only its own contract goes
        self.assertEqual((p.volume, self.state(i)), (2, "fechada"))

    def test_someone_turned_the_position(self):
        self.enter()
        self.mt5.manual(WIN, -1, 3)
        (self.dir / "PARAR").touch()
        self.op.tick()
        self.op.tick()
        self.assertEqual([(p.side, p.volume) for p in self.mt5.positions()], [(-1, 2)])
        self.assertEqual(self.mt5.closes, [])

    def test_only_one_operator_in_a_folder(self):
        with self.assertRaises(RuntimeError):
            Book(self.dir / "operador.sqlite")


class StopsTest(House):
    def lose(self, points, stop=0):
        i = self.enter(stop=140_000 - (stop or points), alvo=None)
        self.price(WIN, 140_000 - points)
        self.op.tick()
        self.assertEqual(self.state(i), "fechada")
        self.later(1)
        self.price(WIN, 140_000)

    def test_the_day_limit_counts_the_open_loss_closes_and_waits_for_tomorrow(self):
        self.lose(2_000)  # R$ 401.50
        self.enter(stop=139_600, alvo=None)
        self.mt5.no_stops = True  # a jump: the price goes through without a trade at the stop
        self.price(WIN, 139_500)
        self.op.tick()
        self.assertEqual((self.mt5.positions(), list(self.op.book.stops())), ([], ["dia"]))
        self.mt5.no_stops = False
        self.assertIsNone(self.op.rearm())
        i = self.dollar()
        self.op.tick()
        self.assertIn("limite do dia", self.why(i))
        self.clock.now = ms("2027-01-05T10:00:00-03:00")
        self.later(0)
        self.price(WIN, 140_000)
        self.enter()

    def test_the_month_limit_waits_for_the_owner(self):
        for day in range(4, 9):
            self.clock.now = ms(f"2027-01-{day:02d}T10:00:00-03:00")
            self.later(0)
            self.lose(2_000, stop=1_900 if day == 8 else 0)
        i = self.order()  # 2007.50 were lost
        self.op.tick()
        self.assertEqual(self.state(i), "recusada")
        self.clock.now = ms("2027-01-11T10:00:00-03:00")
        self.later(0)
        self.op.rearm()
        i = self.order()
        self.op.tick()
        self.assertIn("limite do mês", self.why(i))
        self.assertIsNone(self.op.reopen_month())
        self.enter()

    def test_the_button(self):
        self.enter()
        i = self.dollar()
        (self.dir / "PARAR").touch()
        self.op.tick()
        self.assertEqual((self.mt5.positions(), self.state(i)), ([], "recusada"))
        (self.dir / "PARAR").unlink()  # taking the file away is not enough
        self.start()
        i = self.dollar()
        self.op.tick()
        self.assertIn("botão", self.why(i))
        self.assertIsNone(self.op.rearm())
        i = self.dollar()
        self.op.tick()
        self.assertEqual(self.state(i), "aberta")

    def test_rearming_with_the_file_there_takes_it_away(self):
        (self.dir / "PARAR").touch()
        self.op.tick()
        self.op.rearm()
        self.assertFalse((self.dir / "PARAR").exists())
        self.op.tick()
        self.assertEqual(self.op.book.stops(), {})

    def test_the_button_works_with_the_book_broken(self):
        self.enter()
        self.op.book.stop = self.op.book.note = lambda *a, **k: (_ for _ in ()).throw(sqlite3.OperationalError("disk full"))
        (self.dir / "PARAR").touch()
        self.op.tick()
        self.assertEqual(self.mt5.positions(), [])


class StageTest(House):
    def test_the_report_of_the_stage(self):
        self.assertFalse(stage(self.op.book)["passou"])
        self.mt5.slip = 5
        self.enter()
        r = stage(self.op.book)
        self.assertEqual((r["pregoes"], r["ordens"], r["variacoes"], r["incidentes"], r["botao"]), (1, 1, 1.0, 0, False))
        self.op.book.incident("teste", self.clock.now)
        r = stage(self.op.book)
        self.assertEqual((r["pregoes"], r["ordens"], r["incidentes"]), (0, 0, 1))
