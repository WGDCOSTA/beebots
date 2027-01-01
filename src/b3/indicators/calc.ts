// The indicators of the page, with the settings that the trading platforms bring from the factory, and what the books say to
// expect of each reading. The books' word is only a claim: `past.ts` tells how often it came true. To add one: an entry here,
// its words in `about.ts`, and its counts in `counts.ts`.
export interface Candle {
  ts: number;
  o: number;
  h: number;
  l: number;
  c: number;
  vol: number;
}

/** Those of a family look at the same thing, so together they have one vote. */
export const FAMILIES = ["tendencia", "forca", "volatilidade", "volume", "niveis"] as const;
export type Family = (typeof FAMILIES)[number];

type Line = Float64Array;
export interface Reading {
  /** The value first, then its companions. NaN until there is enough past. */
  lines: Line[];
  /** What the books expect of the price from this candle on: up 1, down -1, nothing 0. Of the `size` kind: a market that
   * moves more than usual 1, less -1. */
  side: Int8Array;
}
export interface Param {
  name: string;
  value: number;
  min: number;
  max: number;
}
interface Spec {
  family: Family;
  /** "size" tells how much the price moves, never the way, and has no vote. */
  kind: "way" | "size";
  /** Useless without volume, which gold has not. */
  volume?: true;
  /** Drawn over the prices. */
  over?: true;
  params: readonly Param[];
  read: (x: Series, p: readonly number[]) => Reading;
}

/** Below it there is no trend to speak of. */
export const TREND = 25;
/** The rounding of a computer must not decide. */
const NEAR = 1e-9;
/** Past these, overbought and oversold. */
export const BANDS = { ifr: [30, 70], estocastico: [20, 80], cci: [-100, 100], mfi: [20, 80], ifrest: [20, 80], williams: [-80, -20], ultimate: [30, 70] } as const;
/** Of the usual: past these the market is restless, or quiet. */
export const SIZES = { atr: [80, 125], desvio: [80, 125], volrel: [50, 200], choppiness: [38.2, 61.8] } as const;
/** What "the usual" of the volatility is: the mean of so many candles. */
const USUAL = 100;
/** Share of the day's volume inside the value area. */
const AREA = 0.7;
/** Candles of the day before its own mean and its value area mean something. */
const YOUNG = 3;

const line = (n: number, f: (i: number) => number): Line => Float64Array.from({ length: n }, (_, i) => f(i));

/** The mean of the last `n`; NaN while any of them is. */
const mean = (x: Line, n: number): Line =>
  line(x.length, (i) => {
    if (i < n - 1) return NaN;
    let sum = 0;
    for (let k = i - n + 1; k <= i; k++) sum += x[k]!;
    return sum / n;
  });
/** The same, the newest weighing most. */
const weighted = (x: Line, n: number): Line =>
  line(x.length, (i) => {
    if (i < n - 1) return NaN;
    let sum = 0;
    for (let k = 1; k <= n; k++) sum += k * x[i - n + k]!;
    return sum / ((n * (n + 1)) / 2);
  });
/** The highest (or, with `Math.min`, the lowest) of the last `n`. */
const extreme = (x: Line, n: number, of: (a: number, b: number) => number): Line =>
  line(x.length, (i) => {
    if (i < n - 1) return NaN;
    let out = x[i]!;
    for (let k = i - n + 1; k < i; k++) out = of(out, x[k]!);
    return out;
  });
const spread = (x: Line, n: number): Line => {
  const middle = mean(x, n);
  return line(x.length, (i) => {
    let sum = 0;
    for (let k = i - n + 1; k <= i; k++) sum += (x[k]! - middle[i]!) ** 2;
    return Math.sqrt(sum / n);
  });
};
const late = (x: Line, n: number): Line => line(x.length, (i) => (i < n ? NaN : x[i - n]!));

/** Starts from the mean of the first `n` values, and weighs each new one by `weight`. */
function smooth(x: Line, n: number, weight: number): Line {
  const out = new Float64Array(x.length).fill(NaN);
  let from = 0;
  while (from < x.length && Number.isNaN(x[from]!)) from++;
  let sum = 0;
  for (let i = from; i < x.length; i++) {
    if (i < from + n) {
      sum += x[i]!;
      if (i === from + n - 1) out[i] = sum / n;
    } else out[i] = out[i - 1]! + (x[i]! - out[i - 1]!) * weight;
  }
  return out;
}
const ema = (x: Line, n: number) => smooth(x, n, 2 / (n + 1));
const wilder = (x: Line, n: number) => smooth(x, n, 1 / n);

