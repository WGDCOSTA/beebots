// One contract of a signal, from its entry to its end, on whatever is known: the bid and ask of each second, or the
// minutes of when nobody was watching. On minutes it does what the simulator does, with the stop before the target.
import type { Bar } from "../types.js";
import type { Asset } from "./download.js";
import { behind, COST, distanceTo, EXIT_TICKS, flatAt, onTick, TRAIL_CANDLES, type Order, type Target } from "./sim.js";

export interface Exit {
  at: number;
  price: number;
  why: "alvo" | "stop" | "stop móvel" | "zero a zero" | "tempo" | "fechamento";
  /** Fees paid. */
  reais: number;
}

/** Prices to leave at, for an entry. `target` null: held until the session ends. */
export interface Plan {
  stop: number;
  target: number | null;
  /** When the price gets here, the stop goes to the entry. */
  breakeven: number | null;
}

export function plan(o: Order, target: Target, asset: Asset, entry: number): Plan {
  const { tick } = COST[asset];
  const far = distanceTo(target, o, asset);
  return {
    stop: onTick(o.stop, tick), target: Number.isFinite(far) ? onTick(entry + o.side * far, tick) : null,
    breakeven: target === "longo" && Number.isFinite(o.breakeven) ? onTick(entry + o.side * o.breakeven, tick) : null,
  };
}

/** What a price would leave, with the fees of both ways. */
export const reaisAt = (asset: Asset, side: 1 | -1, entry: number, price: number): number => (price - entry) * side * COST[asset].point - 2 * COST[asset].fee;

/** Whole contracts whose loss at the stop, before costs, fits in the reais accepted. */
export const contractsFor = (asset: Asset, points: number, reais: number): number => (points > 0 ? Math.floor(reais / (points * COST[asset].point) + 1e-9) : 0);

/** When it ends by itself: after `hold` candles, or with the session. */
export function leaveOf(signalAt: number, hold: number, minutes: number, closeMs: number): Leave {
  const [tired, flat] = [signalAt + hold * minutes * 60_000, flatAt(closeMs)];
  return tired < flat ? { at: tired, why: "tempo" } : { at: flat, why: "fechamento" };
}
interface Leave {
  at: number;
  why: "tempo" | "fechamento";
}

/** Surf: the stop goes behind the last closed candles. `before`: the minutes of the candle that decided. */
interface Trail {
  minutes: number;
  before: Bar[];
}

const edges = (bars: Bar[]) => ({ h: Math.max(...bars.map((b) => b.h)), l: Math.min(...bars.map((b) => b.l)) });

export class Follow {
  stop: number;
  private breakeven: number | null;
  /** The candle being made, the ones closed, and the furthest gain so far. */
  private candle: Bar[] = [];
  private closed: Array<{ h: number; l: number }>;
  private best = 0;
  constructor(private p: Plan & { asset: Asset; side: 1 | -1; entry: number; leave: Leave; trail?: Trail | undefined }) {
    this.closed = p.trail?.before.length ? [edges(p.trail.before)] : [];
    this.stop = p.stop;
    this.breakeven = p.breakeven;
  }

  private end(at: number, price: number, why: Exit["why"]): Exit {
    const { asset, side, entry, stop, trail } = this.p;
    return { at, price, why: why === "stop" && this.stop !== stop ? (trail ? "stop móvel" : "zero a zero") : why, reais: reaisAt(asset, side, entry, price) };
  }
  /** What the other one already knows. */
  learn(from: Follow): void {
    if (this.p.trail) this.stop = from.stop;
    else if (from.breakeven === null) [this.stop, this.breakeven] = [from.stop, null];
  }
  private past = (price: number, level: number | null) => level !== null && (price - level) * this.p.side >= 0;

  /** A minute more. A candle without a minute at its end closes when the next one starts. */
  private surf(b: Bar): void {
    const size = this.p.trail!.minutes * 60_000;
    const of = (x: Bar) => Math.floor(x.ts / size);
    if (this.candle.length && of(this.candle[0]!) !== of(b)) this.shut();
    this.candle.push(b);
    if ((b.ts + 60_000) % size === 0) this.shut();
  }
  private shut(): void {
    const { side, entry, asset, stop } = this.p;
    const now = edges(this.candle);
    this.candle = [];
    this.closed = [...this.closed, now].slice(-TRAIL_CANDLES);
    this.best = Math.max(this.best, ((side > 0 ? now.h : now.l) - entry) * side);
    if (this.best < (entry - stop) * side) return;
    const next = behind(this.closed, side, COST[asset].tick);
    if ((next - this.stop) * side > 0) this.stop = next;
  }

  quote(bid: number, ask: number, now: number): Exit | null {
    const { side, target, leave, entry } = this.p;
    const price = side > 0 ? bid : ask;
    if (now >= leave.at) return this.end(now, price, leave.why);
    if ((price - this.stop) * side <= 0) return this.end(now, price, "stop");
    if (this.past(price, target)) return this.end(now, target!, "alvo");
    if (this.past(price, this.breakeven)) [this.stop, this.breakeven] = [entry, null];
    return null;
  }

  bar(b: Bar): Exit | null {
    const { asset, side, target, leave, entry } = this.p;
    const { tick } = COST[asset];
    const slip = side * EXIT_TICKS * tick;
    const [worst, best] = side > 0 ? [b.l, b.h] : [b.h, b.l];
    if (b.ts >= leave.at) return this.end(b.ts, b.o - slip, leave.why);
    if ((worst - this.stop) * side <= 0) return this.end(b.ts, ((b.o - this.stop) * side < 0 ? b.o : this.stop) - slip, "stop");
    if (target !== null && (best - target) * side >= tick) return this.end(b.ts, target, "alvo");
    if (this.past(best, this.breakeven)) [this.stop, this.breakeven] = [entry, null];
    if (this.p.trail) this.surf(b);
    return null;
  }

  /** The minutes ended before the time to leave. */
  last(b: Bar): Exit {
    return this.end(b.ts, b.c - this.p.side * EXIT_TICKS * COST[this.p.asset].tick, "fechamento");
  }
}
