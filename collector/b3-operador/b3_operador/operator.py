"""One look at a time: finds what became of each order, closes what must be closed, and only then reads new requests."""

import json
import sqlite3
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from .book import Book
from .hours import FLAT_MS, day_of, session
from .rules import CONTRACTS, DAY_LOSS, FLOOR, MONTH_LOSS, SPEC, Enter, Leave, Move, Refused, View, br, money, on_tick, parse, reais, why_not
from .terminal import MAGIC, Deal, Position, Request, Terminal, TerminalDown

NO_ANSWER_MS = 60_000
AGAIN_MS = 3_000
# A position may be without a stop for this long, while the broker does not answer.
BARE_MS = 5_000
DEALS_MS = 40 * 86_400_000

SAID = {
    "botao": "o botão de parar está ligado",
    "travado": "o operador está travado e espera o dono",
    "dia": f"o limite do dia ({money(DAY_LOSS)}) foi atingido",
    "mes": f"o limite do mês ({money(MONTH_LOSS)}) foi atingido",
}
# With these, whatever is open is closed too. A lock only stops new entries: the broker's stop stays.
CLOSE_ALL = {"botao", "dia", "mes"}


@dataclass
class Look:
    now: int
    positions: list[Position]
    deals: list[Deal]


class Operator:
    def __init__(self, folder: Path, terminal: Terminal, book: Book, account: str, clock: Callable[[], int], say: Callable[[str], None] = print, floor: str = FLOOR):
        self.folder, self.mt5, self.book, self.account, self.clock, self.say = folder, terminal, book, account, clock, say
        self.max_contracts, self.floor = CONTRACTS, floor
        self.blocked: str | None = None
        self._told: dict[str, str] = {}
        self._tried: dict[str, int] = {}
        self._pressed = False
        self._problem: str | None = None

    # The owner's part.

    def rearm(self) -> None:
        """After the button or a lock. The limits of the day and of the month are not lifted here."""
        (self.folder / "PARAR").unlink(missing_ok=True)
        self._lift()

    def _lift(self) -> None:
        self._pressed = False
        for kind in ("botao", "travado"):
            self.book.clear(kind)
        self._note("religado", "religado pelo dono")

    def reopen_month(self) -> None:
        self.book.reopen(self.clock())
        self.book.clear("mes")
        self._note("religado", "mês reaberto pelo dono")

    # Each second.

    def tick(self) -> None:
        now = self.clock()
        try:
            self._files()
            self._button()
            look = self._look(now)
            if look:
                self._settle(look)
                self._limits(look)
                self._protect(look)
                if session("WIN", day_of(now)).now(now):
                    self.book.session(day_of(now))
            self._requests(look)
        except TerminalDown as err:
            self._trouble(f"sem ligação com o terminal: {err}")
        except (sqlite3.Error, OSError) as err:
            # Not written, so not sent. What is open still has to be looked after.
            self.say(f"Não consegui gravar: {err}")
            self._rescue()

    def _note(self, kind: str, text: str) -> None:
        self.book.note(kind, text, self.clock())
        self.say(f"{kind}: {text}")

    def _trouble(self, text: str | None) -> None:
        if text and text != self._problem:
            self._note("aviso", text)
        self._problem = text

    def _stop(self, kind: str, text: str, incident: bool = False) -> None:
        if kind in self.book.stops():
            return
        self.book.stop(kind, self.clock())
        self._note("incidente" if incident else "parada", text)

    def _files(self) -> None:
        """What the owner asked for on the panel. The stop button pressed after it wins."""
        again, month, stop = (self.folder / n for n in ("RELIGAR", "REABRIR", "PARAR"))
        if again.exists():
            if not stop.exists():
                self._lift()
            again.unlink()
        if month.exists():
            self.reopen_month()
            month.unlink()

    def _button(self) -> None:
        if (self.folder / "PARAR").exists():
            self._pressed = True
            self._stop("botao", "botão de parar apertado")
        elif "botao" in self.book.stops():
            self._pressed = True

    def _look(self, now: int) -> Look | None:
        """None when the account is not the one expected: then nothing in it is touched."""
        self.blocked = "sem ligação com o terminal"
        try:
            a = self.mt5.account()
            if a.id != self.account:
                self.blocked = "o terminal está em outra conta"
            elif not a.demo:
                self.blocked = "a conta não é de demonstração"
            else:
                look = Look(now, self.mt5.positions(), self.mt5.deals(now - DEALS_MS))
                self.blocked = None if a.trading else "a negociação automática está desligada no terminal"
                self._trouble(self.blocked)
                return look
        except TerminalDown:
            pass
        self._trouble(self.blocked)
        return None

    # What became of what was sent.

    def _settle(self, k: Look) -> None:
        for o in self.book.unsure():
            ins = [d for d in k.deals if d.way == "in" and d.magic == MAGIC and d.comment == o["id"]]
            pos = next((p for p in k.positions if p.magic == MAGIC and p.comment == o["id"]), None)
            if ins or pos:
                volume = sum(d.volume for d in ins) or pos.volume
                price = sum(d.price * d.volume for d in ins) / volume if ins else pos.price
                self.book.set(o["id"], state="aberta", ticket=ins[0].position if ins else pos.ticket, volume=volume, price=price, filled=ins[0].at if ins else k.now)
                self._note("entrada", f"{o['bee']} {'comprou' if o['side'] > 0 else 'vendeu'} {volume} {o['symbol']} a {br(price)}, stop {br(o['stop'])}")
            elif o["state"] == "enviando" and k.now - o["at"] >= NO_ANSWER_MS:
                self.book.set(o["id"], state="duvida")
                self._stop("travado", f"a ordem {o['id']} ficou sem resposta. Confira no terminal antes de religar", True)
        for o in self.book.open():
            # A big order may be filled in pieces, and the later ones arrive later.
            ins = [d for d in k.deals if d.way == "in" and d.magic == MAGIC and d.comment == o["id"]]
            if sum(d.volume for d in ins) > o["volume"]:
                o["volume"] = sum(d.volume for d in ins)
                o["price"] = sum(d.price * d.volume for d in ins) / o["volume"]
                self.book.set(o["id"], volume=o["volume"], price=o["price"])
            outs = [d for d in k.deals if d.way == "out" and d.position == o["ticket"]]
            gone = self._gone(o, k)
            pos = self._mine(o, k)
            if gone >= o["volume"]:
                out = sum(d.price * d.volume for d in outs) / gone
                self._finish(o, out, max(d.at for d in outs))
                if pos is None and any(p.ticket == o["ticket"] for p in k.positions):
                    self._stop("travado", f"a posição de {o['symbol']} foi virada por fora", True)
            elif pos is None:
                if self._waited(f"sumiu {o['id']}", k.now, NO_ANSWER_MS):
                    self._stop("travado", f"a posição de {o['symbol']} sumiu sem explicação", True)
            elif pos.volume != o["volume"] - gone:
                self._stop("travado", f"alguém mexeu na posição de {o['symbol']} por fora", True)

    def _finish(self, o: dict, out: float, at: int) -> None:
        x = reais(o["asset"], o["side"], o["volume"], o["price"], out)
        self.book.set(o["id"], state="fechada", out=out, closed=at, reais=x)
        self._note("saída", f"{o['bee']} saiu de {o['symbol']} a {br(out)}: {'−' if x < 0 else ''}R$ {f'{abs(x):.2f}'.replace('.', ',')}")

    @staticmethod
    def _mine(o: dict, k: Look) -> Position | None:
        return next((p for p in k.positions if p.ticket == o["ticket"] and p.side == o["side"]), None)

    @staticmethod
    def _gone(o: dict, k: Look) -> int:
        return sum(d.volume for d in k.deals if d.way == "out" and d.position == o["ticket"])

    def _waited(self, key: str, now: int, ms: int) -> bool:
        return now - self._tried.setdefault(key, now) >= ms

    # Money.

    def _open_result(self, o: dict) -> float:
        q = self.mt5.quote(o["symbol"])
        return reais(o["asset"], o["side"], o["volume"], o["price"], (q.bid if o["side"] > 0 else q.ask) if q else o["stop"])

    def loose(self) -> float:
        """The result of what is open, at the price it could leave at. Zero while the terminal does not say."""
        try:
            return sum(self._open_result(o) for o in self.book.open())
        except TerminalDown:
            return 0.0

    def _limits(self, k: Look) -> None:
        stops = self.book.stops()
        if "dia" in stops and day_of(stops["dia"]) != day_of(k.now):
            self.book.clear("dia")
        day, month = self.book.result(k.now)
        open_now = sum(self._open_result(o) for o in self.book.open())
        if day + open_now <= -DAY_LOSS:
            self._stop("dia", f"{SAID['dia']}. Volta no próximo pregão")
        if month + open_now <= -MONTH_LOSS:
            self._stop("mes", f"{SAID['mes']}. Só volta quando o dono reabrir")

    # What is open.

    def _must_leave(self, o: dict, k: Look) -> bool:
        s = session(o["asset"], day_of(k.now))
        if day_of(o["filled"]) != day_of(k.now):
            return True
        return self._pressed or bool(CLOSE_ALL & self.book.stops().keys()) or self.book.leaving(o["id"]) or s.status != "aberto" or k.now >= s.close - FLAT_MS

    def _protect(self, k: Look) -> None:
        for o in self.book.open():
            pos = self._mine(o, k)
            if not pos:
                continue
            if day_of(o["filled"]) != day_of(k.now) and f"outro dia {o['id']}" not in self._tried:
                self._tried[f"outro dia {o['id']}"] = k.now
                self.book.incident(f"a posição de {o['symbol']} passou de um dia para o outro", k.now)
            q = self.mt5.quote(o["symbol"])
            passed = q is not None and ((q.bid if o["side"] > 0 else q.ask) - o["stop"]) * o["side"] <= 0
            if self._must_leave(o, k) or passed:
                self._close(o, pos, k)
            elif pos.stop is None or (o["stop"] - pos.stop) * o["side"] > 1e-9:
                self._hold(o, pos, k)
        self._settle(Look(k.now, self.mt5.positions(), self.mt5.deals(k.now - DEALS_MS)))

    def _hold(self, o: dict, pos: Position, k: Look) -> None:
        """Puts the stop where it should be. A position that cannot have one is closed."""
        try:
            refused = not self.mt5.set_stop(pos.ticket, o["stop"]).ok
        except TerminalDown:
            refused = self._waited(f"sem stop {o['id']}", k.now, BARE_MS)
        if refused and pos.stop is None:
            self._stop("travado", f"a corretora não aceitou o stop de {o['symbol']}: saí da posição", True)
            self._close(o, pos, k)

    def _close(self, o: dict, pos: Position, k: Look) -> None:
        now = k.now
        last = self._tried.get(f"sair {o['id']}")
        if last is not None and now - last < AGAIN_MS:
            return
        self._tried[f"sair {o['id']}"] = now
        try:
            done = self.mt5.close(pos.ticket, min(pos.volume, o["volume"] - self._gone(o, k)))
            if not done.ok:
                self._once(o["id"], f"a corretora não fechou {o['symbol']}: {done.text}. Continuo tentando")
        except TerminalDown:
            self._once(o["id"], f"sem resposta ao fechar {o['symbol']}. Confiro e tento de novo")

    def _once(self, trade: str, text: str) -> None:
        """It tries every few seconds; the same answer is written down only the first time."""
        if self._told.get(trade) != text:
            self._told[trade] = text
            self._note("aviso", text)

    def _rescue(self) -> None:
        """The book cannot be written. With the button pressed, or late in the day, what is ours still goes out."""
        try:
            k = self._look(self.clock())
            for o in self.book.open() if k else []:
                pos = self._mine(o, k)
                left = o["volume"] - self._gone(o, k)
                if pos and left > 0 and self._must_leave(o, k):
                    self.mt5.close(pos.ticket, min(pos.volume, left))
        except (TerminalDown, sqlite3.Error, OSError) as err:
            self.say(f"Confira as posições no terminal: {err}")

    # New requests.

    def _floor(self, bee: str) -> str | None:
        try:
            bees = json.loads((self.folder / "andares.json").read_text("utf-8"))["abelhas"]
            return bees.get(bee)
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            return None

    def _requests(self, look: Look | None) -> None:
        for path in sorted((self.folder / "pedidos").glob("*.json")):
            now = self.clock()
            try:
                x = parse(path.read_bytes())
            except Refused as r:
                if r.id is None:
                    self._note("estragado", f"{path.name[:40]}: {r}")
                elif self.book.order(r.id) is None:
                    self.book.refuse(r.id, "?", str(r), now)
                    self.say(f"recusado: {r.id}, {r}")
                path.unlink()
                continue
            if self.book.order(x.id):
                self._note("repetido", f"o pedido {x.id} já tinha sido usado e foi ignorado")
            elif isinstance(x, Enter):
                self._enter(x, now)
            else:
                self._change(x, now)
            path.unlink()

    def _enter(self, o: Enter, now: int) -> None:
        # Looked at again for each one: the request before it may have changed everything.
        k = self._look(now)
        why = self.blocked or self._why_not(o, k)
        if why:
            self.book.refuse(o.id, "entrar", why, now)
            self.say(f"recusado: {o.id}, {why}")
            return
        self.book.begin(o, now)
        try:
            a = self.mt5.send(Request(o.symbol, o.side, o.contracts, o.stop, o.target, o.id))
        except TerminalDown:
            self._note("aviso", f"a ordem {o.id} ficou sem resposta. Não mando de novo")
            return
        if not a.ok:
            self.book.set(o.id, state="recusada", why=f"corretora: {a.text}")
            return
        k = self._look(now)
        if k:
            self._settle(k)
            self._protect(k)

    def _why_not(self, o: Enter, k: Look) -> str | None:
        mine = self.book.open()
        tickets = {m["ticket"]: m for m in mine}
        foreign = next((p.symbol for p in k.positions if p.symbol[:3] in SPEC and (p.ticket not in tickets or p.side != tickets[p.ticket]["side"])), None)
        at_stop = sum(min(0.0, reais(m["asset"], m["side"], m["volume"], m["price"], m["stop"])) for m in mine)
        day, month = self.book.result(k.now)
        return why_not(o, View(
            now=k.now, floor=self._floor(o.bee), stops={s: SAID[s] for s in self.book.stops()}, needs=self.floor, session=session(o.asset, day_of(k.now)), quote=self.mt5.quote(o.symbol),
            busy=any(m["asset"] == o.asset for m in mine), foreign=foreign, unsure=any(u["state"] == "enviando" for u in self.book.unsure()),
            max_contracts=self.max_contracts, day=day + at_stop, month=month + at_stop))

    def _change(self, x: Move | Leave, now: int) -> None:
        """Both only lessen the risk, so they are taken at any time, with the house stopped too."""
        o = self.book.order(x.trade)
        kind = "stop" if isinstance(x, Move) else "sair"
        if not o or o["state"] != "aberta":
            return self.book.refuse(x.id, kind, "essa entrada não está aberta", now)
        if isinstance(x, Move):
            if not on_tick(o["asset"], x.stop) or (x.stop - o["stop"]) * o["side"] <= 0:
                return self.book.refuse(x.id, kind, "o stop só anda a favor, de variação em variação", now)
            self.book.set(o["id"], stop=x.stop)
        self.book.accept(x.id, kind, x.trade, now)
        k = self._look(now)
        if k:
            self._protect(k)


STAGE = {"pregoes": 20, "ordens": 15, "variacoes": 1.0}


def stage(book: Book) -> dict:
    """How the demo stage goes. An incident starts the count again."""
    events = book.events()
    bad = [e["at"] for e in events if e["kind"] == "incidente"]
    since = max(bad, default=0)
    filled = [o for o in book.closed() + book.open() if o["filled"] > since]
    slips = [(o["price"] - o["supposed"]) * o["side"] / SPEC[o["asset"]][0] for o in filled]
    out = {
        "pregoes": sum(1 for d in book.sessions() if not since or d > day_of(since)),
        "ordens": len(filled),
        "variacoes": round(sum(slips) / len(slips), 2) if slips else None,
        "incidentes": len(bad),
        "botao": any(e["kind"] == "parada" and "botão" in e["text"] for e in events),
    }
    out["passou"] = out["pregoes"] >= STAGE["pregoes"] and out["ordens"] >= STAGE["ordens"] and out["variacoes"] <= STAGE["variacoes"] and out["botao"]
    return out