const sideOf = (x: Line, f: (v: number, i: number) => number): Int8Array => Int8Array.from(x, (v, i) => (Number.isNaN(v) ? 0 : f(v, i)));
const reversal = (value: Line, [low, high]: readonly [number, number], ...others: Line[]): Reading => ({ lines: [value, ...others], side: sideOf(value, (v) => (v <= low + NEAR ? 1 : v >= high - NEAR ? -1 : 0)) });
const share = (a: number, b: number) => (a + b < 1e-12 ? 50 : (100 * a) / (a + b));
/** Which of two is on top. */
const above = (a: Line, b: Line): Int8Array => sideOf(b, (v, i) => (Math.abs(a[i]! - v) <= NEAR ? 0 : Math.sign(a[i]! - v) || 0));

/** What the indicators read, each part worked out once. */
export class Series {
  readonly n: number;
  readonly open: Line;
  readonly high: Line;
  readonly low: Line;
  readonly close: Line;
  readonly vol: Line;
  readonly typical: Line;
  readonly middle: Line;
  /** The largest way a candle went, from the close before. */
  readonly range: Line;
  /** The day of each candle; the first candle of each one's day. */
  readonly first: Int32Array;

  constructor(
    readonly s: readonly Candle[],
    /** `day`: which session a moment belongs to. `round`: what the market takes for a round number. */
    readonly where: { day?: (ts: number) => number; round?: number } = {},
  ) {
    const n = (this.n = s.length);
    this.open = line(n, (i) => s[i]!.o);
    this.high = line(n, (i) => s[i]!.h);
    this.low = line(n, (i) => s[i]!.l);
    this.close = line(n, (i) => s[i]!.c);
    this.vol = line(n, (i) => s[i]!.vol);
    this.typical = line(n, (i) => (s[i]!.h + s[i]!.l + s[i]!.c) / 3);
    this.middle = line(n, (i) => (s[i]!.h + s[i]!.l) / 2);
    this.range = this.change(this.close, (_, i) => Math.max(s[i]!.h - s[i]!.l, Math.abs(s[i]!.h - s[i - 1]!.c), Math.abs(s[i]!.l - s[i - 1]!.c)));
    const day = where.day ?? ((ts: number) => Math.floor((ts - 3 * 3_600_000) / 86_400_000));
    this.first = new Int32Array(n);
    let last = NaN;
    for (let i = 0; i < n; i++) {
      const d = day(s[i]!.ts);
      this.first[i] = d === last ? this.first[i - 1]! : i;
      last = d;
    }
  }

  /** How much `x` changed since the candle before, seen through `f`. */
  change(x: Line, f: (d: number, i: number) => number): Line {
    return line(this.n, (i) => (i ? f(x[i]! - x[i - 1]!, i) : NaN));
  }

  /** The day before each candle's, in full. */
  private eves: Array<{ h: number; l: number; c: number } | null> | null = null;
  eve(i: number): { h: number; l: number; c: number } | null {
    if (!this.eves) {
      this.eves = [];
      let now: { h: number; l: number; c: number } | null = null;
      let before: { h: number; l: number; c: number } | null = null;
      for (let k = 0; k < this.n; k++) {
        const { h, l, c } = this.s[k]!;
        if (this.first[k] === k) [before, now] = [now, { h, l, c }];
        else now = { h: Math.max(now!.h, h), l: Math.min(now!.l, l), c };
        this.eves.push(before);
      }
    }
    return this.eves[i]!;
  }
  /** Levels drawn from the day before. */
  levels(f: ReadonlyArray<(e: { h: number; l: number; c: number }) => number>): Line[] {
    return f.map((g) =>
      line(this.n, (i) => {
        const e = this.eve(i);
        return e ? g(e) : NaN;
      }),
    );
  }
}

const P = (name: string, value: number, min = 2, max = 200): Param => ({ name, value, min, max });
const N = (value: number) => [P("Candles", value)];

function rsi(x: Series, n: number): Line {
  const [gain, loss] = [wilder(x.change(x.close, (d) => Math.max(d, 0)), n), wilder(x.change(x.close, (d) => Math.max(-d, 0)), n)];
  return line(x.n, (i) => share(gain[i]!, loss[i]!));
}
/** Where a value is between the lowest and the highest of the last `n`, from 0 to 100. */
const within = (value: Line, high: Line, low: Line, n: number): Line => {
  const [top, bottom] = [extreme(high, n, Math.max), extreme(low, n, Math.min)];
  return line(value.length, (i) => (top[i]! - bottom[i]! > 1e-12 ? (100 * (value[i]! - bottom[i]!)) / (top[i]! - bottom[i]!) : top[i]! - bottom[i]! >= 0 ? 50 : NaN));
};
/** Out of a channel: with `way` 1 the books expect it to go on, with -1 to come back. */
const channel = (x: Series, middle: Line, top: Line, bottom: Line, way: 1 | -1): Reading => ({
  lines: [middle, top, bottom],
  side: sideOf(top, (v, i) => (v - bottom[i]! <= NEAR ? 0 : x.close[i]! >= v - NEAR ? way : x.close[i]! <= bottom[i]! + NEAR ? -way : 0)),
});
const against = (value: Line, usual: Line, [quiet, restless]: readonly [number, number]): Reading => ({
  lines: [value, usual],
  side: sideOf(usual, (v, i) => (v <= 0 ? 0 : (100 * value[i]!) / v >= restless ? 1 : (100 * value[i]!) / v <= quiet ? -1 : 0)),
});
const beyond = (x: Series, lines: Line[], top: Line, bottom: Line): Reading => ({ lines, side: sideOf(top, (v, i) => (x.close[i]! > v + NEAR ? 1 : x.close[i]! < bottom[i]! - NEAR ? -1 : 0)) });
/** Sum of the last `n`. */
const sum = (x: Line, n: number) => mean(x, n).map((v) => v * n);

