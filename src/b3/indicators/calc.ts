// The seven classic indicators, with the settings that the trading platforms bring from the factory, and what the books say
// to expect of each reading. The books' word is only a claim: `past.ts` tells how often it came true.
export interface Candle {
  ts: number;
  o: number;
  h: number;
  l: number;
  c: number;
  vol: number;
}

/** "placar" counts the other seven. */
export const IDS = ["ifr", "macd", "estocastico", "adx", "roc", "cci", "mfi", "placar"] as const;
export type Id = (typeof IDS)[number];
type Line = Float64Array;
export interface Reading {
  /** The value first, then its companions. NaN until there is enough past. */
  lines: Line[];
  /** What the books expect of the price from this candle on: up 1, down -1, nothing 0. */
  side: Int8Array;
}

/** So many more on one side than on the other make a majority. */
export const MAJORITY = 3;
/** Below it there is no trend to speak of. */
export const TREND = 25;
/** The rounding of a computer must not decide. */
const NEAR = 1e-9;
/** Past these, overbought and oversold. */
export const BANDS = { ifr: [30, 70], estocastico: [20, 80], cci: [-100, 100], mfi: [20, 80] } as const;

const line = (n: number, f: (i: number) => number): Line => Float64Array.from({ length: n }, (_, i) => f(i));

/** The mean of the last `n`; NaN while any of them is. */
const mean = (x: Line, n: number): Line =>
  line(x.length, (i) => {
    if (i < n - 1) return NaN;
    let sum = 0;
    for (let k = i - n + 1; k <= i; k++) sum += x[k]!;
    return sum / n;
  });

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

export function read(s: readonly Candle[]): Record<Id, Reading> {
  const n = s.length;
  const close = line(n, (i) => s[i]!.c);
  const typical = line(n, (i) => (s[i]!.h + s[i]!.l + s[i]!.c) / 3);
  /** How much `x` changed since the candle before, seen through `f`. */
  const change = (x: Line, f: (d: number, i: number) => number) => line(n, (i) => (i ? f(x[i]! - x[i - 1]!, i) : NaN));

  const [gain, loss] = [wilder(change(close, (d) => Math.max(d, 0)), 14), wilder(change(close, (d) => Math.max(-d, 0)), 14)];
  const ifr = line(n, (i) => share(gain[i]!, loss[i]!));

  const [fast, slow] = [ema(close, 12), ema(close, 26)];
  const macd = line(n, (i) => fast[i]! - slow[i]!);
  const signal = ema(macd, 9);

  const where = line(n, (i) => {
    if (i < 13) return NaN;
    let [h, l] = [-Infinity, Infinity];
    for (let k = i - 13; k <= i; k++) [h, l] = [Math.max(h, s[k]!.h), Math.min(l, s[k]!.l)];
    return h > l ? (100 * (close[i]! - l)) / (h - l) : 50;
  });
  const k = mean(where, 3);

  const range = wilder(change(close, (_, i) => Math.max(s[i]!.h - s[i]!.l, Math.abs(s[i]!.h - close[i - 1]!), Math.abs(s[i]!.l - close[i - 1]!))), 14);
  const moved = (side: 1 | -1) =>
    wilder(change(close, (_, i) => {
      const [up, down] = [s[i]!.h - s[i - 1]!.h, s[i - 1]!.l - s[i]!.l];
      const [mine, other] = side === 1 ? [up, down] : [down, up];
      return mine > other && mine > 0 ? mine : 0;
    }), 14);
  const di = (x: Line) => line(n, (i) => (range[i]! ? (100 * x[i]!) / range[i]! : range[i]!));
  const [plus, minus] = [di(moved(1)), di(moved(-1))];
  const adx = wilder(line(n, (i) => (plus[i]! + minus[i]! ? (100 * Math.abs(plus[i]! - minus[i]!)) / (plus[i]! + minus[i]!) : plus[i]!)), 14);

  const roc = line(n, (i) => (i < 12 ? NaN : 100 * (close[i]! / close[i - 12]! - 1)));

  const middle = mean(typical, 20);
  const cci = line(n, (i) => {
    let away = 0;
    for (let j = i - 19; j <= i; j++) away += Math.abs(typical[j]! - middle[i]!) / 20;
    return away ? (typical[i]! - middle[i]!) / (0.015 * away) : away;
  });

  const money = (side: 1 | -1) => mean(change(typical, (d, i) => (d * side > 0 ? typical[i]! * s[i]!.vol : 0)), 14);
  const [into, out] = [money(1), money(-1)];
  const traded = mean(line(n, (i) => s[i]!.vol), 14);
  const mfi = line(n, (i) => (traded[i]! > 0 ? share(into[i]!, out[i]!) : NaN));

  const seven = {
    ifr: reversal(ifr, BANDS.ifr),
    macd: { lines: [macd, signal], side: sideOf(signal, (v, i) => Math.sign(macd[i]! - v)) },
    estocastico: reversal(k, BANDS.estocastico, mean(k, 3)),
    adx: { lines: [adx, plus, minus], side: sideOf(adx, (v, i) => (v >= TREND ? Math.sign(plus[i]! - minus[i]!) : 0)) },
    roc: { lines: [roc], side: sideOf(roc, Math.sign) },
    cci: reversal(cci, BANDS.cci),
    mfi: reversal(mfi, BANDS.mfi),
  };
  const all = Object.values(seven);
  // The MACD is the last to be ready; the MFI may never be.
  const score = line(n, (i) => (Number.isNaN(signal[i]!) ? NaN : all.reduce((a, r) => a + r.side[i]!, 0)));
  return { ...seven, placar: { lines: [score], side: sideOf(score, (v) => (Math.abs(v) >= MAJORITY ? Math.sign(v) : 0)) } };
}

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
