// What the diary remembers. A day goes in whole, once, and stays: the database itself refuses to change or delete it.
// When a day worked out again comes out different, the second result is noted beside the first.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Climate } from "./change.js";
import type { Asset } from "./download.js";
import { FROZEN } from "./frozen.js";
import type { Source } from "./lab.js";
import type { Reaction } from "./reactions.js";
import type { Trade } from "./sim.js";

export interface Entry {
  method: string;
  /** The close of the candle that decided. */
  signalAt: number;
  trade: Trade;
  /** With twice the costs. */
  reais2x: number;
  markers: Record<string, number | null>;
  /** What the market was like at that close, on the rule's own candles. Not there in what older programs wrote. */
  climate?: Climate[];
}
export interface DiaryDay {
  asset: Asset;
  date: string;
  state: "ok" | "sem dados";
  /** Before the rules were frozen: never added to the days that count. */
  example: boolean;
  /** False on the first day of a contract that could not be joined to the one before: the rules started from nothing. */
  joined: boolean;
  source: Source | null;
  skippedCost: number;
  entries: Entry[];
  /** Null when nobody kept who hit the market. */
  reactions: Reaction[] | null;
}
export interface Correction {
  asset: Asset;
  date: string;
  noted: string;
  was: string;
  now: string;
}

/** The database itself refuses to change what was written in `table`. */
export const keep = (table: string) => ["UPDATE", "DELETE"].map((what) => `CREATE TRIGGER IF NOT EXISTS ${table}_${what} BEFORE ${what} ON ${table} BEGIN SELECT RAISE(ABORT, 'O diário não apaga nem altera o que já escreveu.'); END;`).join("\n");
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS days (version INTEGER NOT NULL, asset TEXT NOT NULL, date TEXT NOT NULL, written TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (version, asset, date));
CREATE TABLE IF NOT EXISTS corrections (version INTEGER NOT NULL, asset TEXT NOT NULL, date TEXT NOT NULL, noted TEXT NOT NULL, was TEXT NOT NULL, now TEXT NOT NULL, UNIQUE (version, asset, date, now));
CREATE TABLE IF NOT EXISTS draws (version INTEGER NOT NULL, asset TEXT NOT NULL, date TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (version, asset, date));
${keep("days")}
${keep("draws")}
${keep("corrections")}
`;

/** What makes two versions of a day different: its trades, not what was only watched. */
const result = (d: DiaryDay) => JSON.stringify({ state: d.state, source: d.source, entries: d.entries.map(({ method, trade }) => ({ method, ...trade })) });

export class DiaryStore {
  private db: DatabaseSync;
  private version: number;

  constructor(path: string, { readOnly = false, version = FROZEN.version }: { readOnly?: boolean; version?: number } = {}) {
    if (path !== ":memory:" && !readOnly) mkdirSync(dirname(path), { recursive: true });
    this.version = version;
    this.db = new DatabaseSync(path, { readOnly });
    this.db.exec("PRAGMA busy_timeout = 5000;");
    if (!readOnly) this.db.exec(`PRAGMA journal_mode = WAL; ${SCHEMA}`);
  }

  private get(asset: Asset, date: string): DiaryDay | null {
    const r = this.db.prepare("SELECT body FROM days WHERE version = ? AND asset = ? AND date = ?").get(this.version, asset, date) as { body: string } | undefined;
    return r ? (JSON.parse(r.body) as DiaryDay) : null;
  }

  has(asset: Asset, date: string): boolean {
    return this.get(asset, date) !== null;
  }

  put(day: DiaryDay, now: string): "new" | "same" | "different" {
    const body = JSON.stringify(day);
    const first = this.get(day.asset, day.date);
    if (!first) {
      this.db.prepare("INSERT INTO days VALUES (?, ?, ?, ?, ?)").run(this.version, day.asset, day.date, now, body);
      return "new";
    }
    // Through JSON as the first one was, so that both were rounded alike.
    const [was, is] = [result(first), result(JSON.parse(body) as DiaryDay)];
    if (was === is) return "same";
    this.db.prepare("INSERT OR IGNORE INTO corrections VALUES (?, ?, ?, ?, ?, ?)").run(this.version, day.asset, day.date, now, was, is);
    return "different";
  }

  days(): DiaryDay[] {
    const rows = this.db.prepare("SELECT body FROM days WHERE version = ? ORDER BY date, asset DESC").all(this.version) as unknown as Array<{ body: string }>;
    return rows.map((r) => JSON.parse(r.body) as DiaryDay);
  }

  /** Another one as soon as a day more was written. */
  stamp = (): string => JSON.stringify(this.db.prepare("SELECT COUNT(*) AS n, MAX(written) AS last FROM days WHERE version = ?").get(this.version));

  /** What random entries would have made that day, for each rule that traded. */
  putDraws(asset: Asset, date: string, draws: Record<string, number[]>): void {
    this.db.prepare("INSERT OR IGNORE INTO draws VALUES (?, ?, ?, ?)").run(this.version, asset, date, JSON.stringify(draws));
  }
  drawn = (asset: Asset, date: string): boolean => this.db.prepare("SELECT 1 FROM draws WHERE version = ? AND asset = ? AND date = ?").get(this.version, asset, date) !== undefined;
  /** By rule and date. */
  draws(): Map<string, Map<string, number[]>> {
    const out = new Map<string, Map<string, number[]>>();
    // A book that only an older program wrote has no such table, and who only reads cannot make it.
    if (!this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'draws'").get()) return out;
    for (const r of this.db.prepare("SELECT date, body FROM draws WHERE version = ? ORDER BY date").all(this.version) as Array<{ date: string; body: string }>)
      for (const [method, list] of Object.entries(JSON.parse(r.body) as Record<string, number[]>)) out.set(method, (out.get(method) ?? new Map<string, number[]>()).set(r.date, list));
    return out;
  }

  corrections(): Correction[] {
    const rows = this.db.prepare("SELECT asset, date, noted, was, now FROM corrections WHERE version = ? ORDER BY noted, date").all(this.version) as unknown as Correction[];
    return rows.map((r) => ({ ...r }));
  }

  close(): void {
    this.db.close();
  }
}
