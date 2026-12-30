// How far each bee of the mini index and the mini dollar is from leaving the school, by the diary of the nights: one contract,
// with costs, on B3's own trades. Only sessions from the first that counts prove anything; December is shown apart. Nothing
// here promotes a bee, and nothing here, or behind it, sends an order.
import { b3Date } from "./calendar.js";
import { methodOf } from "./scalp/change.js";
import type { DiaryDay } from "./scalp/diary-store.js";
import { largestFall } from "./scalp/diary.js";
import { nextSession, type Asset } from "./scalp/download.js";
import { FROZEN, type Rule } from "./scalp/frozen.js";
import { beatsAll, MIN_CONTROL } from "./scalp/judge.js";

/** Approved by the owner on 30 December 2026. */
export const NEED = { sessions: 40, trades: 30, control: MIN_CONTROL } as const;
/** Beyond this many sessions no date is given. */
const FAR = 250;
export const PROOFS = ["pregoes", "operacoes", "custo", "sorteio", "queda", "cofre"] as const;
export type ProofId = (typeof PROOFS)[number];
export interface Proof {
  id: ProofId;
  /** `falta`: it is on the way; `espera`: too early to judge, or not measured yet. */
  state: "passou" | "falta" | "espera" | "reprovou";
  value: number | null;
  goal: number | null;
}
export interface Record {
  sessions: number;
  trades: number;
  wins: number;
  total: number;
  /** With twice the costs. */
  total2x: number;
  fall: number;
  /** The mean of the ones that gained, and of the ones that lost. */
  gain: number | null;
  loss: number | null;
  /** Reais of each date of `dates`. */
  days: number[];
  /** Share of the random entries that it beats. Null until every day with trades was compared. */
  beats: number | null;
}
export interface Candidate {
  id: string;
  name: string;
  asset: Asset;
  minutes: number;
  /** In the team, and not only in training. */
  titular: boolean;
  /** The upper floors do not exist yet. */
  floor: "escola" | "entrevista" | "fora";
  proofs: Proof[];
  passed: number;
  counting: Record;
  rehearsal: Record;
  /** Sessions until the first two proofs can be met, at the pace seen so far. Null: more than a year, or never. */
  left: number | null;
  ready: string | null;
}
interface Deps {
  /** `after`: for one that was learned, the last session before it joined. */
  rules: ReadonlyArray<Rule & { after?: string }>;
  days: DiaryDay[];
  retired: string[];
  /** Null: that vault was not opened. */
  vault(method: string, asset: Asset): boolean | null;
  /** What random entries would have made, by date: only the days when the rule traded. */
  draws(method: string): ReadonlyMap<string, number[]>;
}

const sum = (xs: number[]) => Math.round(100 * xs.reduce((a, b) => a + b, 0)) / 100;
const mean = (xs: number[]) => (xs.length ? sum(xs) / xs.length : null);

function recordOf(rule: Deps["rules"][number], days: DiaryDay[], dates: string[], draws: ReadonlyMap<string, number[]>): Record {
  const mine = days.filter((d) => d.asset === rule.asset && (!rule.after || d.date > rule.after));
  const entries = mine.flatMap((d) => d.entries.filter((e) => e.method === rule.method).map((e) => ({ ...e, date: d.date })));
  const reais = entries.map((e) => e.trade.reais);
  const traded = [...new Set(entries.map((e) => e.date))].flatMap((date) => [draws.get(date) ?? []]);
  const [up, down] = [reais.filter((x) => x > 0), reais.filter((x) => x <= 0)];
  return {
    sessions: mine.length, trades: reais.length, wins: up.length, total: sum(reais), total2x: sum(entries.map((e) => e.reais2x)), fall: largestFall(reais), gain: mean(up), loss: mean(down),
    days: dates.map((date) => sum(entries.filter((e) => e.date === date).map((e) => e.trade.reais))),
    beats: traded.every((x) => x.length) ? beatsAll(sum(reais), traded) : null,
  };
}

function proofsOf(r: Record, limit: number, vault: boolean | null): Proof[] {
  const enough = r.sessions >= NEED.sessions && r.trades >= NEED.trades;
  return [
    { id: "pregoes", state: r.sessions >= NEED.sessions ? "passou" : "falta", value: r.sessions, goal: NEED.sessions },
    { id: "operacoes", state: r.trades >= NEED.trades ? "passou" : "falta", value: r.trades, goal: NEED.trades },
    { id: "custo", state: !enough ? "espera" : r.total2x > 0 ? "passou" : "reprovou", value: r.trades ? r.total2x : null, goal: 0 },
    { id: "sorteio", state: !enough || r.beats === null ? "espera" : r.beats >= NEED.control ? "passou" : "reprovou", value: r.beats, goal: NEED.control },
    { id: "queda", state: r.trades && r.fall >= limit ? "reprovou" : enough ? "passou" : "espera", value: r.trades ? r.fall : null, goal: limit },
    { id: "cofre", state: vault === null ? "espera" : vault ? "passou" : "reprovou", value: null, goal: null },
  ];
}

export function careersView(d: Deps, now: number) {
  const ok = d.days.filter((x) => x.state === "ok");
  const [counted, seen] = [ok.filter((x) => !x.example), ok.filter((x) => x.example)];
  const datesOf = (days: DiaryDay[]) => [...new Set(days.map((x) => x.date))].sort();
  const dates = { counting: datesOf(counted), rehearsal: datesOf(seen) };
  /** The `n`th session that is still to be counted. */
  const after = (n: number) => {
    const last = dates.counting.at(-1);
    let date = last ? nextSession(last) : FROZEN.from;
    for (const today = b3Date(now); date < today; ) date = nextSession(date);
    for (let i = 1; i < n; i++) date = nextSession(date);
    return date;
  };
  const none: ReadonlyMap<string, number[]> = new Map();
  const candidates = d.rules.map((rule): Candidate => {
    const [counting, rehearsal] = [recordOf(rule, counted, dates.counting, d.draws(rule.method)), recordOf(rule, seen, dates.rehearsal, none)];
    const proofs = proofsOf(counting, rule.fall, d.vault(rule.method, rule.asset));
    const passed = proofs.filter((p) => p.state === "passou").length;
    const out = d.retired.includes(rule.method);
    const [short, sessions] = [Math.max(0, NEED.trades - counting.trades), counting.sessions + rehearsal.sessions];
    const pace = sessions ? (counting.trades + rehearsal.trades) / sessions : 0;
    const wait = Math.max(0, NEED.sessions - counting.sessions, short ? Math.ceil(short / pace) : 0);
    const left = out || wait > FAR ? null : wait;
    return { id: rule.method, name: methodOf(rule.method).name, asset: rule.asset, minutes: rule.minutes, titular: !rule.watch, floor: out ? "fora" : passed === PROOFS.length ? "entrevista" : "escola", proofs, passed, counting, rehearsal, left, ready: left ? after(left) : null };
  });
  const missing = NEED.sessions - dates.counting.length;
  return { at: now, from: FROZEN.from, need: NEED, dates, candidates, /** When the first could have sessions enough. */ earliest: missing > 0 ? after(missing) : null };
}
export type CareersView = ReturnType<typeof careersView>;
