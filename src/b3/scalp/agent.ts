// The agent: one made-up contract, one position an asset, on the live signals of the six rules. It decides once on each
// signal, by limits that nothing here can change, and the end is the one the live screen found. It leaves a rule for good
// when the rule falls too much, and never runs after the one that did best lately. It cannot send an order.
import { b3Date } from "../calendar.js";
import type { DiaryDay } from "./diary-store.js";
import { largestFall, methodOf } from "./diary.js";
import { ASSETS, type Asset } from "./download.js";
import { FROZEN, type Rule } from "./frozen.js";
import type { Decision, LiveSignal, LiveStore, Result } from "./live-store.js";

/** A day, an asset. The loss stops the next trade; it does not cut the one that is open. */
export const LIMITS = { loss: 500, stops: 3, trades: 20 } as const;
/** Reais a day: what the owner is after. */
const GOAL = 500;
/** Decided later than this, the price of the signal is gone. */
const LATE_MS = 10_000;
const LAST = 20;

const RULES: Rule[] = FROZEN.rules.filter((r) => !r.watch);
const orderOf = (method: string) => RULES.findIndex((r) => r.method === method);
const keyOf = (s: Pick<LiveSignal, "date" | "method" | "signalAt">) => `${s.date} ${s.method} ${s.signalAt}`;
const sum = (a: number[]) => a.reduce((t, x) => t + x, 0);

interface Op {
  signal: LiveSignal;
  decision: Omit<Decision, keyof LiveSignal>;
  result: Result | null;
}

export interface AgentView {
  assets: Array<{
    asset: Asset;
    position: { method: string; name: string; side: 1 | -1; entry: number; signalAt: number } | null;
    /** Today, ended trades only. */
    reais: number;
    trades: number;
    /** Why it goes in no more today, or at all. */
    stopped: string | null;
  }>;
  /** From FROZEN.from, reais of one contract with fees; without the trades that had no data for their end. */
  balance: number;
  trades: number;
  wins: number;
  fall: number;
  /** Sessions with a trade that ended: the best, the worst, and how many reached the goal. */
  sessions: number;
  best: number;
  worst: number;
  goal: number;
  reached: number;
  retired: Array<{ method: string; name: string; date: string; fall: number }>;
  last: Array<{ asset: Asset; name: string; date: string; signalAt: number; side: 1 | -1; skipped: string | null; result: Result | null; example: boolean }>;
  from: string;
  error: string | null;
}

interface Deps {
  live: LiveStore;
  /** What the nights wrote down. */
  days(): DiaryDay[];
  now?: () => number;
  log(s: string): void;
}

export class Agent {
  private ops = new Map<string, Op>();
  private date = "";
  private error: string | null = null;
  private now: () => number;

  constructor(private d: Deps) {
    this.now = d.now ?? Date.now;
  }

  /** After the signals were looked at. True when it went in, came out or refused. Never throws. */
  tick(): boolean {
    let changed = false;
    try {
      const now = this.now();
      const date = b3Date(now);
      if (date !== this.date) {
        this.read();
        this.retire(date);
        this.date = date;
      }
      for (const op of this.ops.values()) {
        if (op.result || !op.decision.taken) continue;
        op.result = this.d.live.result(op.signal);
        if (op.result) changed = true;
      }
      const fresh = this.d.live.signals(date).filter((s) => orderOf(s.method) >= 0 && !this.ops.has(keyOf(s)));
      for (const signal of fresh.sort((a, b) => a.signalAt - b.signalAt || orderOf(a.method) - orderOf(b.method))) {
        const why = this.refusal(signal, now);
        const decision = { at: now, taken: why === null, why };
        // Written first: a position that could not be kept is not opened.
        this.d.live.decide(signal, decision);
        this.ops.set(keyOf(signal), { signal, decision, result: null });
        changed = true;
      }
      this.error = null;
    } catch (err) {
      if (!this.error) this.d.log(`agente: ${err instanceof Error ? err.message : String(err)}`);
      this.error = "O agente não conseguiu ler ou gravar os dados. Ele não abre operação enquanto isso.";
    }
    return changed;
  }

  private read(): void {
    const decisions = new Map(this.d.live.decisions().map((x) => [keyOf(x), x]));
    const ops = new Map<string, Op>();
    for (const signal of this.d.live.signals()) {
      const x = decisions.get(keyOf(signal));
      if (x) ops.set(keyOf(signal), { signal, decision: { at: x.at, taken: x.taken, why: x.why }, result: this.d.live.result(signal) });
    }
    this.ops = ops;
  }

