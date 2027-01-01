"""Everything that was asked, done and refused. What is not written here first is not sent."""

import sqlite3
from pathlib import Path

from .hours import day_of
from .rules import Enter

SCHEMA = """
CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, kind TEXT NOT NULL, at INTEGER NOT NULL, state TEXT NOT NULL, why TEXT, trade TEXT,
  bee TEXT, asset TEXT, symbol TEXT, side INTEGER, contracts INTEGER, supposed REAL, stop REAL, target REAL,
  ticket INTEGER, volume INTEGER, price REAL, filled INTEGER, out REAL, closed INTEGER, reais REAL);
CREATE TABLE IF NOT EXISTS events (at INTEGER NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS stops (kind TEXT PRIMARY KEY, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (day TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS reopened (at INTEGER NOT NULL);
"""
# States of an entry: enviando (no answer yet), duvida (none for too long), aberta, fechada, recusada.
UNSURE = ("enviando", "duvida")


class Book:
    def __init__(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True)
        # Held until the program ends, even by a crash: two operators over one folder would send twice.
        self._lock = sqlite3.connect(f"{path}.trava", timeout=0, isolation_level=None)
        try:
            self._lock.execute("BEGIN EXCLUSIVE")
        except sqlite3.OperationalError as err:
            self._lock.close()
            raise RuntimeError("Já há um operador aberto nesta pasta.") from err
        self.db = sqlite3.connect(path, isolation_level=None)
        self.db.row_factory = sqlite3.Row
        self.db.executescript("PRAGMA synchronous = FULL;" + SCHEMA)

    def close(self) -> None:
        self.db.close()
        self._lock.close()

    def _all(self, sql: str, *a) -> list[dict]:
        return [dict(r) for r in self.db.execute(sql, a)]

    def order(self, id: str) -> dict | None:
        return next(iter(self._all("SELECT * FROM orders WHERE id = ?", id)), None)

    def refuse(self, id: str, kind: str, why: str, now: int) -> None:
        self.db.execute("INSERT INTO orders (id, kind, at, state, why) VALUES (?, ?, ?, 'recusada', ?)", (id, kind, now, why))

    def begin(self, o: Enter, now: int) -> None:
        self.db.execute("INSERT INTO orders (id, kind, at, state, bee, asset, symbol, side, contracts, supposed, stop, target) VALUES (?, 'entrar', ?, 'enviando', ?, ?, ?, ?, ?, ?, ?, ?)",
                        (o.id, now, o.bee, o.asset, o.symbol, o.side, o.contracts, o.price, o.stop, o.target))

    def accept(self, id: str, kind: str, trade: str, now: int) -> None:
        self.db.execute("INSERT INTO orders (id, kind, at, state, trade) VALUES (?, ?, ?, 'aceita', ?)", (id, kind, now, trade))

    def set(self, id: str, **values) -> None:
        self.db.execute(f"UPDATE orders SET {', '.join(f'{k} = ?' for k in values)} WHERE id = ?", (*values.values(), id))

    def open(self) -> list[dict]:
        return self._all("SELECT * FROM orders WHERE kind = 'entrar' AND state = 'aberta' ORDER BY at")

    def unsure(self) -> list[dict]:
        return self._all("SELECT * FROM orders WHERE kind = 'entrar' AND state IN (?, ?) ORDER BY at", *UNSURE)

    def closed(self) -> list[dict]:
        return self._all("SELECT * FROM orders WHERE state = 'fechada' ORDER BY closed")

    def last(self, n: int) -> list[dict]:
        """Entries asked for, the newest first."""
        return self._all("SELECT * FROM orders WHERE kind = 'entrar' ORDER BY at DESC, rowid DESC LIMIT ?", n)

    def refusals(self) -> list[dict]:
        return self._all("SELECT why, count(*) AS times FROM orders WHERE kind = 'entrar' AND state = 'recusada' GROUP BY why ORDER BY times DESC, why")

    def leaving(self, trade: str) -> bool:
        return bool(self._all("SELECT 1 FROM orders WHERE kind = 'sair' AND state = 'aceita' AND trade = ?", trade))

    def note(self, kind: str, text: str, now: int) -> None:
        self.db.execute("INSERT INTO events VALUES (?, ?, ?)", (now, kind, text))

    def incident(self, text: str, now: int) -> None:
        self.note("incidente", text, now)

    def events(self) -> list[dict]:
        return self._all("SELECT * FROM events ORDER BY rowid")

    def stop(self, kind: str, now: int) -> None:
        self.db.execute("INSERT OR IGNORE INTO stops VALUES (?, ?)", (kind, now))

    def clear(self, kind: str) -> None:
        self.db.execute("DELETE FROM stops WHERE kind = ?", (kind,))

    def stops(self) -> dict[str, int]:
        return {r["kind"]: r["at"] for r in self._all("SELECT * FROM stops ORDER BY at")}

    def reopen(self, now: int) -> None:
        self.db.execute("INSERT INTO reopened VALUES (?)", (now,))

    def result(self, now: int) -> tuple[float, float]:
        """Closed today, and this month since the owner last reopened it."""
        day = day_of(now)
        since = self.db.execute("SELECT max(at) FROM reopened").fetchone()[0] or 0
        done = [(day_of(r["closed"]), r["closed"], r["reais"]) for r in self.closed()]
        return sum(x for d, _, x in done if d == day), sum(x for d, at, x in done if d[:7] == day[:7] and at > since)

    def session(self, day: str) -> None:
        self.db.execute("INSERT OR IGNORE INTO sessions VALUES (?)", (day,))

    def sessions(self) -> list[str]:
        return [r["day"] for r in self._all("SELECT day FROM sessions ORDER BY day")]
