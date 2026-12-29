// The B3 engine's own SQLite file: minute bars, the contract in force each day, and what we know about data quality.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import { b3Date } from "./calendar.js";
import type { Asset } from "./scalp/download.js";
import type { AFTER } from "./scalp/reactions.js";
import type { Bar, Hit, Kind, Root } from "./types.js";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS instruments (
  symbol TEXT PRIMARY KEY, root TEXT NOT NULL, kind TEXT NOT NULL, point_value REAL NOT NULL, tick_size REAL NOT NULL,
  lot REAL NOT NULL, expires_at INTEGER, limit_low REAL, limit_high REAL, updated_ts INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS active_contracts (session_date TEXT NOT NULL, root TEXT NOT NULL, symbol TEXT NOT NULL, PRIMARY KEY (session_date, root));
CREATE TABLE IF NOT EXISTS bars_m1 (
  symbol TEXT NOT NULL, ts INTEGER NOT NULL, o REAL NOT NULL, h REAL NOT NULL, l REAL NOT NULL, c REAL NOT NULL,
  vol REAL NOT NULL, trades INTEGER NOT NULL, PRIMARY KEY (symbol, ts)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS hits (
  symbol TEXT NOT NULL, ts INTEGER NOT NULL, buy REAL NOT NULL, sell REAL NOT NULL, other REAL NOT NULL, price REAL NOT NULL, PRIMARY KEY (symbol, ts)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS readings (
  asset TEXT NOT NULL, rules INTEGER NOT NULL, at INTEGER NOT NULL, id TEXT NOT NULL, side INTEGER NOT NULL, date TEXT NOT NULL, symbol TEXT NOT NULL,
  price REAL NOT NULL, text TEXT NOT NULL, after1 REAL, after5 REAL, after15 REAL, after30 REAL, PRIMARY KEY (asset, rules, at, id, side)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS reader_seq (reader TEXT PRIMARY KEY, seq INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS latency_hist (session_date TEXT NOT NULL, bucket_ms INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (session_date, bucket_ms));
CREATE TABLE IF NOT EXISTS rejects (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, kind TEXT NOT NULL, symbol TEXT NOT NULL, reason TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS rejects_ts ON rejects(ts);
`;

const BUCKET_MS = 100;
const MAX_LATENCY_MS = 60_000;
const KEEP_REJECTS_MS = 7 * 86_400_000;
const KEEP_HITS_MS = 60 * 86_400_000;

/** Go up when a limit of the readings changes: cases of different rules are not counted together. */
const READING_RULES = 1;

/** A reading of the book or the tape, and the points in its favour some minutes later; null when the price was not known. */
export interface ReadingRow {
  asset: Asset;
  symbol: string;
  date: string;
  id: string;
  side: 1 | -1;
  at: number;
  price: number;
  text: string;
  after: Record<(typeof AFTER)[number], number | null>;
}

export interface InstrumentRow {
  symbol: string;
  root: Root;
  kind: Kind;
  pointValue: number;
  tickSize: number;
  lot: number;
  expiresAt: number | null;
  limitLow: number | null;
  limitHigh: number | null;
}

export interface Latency {
  n: number;
  p50: number;
  p95: number;
}

export interface Coverage {
  symbol: string;
  first: number;
  last: number;
  bars: number;
  days: number;
}

function readingRow(r: Record<string, unknown>): ReadingRow {
  const { asset, symbol, date, id, side, at, price, text, after1, after5, after15, after30 } = r;
  return { asset, symbol, date, id, side, at, price, text, after: { 1: after1, 5: after5, 15: after15, 30: after30 } } as ReadingRow;
}

export class B3Store {
  private db: DatabaseSync;
  private statements = new Map<string, StatementSync>();

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;");
    this.db.exec(SCHEMA);
  }

  private q(sql: string): StatementSync {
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

  upsertInstrument(i: InstrumentRow, now: number): void {
    this.q("INSERT OR REPLACE INTO instruments VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
      i.symbol, i.root, i.kind, i.pointValue, i.tickSize, i.lot, i.expiresAt, i.limitLow, i.limitHigh, now,
    );
  }

  instrument(symbol: string): InstrumentRow | null {
    const r = this.q(
      "SELECT symbol, root, kind, point_value AS pointValue, tick_size AS tickSize, lot, expires_at AS expiresAt, limit_low AS limitLow, limit_high AS limitHigh FROM instruments WHERE symbol = ?",
    ).get(symbol);
    return r ? ({ ...r } as unknown as InstrumentRow) : null;
  }

  /** First write wins for a (date, root): the contract never changes inside a session. Returns the symbol in force. */
  setActive(date: string, root: Root, symbol: string): string {
    this.q("INSERT OR IGNORE INTO active_contracts VALUES (?, ?, ?)").run(date, root, symbol);
    return this.active(date)[root]!;
  }

  active(date: string): Partial<Record<Root, string>> {
    const rows = this.q("SELECT root, symbol FROM active_contracts WHERE session_date = ?").all(date) as Array<{ root: Root; symbol: string }>;
    return Object.fromEntries(rows.map((r) => [r.root, r.symbol]));
  }

  activeHistory(): Array<{ date: string; root: Root; symbol: string }> {
    const rows = this.q("SELECT session_date AS date, root, symbol FROM active_contracts ORDER BY session_date, root").all();
    return rows.map((r) => ({ ...r })) as Array<{ date: string; root: Root; symbol: string }>;
  }

  upsertBars(symbol: string, bars: Bar[]): { inserted: number; revised: number } {
    const old = this.q("SELECT o, h, l, c, vol, trades FROM bars_m1 WHERE symbol = ? AND ts = ?");
    const put = this.q("INSERT OR REPLACE INTO bars_m1 VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    let inserted = 0;
    let revised = 0;
    for (const b of bars) {
      const was = old.get(symbol, b.ts) as Omit<Bar, "ts"> | undefined;
      if (was && was.o === b.o && was.h === b.h && was.l === b.l && was.c === b.c && was.vol === b.vol && was.trades === b.trades) continue;
      put.run(symbol, b.ts, b.o, b.h, b.l, b.c, b.vol, b.trades);
      if (was) revised++;
      else inserted++;
    }
    return { inserted, revised };
  }

  /** `from` inclusive, `to` exclusive, oldest first. */
  bars(symbol: string, from: number, to: number): Bar[] {
    const end = Math.min(to, Number.MAX_SAFE_INTEGER);
    return this.q("SELECT ts, o, h, l, c, vol, trades FROM bars_m1 WHERE symbol = ? AND ts >= ? AND ts < ? ORDER BY ts")
      .all(symbol, from, end)
      .map((r) => ({ ...r }) as unknown as Bar);
  }

  /** Ten seconds sent again replace the ones before. */
  addHits(symbol: string, hits: Hit[]): void {
    const put = this.q("INSERT OR REPLACE INTO hits VALUES (?, ?, ?, ?, ?, ?)");
    for (const h of hits) put.run(symbol, h.ts, h.buy, h.sell, h.other, h.price);
  }

  /** `from` inclusive, `to` exclusive, oldest first. */
  hits(symbol: string, from: number, to: number): Hit[] {
    return this.q("SELECT ts, buy, sell, other, price FROM hits WHERE symbol = ? AND ts >= ? AND ts < ? ORDER BY ts")
      .all(symbol, from, to)
      .map((r) => ({ ...r }) as unknown as Hit);
  }

  /** Each session with hits of an asset, the oldest first. A session never crosses midnight in UTC. */
  hitDays(root: string): Array<{ symbol: string; first: number; last: number }> {
    return this.q("SELECT symbol, MIN(ts) AS first, MAX(ts) AS last FROM hits WHERE symbol LIKE ? GROUP BY symbol, ts / 86400000 ORDER BY first")
      .all(`${root}%`) as Array<{ symbol: string; first: number; last: number }>;
  }

  /** Changes whenever the hits of a stretch do. */
  hitsMark(symbol: string, from: number, to: number): { n: number; last: number | null; total: number | null } {
    return this.q("SELECT COUNT(*) AS n, MAX(ts) AS last, SUM(buy + 2 * sell + 3 * other) AS total FROM hits WHERE symbol = ? AND ts >= ? AND ts < ?").get(symbol, from, to) as { n: number; last: number | null; total: number | null };
  }

  lastHitTs(symbol: string): number | null {
    return (this.q("SELECT MAX(ts) AS ts FROM hits WHERE symbol = ?").get(symbol) as { ts: number | null }).ts;
  }

  lastBarTs(symbol: string): number | null {
    return (this.q("SELECT MAX(ts) AS ts FROM bars_m1 WHERE symbol = ?").get(symbol) as { ts: number | null }).ts;
  }

  /** False if it was there already. */
  addReading(r: ReadingRow): boolean {
    return this.q("INSERT OR IGNORE INTO readings (asset, rules, at, id, side, date, symbol, price, text) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(r.asset, READING_RULES, r.at, r.id, r.side, r.date, r.symbol, r.price, r.text).changes > 0;
  }

  setReadingAfter(r: ReadingRow, minutes: (typeof AFTER)[number]): void {
    this.q(`UPDATE readings SET after${minutes} = ? WHERE asset = ? AND rules = ? AND at = ? AND id = ? AND side = ?`).run(r.after[minutes], r.asset, READING_RULES, r.at, r.id, r.side);
  }

  /** The oldest first. */
  readings(asset: Asset): ReadingRow[] {
    return this.q("SELECT * FROM readings WHERE asset = ? AND rules = ? ORDER BY at").all(asset, READING_RULES).map(readingRow);
  }

  readingsSince(at: number): ReadingRow[] {
    return this.q("SELECT * FROM readings WHERE rules = ? AND at >= ? ORDER BY at").all(READING_RULES, at).map(readingRow);
  }

  /** Minutes stored per day, for each contract or series of a root. */
  minutesPerDay(root: Root): Map<string, Map<string, number>> {
    const rows = this.q("SELECT symbol, ts / 3600000 AS hour, COUNT(*) AS n FROM bars_m1 WHERE symbol >= ? AND symbol < ? GROUP BY symbol, hour").all(root, `${root}~`) as Array<{ symbol: string; hour: number; n: number }>;
    const out = new Map<string, Map<string, number>>();
    for (const { symbol, hour, n } of rows) {
      const days = out.get(symbol) ?? new Map<string, number>();
      const date = b3Date(hour * 3_600_000);
      out.set(symbol, days.set(date, (days.get(date) ?? 0) + n));
    }
    return out;
  }

  coverage(): Coverage[] {
    const rows = this.q("SELECT symbol, MIN(ts) AS first, MAX(ts) AS last, COUNT(*) AS bars FROM bars_m1 GROUP BY symbol ORDER BY symbol").all() as unknown as Array<Omit<Coverage, "days">>;
    // Hours are enough to tell days apart, and are far fewer than the minutes.
    const hours = this.q("SELECT DISTINCT ts / 3600000 AS h FROM bars_m1 WHERE symbol = ?");
    return rows.map((r) => ({
      ...r,
      days: new Set((hours.all(r.symbol) as Array<{ h: number }>).map((x) => b3Date(x.h * 3_600_000))).size,
    }));
  }

  lastSeq(reader: string): number {
    return (this.q("SELECT seq FROM reader_seq WHERE reader = ?").get(reader) as { seq: number } | undefined)?.seq ?? 0;
  }

  setSeq(reader: string, seq: number): void {
    this.q("INSERT OR REPLACE INTO reader_seq VALUES (?, ?)").run(reader, seq);
  }

  addLatency(date: string, ms: number): void {
    const bucket = Math.min(Math.floor(Math.max(0, ms) / BUCKET_MS) * BUCKET_MS, MAX_LATENCY_MS - BUCKET_MS);
    this.q("INSERT INTO latency_hist VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1").run(date, bucket);
  }

  /** Percentiles are the upper edge of the 100 ms bucket they fall in. */
  latency(date: string): Latency | null {
    const rows = this.q("SELECT bucket_ms AS b, n FROM latency_hist WHERE session_date = ? ORDER BY bucket_ms").all(date) as Array<{ b: number; n: number }>;
    const n = rows.reduce((s, r) => s + r.n, 0);
    if (!n) return null;
    const pct = (p: number) => {
      let seen = 0;
      for (const r of rows) if ((seen += r.n) >= Math.ceil(p * n)) return r.b + BUCKET_MS;
      return MAX_LATENCY_MS;
    };
    return { n, p50: pct(0.5), p95: pct(0.95) };
  }

  latencyDates(): string[] {
    return (this.q("SELECT DISTINCT session_date AS d FROM latency_hist ORDER BY d").all() as Array<{ d: string }>).map((r) => r.d);
  }

  reject(r: { ts: number; kind: string; symbol: string; reason: string }): void {
    this.q("INSERT INTO rejects (ts, kind, symbol, reason) VALUES (?, ?, ?, ?)").run(r.ts, r.kind, r.symbol, r.reason);
  }

  rejects(since: number): Array<{ kind: string; reason: string; n: number }> {
    return this.q("SELECT kind, reason, COUNT(*) AS n FROM rejects WHERE ts >= ? GROUP BY kind, reason ORDER BY kind, reason")
      .all(since)
      .map((r) => ({ ...r })) as Array<{ kind: string; reason: string; n: number }>;
  }

  /** Bars and readings are kept forever; the reject log and the aggression are trimmed. */
  prune(now: number): void {
    this.q("DELETE FROM hits WHERE ts < ?").run(now - KEEP_HITS_MS);
    this.q("DELETE FROM rejects WHERE ts < ?").run(now - KEEP_REJECTS_MS);
  }

  close(): void {
    this.db.close();
  }
}
