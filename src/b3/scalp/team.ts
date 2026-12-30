// The team: a bee for each frozen rule, with its own account of made-up money, on the live signals. A bee decides once on
// each signal of its rule, with one to five contracts, by limits that only the owner changes; the end is the one the live
// screen found. It leaves a rule for good when the rule falls too much, and never runs after the one that did best
// lately. The rules that are only watched train apart: their money is not the team's. It cannot send an order.
import { b3Date } from "../calendar.js";
import { DEFAULTS, PAUSED, type Limits } from "../controls.js";
import { methodOf } from "./change.js";
import type { Deal } from "../fx-metrics.js";
import type { DiaryDay } from "./diary-store.js";
import { largestFall } from "./diary.js";
import type { Asset } from "./download.js";
import { contractsFor, reaisAt } from "./follow.js";
import { FROZEN, type Rule } from "./frozen.js";
import type { Decision, LiveSignal, LiveStore, Result } from "./live-store.js";
import { COST, EXIT_TICKS } from "./sim.js";

/** Reais, but for `contracts` and `stops`. `risk`: of a trade, before costs; one contract goes in even if its stop is worth
 * more. `day`: the most the team can lose in a day, open positions at their stops included. The owner accepts 500 to 2,000. */
export const LIMITS = { ...DEFAULTS, stops: 3 };
/** Reais a day: what the owner is after. */
const GOAL = 500;
/** Decided later than this, the price of the signal is gone. */
const LATE_MS = 10_000;
const LAST = 10;

const keyOf = (s: Pick<LiveSignal, "date" | "method" | "signalAt">) => `${s.date} ${s.method} ${s.signalAt}`;
const sum = (a: number[]) => a.reduce((t, x) => t + x, 0);

interface Op {
  signal: LiveSignal;
  taken: boolean;
  why: string | null;
  contracts: number;
  result: Result | null;
}
const reaisOf = (o: Op) => (o.result?.reais ?? 0) * o.contracts;
/** Reais lost by one contract if the stop is hit: a tick worse, with the fees. */
const atStop = (s: LiveSignal) => -reaisAt(s.asset, s.side, s.entry!, s.stop - s.side * EXIT_TICKS * COST[s.asset].tick);

interface Account {
  balance: number;
  trades: number;
  wins: number;
  fall: number;
}
export interface BeeView {
  method: string;
  name: string;
  asset: Asset;
  training: boolean;
  position: { side: 1 | -1; entry: number; stop: number; contracts: number; signalAt: number } | null;
  today: { reais: number; trades: number };
  /** Why it goes in no more today. */
  stopped: string | null;
  /** `fall`: null when it was the owner's decision. */
  retired: { date: string; fall: number | null } | null;
  /** Of the sessions that count, and of those before. */
  account: Account;
  rehearsal: Account;
  last: Array<{
    date: string; signalAt: number; side: 1 | -1; contracts: number; entry: number | null; skipped: string | null; example: boolean;
    result: { at: number; price: number; why: Result["why"]; points: number; gross: number; reais: number } | null;
  }>;
}
/** Reais with fees, of the team alone, from FROZEN.from; without the trades that had no data for their end. */
export interface TeamView extends Account {
  bees: BeeView[];
  today: number;
  /** What can still be put at risk today. */
  room: number;
  /** Sessions with a trade that ended: the best, the worst, and how many reached the goal. */
  sessions: number;
  best: number;
  worst: number;
  goal: number;
  reached: number;
  rehearsal: Account;
  limits: typeof LIMITS;
  from: string;
  error: string | null;
}

interface Deps {
  live: LiveStore;
  /** The rules that were born from others and are in the team since before a day. */
  born?(date: string): Rule[];
  /** In place of the frozen ones and of those: the owner's own strategies, with an account apart. */
  rules?(date: string): Rule[];
  /** What the nights wrote down. */
  days(): DiaryDay[];
  /** What the owner chose on the panel. */
  limits?(): Limits;
  paused?(method: string): boolean;
  /** The news that keeps everyone out at a time. */
  pause(at: number, asset: Asset): { name: string } | null;
  now?: () => number;
  log(s: string): void;
}

function account(ops: Op[]): Account {
  const reais = ops.map(reaisOf);
  return { balance: sum(reais), trades: reais.length, wins: reais.filter((x) => x > 0).length, fall: largestFall(reais) };
}
const ended = (o: Op) => o.taken && o.result !== null && o.result.why !== "sem dados";
const counts = (o: Op) => o.signal.date >= FROZEN.from;

export class Team {
  private ops = new Map<string, Op>();
  private date = "";
  private error: string | null = null;
  private rules: readonly Rule[];
  private orderOf = (method: string) => this.rules.findIndex((r) => r.method === method);
  private trains = (method: string) => this.rules[this.orderOf(method)]?.watch ?? true;
  private now: () => number;

