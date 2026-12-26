// The daily lab's own SQLite file (data/b3/diario.sqlite): what B3 and the Central Bank published, and what was tested.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import type { DailyRow } from "./cotahist.js";
import { tradingName, type CashEvent, type SplitEvent } from "./events.js";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS daily (
  ticker TEXT NOT NULL, date TEXT NOT NULL, name TEXT NOT NULL, cls TEXT NOT NULL, mark TEXT NOT NULL, isin TEXT NOT NULL, dist INTEGER NOT NULL,
  open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, close REAL NOT NULL, volume REAL NOT NULL, PRIMARY KEY (ticker, date)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS daily_date ON daily(date);
CREATE TABLE IF NOT EXISTS years (year INTEGER PRIMARY KEY, rows INTEGER NOT NULL, complete INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS cdi (date TEXT PRIMARY KEY, rate REAL NOT NULL);
CREATE TABLE IF NOT EXISTS cash (name TEXT NOT NULL, cls TEXT NOT NULL, last_day TEXT NOT NULL, kind TEXT NOT NULL, value REAL NOT NULL, prior_close REAL);
CREATE INDEX IF NOT EXISTS cash_name ON cash(name);
CREATE TABLE IF NOT EXISTS splits (source TEXT NOT NULL, code TEXT NOT NULL, isin TEXT NOT NULL, day TEXT NOT NULL, factor REAL NOT NULL);
CREATE INDEX IF NOT EXISTS splits_code ON splits(code);
CREATE TABLE IF NOT EXISTS asked (kind TEXT NOT NULL, key TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (kind, key));
`;

const PUT = "INSERT OR REPLACE INTO daily (ticker, date, name, cls, mark, isin, dist, open, high, low, close, volume) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";
const values = (r: DailyRow) => [r.ticker, r.date, r.name, r.cls, r.mark, r.isin, r.dist, r.open, r.high, r.low, r.close, r.volume] as const;

export class DailyStore {
  private db: DatabaseSync;
  private statements = new Map<string, StatementSync>();

  constructor(path: string, readOnly = false) {
    if (path !== ":memory:" && !readOnly) mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path, { readOnly });
    this.db.exec("PRAGMA busy_timeout = 5000;");
    if (!readOnly) this.db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; ${SCHEMA}`);
  }

  protected q(sql: string): StatementSync {
    let s = this.statements.get(sql);
    if (!s) this.statements.set(sql, (s = this.db.prepare(sql)));
    return s;
  }

  transaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const out = fn();
      this.db.exec("COMMIT");
      return out;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  /** All or nothing: if the file turns out to be cut short, the year stays as it was. */
  async replaceYear(year: number, rows: AsyncIterable<DailyRow>, complete: boolean): Promise<number> {
    let n = 0;
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.q("DELETE FROM daily WHERE date >= ? AND date < ?").run(`${year}`, `${year + 1}`);
      const put = this.q(PUT);
      for await (const r of rows) {
        if (!r.date.startsWith(`${year}-`)) throw new Error(`O arquivo de ${year} traz o dia ${r.date}.`);
        put.run(...values(r));
        n++;
      }
      this.q("INSERT OR REPLACE INTO years VALUES (?, ?, ?)").run(year, n, complete ? 1 : 0);
      this.db.exec("COMMIT");
      return n;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  upsertDay(rows: DailyRow[]): void {
    this.transaction(() => rows.forEach((r) => this.q(PUT).run(...values(r))));
  }

  years(): Map<number, { rows: number; complete: boolean }> {
    const rows = this.q("SELECT year, rows, complete FROM years ORDER BY year").all() as Array<{ year: number; rows: number; complete: number }>;
    return new Map(rows.map((r) => [r.year, { rows: r.rows, complete: r.complete === 1 }]));
  }

  sessions(): string[] {
    return (this.q("SELECT DISTINCT date AS d FROM daily ORDER BY date").all() as Array<{ d: string }>).map((r) => r.d);
  }

  tickers(): string[] {
    return (this.q("SELECT DISTINCT ticker AS t FROM daily ORDER BY ticker").all() as Array<{ t: string }>).map((r) => r.t);
  }

  series(ticker: string): DailyRow[] {
    return this.q("SELECT date, ticker, name, cls, mark, isin, dist, open, high, low, close, volume FROM daily WHERE ticker = ? ORDER BY date")
      .all(ticker)
      .map((r) => ({ ...r }) as unknown as DailyRow);
  }

  /** R$ traded per session, by code. */
  volumes(sessions: string[]): Map<string, Float64Array> {
    const at = new Map(sessions.map((d, i) => [d, i]));
    const out = new Map<string, Float64Array>();
    for (const r of this.q("SELECT ticker, date, volume FROM daily").iterate() as Iterable<{ ticker: string; date: string; volume: number }>) {
      let v = out.get(r.ticker);
      if (!v) out.set(r.ticker, (v = new Float64Array(sessions.length)));
      v[at.get(r.date)!] = r.volume;
    }
    return out;
  }

  /** Every trading name each code has had, and the last session under it. */
  names(tickers: string[]): Array<{ ticker: string; name: string; last: string }> {
    const q = this.q("SELECT ticker, name, MAX(date) AS last FROM daily WHERE ticker = ? GROUP BY name ORDER BY last");
    return tickers.flatMap((t) => q.all(t).map((r) => ({ ...r }) as unknown as { ticker: string; name: string; last: string }));
  }

  /** Sessions in which the event counter changed. */
  marks(ticker: string): Array<{ date: string; previous: string; mark: string }> {
    return this.q(
      `SELECT date, previous, mark FROM (SELECT date, mark, dist, LAG(dist) OVER w AS was, LAG(date) OVER w AS previous FROM daily WHERE ticker = ? WINDOW w AS (ORDER BY date))
       WHERE dist <> was ORDER BY date`,
    )
      .all(ticker)
      .map((r) => ({ ...r }) as unknown as { date: string; previous: string; mark: string });
  }

  askedAt(kind: string, key: string): string | null {
    return (this.q("SELECT day FROM asked WHERE kind = ? AND key = ?").get(kind, key) as { day: string } | undefined)?.day ?? null;
  }

  private setAsked(kind: string, key: string, day: string): void {
    this.q("INSERT OR REPLACE INTO asked VALUES (?, ?, ?)").run(kind, key, day);
  }

  /** Replaces what was known under that name. Equal rows are kept: they are instalments. */
  putCash(name: string, rows: CashEvent[], today: string): void {
    this.transaction(() => {
      this.q("DELETE FROM cash WHERE name = ?").run(name);
      for (const r of rows) this.q("INSERT INTO cash VALUES (?, ?, ?, ?, ?, ?)").run(name, r.cls, r.lastDay, r.kind, r.value, r.priorClose);
      this.setAsked("cash", name, today);
    });
  }

  cash(name: string): CashEvent[] {
    return this.q("SELECT cls, last_day AS lastDay, kind, value, prior_close AS priorClose FROM cash WHERE name = ? ORDER BY rowid")
      .all(tradingName(name))
      .map((r) => ({ ...r }) as unknown as CashEvent);
  }

  /** `code` is the company's four letters for B3, the whole code for Yahoo. */
  putSplits(source: "b3" | "yahoo", code: string, rows: Array<{ day: string; factor: number; isin: string }>, today: string): void {
    this.transaction(() => {
      this.q("DELETE FROM splits WHERE source = ? AND code = ?").run(source, code);
      for (const r of rows) this.q("INSERT INTO splits VALUES (?, ?, ?, ?, ?)").run(source, code, r.isin, r.day, r.factor);
      this.setAsked(source === "b3" ? "splits" : "yahoo", code, today);
    });
  }

  splits(ticker: string): SplitEvent[] {
    return this.q(
      `SELECT day, factor, source FROM splits WHERE (source = 'yahoo' AND code = ?1)
         OR (source = 'b3' AND code = substr(?1, 1, 4) AND isin IN (SELECT DISTINCT isin FROM daily WHERE ticker = ?1)) ORDER BY source, day`,
    )
      .all(ticker)
      .map((r) => ({ ...r }) as unknown as SplitEvent);
  }

  putCdi(rows: Array<{ date: string; rate: number }>): void {
    this.transaction(() => rows.forEach((r) => this.q("INSERT OR REPLACE INTO cdi VALUES (?, ?)").run(r.date, r.rate)));
  }

  /** Fraction earned from that day to the next session. */
  cdi(): Map<string, number> {
    return new Map((this.q("SELECT date, rate FROM cdi ORDER BY date").all() as Array<{ date: string; rate: number }>).map((r) => [r.date, r.rate]));
  }

  close(): void {
    this.db.close();
  }
}
