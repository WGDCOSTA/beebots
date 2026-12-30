"""What the operator needs from a trading terminal. Only the pretend one of sim.py exists."""

from dataclasses import dataclass
from typing import Protocol

# Marks the orders that are ours.
MAGIC = 3_302_027


class TerminalDown(Exception):
    """No connection, or no answer. After sending, it does NOT mean that nothing was done."""


@dataclass(frozen=True)
class Account:
    id: str
    demo: bool
    trading: bool


@dataclass(frozen=True)
class Quote:
    at: int
    bid: float
    ask: float


@dataclass(frozen=True)
class Position:
    ticket: int
    symbol: str
    side: int
    volume: int
    price: float
    stop: float | None
    magic: int
    comment: str


@dataclass(frozen=True)
class Deal:
    """`position` ties the way out to the way in. A stop done by the broker does not carry our mark."""
    position: int
    symbol: str
    at: int
    way: str  # "in" or "out"
    volume: int
    price: float
    magic: int
    comment: str


@dataclass(frozen=True)
class Request:
    """At market, with the stop kept by the broker."""
    symbol: str
    side: int
    volume: int
    stop: float
    target: float | None
    comment: str
    magic: int = MAGIC


@dataclass(frozen=True)
class Answer:
    ok: bool
    text: str = ""


class Terminal(Protocol):
    def account(self) -> Account: ...
    def quote(self, symbol: str) -> Quote | None: ...
    def positions(self) -> list[Position]: ...
    def deals(self, since: int) -> list[Deal]: ...
    def send(self, request: Request) -> Answer: ...
    def set_stop(self, ticket: int, stop: float) -> Answer: ...
    def close(self, ticket: int, volume: int) -> Answer:
        """By ticket: a position that is already gone is refused, and never turned into its opposite."""
        ...