  constructor(private d: Deps) {
    this.now = d.now ?? Date.now;
    this.rules = d.rules ? [] : FROZEN.rules;
  }
  /** The rules changed. */
  reload(): void {
    this.date = "";
  }

  /** Every decision, for the owner's panel. `price`: what a trade of this side would leave at now. */
  deals(price: (asset: Asset, side: 1 | -1) => number | null = () => null): Deal[] {
    return [...this.ops.values()].map((o): Deal => {
      const { signal: s, contracts, result } = o;
      const out = o.taken && !result ? price(s.asset, s.side) : null;
      return {
        bee: s.method, market: s.asset, signalAt: s.signalAt, side: s.side, entry: s.entry, stop: s.stop, lots: contracts, cost: 2 * COST[s.asset].fee * contracts, atStop: o.taken ? -atStop(s) * contracts : 0, skipped: o.why,
        now: out === null ? null : reaisAt(s.asset, s.side, s.entry!, out) * contracts,
        result: o.taken && result ? { at: result.at, price: result.price, why: result.why, reais: reaisOf(o), counts: ended(o) } : null,
      };
    });
  }

  /** What the bees of the team did, those in training apart. */
  trades = () => [...this.ops.values()].filter((o) => o.taken && !this.trains(o.signal.method)).map(({ signal, result }) => ({ signal, result }));
  /** Those of the team that may still go in. */
  working(): string[] {
    const retired = new Set(this.d.live.retired().map((r) => r.method));
    return this.rules.filter((r) => !r.watch && !retired.has(r.method) && !this.d.paused?.(r.method)).map((r) => r.method);
  }

  private limits = () => ({ ...LIMITS, ...this.d.limits?.() });

  /** After the signals were looked at. True when a bee went in, came out or refused. Never throws. */
  tick(): boolean {
    let changed = false;
    try {
      const now = this.now();
      const date = b3Date(now);
      if (date !== this.date) {
        this.rules = this.d.rules?.(date) ?? [...FROZEN.rules, ...(this.d.born?.(date) ?? [])];
        this.read();
        this.retire(date);
        this.date = date;
      }
      for (const op of this.ops.values()) {
        if (op.result || !op.taken) continue;
        op.result = this.d.live.result(op.signal);
        if (op.result) changed = true;
      }
      const fresh = this.d.live.signals(date).filter((s) => this.orderOf(s.method) >= 0 && !this.ops.has(keyOf(s)));
      for (const signal of fresh.sort((a, b) => a.signalAt - b.signalAt || this.orderOf(a.method) - this.orderOf(b.method))) {
        const size = this.size(signal, now);
        const decision = typeof size === "string" ? { taken: false, why: size, contracts: 0 } : { taken: true, why: null, contracts: size };
        // Written first: a position that could not be kept is not opened.
        this.d.live.decide(signal, { at: now, ...decision });
        this.ops.set(keyOf(signal), { signal, ...decision, result: null });
        changed = true;
      }
      this.error = null;
    } catch (err) {
      if (!this.error) this.d.log(`agentes: ${err instanceof Error ? err.message : String(err)}`);
      this.error = "Os agentes não conseguiram ler ou gravar os dados. Eles não abrem operação enquanto isso.";
    }
    return changed;
  }

  private read(): void {
    const decisions = new Map<string, Decision>(this.d.live.decisions().map((x) => [keyOf(x), x]));
    const ops = new Map<string, Op>();
    for (const signal of this.d.live.signals()) {
      const x = decisions.get(keyOf(signal));
      if (x) ops.set(keyOf(signal), { signal, taken: x.taken, why: x.why, contracts: x.contracts, result: this.d.live.result(signal) });
    }
    this.ops = ops;
  }

  /** Before the day's first decision, a contract. The night's numbers, from B3's trades, count before the screen's. */
  private retire(today: string): void {
    const known = new Set(this.d.live.retired().map((r) => r.method));
    const days = this.d.days().filter((x) => x.state === "ok" && x.date >= FROZEN.from && x.date < today);
    const night = new Set(days.map((x) => `${x.asset} ${x.date}`));
    const signals = this.d.live.signals().filter((s) => s.date >= FROZEN.from && s.date < today && !night.has(`${s.asset} ${s.date}`));
    for (const r of this.rules) {
      if (known.has(r.method)) continue;
      const seen = [
        ...days.flatMap((x) => (x.asset === r.asset ? x.entries.filter((e) => e.method === r.method).map((e) => ({ at: e.signalAt, reais: e.trade.reais })) : [])),
        ...signals.filter((s) => s.method === r.method).map((s) => ({ at: s.signalAt, reais: this.d.live.result(s)?.reais ?? 0 })),
      ];
      const fall = largestFall(seen.sort((a, b) => a.at - b.at).map((x) => x.reais));
      if (fall > r.fall) this.d.live.retire(r.method, today, fall);
    }
  }

