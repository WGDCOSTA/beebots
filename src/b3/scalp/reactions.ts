// How price answers to those who hit: eight patterns, looked for every ten seconds, and what came after each. "Strong"
// always means strong for this same day so far, so that a busy week does not fill the diary. Nothing here is a signal.
import { b3Time } from "../calendar.js";
import type { Day } from "./candles.js";
import { STEP_MS, type Flow } from "./flow.js";
import { RETAIL, UBS } from "./markers.js";

export const KINDS = ["impulso", "absorcao", "absorcao-extremo", "exaustao", "divergencia", "varrida", "onda-xp-btg-toro", "onda-ubs"] as const;
export type Kind = (typeof KINDS)[number];
export const AFTER = [1, 5, 15, 30] as const;

/** `side`: the bet that is measured. `after`: points in its favour, by minutes; null past the close. */
export interface Reaction {
  kind: Kind;
  at: number;
  side: 1 | -1;
  price: number;
  after: Record<(typeof AFTER)[number], number | null>;
}

const [MIN1, MIN5, MIN30] = [6, 30, 180];
/** Steps to have seen before anything is called strong. */
const ENOUGH = 180;
const FROM = "09:30";
const UNTIL = "17:30";

/** The sum of the last `n`, or NaN before there are as many. */
function rolling(x: Float64Array, n: number): Float64Array {
  let total = 0;
  return x.map((v, i) => {
    total += v - (i >= n ? x[i - n]! : 0);
    return i >= n - 1 ? total : NaN;
  });
}

/** For each step, how large a size must be to be among the largest of the day so far, by quantile of the earlier ones;
 * infinite until enough were seen. */
function largest(x: Float64Array, quantiles: number[]): Float64Array[] {
  const seen: number[] = [];
  const out = quantiles.map(() => new Float64Array(x.length).fill(Infinity));
  for (const [i, v] of x.entries()) {
    const size = Math.abs(v);
    if (seen.length >= ENOUGH)
      quantiles.forEach((q, k) => {
        const at = q * (seen.length - 1);
        const low = seen[Math.floor(at)]!;
        out[k]![i] = low + (at - Math.floor(at)) * (seen[Math.ceil(at)]! - low);
      });
    if (Number.isNaN(size)) continue;
    let [lo, hi] = [0, seen.length];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (seen[mid]! > size) hi = mid;
      else lo = mid + 1;
    }
    seen.splice(lo, 0, size);
  }
  return out;
}

function strong(x: Float64Array, quantiles: number[]): boolean[][] {
  return largest(x, quantiles).map((bar) => Array.from(x, (v, i) => v !== 0 && Math.abs(v) >= bar[i]!));
}

/** The top and the bottom of the last half hour, at each step. */
function extremes(x: Float64Array): { high: Float64Array; low: Float64Array } {
  const edge = (sign: 1 | -1) => {
    const out = new Float64Array(x.length).fill(NaN);
    // The steps that may still become the edge, the best first.
    const wait: number[] = [];
    for (const [i, v] of x.entries()) {
      while (wait.length && (v - x[wait.at(-1)!]!) * sign >= 0) wait.pop();
      wait.push(i);
      if (wait[0]! <= i - MIN30) wait.shift();
      if (i >= MIN30 - 1) out[i] = x[wait[0]!]!;
    }
    return out;
  };
  return { high: edge(1), low: edge(-1) };
}

