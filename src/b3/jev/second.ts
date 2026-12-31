// Jev's second vote: at each signal of the bees of the mini index and the mini dollar, Jev says whether it would go in. The
// vote is written down before the end is known and compared with it later. No bee waits for it nor reads it, and no order
// comes from here. What counts as telling good from bad was fixed before the first vote, and is judged once.
import { DatabaseSync } from "node:sqlite";
import { checkJevKey, type JevAsk, type JevResult } from "../../jev.js";
import { b3Date, b3Time } from "../calendar.js";
import type { Spent } from "../opinion/panel.js";
import { FROZEN } from "../scalp/frozen.js";
import type { LiveSignal, Result } from "../scalp/live-store.js";
import { COST } from "../scalp/sim.js";
import type { Asset } from "../scalp/download.js";

/** Another question, another model or other data are another judge: whoever changes them adds one, and the count starts over. */
export const VOTE = 2;
export const MODEL = "jev-1.16.0";
/** From this chance of ENTER on it counts as going in. This model almost never gives half to anything, so the cut is about
 * the middle of what it gave to the signals of December 2026, fixed before the first session that counts. */
export const CUT: Record<Asset, number> = { WIN: 0.12, WDO: 0.35 };
export const TIMEOUT_MS = 2_000;
/** Dollars a day. Zero: it does not vote. */
export const JEV_CEILINGS = [0, 0.1, 0.25, 0.5, 1] as const;
const FIRST_CEILING = 0.1;
/** Dollars for a million tokens in. */
export const PRICE = 0.042;
/** The question is a few hundred words: the most that one may cost. */
const MOST = (8_000 * PRICE) / 1e6;
/** Later than this the price of the signal is gone, and a vote could have seen what came next. */
const ON_TIME = 10_000;
/** Sessions of the one judgement of each market, how many trades it needs on each side, and the luck allowed: 5% shared by the two. */
export const JUDGED = { sessions: 40, each: 30, luck: 0.025 } as const;
const FLIPS = 4_000;
const DAY = 86_400_000;
const LATEST = 12;

export const LEVELS = ["No edge", "Weak", "Fair", "Strong"] as const;
export const askOf = (s: LiveSignal, state: Record<string, unknown>): JevAsk => ({
  strategy: `A simulated day-trading rule on the Brazilian mini ${s.asset === "WIN" ? "index" : "dollar"} has just signalled a ${s.side > 0 ? "buy" : "sell"}. Judge only this entry, from the data in the state. A record under 30 trades proves nothing.`,
  state,
  menu: { ENTER: { desc: "The data favour this entry reaching its target before its stop, after costs." }, SKIP: { desc: "The data do not favour this entry, or say nothing about it." } } as unknown as JevAsk["menu"],
  convictionLabels: LEVELS,
});

const errorOf = (r: JevResult) => (r.ok ? null : /^40[13]$/.test(r.error?.code ?? "") ? "A TypeSafe recusou a chave do Jev. Confira e cole de novo." : "O Jev não respondeu ao último sinal.");
/** Tries a key. Why it does not work, or null. */
export async function tryJev(key: string): Promise<string | null> {
  const no = await checkJevKey(key, MODEL);
  return no && (no.startsWith("Jev rejected") ? "A TypeSafe recusou a chave do Jev. Confira e cole de novo." : "O Jev não respondeu ao teste da chave.");
}

export interface Judged {
  date: string;
  yes: boolean;
  /** Of one contract, fees paid. */
  reais: number;
}
export type Verdict = "separa" | "nao-separa" | "poucos";
/** How often luck alone would tell good from bad this well. Trades of a session move together, so whole sessions are flipped. */
export function luckOf(all: readonly Judged[]): number {
  const mean = (f: (x: Judged) => number) => all.reduce((a, x) => a + f(x), 0) / all.length;
  const [votes, reais] = [mean((x) => Number(x.yes)), mean((x) => x.reais)];
  const days = new Map<string, number>();
  for (const x of all) days.set(x.date, (days.get(x.date) ?? 0) + (Number(x.yes) - votes) * (x.reais - reais));
  const scores = [...days.values()];
  const seen = scores.reduce((a, x) => a + x, 0);
  let [seed, as] = [20_270_104, 0];
  const heads = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >= 0;
  };
  for (let i = 0; i < FLIPS; i++) if (scores.reduce((a, x) => a + (heads() ? x : -x), 0) >= seen - 1e-9) as++;
  return (as + 1) / (FLIPS + 1);
}
/** To keep it out of what it refuses has to pay: those trades must have lost money, beyond luck. */
export function verdictOf(all: readonly Judged[]): Verdict {
  const no = all.filter((x) => !x.yes);
  if (Math.min(no.length, all.length - no.length) < JUDGED.each) return "poucos";
  return no.reduce((a, x) => a + x.reais, 0) < 0 && luckOf(all) <= JUDGED.luck ? "separa" : "nao-separa";
}

