// The daily lab's own SQLite file (data/b3/diario.sqlite): what B3 and the Central Bank published, and what was tested.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import type { DailyRow } from "./cotahist.js";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS daily (
  ticker TEXT NOT NULL, date TEXT NOT NULL, name TEXT NOT NULL, cls TEXT NOT NULL, mark TEXT NOT NULL, isin TEXT NOT NULL, dist INTEGER NOT NULL,
  open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, close REAL NOT NULL, volume REAL NOT NULL, PRIMARY KEY (ticker, date)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS daily_date ON daily(date);
CREATE TABLE IF NOT EXISTS years (year INTEGER PRIMARY KEY, rows INTEGER NOT NULL, complete INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS cdi (date TEXT PRIMARY KEY, rate REAL NOT NULL);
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