/** The day in steps, and what the patterns look at in each. */
function prepare(day: Day, flow: Flow) {
  const open = day.candles[0]!.ts;
  const n = Math.floor((day.closeMs - open) / STEP_MS);
  const step = (ts: number) => Math.floor((ts - open) / STEP_MS);
  const [net, retail, ubs, swept] = [new Float64Array(n), new Float64Array(n), new Float64Array(n), new Float64Array(n)];
  for (const s of flow.steps) {
    const i = step(s.at);
    if (i < 0 || i >= n) continue;
    net[i]! += s.buyHit - s.sellHit;
    if (RETAIL.includes(s.broker)) retail[i]! += s.buyHit - s.sellHit;
    if (s.broker === UBS) ubs[i]! += s.buyHit - s.sellHit;
  }
  for (const s of flow.sweeps) if (step(s.ts) >= 0 && step(s.ts) < n) swept[step(s.ts)]! += s.side * s.q;

  // The last price of each step; without trades, the one before.
  const price = new Float64Array(n).fill(NaN);
  day.ts.forEach((ts, i) => (price[step(ts)] = day.price[i]!));
  for (let i = 1; i < n; i++) if (Number.isNaN(price[i]!)) price[i] = price[i - 1]!;

  const [net1, net5] = [rolling(net, MIN1), rolling(net, MIN5)];
  const [retail5, ubs5] = [rolling(retail, MIN5), rolling(ubs, MIN5)];
  let sum = 0;
  const total = net.map((v) => (sum += v));
  // The usual move of five minutes, before each step.
  const usual = new Float64Array(n);
  let [moves, count] = [0, 0];
  for (let i = 0; i < n; i++) {
    usual[i] = count ? moves / count : NaN;
    const m = Math.abs(price[i]! - (price[i - MIN5] ?? NaN));
    if (!Number.isNaN(m)) [moves, count] = [moves + m, count + 1];
  }
  const [prices, totals] = [extremes(price), extremes(total)];
  // Half an hour of prices is what the extremes need, also on a day that opens late.
  return { open, n, step, price, swept, net1, net5, retail5, ubs5, total, usual, prices, totals, from: Math.max(MIN30, step(b3Time(day.date, FROM))), end: Math.min(n, step(b3Time(day.date, UNTIL))) };
}

export function reactions(day: Day, flow: Flow): Reaction[] {
  if (!day.ts.length) return [];
  const { open, price, swept, net1, net5, retail5, ubs5, total, usual, prices, totals, from, end } = prepare(day, flow);
  const [top5, top10, top20] = strong(net5, [0.95, 0.9, 0.8]) as [boolean[], boolean[], boolean[]];
  const [retailTop, ubsTop] = [strong(retail5, [0.95])[0]!, strong(ubs5, [0.95])[0]!];
  const impulse = (i: number): number => {
    const s = Math.sign(net5[i]!);
    return top5[i] && (price[i]! - price[i - MIN5]!) * s > usual[i]! ? s : 0;
  };

  /** The side of the bet, or 0. */
  const rules: Record<Kind, (i: number) => number> = {
    impulso: impulse,
    absorcao: (i) => {
      const s = Math.sign(net5[i]!);
      return top20[i] && (price[i]! - price[i - MIN5]!) * s <= usual[i]! / 2 ? -s : 0;
    },
    "absorcao-extremo": (i) => {
      const s = Math.sign(net5[i]!);
      if (!top10[i] || (price[i]! - price[i - MIN1]!) * s > 0) return 0;
      for (let k = Math.max(i - MIN1 + 1, MIN30 - 1); k <= i; k++) if (price[k] === prices[s > 0 ? "high" : "low"][k]) return -s;
      return 0;
    },
    exaustao: (i) => {
      const s = impulse(i - MIN1);
      return net1[i]! * s < 0 ? -s : 0;
    },
    divergencia: (i) => {
      const [h, l, ch, cl] = [prices.high[i]!, prices.low[i]!, totals.high[i]!, totals.low[i]!];
      if (h === l || ch === cl) return 0;
      if (price[i] === h) return ch - total[i]! > 0.4 * (ch - cl) ? -1 : 0;
      return price[i] === l && total[i]! - cl > 0.4 * (ch - cl) ? 1 : 0;
    },
    varrida: (i) => Math.sign(swept[i]!),
    "onda-xp-btg-toro": (i) => (retailTop[i] ? -Math.sign(retail5[i]!) : 0),
    "onda-ubs": (i) => (ubsTop[i] ? Math.sign(ubs5[i]!) : 0),
  };

  const out: Reaction[] = [];
  const last = new Map<Kind, number>();
  for (let i = from; i < end; i++)
    for (const kind of KINDS) {
      if (i - (last.get(kind) ?? -Infinity) < MIN5) continue;
      const side = rules[kind](i);
      if (side !== 1 && side !== -1) continue;
      last.set(kind, i);
      const entry = price[i + 1];
      const after = Object.fromEntries(AFTER.map((m) => {
        const later = price[i + 1 + m * MIN1];
        return [m, entry === undefined || later === undefined ? null : (later - entry) * side];
      })) as Reaction["after"];
      out.push({ kind, at: open + (i + 1) * STEP_MS, side, price: price[i]!, after });
    }
  return out;
}