function parabolic(x: Series, [step, top]: readonly [number, number]): Reading {
  const out = new Float64Array(x.n).fill(NaN);
  const side = new Int8Array(x.n);
  let [up, stop, far, speed] = [true, 0, 0, step];
  for (let i = 1; i < x.n; i++) {
    const [h, l] = [x.high[i]!, x.low[i]!];
    if (i === 1) {
      up = x.close[1]! >= x.close[0]!;
      stop = up ? Math.min(x.low[0]!, l) : Math.max(x.high[0]!, h);
      far = up ? Math.max(x.high[0]!, h) : Math.min(x.low[0]!, l);
    } else {
      stop += speed * (far - stop);
      // Never inside the last two candles.
      stop = up ? Math.min(stop, x.low[i - 1]!, x.low[i - 2]!) : Math.max(stop, x.high[i - 1]!, x.high[i - 2]!);
      if (up ? l < stop : h > stop) {
        [up, stop, far, speed] = [!up, far, up ? l : h, step];
      } else if (up ? h > far : l < far) {
        far = up ? h : l;
        speed = Math.min(speed + step, top);
      }
    }
    out[i] = stop;
    side[i] = up ? 1 : -1;
  }
  return { lines: [out], side };
}

function superTrend(x: Series, n: number, times: number): Reading {
  const range = wilder(x.range, n);
  const out = new Float64Array(x.n).fill(NaN);
  const side = new Int8Array(x.n);
  let [top, bottom, up] = [NaN, NaN, true];
  for (let i = 0; i < x.n; i++) {
    if (Number.isNaN(range[i]!)) continue;
    const [high, low] = [x.middle[i]! + times * range[i]!, x.middle[i]! - times * range[i]!];
    const before = x.close[i - 1]!;
    const first = Number.isNaN(top);
    // Each band only comes closer, until the price closes past it.
    const [wasTop, wasBottom] = [top, bottom];
    top = first || high < top || before > top ? high : top;
    bottom = first || low > bottom || before < bottom ? low : bottom;
    if (first) up = x.close[i]! >= x.middle[i]!;
    else if (up ? x.close[i]! < (low > wasBottom || before < wasBottom ? low : wasBottom) : x.close[i]! > (high < wasTop || before > wasTop ? high : wasTop)) up = !up;
    out[i] = up ? bottom : top;
    side[i] = up ? 1 : -1;
  }
  return { lines: [out], side };
}

/** Bought or sold inside each candle, by where it closed, times its volume. */
const pushed = (x: Series): Line => line(x.n, (i) => (x.high[i]! > x.low[i]! ? ((2 * x.close[i]! - x.low[i]! - x.high[i]!) / (x.high[i]! - x.low[i]!)) * x.vol[i]! : 0));
const added = (x: Line): Line => {
  let all = 0;
  return x.map((v) => (all += Number.isNaN(v) ? 0 : v));
};
const total = (x: Series, value: Line, n: number): Reading => {
  const own = ema(value, n);
  return { lines: [value, own], side: above(value, own) };
};

function dayMean(x: Series, times: number): Reading {
  const lines = [0, 1, 2].map(() => new Float64Array(x.n).fill(NaN));
  let [money, square, vol] = [0, 0, 0];
  for (let i = 0; i < x.n; i++) {
    if (x.first[i] === i) [money, square, vol] = [0, 0, 0];
    const [p, v] = [x.typical[i]!, x.vol[i]!];
    // From the day's first price, so that the squares keep their small digits.
    const d = p - x.open[x.first[i]!]!;
    [money, square, vol] = [money + d * v, square + d * d * v, vol + v];
    if (!vol) continue;
    const at = money / vol;
    const away = times * Math.sqrt(Math.max(0, square / vol - at * at));
    const here = at + x.open[x.first[i]!]!;
    lines[0]![i] = here;
    if (i - x.first[i]! + 1 >= YOUNG) [lines[1]![i], lines[2]![i]] = [here + away, here - away];
  }
  return { ...channel(x, lines[0]!, lines[1]!, lines[2]!, -1) };
}

