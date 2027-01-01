// Seven short-term setups that traders teach, with fixed numbers. Each one is written for buying only; selling is the
// same code on the chart turned upside down.
import type { Candle } from "../../market/types.js";
import { adx } from "../../lab/series.js";
import type { C } from "./candles.js";
import { classic, pcm } from "./fimathe.js";
import { IDEAS } from "./ideas.js";
import { OWN } from "./own.js";
import { turned } from "./look.js";
import type { Method, Order } from "./sim.js";
import { decidedDay } from "./decided.js";
import { stochasticTop } from "./stochastic.js";

/** The order wanted at this close. `level` null = market. */
interface Want {
  level: number | null;
  stop: number;
}
interface Buyer {
  /** `free` false = in a position, or a past day: nothing may be left waiting. */
  next(c: C, free: boolean): Want | null;
}

/** What indicators need from earlier days: far more than their memory. */
const HISTORY = 300;
/** Candles that an order waits, counting from its signal. */
const WAIT = 5;

function setup(id: string, name: string, warmup: number, buyer: (tick: number) => Buyer, exit?: (c: C, side: 1 | -1) => boolean): Method {
  return {
    id, name, warmup,
    start(past, tick) {
      const [up, down] = [buyer(tick), buyer(tick)];
      if (warmup) {
        for (const c of past.slice(-HISTORY)) {
          up.next(c, false);
          down.next(turned(c), false);
        }
      }
      return {
        exit,
        next(c, _i, flat): Order | null {
          const [buy, sell] = [up.next(c, flat), down.next(turned(c), flat)];
          const away = (w: Want, close: number) => (w.level === null ? 0 : w.level - close);
          const side = buy && (!sell || away(buy, c.c) <= away(sell, -c.c)) ? 1 : -1;
          const w = side > 0 ? buy : sell;
          if (!w || !flat) return null;
          const risk = (w.level ?? c.c * side) - w.stop;
          return { side, level: w.level === null ? null : w.level * side, stop: w.stop * side, target: { short: risk, long: 2 * risk }, breakeven: risk, candles: 1 };
        },
      };
    },
  };
}

/** Exponential average, with its previous values. */
class Ema {
  private seen: number[] = [];
  constructor(private n: number) {}
  push(x: number): number {
    const prev = this.at(0);
    this.seen.push(prev === undefined ? x : prev + (2 / (this.n + 1)) * (x - prev));
    if (this.seen.length > 8) this.seen.shift();
    return this.at(0)!;
  }
  /** `back` closes ago. */
  at(back: number): number | undefined {
    return this.seen[this.seen.length - 1 - back];
  }
  /** It has gone up at each of the last n closes. */
  rising(n = 1, back = 0): boolean {
    for (let i = back; i < back + n; i++) if (!(this.at(i)! > this.at(i + 1)!)) return false;
    return true;
  }
}

/** A buy stop that waits. It is used up as soon as its level trades. */
class Waiting {
  private want: Want | null = null;
  private age = 0;
  arm(level: number, stop: number): void {
    this.want = { level, stop };
    this.age = 0;
  }
  drop(): void {
    this.want = null;
  }
  /** Before anything else at each close. True if an order is still waiting. */
  tick(c: C, free: boolean): boolean {
    if (this.want && (!free || c.h >= this.want.level! || ++this.age >= WAIT)) this.want = null;
    return this.want !== null;
  }
  move(level: number, stop?: number): void {
    if (this.want) this.want = { level, stop: stop ?? this.want.stop };
  }
  get now(): Want | null {
    return this.want;
  }
}

const setup91 = setup("9.1", "Setup 9.1 (Larry Williams)", 50, (tick) => {
  const e = new Ema(9);
  const order = new Waiting();
  return {
    next(c, free) {
      e.push(c.c);
      order.tick(c, free);
      if (!e.rising()) order.drop();
      else if (free && e.at(1)! < e.at(2)!) order.arm(c.h + tick, c.l - tick);
      return order.now;
    },
  };
});

const setup92 = setup("9.2", "Setup 9.2 (Larry Williams)", 50, (tick) => {
  const e = new Ema(9);
  const order = new Waiting();
  let prev: C | null = null;
  return {
    next(c, free) {
      e.push(c.c);
      const waiting = order.tick(c, free);
      if (!e.rising()) order.drop();
      else if (free && prev && c.c < prev.l) order.arm(c.h + tick, c.l - tick);
      else if (waiting) order.move(c.h + tick, c.l - tick);
      prev = c;
      return order.now;
    },
  };
});