type Key = Pick<LiveSignal, "asset" | "date" | "method" | "signalAt">;
interface Row extends Key {
  at: number;
  /** Null: it did not answer. */
  yes: 0 | 1 | null;
  side: 1 | -1;
  entry: number;
  body: string;
}
interface Body {
  /** From 0 to 1, of going in. */
  sure: number;
  level: number;
  latency: number;
  model: string;
  error?: string;
}
export interface VoteTally {
  trades: number;
  won: number;
  points: number;
  gross: number;
  /** With one contract, fees paid. */
  reais: number;
}
export interface JevView {
  on: boolean;
  error: string | null;
  ceiling: number;
  ceilings: readonly number[];
  today: Spent;
  month: Spent;
  state: "sem-chave" | "desligado" | "teto" | "ligado";
  /** Of the signals from FROZEN.from on that ended. */
  sides: Record<"yes" | "no", Record<Asset, VoteTally>>;
  sessions: number;
  judged: typeof JUDGED;
  verdict: Record<Asset, Verdict | null>;
  cut: typeof CUT;
  /** Signals that got no answer. */
  silent: number;
  from: string;
  /** The newest first. */
  latest: Array<Key & { side: 1 | -1; entry: number; yes: boolean | null; sure: number | null; points: number | null; reais: number | null; example: boolean }>;
}
const none = (): VoteTally => ({ trades: 0, won: 0, points: 0, gross: 0, reais: 0 });

const TABLES = `CREATE TABLE IF NOT EXISTS votes (version INTEGER NOT NULL, asset TEXT NOT NULL, date TEXT NOT NULL, method TEXT NOT NULL, signalAt INTEGER NOT NULL, at INTEGER NOT NULL, side INTEGER NOT NULL, entry REAL NOT NULL, yes INTEGER, usd REAL NOT NULL, held REAL NOT NULL, state TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (version, asset, date, method, signalAt));
CREATE TABLE IF NOT EXISTS choices (name TEXT PRIMARY KEY, value REAL NOT NULL);`;

interface Deps {
  path: string;
  key(): string | null;
  /** One for each key: it remembers when to wait. */
  jev(key: string): { decide(ask: JevAsk): Promise<JevResult> };
  check(key: string): Promise<string | null>;
  /** Of a session. */
  signals(date: string): LiveSignal[];
  result(s: Key): Result | null;
  scene(s: LiveSignal): Record<string, unknown>;
  now?: () => number;
  log(s: string): void;
}

export class SecondVote {
  private db: DatabaseSync;
  private now: () => number;
  private client: { key: string; jev: ReturnType<Deps["jev"]> } | null = null;
  private running: Promise<void> | null = null;
  private error: string | null = null;
  private stopped = false;
  /** Asked and not answered yet: the ceiling counts them. */
  private flying = 0;

  constructor(private d: Deps) {
    this.db = new DatabaseSync(d.path);
    this.db.exec(`PRAGMA busy_timeout = 2000; PRAGMA journal_mode = WAL; ${TABLES}`);
    this.now = d.now ?? Date.now;
  }

  /** Called every second, after the bees decided. Never throws, and nobody waits for it. */
  tick(): void {
    if (this.running || this.stopped || this.state() === "sem-chave" || this.state() === "desligado") return;
    this.running = this.go().catch((err: unknown) => this.d.log(`O voto do Jev falhou: ${String(err)}`)).finally(() => (this.running = null));
  }
  idle = async (): Promise<void> => void (await this.running);

  private async go(): Promise<void> {
    const waiting = () => this.stopped ? [] : this.d.signals(b3Date(this.now())).filter((s) => !s.late && s.entry !== null && this.now() - s.shownAt <= ON_TIME && !this.has(s));
    // Bees that signal at the same close do not wait for one another.
    for (let some = waiting(); some.length; some = waiting()) await Promise.all(some.map((s) => this.vote(s)));
  }
  private has = (s: Key): boolean => this.db.prepare("SELECT 1 FROM votes WHERE version = ? AND asset = ? AND date = ? AND method = ? AND signalAt = ?").get(VOTE, s.asset, s.date, s.method, s.signalAt) !== undefined;