/** The day's volume by price: the busiest price, and the area around it. Each candle spreads its volume evenly over its range. */
function profile(x: Series): Reading {
  const lines = [0, 1, 2].map(() => new Float64Array(x.n).fill(NaN));
  let [at, width, bins] = [0, 1, new Map<number, number>()];
  for (let i = 0; i < x.n; i++) {
    if (x.first[i] === i) [at, width, bins] = [x.open[i]!, x.open[i]! * 0.0003, new Map()];
    const bin = (p: number) => Math.floor((p - at) / width + 1e-6);
    const [lo, hi] = [bin(x.low[i]!), bin(x.high[i]!)];
    for (let b = lo; b <= hi; b++) bins.set(b, (bins.get(b) ?? 0) + x.vol[i]! / (hi - lo + 1));
    if (i - x.first[i]! + 1 < YOUNG) continue;
    let [busiest, all] = [NaN, 0];
    for (const [b, v] of bins) {
      all += v;
      const best = bins.get(busiest) ?? -1;
      if (v > best + NEAR || (Math.abs(v - best) <= NEAR && b < busiest)) busiest = b;
    }
    if (!all) continue;
    let [from, to, inside] = [busiest, busiest, bins.get(busiest)!];
    while (inside < AREA * all - NEAR) {
      const [down, up] = [bins.get(from - 1) ?? -1, bins.get(to + 1) ?? -1];
      if (up >= down) inside += Math.max(0, bins.get(++to) ?? 0);
      else inside += Math.max(0, bins.get(--from) ?? 0);
      if (down < 0 && up < 0) break;
    }
    [lines[0]![i], lines[1]![i], lines[2]![i]] = [at + (busiest + 0.5) * width, at + (to + 1) * width, at + from * width];
  }
  return beyond(x, lines, lines[1]!, lines[2]!);
}

function retraced(x: Series, n: number): Reading {
  const lines = [0, 1, 2].map(() => new Float64Array(x.n).fill(NaN));
  const side = new Int8Array(x.n);
  for (let i = n - 1; i < x.n; i++) {
    let [top, bottom] = [i - n + 1, i - n + 1];
    for (let k = i - n + 2; k <= i; k++) {
      if (x.high[k]! >= x.high[top]!) top = k;
      if (x.low[k]! <= x.low[bottom]!) bottom = k;
    }
    const [h, l] = [x.high[top]!, x.low[bottom]!];
    const rose = bottom < top;
    const at = (r: number) => (rose ? h - r * (h - l) : l + r * (h - l));
    [0.5, 0.382, 0.618].forEach((r, k) => (lines[k]![i] = at(r)));
    if (top === bottom || h <= l) continue;
    const back = (rose ? h - x.close[i]! : x.close[i]! - l) / (h - l);
    side[i] = back >= 0.382 - NEAR && back <= 0.618 + NEAR ? (rose ? 1 : -1) : 0;
  }
  return { lines, side };
}

function opening(x: Series, minutes: number): Reading {
  const lines = [0, 1, 2].map(() => new Float64Array(x.n).fill(NaN));
  let [top, bottom] = [0, 0];
  for (let i = 0; i < x.n; i++) {
    const f = x.first[i]!;
    if (f === i) [top, bottom] = [-Infinity, Infinity];
    lines[0]![i] = x.open[f]!;
    if (f === i || x.s[i]!.ts < x.s[f]!.ts + minutes * 60_000) [top, bottom] = [Math.max(top, x.high[i]!), Math.min(bottom, x.low[i]!)];
    else [lines[1]![i], lines[2]![i]] = [top, bottom];
  }
  return beyond(x, lines, lines[1]!, lines[2]!);
}

function rounds(x: Series): Reading {
  const step = x.where.round ?? NaN;
  return {
    lines: [line(x.n, (i) => Math.round(x.close[i]! / step) * step)],
    side: sideOf(x.close, (c, i) => {
      if (x.first[i] === i || !step) return 0;
      const [before, now] = [x.close[i - 1]! / step, c / step];
      return Math.floor(now + NEAR) > Math.floor(before + NEAR) ? 1 : Math.ceil(now - NEAR) < Math.ceil(before - NEAR) ? -1 : 0;
    }),
  };
}

const cross = (x: Series, fast: number, slow: number, signal: number): Reading => {
  const [a, b] = [ema(x.close, fast), ema(x.close, slow)];
  const macd = line(x.n, (i) => a[i]! - b[i]!);
  const own = ema(macd, signal);
  return { lines: [macd, own], side: sideOf(own, (v, i) => Math.sign(macd[i]! - v)) };
};