  private taken = (date: string, of: (method: string) => boolean) => [...this.ops.values()].filter((o) => o.taken && o.signal.date === date && of(o.signal.method)).sort((a, b) => a.signal.signalAt - b.signal.signalAt);

  /** What can still be lost today. A gain does not make room for a larger loss. */
  private room(date: string, training: boolean): number {
    const ops = this.taken(date, (m) => this.trains(m) === training);
    const atRisk = sum(ops.filter((o) => !o.result).map((o) => o.contracts * atStop(o.signal)));
    return Math.max(0, this.limits().day + Math.min(0, sum(ops.map(reaisOf))) - atRisk);
  }

  /** A limit of the day that this bee already reached. */
  private limit(method: string, date: string): string | null {
    const ends = this.taken(date, (m) => m === method).flatMap((o) => o.result ?? []);
    return ends.length >= LIMITS.stops && ends.slice(-LIMITS.stops).every((r) => r.why === "stop") ? `${LIMITS.stops} stops seguidos` : null;
  }

  /** Contracts to go in with, or why not. */
  private size(s: LiveSignal, now: number): number | string {
    if (s.late || s.entry === null || now - s.shownAt > LATE_MS) return "atrasado";
    if (this.d.live.retired().some((r) => r.method === s.method)) return "regra aposentada";
    if (this.d.paused?.(s.method)) return PAUSED;
    const news = this.d.pause(now, s.asset);
    if (news) return `notícia: ${news.name}`;
    if (this.taken(s.date, (m) => m === s.method).some((o) => !o.result)) return "posição aberta";
    const points = (s.entry - s.stop) * s.side;
    if (points <= 0) return "preço já no stop";
    const limit = this.limit(s.method, s.date);
    if (limit) return limit;
    const { contracts, risk } = this.limits();
    const wanted = Math.min(contracts, Math.max(1, contractsFor(s.asset, points, risk)));
    return Math.min(wanted, Math.floor(this.room(s.date, this.trains(s.method)) / atStop(s))) || "limite de perda do dia";
  }

  view(): TeamView {
    const today = b3Date(this.now());
    const all = [...this.ops.values()].sort((a, b) => a.signal.signalAt - b.signal.signalAt || this.orderOf(a.signal.method) - this.orderOf(b.signal.method));
    const done = all.filter(ended);
    const own = done.filter((o) => !this.trains(o.signal.method));
    const byDay = new Map<string, number>();
    for (const o of own.filter(counts)) byDay.set(o.signal.date, (byDay.get(o.signal.date) ?? 0) + reaisOf(o));
    const days = [...byDay.values()];
    const retired = this.d.live.retired();
    return {
      bees: this.rules.map((r): BeeView => {
        const mine = all.filter((o) => o.signal.method === r.method);
        const day = mine.filter((o) => o.taken && o.signal.date === today);
        const open = day.find((o) => !o.result);
        const gone = retired.find((x) => x.method === r.method);
        const { point } = COST[r.asset];
        return {
          method: r.method, name: methodOf(r.method).name, asset: r.asset, training: r.watch,
          position: open ? { side: open.signal.side, entry: open.signal.entry!, stop: open.signal.stop, contracts: open.contracts, signalAt: open.signal.signalAt } : null,
          today: { reais: sum(day.map(reaisOf)), trades: day.length },
          stopped: this.d.paused?.(r.method) ? PAUSED : this.limit(r.method, today), retired: gone ? { date: gone.date, fall: gone.fall } : null,
          account: account(done.filter((o) => o.signal.method === r.method && counts(o))), rehearsal: account(done.filter((o) => o.signal.method === r.method && !counts(o))),
          last: mine.slice(-LAST).reverse().map((o) => {
            const points = o.result && o.signal.entry !== null ? (o.result.price - o.signal.entry) * o.signal.side : 0;
            return {
              date: o.signal.date, signalAt: o.signal.signalAt, side: o.signal.side, contracts: o.contracts, entry: o.signal.entry, skipped: o.why, example: !counts(o),
              result: o.taken && o.result ? { at: o.result.at, price: o.result.price, why: o.result.why, points, gross: points * point * o.contracts, reais: reaisOf(o) } : null,
            };
          }),
        };
      }),
      ...account(own.filter(counts)), rehearsal: account(own.filter((o) => !counts(o))),
      today: sum(own.filter((o) => o.signal.date === today).map(reaisOf)), room: this.room(today, false),
      sessions: days.length, best: Math.max(0, ...days), worst: Math.min(0, ...days), goal: GOAL, reached: days.filter((x) => x >= GOAL).length,
      limits: this.limits(), from: FROZEN.from, error: this.error,
    };
  }
}
