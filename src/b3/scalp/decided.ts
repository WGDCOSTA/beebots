// The strategy of ours that crosses what the studies taught: each half hour it asks whether the day has made up its mind.
// Thirteen measures of the price, in days of usual size, some again when yesterday was narrow or it is already afternoon,
// are added with weights learned from 2004-2014 and 2021-2023. It enters with the strongest tenth of the sums and stays
// until the close. It was frozen before the years from July 2014 to October 2018 were opened, and it gained in them; in
// 2021-2023 it lost, also in its own check. Only watched.
import type { C } from "./candles.js";
import { COST, type Method } from "./sim.js";

/** [always, more after a narrow day, more in the afternoon]. Every measure turns its sign when the market is upside down, so there is one rule for both sides. */
const WEIGHTS = {
  half: [-0.1501, 0, 0],
  hour: [-0.2536, 0.0746, 0.55],
  day: [0.3385, -0.1989, 0.2086],
  gap: [-0.247, 0.0105, -0.1037],
  yesterday: [-0.2442, 0, 0],
  week: [-0.1517, 0, 0],
  place: [0.2167, 0, 0],
  mean: [0.315, 0.7834, 0.4789],
  slow: [-0.2922, 0, 0],
  fast: [0.1064, 0, 0],
  strength: [0.374, 0, 0],
  swept: [-0.1058, 0.1738, 0.1024],
  beyond: [0.0373, 0, 0],
} as const;

const MINUTE = 60_000;
/** Brasília, three hours behind UTC. */
const clockOf = (ts: number) => (ts / MINUTE - 180) % 1440;
const dayOf = (ts: number) => Math.floor((ts / MINUTE - 180) / 1440);
const [FIRST, LAST, NOON] = [600, 930, 780];
/** Sessions before today: the closes of six, and the size of up to ten. */
const SESSIONS = 6;
const SIZED = 10;
const NARROW = 0.8;
const STOP = 0.5;
/** Reais lost by one contract at the stop, at most. */
const MOST = 1000;
const within = (x: number, most: number) => Math.max(-most, Math.min(most, x));

class Running {
  closes: number[] = [];
  slow = NaN;
  fast = NaN;
  private up = 0;
  private down = 0;
  add(c: number): void {
    const last = this.closes.at(-1);
    if (last === undefined) [this.slow, this.fast] = [c, c];
    else {
      this.slow += ((c - this.slow) * 2) / 201;
      this.fast += ((c - this.fast) * 2) / 22;
      this.up += (Math.max(c - last, 0) - this.up) / 14;
      this.down += (Math.max(last - c, 0) - this.down) / 14;
    }
    this.closes.push(c);
    if (this.closes.length > 13) this.closes.shift();
  }
  /** From -1 to 1. */
  get strength(): number {
    return this.up + this.down ? (2 * this.up) / (this.up + this.down) - 1 : 0;
  }
}

export const decidedDay: Method = {
  id: "dia-decidido",
  name: "Dia decidido: 13 leituras somadas (nosso)",
  warmup: 0,
  hold: Infinity,
  fromOld: true,
  start(past, tick) {
    const days: Array<{ day: number; o: number; h: number; l: number; c: number }> = [];
    const run = new Running();
    for (const c of past) {
      run.add(c.c);
      const last = days.at(-1);
      if (last?.day !== dayOf(c.ts)) days.push({ day: dayOf(c.ts), o: c.o, h: c.h, l: c.l, c: c.c });
      else Object.assign(last, { h: Math.max(last.h, c.h), l: Math.min(last.l, c.l), c: c.c });
    }
    const y = days.at(-1);
    const sizes = days.slice(-SIZED).map((d) => d.h - d.l);
    const size = sizes.reduce((a, b) => a + b, 0) / sizes.length;
    const narrow = y !== undefined && (y.h - y.l) / size < NARROW ? 1 : 0;
    const away = Math.min(STOP * size, MOST / Object.values(COST).find((c) => c.tick === tick)!.point);
    let [open, high, low, sum, n] = [NaN, -Infinity, Infinity, 0, 0];
    return {
      next(c: C) {
        run.add(c.c);
        if (!n++) open = c.o;
        high = Math.max(high, c.h);
        low = Math.min(low, c.l);
        sum += (c.h + c.l + c.c) / 3;
        const clock = clockOf(c.end);
        if (days.length < SESSIONS || !y || !(size > 0) || clock % 30 || clock < FIRST || clock > LAST || run.closes.length < 13) return null;
        const of = (x: number) => within(x / size, 1.5);
        const measures: Record<keyof typeof WEIGHTS, number> = {
          half: of(c.c - run.closes.at(-7)!),
          hour: of(c.c - run.closes[0]!),
          day: of(c.c - open),
          gap: of(open - y.c),
          yesterday: of(y.c - y.o),
          week: within((y.c - days.at(-SESSIONS)!.c) / size / 2, 1.5),
          place: high > low ? (2 * (c.c - low)) / (high - low) - 1 : 0,
          mean: of(c.c - sum / n),
          slow: of(c.c - run.slow),
          fast: of(c.c - run.fast),
          strength: run.strength,
          swept: (low < y.l && c.c > y.l ? 1 : 0) - (high > y.h && c.c < y.h ? 1 : 0),
          beyond: of(Math.max(c.c - y.h, 0) - Math.max(y.l - c.c, 0)),
        };
        let score = 0;
        for (const [k, [always, small, late]] of Object.entries(WEIGHTS)) score += measures[k as keyof typeof WEIGHTS] * (always + small * narrow + (clock >= NOON ? late : 0));
        if (Math.abs(score) <= 1) return null;
        const side = score > 0 ? 1 : -1;
        return { side, level: null, stop: c.c - side * away, target: { short: Infinity, long: Infinity }, breakeven: Infinity, candles: 1 };
      },
    };
  },
};
