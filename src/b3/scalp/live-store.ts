// What the live screen showed, in the diary's own file: each signal and its end go in once and stay, to be compared at
// night with what B3's trades say.
import { DatabaseSync } from "node:sqlite";
import { keep, SCHEMA as DIARY } from "./diary-store.js";
import type { Asset } from "./download.js";
import type { Exit } from "./follow.js";
import { FROZEN, type Rule } from "./frozen.js";
import { LEARN_SCHEMA } from "./learn-store.js";

export interface LiveSignal {
  asset: Asset;
  date: string;
  symbol: string;
  method: string;
  /** The close of the candle that decided. */
  signalAt: number;
  side: 1 | -1;
  shownAt: number;
  /** Found too long after its candle, or without a quote to trust: nobody could have followed it. */
  late: boolean;
  /** The ask, to buy, or the bid, to sell, when it was shown. Null when late. */
  entry: number | null;
  /** From the entry. Null: none, held until the session ends. */
  stop: number;
  far: number | null;
  breakeven: number | null;
}
export type Result = Omit<Exit, "why"> & {
  why: Exit["why"] | "sem dados";
  /** Worked out, wholly or in part, from one-minute candles. */
  estimated: boolean;
};
/** What a bee did with a signal of its rule. No contracts when it did not go in. */
export type Decision = Key & { at: number; taken: boolean; why: string | null; contracts: number };
export interface Retired {
  method: string;
  date: string;
  /** Null when it was the owner's decision. */
  fall: number | null;
}
type Key = Pick<LiveSignal, "asset" | "date" | "method" | "signalAt">;

const KEY = "version INTEGER NOT NULL, asset TEXT NOT NULL, date TEXT NOT NULL, method TEXT NOT NULL, signal_at INTEGER NOT NULL";
const SCHEMA = `
CREATE TABLE IF NOT EXISTS live_signals (${KEY}, body TEXT NOT NULL, PRIMARY KEY (version, asset, date, method, signal_at));
CREATE TABLE IF NOT EXISTS live_results (${KEY}, body TEXT NOT NULL, PRIMARY KEY (version, asset, date, method, signal_at));
CREATE TABLE IF NOT EXISTS live_closes (version INTEGER NOT NULL, asset TEXT NOT NULL, date TEXT NOT NULL, end_at INTEGER NOT NULL, delay_ms INTEGER NOT NULL, PRIMARY KEY (version, asset, date, end_at));
CREATE TABLE IF NOT EXISTS agent_decisions (${KEY}, body TEXT NOT NULL, PRIMARY KEY (version, asset, date, method, signal_at));
CREATE TABLE IF NOT EXISTS agent_retired (version INTEGER NOT NULL, method TEXT NOT NULL, date TEXT NOT NULL, fall REAL NOT NULL, PRIMARY KEY (version, method));
${["live_signals", "live_results", "live_closes", "agent_decisions", "agent_retired"].map(keep).join("\n")}
`;
const V = FROZEN.version;
const BY_OWNER = (FROZEN.rules as readonly Rule[]).flatMap((r): Retired[] => (r.out ? [{ method: r.method, date: r.out, fall: null }] : []));

/** Opens the diary's file, whole even when the diary never ran: the page reads both. */
export class LiveStore {
  private db: DatabaseSync;
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA busy_timeout = 2000; PRAGMA journal_mode = WAL; ${DIARY} ${SCHEMA} ${LEARN_SCHEMA}`);
  }

  private put(table: "live_signals" | "live_results" | "agent_decisions", k: Key, body: object): boolean {
    return this.db.prepare(`INSERT OR IGNORE INTO ${table} VALUES (?, ?, ?, ?, ?, ?)`).run(V, k.asset, k.date, k.method, k.signalAt, JSON.stringify(body)).changes > 0;
  }
  /** False when it was already there: the first one stays. */
  add(s: LiveSignal): boolean {
    return this.put("live_signals", s, s);
  }
  finish(s: Key, r: Result): boolean {
    return this.put("live_results", s, r);
  }
  /** A candle judged on time, and how long after its close. */
  close(asset: Asset, date: string, end: number, delayMs: number): void {
    this.db.prepare("INSERT OR IGNORE INTO live_closes VALUES (?, ?, ?, ?, ?)").run(V, asset, date, end, delayMs);
  }

  signals(date?: string): LiveSignal[] {
    const rows = this.db.prepare("SELECT body FROM live_signals WHERE version = ? AND (? IS NULL OR date = ?) ORDER BY signal_at, method").all(V, date ?? null, date ?? null) as Array<{ body: string }>;
    return rows.map((r) => JSON.parse(r.body) as LiveSignal);
  }
  /** Signals whose end is not known yet, of any day. */
  open(): LiveSignal[] {
    const rows = this.db.prepare("SELECT body FROM live_signals s WHERE version = ? AND NOT EXISTS (SELECT 1 FROM live_results r WHERE r.version = s.version AND r.asset = s.asset AND r.date = s.date AND r.method = s.method AND r.signal_at = s.signal_at) ORDER BY signal_at, method").all(V) as Array<{ body: string }>;
    return rows.map((r) => JSON.parse(r.body) as LiveSignal);
  }
  result(k: Key): Result | null {
    const r = this.db.prepare("SELECT body FROM live_results WHERE version = ? AND asset = ? AND date = ? AND method = ? AND signal_at = ?").get(V, k.asset, k.date, k.method, k.signalAt) as { body: string } | undefined;
    return r ? (JSON.parse(r.body) as Result) : null;
  }
  closes(): Array<{ asset: Asset; date: string; end: number; delayMs: number }> {
    return this.db.prepare("SELECT asset, date, end_at AS end, delay_ms AS delayMs FROM live_closes WHERE version = ?").all(V).map((r) => ({ ...r })) as never;
  }

  /** False when it was already decided: the first one stays. */
  decide(s: Key, { at, taken, why, contracts }: Omit<Decision, keyof Key>): boolean {
    return this.put("agent_decisions", s, { asset: s.asset, date: s.date, method: s.method, signalAt: s.signalAt, at, taken, why, contracts });
  }
  decisions(): Decision[] {
    const rows = this.db.prepare("SELECT body FROM agent_decisions WHERE version = ? ORDER BY signal_at, rowid").all(V) as Array<{ body: string }>;
    // The first ones were of one contract and did not say it.
    return rows.map((r) => ({ contracts: 1, ...(JSON.parse(r.body) as Omit<Decision, "contracts">) }));
  }
  retire(method: string, date: string, fall: number): void {
    this.db.prepare("INSERT OR IGNORE INTO agent_retired VALUES (?, ?, ?, ?)").run(V, method, date, fall);
  }
  retired(): Retired[] {
    const fell = this.db.prepare("SELECT method, date, fall FROM agent_retired WHERE version = ? ORDER BY date, method").all(V) as unknown as Retired[];
    return [...BY_OWNER, ...fell.map((r) => ({ ...r }))];
  }

  stop(): void {
    this.db.close();
  }
}