/** Those that the totals of the live reader can show. */
export const LIVE = ["impulso", "absorcao", "absorcao-extremo", "exaustao", "divergencia"] as const;
export type LiveKind = (typeof LIVE)[number];
/** One thing that a pattern asks for, and how far the market is from it. */
export interface Part {
  name: string;
  now: number;
  need: number;
  /** "min": `now` must reach `need`; "max": it must not pass it. */
  goal: "min" | "max";
  unit: "contratos" | "pontos" | "%";
  state: "sim" | "perto" | "nao";
}
export interface Scene {
  kind: LiveKind;
  /** The bet, once complete. */
  side: 1 | -1;
  state: "longe" | "montando" | "completo";
  /** Since when, as far back as ten minutes. */
  since: number;
  parts: Part[];
}

/** So near to what is asked that the pattern may be under way. */
const NEARLY = 0.75;
/** Away for less than this, it is the same one that flickers. */
const AWAY = MIN1;
const BRACKET = 2;
const LIMIT = 30 * MIN1;

/** A pattern from its first sign on. `side` and prices are those of the bet. */
export interface Episode {
  kind: LiveKind;
  side: 1 | -1;
  /** The first sign. */
  at: number;
  /** When it was complete, if within five minutes. */
  doneAt: number | null;
  /** The made-up trade that starts ten seconds after it is complete: a stop as far as the target. */
  trade: { price: number; size: number; end: "alvo" | "stop" | "tempo" | null; endAt: number | null; points: number | null } | null;
}

/** The patterns of a day so far. Null in `now` before 9:30, after 17:30 or with too little of the day seen. */
export function scenes(day: Day, flow: Flow, tick: number): { now: Scene[] | null; episodes: Episode[] } {
  if (!day.ts.length) return { now: null, episodes: [] };
  const at = sceneAt(day, flow);
  const time = (i: number) => at.open + (i + 1) * STEP_MS;
  const episodes: Episode[] = [];
  const running = LIVE.map(() => ({ since: -1, state: "", side: 0, first: -Infinity, done: -Infinity, seen: -Infinity, seenSide: 0, episode: null as Episode | null }));
  let now: Scene[] | null = null;
  for (let i = at.from; i < Math.min(at.end, at.last + 1); i++) {
    const all = at.of(i)!;
    all.forEach((s, k) => {
      const r = running[k]!;
      if (r.state !== s.state || r.side !== s.side) Object.assign(r, { since: i, state: s.state, side: s.side });
      if (s.state === "longe") return;
      const fresh = i - r.seen > AWAY || r.seenSide !== s.side;
      Object.assign(r, { seen: i, seenSide: s.side });
      const start = () => {
        r.first = i;
        episodes.push((r.episode = { kind: s.kind, side: s.side, at: time(i), doneAt: null, trade: null }));
      };
      if (fresh && i - Math.max(r.first, r.done) >= MIN5) start();
      if (s.state !== "completo" || i - r.done < MIN5) return;
      if (r.episode?.side !== s.side || r.episode.doneAt || i - r.first > MIN5) start();
      r.done = i;
      r.episode!.doneAt = time(i);
      r.episode!.trade = bracket(at.price, i, at.last, s.side, Math.max(1, Math.round((BRACKET * at.usual[i]!) / tick)) * tick, time);
    });
    if (i === at.last && Number.isFinite(all[0]!.parts[0]!.need)) now = all.map((s, k) => ({ ...s, since: time(running[k]!.since) }));
  }
  return { now, episodes };
}

function bracket(price: Float64Array, i: number, last: number, side: 1 | -1, size: number, time: (i: number) => number): Episode["trade"] {
  if (i + 1 > last) return null;
  const entry = price[i + 1]!;
  const open = { price: entry, size, end: null, endAt: null, points: null };
  for (let k = i + 2; k <= Math.min(last, i + 1 + LIMIT); k++) {
    const points = (price[k]! - entry) * side;
    const end = points >= size ? "alvo" : points <= -size ? "stop" : k === i + 1 + LIMIT ? "tempo" : null;
    if (end) return { ...open, end, endAt: time(k), points };
  }
  return open;
}

