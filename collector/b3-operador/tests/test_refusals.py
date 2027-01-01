"""When in doubt, it does not send. One test for each doubt."""

import json

from .util import WDO, WIN, House, ms


class RefusalsTest(House):
    def test_a_good_order_goes_out_with_its_stop_already_there(self):
        i = self.enter()
        [sent] = self.mt5.sent
        self.assertEqual((sent.symbol, sent.side, sent.volume, sent.stop, sent.target, sent.comment), (WIN, 1, 1, 139_500, 141_000, i))
        [p] = self.mt5.positions()
        self.assertEqual((p.stop, p.volume), (139_500, 1))
        self.assertEqual(list((self.dir / "pedidos").glob("*.json")), [])

    def test_the_bee_is_not_on_the_floor(self):
        self.floors({"bailarina": "escola"})
        self.refused(self.order(), "não está no Estágio")
        self.refused(self.order(abelha="ninguem"), "não está no Estágio")
        self.floors({"bailarina": "contratada"})
        self.refused(self.order(), "não está no Estágio")

    def test_without_the_list_of_floors_nobody_goes_in(self):
        for text in ("", "[]", '{"abelhas": ["bailarina"]}'):
            (self.dir / "andares.json").write_text(text, "utf-8")
            self.refused(self.order(), "não está no Estágio")
        (self.dir / "andares.json").unlink()
        self.refused(self.order(), "não está no Estágio")

    def test_never_on_a_real_account_nor_on_another(self):
        self.mt5.demo = False
        self.refused(self.order(), "demonstração")
        self.mt5.demo = True
        self.mt5.id = "SIM-2"
        self.refused(self.order(), "outra conta")

    def test_on_a_real_account_it_does_not_even_close(self):
        i = self.enter()
        self.mt5.demo = False
        (self.dir / "PARAR").touch()
        self.op.tick()
        self.assertEqual(len(self.mt5.positions()), 1)
        self.mt5.demo = True
        self.op.tick()
        self.assertEqual((self.mt5.positions(), self.state(i)), ([], "fechada"))

    def test_the_time_of_the_order(self):
        self.refused(self.order(validade=self.clock.now - 1), "validade")
        self.refused(self.order(validade=self.clock.now + 61_000), "validade")
        self.refused(self.order(feito=self.clock.now + 5_000, validade=self.clock.now + 9_000), "futuro")

    def test_the_same_number_is_never_used_twice(self):
        i = self.enter()
        self.price(WIN, 139_400)
        self.op.tick()
        self.assertEqual(self.state(i), "fechada")
        for restart in (False, True):
            if restart:
                self.start()
            self.order(id=i)
            self.op.tick()
            self.assertEqual((len(self.mt5.sent), self.state(i)), (1, "fechada"))
            self.assertIn(i, self.events("repetido")[-1])

    def test_old_or_broken_quote(self):
        self.clock.now += 6_000
        self.refused(self.order(), "cotação")
        self.mt5.price(WIN, 140_000, 139_990)
        self.refused(self.order(), "cotação")
        del self.mt5.quotes[WIN]
        self.refused(self.order(), "cotação")

    def test_size(self):
        self.refused(self.order(contratos=2), "contratos")
        self.refused(self.order(contratos=0), "contratos")

    def test_stop_and_target_on_the_right_side(self):
        self.refused(self.order(stop=None), "stop")
        self.refused(self.order(stop="tirar"), "stop")
        self.refused(self.order(stop=140_100), "stop")
        self.refused(self.order(lado=-1, preco=140_000, alvo=139_000), "stop")
        self.refused(self.order(stop=139_502), "variação")
        self.refused(self.order(alvo=139_900), "alvo")
        self.enter(alvo=None)

    def test_the_market_already_went_past_the_target(self):
        self.price(WIN, 141_200)
        self.refused(self.order(), "alvo")

    def test_a_loss_that_does_not_fit_the_day(self):
        self.refused(self.dollar(stop=5_440), "R$ 500")

    def test_two_open_losses_have_to_fit_together(self):
        self.enter(stop=138_500)  # about R$ 300
        i = self.dollar(stop=5_478)  # about R$ 230
        self.op.tick()
        self.assertEqual(self.state(i), "recusada")
        self.assertIn("R$ 500", self.why(i))

    def test_one_position_for_each_asset(self):
        self.enter()
        i = self.order(abelha="ioio", lado=-1, preco=140_000, stop=140_500, alvo=139_000)
        self.op.tick()
        self.assertEqual(self.state(i), "recusada")
        self.assertIn("já há posição", self.why(i))
        d = self.dollar()
        self.op.tick()
        self.assertEqual(self.state(d), "aberta")

    def test_a_position_that_is_not_its_own(self):
        self.mt5.manual(WDO, 1, 1)
        self.refused(self.order(), "não abri")
        self.assertEqual(len(self.mt5.positions()), 1)

    def test_the_hours(self):
        for at, text in (("2027-01-04T17:55:00", "hora de entrar"), ("2027-01-04T08:59:00", "fechado"), ("2027-01-01T11:00:00", "fechado"),
                         ("2027-01-09T11:00:00", "fechado"), ("2027-02-10T12:00:00", "fechado"), ("2027-06-01T11:00:00", "horários")):
            self.clock.now = ms(f"{at}-03:00")
            self.later(0)
            self.refused(self.order(), text)

    def test_nonsense(self):
        good = {"tipo": "entrar", "id": "pedido-9999", "abelha": "bailarina", "ativo": "WIN", "contrato": WIN, "lado": 1, "contratos": 1,
                "preco": 140_005, "stop": 139_500, "alvo": 141_000, "feito": self.clock.now, "validade": self.clock.now + 10_000}
        for bad in ("", "{", "[]", "{}", '{"id":"pedido-1"}', "x" * 9_000, json.dumps({**good, "stop": float("nan")}), json.dumps({**good, "id": "x"}), json.dumps({**good, "id": "../../x"}),
                    json.dumps({**good, "id": 7}), json.dumps({**good, "tipo": "apostar"})):
            self.drop(bad)
            self.op.tick()
            self.assertEqual((self.mt5.sent, list((self.dir / "pedidos").glob("*.json"))), ([], []), bad[:80])
        self.drop(json.dumps({**good, "id": "pedido-8888", "stop": 1.5}).replace("1.5", "1e400"))
        self.refused("pedido-8888", "stop")
        for over, text in (({"lado": True}, "lado"), ({"lado": 2}, "lado"), ({"contratos": 1.0}, "contratos"), ({"contratos": True}, "contratos"), ({"stop": "139500"}, "stop"),
                           ({"contrato": "WINFUT"}, "contrato"), ({"contrato": WDO}, "contrato"), ({"ativo": "PETR4"}, "ativo"), ({"senha": "x"}, "campo")):
            self.refused(self.order(**over), text)

    def test_the_terminal_without_connection_or_trading(self):
        self.mt5.down = True
        self.refused(self.order(), "ligação")
        self.mt5.down = False
        self.mt5.trading = False
        self.refused(self.order(), "negociação")
        self.mt5.trading = True
        i = self.order()
        self.mt5.refuse = "Mercado em leilão"
        self.op.tick()
        self.assertEqual((self.state(i), self.why(i)), ("recusada", "corretora: Mercado em leilão"))
        self.enter()