  private async vote(s: LiveSignal): Promise<void> {
    const key = this.d.key();
    const save = (yes: 0 | 1 | null, usd: number, held: number, state: object, body: Body) => {
      if (!this.stopped) this.db.prepare("INSERT OR IGNORE INTO votes VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(VOTE, s.asset, s.date, s.method, s.signalAt, this.now(), s.side, s.entry, yes, usd, held, JSON.stringify(state), JSON.stringify(body));
    };
    const silent = (error: string): Body => ({ sure: 0, level: 0, latency: 0, model: MODEL, error });
    if (!key || this.state() !== "ligado") return save(null, 0, 0, {}, silent("teto"));
    if (this.client?.key !== key) this.client = { key, jev: this.d.jev(key) };
    let state: Record<string, unknown> = {};
    this.flying++;
    try {
      state = this.d.scene(s);
      const r = await this.client.jev.decide(askOf(s, state));
      // After this the vote could have seen where the price went.
      const late = this.now() - s.shownAt > ON_TIME;
      this.error = errorOf(r);
      if (!r.ok || late) return save(null, r.ok ? r.costUsd : 0, r.ok ? r.costUsd : MOST, state, { ...silent(r.ok ? "atrasado" : (r.error?.code ?? r.reason)), latency: r.latencyMs });
      const chance = r.probabilities["ENTER"] ?? 0;
      save(chance >= CUT[s.asset] ? 1 : 0, r.costUsd, r.costUsd, state, { sure: chance, level: r.conviction, latency: r.latencyMs, model: r.model });
    } catch (err) {
      this.d.log(`O voto do Jev falhou: ${String(err)}`);
      save(null, 0, MOST, state, silent("falha"));
    } finally {
      this.flying--;
    }
  }

  private ceiling = (): number => (this.db.prepare("SELECT value FROM choices WHERE name = 'teto'").get() as { value: number } | undefined)?.value ?? FIRST_CEILING;
  private state(): JevView["state"] {
    if (!this.d.key()) return "sem-chave";
    const ceiling = this.ceiling();
    if (!ceiling) return "desligado";
    const { held } = this.db.prepare("SELECT COALESCE(SUM(held), 0) AS held FROM votes WHERE at >= ?").get(this.midnight()) as { held: number };
    return held + (this.flying + 1) * MOST > ceiling ? "teto" : "ligado";
  }
  private midnight = (): number => b3Time(b3Date(this.now()), "00:00");
  /** The owner's. False when it is none of those offered. */
  setCeiling(usd: unknown): boolean {
    if (!JEV_CEILINGS.some((c) => c === usd)) return false;
    this.db.prepare("INSERT INTO choices VALUES ('teto', ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value").run(usd as number);
    return true;
  }
  /** Tries a key that was just saved. */
  async recheck(): Promise<void> {
    const key = this.d.key();
    this.error = key && (await this.d.check(key));
  }
  errorNow = (): string | null => (this.d.key() ? this.error : null);
  spent(): Record<"today" | "month", Spent> {
    const since = (at: number) => ({ ...(this.db.prepare("SELECT COUNT(yes) AS n, COALESCE(SUM(usd), 0) AS usd FROM votes WHERE at >= ?").get(at) as unknown as Spent) });
    return { today: since(this.midnight()), month: since(this.now() - 30 * DAY) };
  }

  view(): JevView {
    const rows = this.db.prepare("SELECT asset, date, method, signalAt, at, side, entry, yes, body FROM votes WHERE version = ? ORDER BY signalAt, method").all(VOTE) as unknown as Row[];
    const all = rows.map((v) => {
      const result = this.d.result(v);
      const end = result && result.why !== "sem dados" ? { points: (result.price - v.entry) * v.side, reais: result.reais } : null;
      return { ...v, end, ended: result !== null };
    });
    const counted = all.filter((v) => v.date >= FROZEN.from);
    const sides: JevView["sides"] = { yes: { WIN: none(), WDO: none() }, no: { WIN: none(), WDO: none() } };
    for (const v of counted) {
      if (v.yes === null || !v.end) continue;
      const t = sides[v.yes ? "yes" : "no"][v.asset];
      t.trades++;
      if (v.end.reais > 0) t.won++;
      t.points += v.end.points;
      t.gross += v.end.points * COST[v.asset].point;
      t.reais += v.end.reais;
    }
    const dates = [...new Set(counted.filter((v) => v.yes !== null).map((v) => v.date))].sort();
    const last = dates[JUDGED.sessions - 1];
    const first = last ? counted.filter((v) => v.date <= last && v.yes !== null) : [];
    const done = last !== undefined && last < b3Date(this.now()) && first.every((v) => v.ended);
    const verdict = (asset: Asset) => (done ? verdictOf(first.flatMap((v) => (v.asset === asset && v.end ? [{ date: v.date, yes: v.yes === 1, reais: v.end.reais }] : []))) : null);
    return {
      on: this.d.key() !== null, error: this.errorNow(), ceiling: this.ceiling(), ceilings: JEV_CEILINGS, ...this.spent(), state: this.state(),
      sides, sessions: dates.length, judged: JUDGED, verdict: { WIN: verdict("WIN"), WDO: verdict("WDO") }, cut: CUT,
      silent: counted.filter((v) => v.yes === null).length, from: FROZEN.from,
      latest: all.slice(-LATEST).reverse().map(({ asset, date, method, signalAt, side, entry, yes, body, end }) => ({ asset, date, method, signalAt, side, entry, yes: yes === null ? null : yes === 1, sure: yes === null ? null : (JSON.parse(body) as Body).sure, points: end?.points ?? null, reais: end?.reais ?? null, example: date < FROZEN.from })),
    };
  }

  stop(): void {
    this.stopped = true;
    this.db.close();
  }
}