export const INDICATORS = {
  medias: {
    family: "tendencia", kind: "way", over: true, params: [P("Rápida", 9), P("Lenta", 21)],
    read: (x, [a, b]) => {
      const [fast, slow] = [ema(x.close, a!), ema(x.close, b!)];
      return { lines: [fast, slow], side: a! <= b! ? above(fast, slow) : above(slow, fast) };
    },
  },
  media: {
    family: "tendencia", kind: "way", over: true, params: N(200),
    read: (x, [n]) => {
      const own = mean(x.close, n!);
      return { lines: [own], side: above(x.close, own) };
    },
  },
  hull: {
    family: "tendencia", kind: "way", over: true, params: N(20),
    read: (x, [n]) => {
      const [half, whole] = [weighted(x.close, Math.max(1, Math.round(n! / 2))), weighted(x.close, n!)];
      const own = weighted(line(x.n, (i) => 2 * half[i]! - whole[i]!), Math.max(1, Math.round(Math.sqrt(n!))));
      return { lines: [own], side: above(own, late(own, 1)) };
    },
  },
  vwma: {
    family: "tendencia", kind: "way", over: true, volume: true, params: N(20),
    read: (x, [n]) => {
      const [money, vol] = [mean(line(x.n, (i) => x.close[i]! * x.vol[i]!), n!), mean(x.vol, n!)];
      const own = line(x.n, (i) => (vol[i]! > 0 ? money[i]! / vol[i]! : NaN));
      return { lines: [own], side: above(x.close, own) };
    },
  },
  macd: { family: "tendencia", kind: "way", params: [P("Rápida", 12), P("Lenta", 26), P("Sinal", 9)], read: (x, [a, b, c]) => cross(x, a!, b!, c!) },
  adx: {
    family: "tendencia", kind: "way", params: N(14),
    read: (x, [n]) => {
      const range = wilder(x.range, n!);
      const moved = (side: 1 | -1) =>
        wilder(x.change(x.close, (_, i) => {
          const [up, down] = [x.high[i]! - x.high[i - 1]!, x.low[i - 1]! - x.low[i]!];
          const [mine, other] = side === 1 ? [up, down] : [down, up];
          return mine > other && mine > 0 ? mine : 0;
        }), n!);
      const di = (m: Line) => line(x.n, (i) => (range[i]! ? (100 * m[i]!) / range[i]! : range[i]!));
      const [plus, minus] = [di(moved(1)), di(moved(-1))];
      const adx = wilder(line(x.n, (i) => (plus[i]! + minus[i]! ? (100 * Math.abs(plus[i]! - minus[i]!)) / (plus[i]! + minus[i]!) : plus[i]!)), n!);
      return { lines: [adx, plus, minus], side: sideOf(adx, (v, i) => (v >= TREND ? Math.sign(plus[i]! - minus[i]!) : 0)) };
    },
  },
  ichimoku: {
    family: "tendencia", kind: "way", over: true, params: [P("Tenkan", 9), P("Kijun", 26), P("Senkou B", 52)],
    read: (x, [a, b, c]) => {
      const half = (n: number) => {
        const [h, l] = [extreme(x.high, n, Math.max), extreme(x.low, n, Math.min)];
        return line(x.n, (i) => (h[i]! + l[i]!) / 2);
      };
      const [turn, base] = [half(a!), half(b!)];
      const cloud = [late(line(x.n, (i) => (turn[i]! + base[i]!) / 2), b!), late(half(c!), b!)] as const;
      const side = sideOf(cloud[1], (v, i) => {
        const [top, bottom] = [Math.max(v, cloud[0][i]!), Math.min(v, cloud[0][i]!)];
        return x.close[i]! > top + NEAR && turn[i]! > base[i]! + NEAR ? 1 : x.close[i]! < bottom - NEAR && turn[i]! < base[i]! - NEAR ? -1 : 0;
      });
      return { lines: [turn, base, ...cloud], side };
    },
  },
  sar: { family: "tendencia", kind: "way", over: true, params: [P("Passo, em centésimos", 2, 1, 20), P("Máximo, em centésimos", 20, 1, 100)], read: (x, [a, b]) => parabolic(x, [a! / 100, b! / 100]) },
  supertrend: { family: "tendencia", kind: "way", over: true, params: [P("Candles", 10), P("Multiplicador", 3, 1, 10)], read: (x, [n, k]) => superTrend(x, n!, k!) },
  aroon: {
    family: "tendencia", kind: "way", params: N(25),
    read: (x, [n]) => {
      /** Candles since the last extreme, today's worth 100. */
      const since = (v: Line, better: (a: number, b: number) => boolean) =>
        line(x.n, (i) => {
          if (i < n!) return NaN;
          let at = i - n!;
          for (let k = at + 1; k <= i; k++) if (better(v[k]!, v[at]!)) at = k;
          return (100 * (n! - (i - at))) / n!;
        });
      const [up, down] = [since(x.high, (a, b) => a >= b), since(x.low, (a, b) => a <= b)];
      return { lines: [up, down], side: sideOf(up, (v, i) => (v >= 70 && down[i]! <= 30 ? 1 : v <= 30 && down[i]! >= 70 ? -1 : 0)) };
    },
  },
  vortex: {
    family: "tendencia", kind: "way", params: N(14),
    read: (x, [n]) => {
      const range = sum(x.range, n!);
      const [up, down] = [sum(x.change(x.high, (_, i) => Math.abs(x.high[i]! - x.low[i - 1]!)), n!), sum(x.change(x.low, (_, i) => Math.abs(x.low[i]! - x.high[i - 1]!)), n!)];
      const [plus, minus] = [up, down].map((v) => line(x.n, (i) => (range[i]! ? v[i]! / range[i]! : range[i]!))) as [Line, Line];
      return { lines: [plus, minus], side: above(plus, minus) };
    },
  },
  trix: {
    family: "tendencia", kind: "way", params: [P("Candles", 15), P("Sinal", 9)],
    read: (x, [n, m]) => {
      const three = ema(ema(ema(x.close, n!), n!), n!);
      const own = x.change(three, (d, i) => (100 * d) / three[i - 1]!);
      const signal = ema(own, m!);
      return { lines: [own, signal], side: above(own, signal) };
    },
  },

  ifr: { family: "forca", kind: "way", params: N(14), read: (x, [n]) => reversal(rsi(x, n!), BANDS.ifr) },
  ifrest: {
    family: "forca", kind: "way", params: [P("IFR", 14), P("Estocástico", 14)],
    read: (x, [n, m]) => {
      const own = rsi(x, n!);
      const k = mean(within(own, own, own, m!), 3);
      return reversal(k, BANDS.ifrest, mean(k, 3));
    },
  },
  estocastico: {
    family: "forca", kind: "way", params: N(14),
    read: (x, [n]) => {
      const k = mean(within(x.close, x.high, x.low, n!), 3);
      return reversal(k, BANDS.estocastico, mean(k, 3));
    },
  },
  williams: { family: "forca", kind: "way", params: N(14), read: (x, [n]) => reversal(within(x.close, x.high, x.low, n!).map((v) => v - 100), BANDS.williams) },
  cci: {
    family: "forca", kind: "way", params: N(20),
    read: (x, [n]) => {
      const middle = mean(x.typical, n!);
      const own = line(x.n, (i) => {
        let away = 0;
        for (let j = i - n! + 1; j <= i; j++) away += Math.abs(x.typical[j]! - middle[i]!) / n!;
        return away ? (x.typical[i]! - middle[i]!) / (0.015 * away) : away;
      });
      return reversal(own, BANDS.cci);
    },
  },
  roc: {
    family: "forca", kind: "way", params: N(12),
    read: (x, [n]) => {
      const own = line(x.n, (i) => (i < n! ? NaN : 100 * (x.close[i]! / x.close[i - n!]! - 1)));
      return { lines: [own], side: sideOf(own, Math.sign) };
    },
  },
  ultimate: {
    family: "forca", kind: "way", params: [P("Curto", 7), P("Médio", 14), P("Longo", 28)],
    read: (x, ns) => {
      const low = x.change(x.close, (_, i) => Math.min(x.low[i]!, x.close[i - 1]!));
      const bought = line(x.n, (i) => x.close[i]! - low[i]!);
      const parts = ns.map((n) => [mean(bought, n), mean(x.range, n)] as const);
      const own = line(x.n, (i) => (100 * parts.reduce((a, [b, r], k) => a + (2 - k ? 2 * (2 - k) : 1) * (r[i]! > 1e-12 ? b[i]! / r[i]! : r[i]! >= 0 ? 0.5 : NaN), 0)) / 7);
      return reversal(own, BANDS.ultimate);
    },
  },
  awesome: {
    family: "forca", kind: "way", params: [P("Curta", 5), P("Longa", 34)],
    read: (x, [a, b]) => {
      const [fast, slow] = [mean(x.middle, a!), mean(x.middle, b!)];
      const own = line(x.n, (i) => fast[i]! - slow[i]!);
      return { lines: [own], side: above(own, new Float64Array(x.n)).map((v, i) => (Number.isNaN(own[i]!) ? 0 : v)) };
    },
  },
  tsi: {
    family: "forca", kind: "way", params: [P("Longa", 25), P("Curta", 13), P("Sinal", 7)],
    read: (x, [a, b, c]) => {
      const twice = (f: (d: number) => number) => ema(ema(x.change(x.close, f), a!), b!);
      const [way, all] = [twice((d) => d), twice(Math.abs)];
      const own = line(x.n, (i) => (all[i]! > 1e-12 ? (100 * way[i]!) / all[i]! : all[i]!));
      const signal = ema(own, c!);
      return { lines: [own, signal], side: above(own, signal) };
    },
  },

  bollinger: {
    family: "volatilidade", kind: "way", over: true, params: [P("Candles", 20), P("Desvios", 2, 1, 5)],
    read: (x, [n, k]) => {
      const [middle, away] = [mean(x.close, n!), spread(x.close, n!)];
      return channel(x, middle, line(x.n, (i) => middle[i]! + k! * away[i]!), line(x.n, (i) => middle[i]! - k! * away[i]!), -1);
    },
  },
  keltner: {
    family: "volatilidade", kind: "way", over: true, params: [P("Média", 20), P("ATR", 10), P("Multiplicador", 2, 1, 5)],
    read: (x, [n, m, k]) => {
      const [middle, away] = [ema(x.close, n!), wilder(x.range, m!)];
      return channel(x, middle, line(x.n, (i) => middle[i]! + k! * away[i]!), line(x.n, (i) => middle[i]! - k! * away[i]!), 1);
    },
  },
  donchian: {
    family: "volatilidade", kind: "way", over: true, params: N(20),
    read: (x, [n]) => {
      const [top, bottom] = [late(extreme(x.high, n!, Math.max), 1), late(extreme(x.low, n!, Math.min), 1)];
      return beyond(x, [line(x.n, (i) => (top[i]! + bottom[i]!) / 2), top, bottom], top, bottom);
    },
  },
  atr: {
    family: "volatilidade", kind: "size", params: N(14),
    read: (x, [n]) => {
      const own = wilder(x.range, n!);
      return against(own, mean(own, USUAL), SIZES.atr);
    },
  },
  desvio: {
    family: "volatilidade", kind: "size", params: N(20),
    read: (x, [n]) => {
      const own = spread(x.close, n!);
      return against(own, mean(own, USUAL), SIZES.desvio);
    },
  },
  choppiness: {
    family: "volatilidade", kind: "size", params: N(14),
    read: (x, [n]) => {
      const [all, top, bottom] = [sum(x.range, n!), extreme(x.high, n!, Math.max), extreme(x.low, n!, Math.min)];
      const own = line(x.n, (i) => (top[i]! > bottom[i]! ? (100 * Math.log10(all[i]! / (top[i]! - bottom[i]!))) / Math.log10(n!) : NaN));
      return { lines: [own], side: sideOf(own, (v) => (v <= SIZES.choppiness[0] ? 1 : v >= SIZES.choppiness[1] ? -1 : 0)) };
    },
  },
  aperto: {
    family: "volatilidade", kind: "size", params: N(20),
    read: (x, [n]) => {
      const [inner, outer] = [spread(x.close, n!), wilder(x.range, n!)];
      const own = line(x.n, (i) => (outer[i]! > 0 ? (100 * 2 * inner[i]!) / (1.5 * outer[i]!) : NaN));
      return { lines: [own], side: sideOf(own, (v) => (v < 100 - NEAR ? 1 : 0)) };
    },
  },

  mfi: {
    family: "volume", kind: "way", volume: true, params: N(14),
    read: (x, [n]) => {
      const money = (side: 1 | -1) => mean(x.change(x.typical, (d, i) => (d * side > 0 ? x.typical[i]! * x.vol[i]! : 0)), n!);
      const [into, out] = [money(1), money(-1)];
      const traded = mean(x.vol, n!);
      return reversal(line(x.n, (i) => (traded[i]! > 0 ? share(into[i]!, out[i]!) : NaN)), BANDS.mfi);
    },
  },
  obv: { family: "volume", kind: "way", volume: true, params: [P("Média", 20)], read: (x, [n]) => total(x, added(x.change(x.close, (d, i) => Math.sign(d) * x.vol[i]!)), n!) },
  cmf: {
    family: "volume", kind: "way", volume: true, params: N(20),
    read: (x, [n]) => {
      const [money, vol] = [mean(pushed(x), n!), mean(x.vol, n!)];
      const own = line(x.n, (i) => (vol[i]! > 0 ? money[i]! / vol[i]! : NaN));
      return { lines: [own], side: sideOf(own, (v) => (v >= 0.05 - NEAR ? 1 : v <= -0.05 + NEAR ? -1 : 0)) };
    },
  },
  ad: { family: "volume", kind: "way", volume: true, params: [P("Média", 20)], read: (x, [n]) => total(x, added(pushed(x)), n!) },
  vwap: { family: "volume", kind: "way", volume: true, over: true, params: [P("Desvios", 2, 1, 5)], read: (x, [k]) => dayMean(x, k!) },
  forcaindex: {
    family: "volume", kind: "way", volume: true, params: N(13),
    read: (x, [n]) => {
      const own = ema(x.change(x.close, (d, i) => d * x.vol[i]!), n!);
      return { lines: [own], side: sideOf(own, (v) => (Math.abs(v) <= NEAR ? 0 : Math.sign(v))) };
    },
  },
  perfil: { family: "volume", kind: "way", volume: true, over: true, params: [], read: profile },
  volrel: {
    family: "volume", kind: "size", volume: true, params: N(20),
    read: (x, [n]) => {
      const usual = late(mean(x.vol, n!), 1);
      const own = line(x.n, (i) => (usual[i]! > 0 ? (100 * x.vol[i]!) / usual[i]! : NaN));
      return { lines: [own], side: sideOf(own, (v) => (v >= SIZES.volrel[1] ? 1 : v <= SIZES.volrel[0] ? -1 : 0)) };
    },
  },

  pivos: {
    family: "niveis", kind: "way", over: true, params: [],
    read: (x) => {
      const p = (e: { h: number; l: number; c: number }) => (e.h + e.l + e.c) / 3;
      const lines = x.levels([p, (e) => 2 * p(e) - e.l, (e) => 2 * p(e) - e.h, (e) => p(e) + e.h - e.l, (e) => p(e) - e.h + e.l]);
      return { lines, side: channel(x, lines[0]!, lines[1]!, lines[2]!, -1).side };
    },
  },
  camarilla: {
    family: "niveis", kind: "way", over: true, params: [],
    read: (x) => {
      const at = (k: number) => (e: { h: number; l: number; c: number }) => e.c + (k * 1.1 * (e.h - e.l)) / 4;
      const lines = x.levels([at(1), at(-1), at(2), at(-2)]);
      const [near, far] = [channel(x, lines[0]!, lines[0]!, lines[1]!, -1).side, beyond(x, [], lines[2]!, lines[3]!).side];
      return { lines, side: near.map((v, i) => far[i]! || v) };
    },
  },
  fibonacci: { family: "niveis", kind: "way", over: true, params: N(60), read: (x, [n]) => retraced(x, n!) },
  ontem: {
    family: "niveis", kind: "way", over: true, params: [],
    read: (x) => {
      const lines = x.levels([(e) => e.c, (e) => e.h, (e) => e.l]);
      return beyond(x, lines, lines[1]!, lines[2]!);
    },
  },
  abertura: { family: "niveis", kind: "way", over: true, params: [P("Minutos", 30, 5, 120)], read: (x, [n]) => opening(x, n!) },
  redondos: { family: "niveis", kind: "way", over: true, params: [], read: rounds },
} as const satisfies Record<string, Spec>;

