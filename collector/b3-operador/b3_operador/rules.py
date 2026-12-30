"""Reads a request and says why it cannot go out. Pure: everything it needs is given to it."""

import json
import math
import re
from dataclasses import dataclass

from .hours import NO_ENTRY_MS, Session
from .terminal import Quote

DAY_LOSS = 500.0
MONTH_LOSS = 2000.0
FLOOR = "estagio"
FLOORS = {"estagio": "no Estágio", "ensaio": "no ensaio"}
CONTRACTS = 1
QUOTE_MS = 5_000
VALID_MS = 60_000
AHEAD_MS = 2_000
_BIG = 8_192

# (tick, reais per point, fee in reais each way). The simulator's.
SPEC = {"WIN": (5.0, 0.2, 0.25), "WDO": (0.5, 10.0, 1.2)}


class Refused(Exception):
    """`id` when the request was at least that readable."""

    def __init__(self, text: str, id: str | None = None):
        super().__init__(text)
        self.id = id


@dataclass(frozen=True)
class Enter:
    id: str
    bee: str
    asset: str
    symbol: str
    side: int
    contracts: int
    price: float  # what the simulator supposes
    stop: float
    target: float | None
    made: int
    until: int


@dataclass(frozen=True)
class Move:
    id: str
    trade: str
    stop: float


@dataclass(frozen=True)
class Leave:
    id: str
    trade: str


_ID = re.compile(r"[A-Za-z0-9-]{8,27}")
_FIELDS = {
    "entrar": {"abelha", "ativo", "contrato", "lado", "contratos", "preco", "stop", "alvo", "feito", "validade"},
    "stop": {"entrada", "stop"},
    "sair": {"entrada"},
}


def _constant(name: str):
    raise ValueError(name)


def parse(raw: bytes) -> Enter | Move | Leave:
    try:
        x = json.loads(raw.decode("utf-8"), parse_constant=_constant) if len(raw) <= _BIG else None
    except (ValueError, RecursionError):
        x = None
    if not isinstance(x, dict) or not isinstance(x.get("id"), str) or not _ID.fullmatch(x["id"]):
        raise Refused("pedido ilegível")
    i = x["id"]

    def need(ok: bool, text: str) -> None:
        if not ok:
            raise Refused(text, i)

    def number(name: str) -> float:
        v = x.get(name)
        need(type(v) in (int, float) and abs(v) < 1e15 and math.isfinite(v) and v > 0, f"falta o {name}, ou não é um preço")
        return float(v)

    def whole(name: str) -> int:
        need(type(x.get(name)) is int, f"{name} precisa ser um número inteiro")
        return x[name]

    kind = x.get("tipo")
    need(isinstance(kind, str) and kind in _FIELDS, "tipo de pedido desconhecido")
    extra = set(x) - _FIELDS[kind] - {"id", "tipo"}
    need(not extra, "campo desconhecido no pedido")
    if kind != "entrar":
        need(isinstance(x.get("entrada"), str), "falta dizer de qual entrada")
        return Leave(i, x["entrada"]) if kind == "sair" else Move(i, x["entrada"], number("stop"))

    need(isinstance(x.get("abelha"), str), "falta a abelha")
    need(isinstance(x.get("ativo"), str) and x["ativo"] in SPEC, "ativo desconhecido")
    need(isinstance(x.get("contrato"), str) and re.fullmatch(x["ativo"] + r"[FGHJKMNQUVXZ]\d{2}", x["contrato"]) is not None, "o contrato não é deste ativo")
    need(whole("lado") in (1, -1), "lado precisa ser 1 (compra) ou -1 (venda)")
    need(whole("contratos") > 0, "contratos precisa ser maior que zero")
    return Enter(i, x["abelha"], x["ativo"], x["contrato"], x["lado"], x["contratos"], number("preco"), number("stop"),
                 None if x.get("alvo") is None else number("alvo"), whole("feito"), whole("validade"))


def on_tick(asset: str, price: float) -> bool:
    n = price / SPEC[asset][0]
    return abs(n - round(n)) < 1e-6


def reais(asset: str, side: int, volume: int, entry: float, out: float) -> float:
    """Fees paid, both ways."""
    _, point, fee = SPEC[asset]
    return round(((out - entry) * side * point - 2 * fee) * volume, 2)


def money(x: float) -> str:
    return f"R$ {x:,.0f}".replace(",", ".")


def br(x: float) -> str:
    """As it is written in Brazil: 170.505 and 5.693,5."""
    text = f"{abs(x):,.2f}" if round(x, 1) != round(x, 2) else f"{abs(x):,.1f}".removesuffix(".0")
    return ("−" if x < 0 else "") + text.translate(str.maketrans(",.", ".,"))


@dataclass(frozen=True)
class View:
    """The house, at the moment of deciding."""
    now: int
    floor: str | None
    stops: dict[str, str]  # why nobody can go in
    session: Session
    quote: Quote | None
    busy: bool  # there is already a position in this asset
    foreign: str | None
    unsure: bool  # an order without an answer
    max_contracts: int
    # Closed today and this month, with what the open ones lose at their stops.
    day: float
    month: float
    # The floor that may go in here.
    needs: str = FLOOR


def why_not(o: Enter, v: View) -> str | None:
    tick, point, _ = SPEC[o.asset]
    for text in v.stops.values():
        return text
    if v.foreign:
        return f"há uma posição de {v.foreign} que eu não abri"
    if v.unsure:
        return "há uma ordem sem resposta da corretora"
    if v.floor != v.needs:
        return f"a abelha não está {FLOORS[v.needs]}"
    if o.made > v.now + AHEAD_MS:
        return "o pedido diz que foi feito no futuro"
    if v.now >= o.until or o.until - v.now > VALID_MS:
        return "passou da validade, ou ela é longa demais"
    if v.session.status == "desconhecido":
        return "não tenho os horários da B3 para hoje"
    if not v.session.now(v.now):
        return "o mercado está fechado"
    if v.now >= v.session.close - NO_ENTRY_MS:
        return "passou da hora de entrar"
    q = v.quote
    if q is None or not 0 < q.bid < q.ask or not -AHEAD_MS <= v.now - q.at <= QUOTE_MS:
        return "a cotação está parada ou estranha"
    if o.contracts > v.max_contracts:
        return f"contratos demais: o máximo é {v.max_contracts}"
    if v.busy:
        return "já há posição neste ativo"
    if not on_tick(o.asset, o.stop) or (o.target is not None and not on_tick(o.asset, o.target)):
        return f"o stop e o alvo precisam respeitar a variação de {tick:g}"
    entry, out = (q.ask, q.bid) if o.side > 0 else (q.bid, q.ask)
    if (out - o.stop) * o.side <= 0:
        return "o stop está do lado errado do preço, ou já foi atingido"
    if o.target is not None and (o.target - entry) * o.side <= 0:
        return "o alvo está do lado errado do preço, ou já foi atingido"
    # The stop itself may slip a tick.
    risk = -reais(o.asset, o.side, o.contracts, entry, o.stop) + tick * point * o.contracts
    if v.day - risk < -DAY_LOSS:
        return f"a perda possível não cabe no limite de {money(DAY_LOSS)} do dia"
    if v.month - risk < -MONTH_LOSS:
        return f"a perda possível não cabe no limite de {money(MONTH_LOSS)} do mês"
    return None