const pontoContinuo = setup("ponto-continuo", "Ponto Contínuo (Stormer e Palex)", 50, (tick) => {
  const e = new Ema(21);
  const order = new Waiting();
  let prev: C | null = null;
  return {
    next(c, free) {
      e.push(c.c);
      const waiting = order.tick(c, free);
      if (!e.rising()) order.drop();
      else if (free && prev && prev.l > e.at(1)! && c.l <= e.at(0)! && e.rising(5)) order.arm(c.h + tick, c.l - tick);
      else if (waiting) order.move(c.h + tick);
      prev = c;
      return order.now;
    },
  };
});

const holyGrail = setup("holy-grail", "Holy Grail (Linda Raschke)", 50, (tick) => {
  const e = new Ema(20);
  const order = new Waiting();
  const seen: C[] = [];
  let low = Infinity;
  return {
    next(c, free) {
      e.push(c.c);
      const waiting = order.tick(c, free);
      const prev = seen[seen.length - 1];
      if (free && prev && prev.l > e.at(1)! && c.l <= e.at(0)! && strong(seen)) {
        low = c.l;
        order.arm(c.h + tick, low - tick);
      } else if (waiting) {
        low = Math.min(low, c.l);
        order.move(c.h + tick, low - tick);
      }
      seen.push(c);
      if (seen.length > 250) seen.shift();
      return order.now;
    },
  };
});

/** Up to the candle before the pullback: ADX over 30 and rising, with the buyers ahead. */
function strong(c: C[]): boolean {
  const a = adx(c as unknown as Candle[], 14);
  const i = c.length - 1;
  return a.adx[i]! > 30 && a.adx[i]! > a.adx[i - 1]! && a.plusDi[i]! > a.minusDi[i]!;
}

const secondEntry = setup("segunda-entrada", "Segunda entrada (Al Brooks)", 50, (tick) => {
  const e = new Ema(20);
  const highs: number[] = [];
  /** Attempts to go up since the last top; null before any top. */
  let attempts: number | null = null;
  let lower = false;
  let low = Infinity;
  return {
    next(c, free) {
      e.push(c.c);
      const prev = highs[highs.length - 1] ?? Infinity;
      if (highs.length === 20 && c.h > Math.max(...highs)) {
        attempts = 0;
        lower = false;
        low = Infinity;
      } else if (attempts !== null) {
        low = Math.min(low, c.l);
        if (c.h > prev && lower) {
          attempts++;
          lower = false;
        } else if (c.h < prev) lower = true;
      }
      highs.push(c.h);
      if (highs.length > 20) highs.shift();
      // If the next candle goes above this one, that is the second attempt.
      const signal = attempts === 1 && lower && c.c > e.at(0)! && c.c >= c.h - 0.3 * (c.h - c.l) - 1e-9 && c.h > c.l;
      return free && signal ? { level: c.h + tick, stop: low - tick } : null;
    },
  };
});

const OPENING_MS = 15 * 60_000;

const openingRange = setup("faixa-abertura", "Faixa de abertura (Toby Crabel)", 0, (tick) => {
  let start: number | null = null;
  let high = -Infinity;
  let low = Infinity;
  let used = false;
  return {
    next(c, free) {
      start ??= c.ts;
      if (c.ts < start + OPENING_MS) {
        high = Math.max(high, c.h);
        low = Math.min(low, c.l);
        if (c.end < start + OPENING_MS) return null;
      } else if (c.h >= high + tick) used = true;
      const middle = Math.round((high + low) / 2 / tick) * tick;
      return free && !used && high > low ? { level: high + tick, stop: middle } : null;
    },
  };
});

const vwapPullback = setup(
  "recuo-vwap",
  "Recuo na VWAP",
  50,
  (tick) => {
    const [fast, slow] = [new Ema(9), new Ema(21)];
    /** The lowest price since the pullback reached the slow average; null = no pullback. */
    let low: number | null = null;
    return {
      next(c, free) {
        const [f, s] = [fast.push(c.c), slow.push(c.c)];
        if (!free || c.c <= c.vwap || f <= s) low = null;
        else if (low !== null) low = Math.min(low, c.l);
        else if (c.l <= s) low = c.l;
        if (low === null || c.c <= f) return null;
        const stop = low - tick;
        low = null;
        return { level: null, stop };
      },
    };
  },
  (c, side) => (c.c - c.vwap) * side < 0,
);

export const SETUPS: Method[] = [setup91, setup92, pontoContinuo, holyGrail, secondEntry, openingRange, vwapPullback];
export const METHODS: Method[] = [classic, pcm, ...SETUPS, ...IDEAS, ...OWN, stochasticTop, decidedDay];