/** The patterns at any step: complete exactly when `reactions` would find them, were there none just before. */
export function sceneAt(day: Day, flow: Flow) {
  const { open, n, price, net1, net5, total, usual, prices, totals, from, end } = prepare(day, flow);
  const [bar95, bar90, bar80] = largest(net5, [0.95, 0.9, 0.8]) as [Float64Array, Float64Array, Float64Array];
  const kinds = (i: number): Array<Omit<Scene, "since">> | null => {
    if (i < from || i >= end) return null;
    const push = Math.sign(net5[i]!) || 1;
    const move = (k: number, back: number) => price[k]! - price[k - back]!;
    const [high, low, ch, cl] = [prices.high[i]!, prices.low[i]!, totals.high[i]!, totals.low[i]!];
    const strongly = (bar: Float64Array, name: string): Part => atLeast(name, Math.abs(net5[i]!), Math.max(bar[i]!, Number.MIN_VALUE), "contratos");

    const before = i - MIN1;
    const past = before >= from ? bar95[before]! : Infinity;
    const was = Math.sign(net5[before] ?? 0) || 1;
    const impulse = (k: number, side: number, q: number) => Math.min(Math.abs(net5[k]!) / q, (move(k, MIN5) * side) / Math.max(usual[k]!, 1e-9));
    const back = impulse(before, was, Math.max(past, Number.MIN_VALUE));
    const answered = -net1[i]! * was;

    // The end of the half hour that is nearer.
    const top = high - price[i]! <= price[i]! - low;
    const behind = ch === cl ? 0 : (top ? ch - total[i]! : total[i]! - cl) / (ch - cl);
    let touched = Infinity;
    for (let k = Math.max(i - MIN1 + 1, MIN30 - 1); k <= i; k++) touched = Math.min(touched, Math.abs(price[k]! - prices[push > 0 ? "high" : "low"][k]!));

    return [
      whole("impulso", push, [strongly(bar95, "Saldo dos agressores em 5 min, entre os 5% maiores do dia"), more("Preço andando com eles, acima do comum", move(i, MIN5) * push, usual[i]!, "pontos")]),
      whole("absorcao", -push, [strongly(bar80, "Saldo dos agressores em 5 min, entre os 20% maiores do dia"), atMost("Preço quase parado, mesmo com eles", move(i, MIN5) * push, usual[i]! / 2, usual[i]! * NEARLY, "pontos")]),
      whole("absorcao-extremo", -push, [
        strongly(bar90, "Saldo dos agressores em 5 min, entre os 10% maiores do dia"),
        atMost(`Distância do ${push > 0 ? "topo" : "fundo"} de 30 min no último minuto`, touched, 0, usual[i]! / 4, "pontos"),
        atMost("Avanço do preço no último minuto", move(i, MIN1) * push, 0, usual[i]! / 8, "pontos"),
      ]),
      whole("exaustao", -was, [
        { name: "Impulso completo um minuto atrás", now: Math.max(0, Math.min(100, 100 * back)), need: 100, goal: "min", unit: "%", state: Math.abs(net5[before]!) >= past && net5[before] !== 0 && move(before, MIN5) * was > usual[before]! ? "sim" : back >= NEARLY ? "perto" : "nao" },
        { name: `Último minuto virou para a ${was > 0 ? "venda" : "compra"}`, now: answered, need: 1, goal: "min", unit: "contratos", state: answered > 0 ? "sim" : answered > -Math.abs(net5[i]!) / 10 ? "perto" : "nao" },
      ]),
      whole("divergencia", top ? -1 : 1, [
        { ...atMost(`Distância ${top ? "da máxima" : "da mínima"} de 30 min`, top ? high - price[i]! : price[i]! - low, 0, usual[i]! / 4, "pontos"), ...(high === low && { state: "nao" as const }) },
        more(`Saldo longe do ${top ? "topo" : "fundo"} dele`, 100 * behind, 40, "%"),
      ]),
    ];
  };
  return { open, last: n - 1, from, end, price, usual, of: kinds };
}

const part = (yes: boolean, near: boolean): Part["state"] => (yes ? "sim" : near ? "perto" : "nao");
const atLeast = (name: string, now: number, need: number, unit: Part["unit"]): Part => ({ name, now, need, goal: "min", unit, state: part(now >= need, now >= NEARLY * need) });
const more = (name: string, now: number, need: number, unit: Part["unit"]): Part => ({ name, now, need, goal: "min", unit, state: part(now > need, now >= NEARLY * need) });
const atMost = (name: string, now: number, need: number, near: number, unit: Part["unit"]): Part => ({ name, now, need, goal: "max", unit, state: part(now <= need, now <= near) });
const whole = (kind: LiveKind, side: number, parts: Part[]): Omit<Scene, "since"> => ({
  kind,
  side: side > 0 ? 1 : -1,
  state: parts.every((p) => p.state === "sim") ? "completo" : parts.some((p) => p.state === "nao") ? "longe" : "montando",
  parts,
});