export type Id = keyof typeof INDICATORS;
export const IDS = Object.keys(INDICATORS) as Id[];
export const specOf = (id: Id): Spec => INDICATORS[id];
export const defaults = (id: Id): number[] => specOf(id).params.map((p) => p.value);

/** One indicator, with the factory's settings unless told otherwise. */
export const read = (x: Series | readonly Candle[], id: Id, params: readonly number[] = defaults(id)): Reading => specOf(id).read(x instanceof Series ? x : new Series(x), params);

export interface Vote {
  family: Family;
  /** How many expect a rise and a fall, of all that were asked. */
  up: number;
  down: number;
  all: number;
  vote: -1 | 0 | 1;
}
/** A family speaks when one side leads by at least a third of its members. */
const LEAD = 1 / 3;
/** So many more families on one side make a majority. */
export const MAJORITY = 2;

/** One vote for each family: ten averages that agree are one opinion, not ten. */
export function votesOf(readings: ReadonlyArray<{ id: Id; side: number }>): Vote[] {
  return FAMILIES.flatMap((family) => {
    const mine = readings.filter((r) => specOf(r.id).family === family && specOf(r.id).kind === "way");
    if (!mine.length) return [];
    const up = mine.filter((r) => r.side > 0).length;
    const down = mine.filter((r) => r.side < 0).length;
    const lead = up - down;
    return [{ family, up, down, all: mine.length, vote: lead && Math.abs(lead) >= mine.length * LEAD - NEAR ? (lead > 0 ? 1 : -1) : 0 }];
  });
}
export const scoreOf = (votes: readonly Vote[]) => votes.reduce((a, v) => a + v.vote, 0);
export const majority = (score: number): -1 | 0 | 1 => (score >= MAJORITY ? 1 : score <= -MAJORITY ? -1 : 0);

/** Joined in candles of `minutes`, aligned to the clock. Prices are known until `until`; what closes later is left out. */
export function group(s: readonly Candle[], minutes: number, until: number): Candle[] {
  const ms = minutes * 60_000;
  const out: Candle[] = [];
  for (const { ts, o, h, l, c, vol } of s) {
    const start = Math.floor(ts / ms) * ms;
    const last = out[out.length - 1];
    if (last?.ts !== start) out.push({ ts: start, o, h, l, c, vol });
    else {
      last.h = Math.max(last.h, h);
      last.l = Math.min(last.l, l);
      last.c = c;
      last.vol += vol;
    }
  }
  while (out.length && out[out.length - 1]!.ts + ms > until) out.pop();
  return out;
}
