// Trades one contract, in simulation, on what a method decides at each candle's close. Whatever is not known goes
// against the trade: the order arrives late, pays the spread and slips, and the target needs to be traded through.
import type { C, Day } from "./candles.js";
import type { Asset } from "./download.js";

/** Decided at the close of candle i. `level` null = market order. Replaces the order that was waiting. */
export interface Order {
  side: 1 | -1;
  level: number | null;
  stop: number;
  /** Distances from the entry. */
  target: { short: number; long: number };
  /** With the long target, the stop goes to the entry after this distance. */
  breakeven: number;
  /** Candles that the order waits for its level. */
  candles: number;
}

export interface Step {
  /** Called at each close. `flat` false while in a position. undefined = keep the waiting order; null = cancel it. */
  next(c: C, i: number, flat: boolean): Order | null | undefined;
  /** True = leave at market. Called after `next`. */
  exit?(c: C, side: 1 | -1): boolean;
}

export interface Method {
  id: string;
  name: string;
  /** Candles of the same contract to see before the first order. */
  warmup: number;
  /** Candles that a trade may last, except in surf. Without it, 20. */
  hold?: number | undefined;
  /** Made by looking at the old years, which then prove nothing about it. */
  fromOld?: boolean | undefined;
  /** A new session. `past`: earlier candles, all at the prices of today's contract. */
  start(past: C[], tick: number): Step;
}

/** Net gains, in reais, that the short profit exit can look for. */
export const PROFITS = [5, 10, 20, 30, 50] as const;
/** How a trade ends well: at the method's own target, at a gain in reais, or never by itself (surf: the stop follows).
 * Zero: the long target, with the stop at zero to zero, fees paid, once the gain equals the risk; "zerocedo", at once. */
export type Target = "curto" | "longo" | "zero" | "zerocedo" | `lucro${(typeof PROFITS)[number]}` | "surf";
export type Why = "alvo" | "stop" | "stop móvel" | "zero a zero" | "tempo" | "regra" | "fechamento";

export interface Trade {
  date: string;
  side: 1 | -1;
  in: number;
  out: number;
  entry: number;
  exit: number;
  points: number;
  reais: number;
  why: Why;
}

/** `orders`: the ones that became trades, in the same sequence, with the time each was filled. */
export interface Run {
  trades: Trade[];
  orders: Array<{ at: number; order: Order }>;
  skippedCost: number;
  hold: number;
}

/** `point` in reais; `fee` in reais per contract, each way. WIN's was checked on brokerage notes; WDO's is an estimate. */
export const COST: Record<Asset, { tick: number; point: number; fee: number }> = {
  WIN: { tick: 5, point: 0.2, fee: 0.25 },
  WDO: { tick: 0.5, point: 10, fee: 1.2 },
};
export const ENTRY_TICKS = 2;
export const EXIT_TICKS = 1;
const DELAY_MS = 1_000;
export const HOLD = 20;
const NO_ENTRY_MS = 30 * 60_000;
const FLAT_MS = 15 * 60_000;
const COST_GATE = 2;
/** Zero: how far the price goes beyond the new stop before the stop moves there. */
const ROOM_TICKS = 2;
/** Surf: the stop goes behind this many closed candles. */
export const TRAIL_CANDLES = 2;
/** Earlier candles handed to a method: more than any of its indicators remembers. */
const KEEP = 14 * 600;

/** A round trip, in points. */
export const roundTrip = (asset: Asset): number => (2 * COST[asset].fee) / COST[asset].point + (ENTRY_TICKS + EXIT_TICKS) * COST[asset].tick;

/** When the simulator leaves whatever is open. */
export const flatAt = (closeMs: number): number => closeMs - FLAT_MS;
export const lastEntry = (day: Pick<Day, "closeMs">): number => day.closeMs - NO_ENTRY_MS;

interface Position {
  side: 1 | -1;
  at: number;
  entry: number;
  stop: number;
  target: number;
  /** Price that brings the stop to `safe`; null when done or not used. */
  breakeven: number | null;
  /** The entry or, in zero, the price that also pays the way out. */
  safe: number;
  /** Surf only. */
  trail: { risk: number; best: number; moved: boolean } | null;
  /** Next price or bar to look at. */
  k: number;
  /** Bars only: filled somewhere inside bar k, so its target does not count. */
  inside: boolean;
}

interface Fill {
  at: number;
  price: number;
  k: number;
  inside: boolean;
}
interface Leave {
  at: number;
  price: number;
  why: Why;
}

