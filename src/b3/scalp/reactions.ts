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

/** For each step, whether its size is among the largest of the day so far, by quantile of the earlier ones. */
function strong(x: Float64Array, quantiles: number[]): boolean[][] {
  const seen: number[] = [];
  const out = quantiles.map((): boolean[] => []);
  for (const v of x) {
    const size = Math.abs(v);
    quantiles.forEach((q, k) => {
      const at = q * (seen.length - 1);
      const low = seen[Math.floor(at)]!;
      out[k]!.push(seen.length >= ENOUGH && size > 0 && size >= low + (at - Math.floor(at)) * (seen[Math.ceil(at)]! - low));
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

export function reactions(day: Day, flow: Flow): Reaction[] {
  if (!day.ts.length) return [];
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
  const [top5, top10, top20] = strong(net5, [0.95, 0.9, 0.8]) as [boolean[], boolean[], boolean[]];
  const [retail5, ubs5] = [rolling(retail, MIN5), rolling(ubs, MIN5)];
  const [retailTop, ubsTop] = [strong(retail5, [0.95])[0]!, strong(ubs5, [0.95])[0]!];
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
  const extremes = (x: Float64Array, i: number): [number, number] => {
    const w = x.subarray(i - MIN30 + 1, i + 1);
    return [Math.max(...w), Math.min(...w)];
  };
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
      for (let k = Math.max(i - MIN1 + 1, MIN30 - 1); k <= i; k++) if (price[k] === extremes(price, k)[s > 0 ? 0 : 1]) return -s;
      return 0;
    },
    exaustao: (i) => {
      const s = impulse(i - MIN1);
      return net1[i]! * s < 0 ? -s : 0;
    },
    divergencia: (i) => {
      const [h, l] = extremes(price, i);
      const [ch, cl] = extremes(total, i);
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
  const end = Math.min(n, step(b3Time(day.date, UNTIL)));
  // Half an hour of prices is what the extremes need, also on a day that opens late.
  for (let i = Math.max(MIN30, step(b3Time(day.date, FROM))); i < end; i++)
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