  /** Before the day's first decision. The night's numbers, from B3's trades, count before the screen's. */
  private retire(today: string): void {
    const known = new Set(this.d.live.retired().map((r) => r.method));
    const days = this.d.days().filter((x) => x.state === "ok" && x.date >= FROZEN.from && x.date < today);
    const night = new Set(days.map((x) => `${x.asset} ${x.date}`));
    const signals = this.d.live.signals().filter((s) => s.date >= FROZEN.from && s.date < today && !night.has(`${s.asset} ${s.date}`));
    for (const r of RULES) {
      if (known.has(r.method)) continue;
      const seen = [
        ...days.flatMap((x) => (x.asset === r.asset ? x.entries.filter((e) => e.method === r.method).map((e) => ({ at: e.signalAt, reais: e.trade.reais })) : [])),
        ...signals.filter((s) => s.method === r.method).map((s) => ({ at: s.signalAt, reais: this.d.live.result(s)?.reais ?? 0 })),
      ];
      const fall = largestFall(seen.sort((a, b) => a.at - b.at).map((x) => x.reais));
      if (fall > r.fall) this.d.live.retire(r.method, today, fall);
    }
  }

  private taken = (asset: Asset, date: string) => [...this.ops.values()].filter((o) => o.decision.taken && o.signal.asset === asset && o.signal.date === date).sort((a, b) => a.signal.signalAt - b.signal.signalAt);

  /** A limit of the day already reached. */
  private limit(asset: Asset, date: string): string | null {
    const ops = this.taken(asset, date);
    const ended = ops.flatMap((o) => o.result ?? []);
    if (sum(ended.map((r) => r.reais)) <= -LIMITS.loss) return "limite de perda do dia";
    if (ended.length >= LIMITS.stops && ended.slice(-LIMITS.stops).every((r) => r.why === "stop")) return `${LIMITS.stops} stops seguidos`;
    return ops.length >= LIMITS.trades ? "limite de operações do dia" : null;
  }

  private refusal(s: LiveSignal, now: number): string | null {
    if (s.late || s.entry === null || now - s.shownAt > LATE_MS) return "atrasado";
    if (this.d.live.retired().some((r) => r.method === s.method)) return "regra aposentada";
    if (this.taken(s.asset, s.date).some((o) => !o.result)) return "posição aberta";
    return this.limit(s.asset, s.date);
  }

  view(): AgentView {
    const today = b3Date(this.now());
    const all = [...this.ops.values()].sort((a, b) => a.signal.signalAt - b.signal.signalAt || orderOf(a.signal.method) - orderOf(b.signal.method));
    const counted = all.filter((o) => o.signal.date >= FROZEN.from && o.result && o.result.why !== "sem dados");
    const reais = counted.map((o) => o.result!.reais);
    const byDay = new Map<string, number>();
    for (const o of counted) byDay.set(o.signal.date, (byDay.get(o.signal.date) ?? 0) + o.result!.reais);
    const days = [...byDay.values()];
    const retired = this.d.live.retired();
    return {
      assets: ASSETS.map((asset) => {
        const ops = this.taken(asset, today);
        const open = ops.find((o) => !o.result)?.signal;
        const left = RULES.some((r) => r.asset === asset && !retired.some((x) => x.method === r.method));
        return {
          asset, position: open ? { method: open.method, name: methodOf(open.method).name, side: open.side, entry: open.entry!, signalAt: open.signalAt } : null,
          reais: sum(ops.map((o) => o.result?.reais ?? 0)), trades: ops.length, stopped: left ? this.limit(asset, today) : "todas as regras foram aposentadas",
        };
      }),
      balance: sum(reais), trades: reais.length, wins: reais.filter((x) => x > 0).length, fall: largestFall(reais),
      sessions: days.length, best: Math.max(0, ...days), worst: Math.min(0, ...days), goal: GOAL, reached: days.filter((x) => x >= GOAL).length,
      retired: retired.map((r) => ({ ...r, name: methodOf(r.method).name })),
      last: all.slice(-LAST).reverse().map(({ signal: s, decision, result }) => ({ asset: s.asset, name: methodOf(s.method).name, date: s.date, signalAt: s.signalAt, side: s.side, skipped: decision.why, result, example: s.date < FROZEN.from })),
      from: FROZEN.from, error: this.error,
    };
  }
}