/** The first index whose key is over `t`. */
function after(n: number, key: (i: number) => number, t: number): number {
  let [lo, hi] = [0, n];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (key(mid) > t) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

interface Path {
  delay: number;
  /** Market price at `t`. */
  market(t: number): Fill | null;
  /** The first price at or past `level` in [from, to). */
  reach(side: 1 | -1, level: number, from: number, to: number): Fill | null;
  /** Follows the position until `to`. Null = still in. */
  follow(p: Position, to: number, tick: number): Leave | null;
}

const BLOCK = 256;

class TickPath implements Path {
  delay = DELAY_MS;
  private high: Float64Array;
  private low: Float64Array;
  constructor(private ts: Float64Array, private price: Float64Array) {
    const n = Math.ceil(ts.length / BLOCK);
    this.high = new Float64Array(n).fill(-Infinity);
    this.low = new Float64Array(n).fill(Infinity);
    for (let i = 0; i < price.length; i++) {
      const b = Math.floor(i / BLOCK);
      if (price[i]! > this.high[b]!) this.high[b] = price[i]!;
      if (price[i]! < this.low[b]!) this.low[b] = price[i]!;
    }
  }

  private index = (t: number) => after(this.ts.length, (i) => this.ts[i]!, t);

  /** The first index in [k, end) with a price <= lo or >= hi, or `end`. */
  private find(k: number, end: number, lo: number, hi: number): number {
    let i = k;
    while (i < end) {
      if (i % BLOCK === 0) {
        const b = i / BLOCK;
        if (this.low[b]! > lo && this.high[b]! < hi) {
          i += BLOCK;
          continue;
        }
      }
      const p = this.price[i]!;
      if (p <= lo || p >= hi) return i;
      i++;
    }
    return end;
  }

  market(t: number): Fill | null {
    const k = this.index(t) - 1;
    return k < 0 ? null : { at: t, price: this.price[k]!, k, inside: false };
  }

  reach(side: 1 | -1, level: number, from: number, to: number): Fill | null {
    const end = this.index(to - 1e-6);
    // The price in force when the order arrives counts too.
    const k = this.find(Math.max(0, this.index(from) - 1), end, side > 0 ? -Infinity : level, side > 0 ? level : Infinity);
    return k >= end ? null : { at: Math.max(from, this.ts[k]!), price: this.price[k]!, k, inside: false };
  }

  follow(p: Position, to: number, tick: number): Leave | null {
    const end = this.index(to - 1e-6);
    for (;;) {
      const goal = p.breakeven ?? p.target + p.side * tick;
      p.k = this.find(p.k, end, p.side > 0 ? p.stop : goal, p.side > 0 ? goal : p.stop);
      if (p.k >= end) return null;
      const price = this.price[p.k]!;
      const at = Math.max(p.at, this.ts[p.k]!);
      if ((price - p.stop) * p.side <= 0) return { at, price, why: "stop" };
      if ((price - p.target) * p.side >= tick) return { at, price: p.target, why: "alvo" };
      p.stop = p.safe;
      p.breakeven = null;
    }
  }
}

class BarPath implements Path {
  delay = 0;
  constructor(private bars: NonNullable<Day["bars"]>) {}

  /** The first bar that starts at or after `t`. */
  private index = (t: number) => after(this.bars.length, (i) => this.bars[i]!.ts, t - 1);

  market(t: number): Fill | null {
    const k = this.index(t);
    const b = this.bars[k];
    if (b) return { at: b.ts, price: b.o, k, inside: false };
    const last = this.bars[this.bars.length - 1];
    return last ? { at: t, price: last.c, k, inside: false } : null;
  }

  reach(side: 1 | -1, level: number, from: number, to: number): Fill | null {
    for (let k = this.index(from); k < this.bars.length && this.bars[k]!.ts < to; k++) {
      const b = this.bars[k]!;
      if ((b.o - level) * side >= 0) return { at: b.ts, price: b.o, k, inside: false };
      if (((side > 0 ? b.h : b.l) - level) * side >= 0) return { at: b.ts, price: level, k, inside: true };
    }
    return null;
  }

  follow(p: Position, to: number, tick: number): Leave | null {
    for (; p.k < this.bars.length && this.bars[p.k]!.ts < to; p.k++) {
      const b = this.bars[p.k]!;
      const [worst, best] = p.side > 0 ? [b.l, b.h] : [b.h, b.l];
      const inside = p.inside;
      p.inside = false;
      if ((worst - p.stop) * p.side <= 0) return { at: b.ts, price: !inside && (b.o - p.stop) * p.side < 0 ? b.o : p.stop, why: "stop" };
      if (inside) continue;
      if ((best - p.target) * p.side >= tick) return { at: b.ts, price: p.target, why: "alvo" };
      if (p.breakeven !== null && (best - p.breakeven) * p.side >= 0) {
        p.stop = p.safe;
        p.breakeven = null;
      }
    }
    return null;
  }
}

const paths = new WeakMap<Day, Path>();
function pathOf(day: Day): Path {
  let p = paths.get(day);
  if (!p) paths.set(day, (p = day.bars ? new BarPath(day.bars) : new TickPath(day.ts, day.price)));
  return p;
}

export const onTick = (x: number, tick: number) => Math.round(x / tick) * tick;

const isZero = (target: Target) => target === "zero" || target === "zerocedo";

/** How far the target is from the entry, in points. */
export function distanceTo(target: Target, o: Order, asset: Asset): number {
  if (target === "curto") return o.target.short;
  if (target === "longo" || isZero(target)) return o.target.long;
  if (target === "surf") return Infinity;
  const { tick, point, fee } = COST[asset];
  return Math.ceil((Number(target.slice("lucro".length)) + 2 * fee) / point / tick - 1e-9) * tick;
}

/** A tick beyond all of these candles, against the position. */
export const behind = (candles: Array<{ h: number; l: number }>, side: 1 | -1, tick: number): number => (side > 0 ? Math.min(...candles.map((x) => x.l)) : Math.max(...candles.map((x) => x.h))) - side * tick;

/** Surf, at the close of candle i: once the gain has equalled the first risk, the stop goes behind the last candles. */
function trail(p: Position, candles: C[], i: number, tick: number): void {
  const t = p.trail!;
  const c = candles[i]!;
  // In the candle of the entry, only its close is surely after the entry.
  const far = c.ts >= p.at ? (p.side > 0 ? c.h : c.l) : c.c;
  t.best = Math.max(t.best, (far - p.entry) * p.side);
  if (t.best < t.risk) return;
  const stop = behind(candles.slice(Math.max(0, i + 1 - TRAIL_CANDLES), i + 1), p.side, tick);
  if ((stop - p.stop) * p.side <= 0) return;
  p.stop = stop;
  t.moved = true;
}

function open(f: Fill, o: Order, target: Target, asset: Asset, costX: number): Position {
  const { tick, point, fee } = COST[asset];
  const entry = f.price + o.side * ENTRY_TICKS * costX * tick;
  const stop = onTick(o.stop, tick);
  const pays = isZero(target) ? (Math.ceil((2 * fee) / point / tick - 1e-9) + EXIT_TICKS) * tick : 0;
  const room = pays + ROOM_TICKS * tick;
  const moves = target === "longo" ? o.breakeven : target === "zero" ? Math.max((entry - stop) * o.side, room) : target === "zerocedo" ? room : null;
  return {
    side: o.side, at: f.at, entry, stop, target: onTick(entry + o.side * distanceTo(target, o, asset), tick),
    breakeven: moves === null || (isZero(target) && moves >= distanceTo(target, o, asset)) ? null : onTick(entry + o.side * moves, tick), safe: entry + o.side * pays,
    trail: target === "surf" ? { risk: (entry - stop) * o.side, best: 0, moved: false } : null, k: f.k, inside: f.inside,
  };
}

function close(day: Day, p: Position, leave: Leave, costX: number): Trade {
  const { tick, point, fee } = COST[day.asset];
  let exit = leave.price;
  if (leave.why === "stop") exit = p.side > 0 ? Math.min(exit, p.stop) : Math.max(exit, p.stop);
  if (leave.why !== "alvo") exit -= p.side * EXIT_TICKS * costX * tick;
  const points = (exit - p.entry) * p.side;
  return { date: day.date, side: p.side, in: p.at, out: leave.at, entry: p.entry, exit, points, reais: points * point - 2 * fee * costX, why: leave.why !== "stop" ? leave.why : p.trail?.moved ? "stop móvel" : p.stop === p.safe && p.safe !== p.entry ? "zero a zero" : "stop" };
}

const atMarket = (path: Path, t: number, why: Why): Leave => {
  const f = path.market(t)!;
  return { at: Math.max(t, f.at), price: f.price, why };
};

/** One market entry at `at`, left to its stop, its target or `until`. For the control. */
export function single(day: Day, at: number, o: Order, target: Target, until: number): Trade | null {
  const path = pathOf(day);
  const f = path.market(at);
  if (!f) return null;
  const { tick } = COST[day.asset];
  // The stop is given as a distance here, because the price is known only now.
  const p = open(f, { ...o, stop: f.price - o.side * o.stop }, target, day.asset, 1);
  const end = Math.min(until, day.closeMs - FLAT_MS);
  if (p.trail)
    for (let i = after(day.candles.length, (n) => day.candles[n]!.end, at - 1); i < day.candles.length; i++) {
      const now = day.candles[i]!.end + path.delay;
      if (now >= end) break;
      const l = path.follow(p, now, tick);
      if (l) return close(day, p, l, 1);
      trail(p, day.candles, i, tick);
    }
  return close(day, p, path.follow(p, end, tick) ?? atMarket(path, end, "tempo"), 1);
}

/** A candle at the prices of the contract that came after. */
const moved = (c: C, by: number): C => ({ ...c, o: c.o + by, h: c.h + by, l: c.l + by, c: c.c + by, vwap: c.vwap + by });

/** Earlier candles as `day` should see them. `symbol`: the contract they are of. */
export function carry(past: C[], symbol: string, day: Day): C[] {
  if (day.symbol === symbol) return past;
  return day.gap === undefined ? [] : past.map((c) => moved(c, day.gap!));
}

/** One session alone, after `past`, at the same prices. */
export function simulateDay(m: Method, day: Day, past: C[], target: Target): Run {
  const run: Run = { trades: [], orders: [], skippedCost: 0, hold: m.hold ?? HOLD };
  session(m, day, past, target, 1, run);
  return run;
}

export function simulate(m: Method, days: Day[], target: Target, costX: 1 | 2 = 1): Run {
  const run: Run = { trades: [], orders: [], skippedCost: 0, hold: m.hold ?? HOLD };
  let past: C[] = [];
  let symbol = "";
  for (const day of days) {
    past = carry(past, symbol, day);
    symbol = day.symbol;
    session(m, day, past, target, costX, run);
    past = past.concat(day.candles).slice(-KEEP);
  }
  return run;
}

function session(m: Method, day: Day, past: C[], target: Target, costX: number, run: Run): void {
  const { tick } = COST[day.asset];
  // The gains in reais are the owner's choice, and surf has no target to compare.
  const gate = target === "curto" || target === "longo" || isZero(target) ? COST_GATE * roundTrip(day.asset) : 0;
  const surf = target === "surf";
  const path = pathOf(day);
  const step = m.start(past, tick);
  const leaveAt = flatAt(day.closeMs);
  let order: Order | null = null;
  let left = 0;
  let position: Position | null = null;
  let held = 0;
  let lastOut = -Infinity;

  const leave = (l: Leave) => {
    run.trades.push(close(day, position!, l, costX));
    lastOut = l.at;
    position = null;
  };

  for (let i = 0; i < day.candles.length; i++) {
    const c = day.candles[i]!;
    const now = c.end + path.delay;
    const until = Math.min((day.candles[i + 1]?.end ?? day.closeMs) + path.delay, day.closeMs);
    // What was true at the close: an entry or an exit in the second after it was not known yet.
    const busy: boolean = position ? (position as Position).at <= c.end : lastOut > c.end;
    const said = step.next(c, i, !busy);

    if (position) {
      const p: Position = position;
      if (p.at < c.end) held++;
      if (now >= leaveAt) leave(atMarket(path, leaveAt, "fechamento"));
      else if (!surf && step.exit?.(c, p.side) && busy) leave(atMarket(path, now, "regra"));
      else if (!surf && held >= run.hold) leave(atMarket(path, now, "tempo"));
      else if (surf && busy) trail(p, day.candles, i, tick);
    } else if (!busy) {
      if (said !== undefined) {
        order = past.length + i + 1 >= m.warmup ? said : null;
        left = said?.candles ?? 0;
      } else if (order && --left <= 0) order = null;
      if (order) {
        const o: Order = order;
        const to = Math.min(until, lastEntry(day));
        const f = now >= to ? null : o.level === null ? path.market(now) : path.reach(o.side, o.level, now, to);
        if (f && f.at < to) {
          order = null;
          if (distanceTo(target, o, day.asset) < gate) run.skippedCost++;
          else {
            position = open(f, o, target, day.asset, costX);
            held = 0;
            run.orders.push({ at: f.at, order: o });
          }
        }
      }
    }
    if (position) {
      const end = Math.min(until, leaveAt);
      const l = path.follow(position, end, tick);
      if (l) leave(l);
      else if (end === leaveAt) leave(atMarket(path, leaveAt, "fechamento"));
    }
  }
}
