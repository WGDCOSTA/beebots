// What a rule can see at a candle's close: the candles so far, and measures of them. Nothing here knows a later candle.
import type { C } from "./candles.js";

const DAY = 86_400_000;
/** Brasília is three hours behind UTC, with no summer time since 2019. */
const ZONE = 3 * 3_600_000;
/** Candles of earlier sessions that the averages start from. */
const HISTORY = 400;

export interface Session {
  o: number;
  h: number;
  l: number;
  c: number;
  /** Closes at each half hour, by the milliseconds of the day. */
  half: Map<number, number>;
}

const dayOf = (ts: number) => Math.floor((ts - ZONE) / DAY);
const clockOf = (ts: number) => (ts - ZONE) % DAY;
const HALF = 1_800_000;

function sessions(past: C[]): Session[] {
  const out: Session[] = [];
  let day = -1;
  let s: Session;
  for (const c of past) {
    if (dayOf(c.ts) !== day) {
      day = dayOf(c.ts);
      out.push((s = { o: c.o, h: c.h, l: c.l, c: c.c, half: new Map() }));
    }
    s!.h = Math.max(s!.h, c.h);
    s!.l = Math.min(s!.l, c.l);
    s!.c = c.c;
    if (c.end % HALF === 0) s!.half.set(clockOf(c.end), c.c);
  }
  return out;
}

export class Look {
  private kept = new Map<string, number[]>();
  /** Where today starts in `s`. */
  readonly first: number;
  readonly s: C[];
  readonly today: C[] = [];
  /** Trades already made today. */
  trades = 0;

  constructor(past: C[], readonly tick: number, readonly days: Session[] = sessions(past)) {
    this.s = past.slice(-HISTORY);
    this.first = this.s.length;
  }
  /** The same past, for the sellers. */
  upsideDown(): Look {
    const days = this.days.map((d) => ({ o: -d.o, h: -d.l, l: -d.h, c: -d.c, half: new Map([...d.half].map(([t, c]) => [t, -c])) }));
    return new Look(this.s.map(turned), this.tick, days);
  }
  add(c: C): void {
    this.s.push(c);
    this.today.push(c);
  }

  /** `back` candles ago. */
  at(back = 0): C {
    return this.s[this.s.length - 1 - back]!;
  }
  /** Candles of today so far. */
  get n(): number {
    return this.s.length - this.first;
  }
  /** Minutes since the session's first candle. */
  get minutes(): number {
    return (this.at().end - this.s[this.first]!.ts) / 60_000;
  }
  get clock(): number {
    return clockOf(this.at().end);
  }
  get yesterday(): Session | undefined {
    return this.days[this.days.length - 1];
  }
  /** Mean range of the last `most` sessions, today's aside, if there are at least `min`. */
  dayRange(min = 1, most = 14): number {
    const d = this.days.slice(-most);
    return d.length < min ? NaN : d.reduce((a, x) => a + x.h - x.l, 0) / d.length;
  }

  /** A measure with one value per candle, worked out once. */
  series(name: string, step: (i: number, before: number | undefined) => number): number[] {
    let a = this.kept.get(name);
    if (!a) this.kept.set(name, (a = []));
    for (let i = a.length; i < this.s.length; i++) a.push(step(i, a[i - 1]));
    return a;
  }
  private last(a: number[], back: number): number {
    return a[a.length - 1 - back] ?? NaN;
  }
  private smooth(name: string, k: number, x: (i: number) => number, back: number): number {
    return this.last(this.series(name, (i, b) => (b === undefined ? x(i) : b + k * (x(i) - b))), back);
  }

  ema(n: number, back = 0): number {
    return this.smooth(`ema${n}`, 2 / (n + 1), (i) => this.s[i]!.c, back);
  }
  rising(n: number, back = 0): boolean {
    return this.ema(n, back) > this.ema(n, back + 1);
  }
  mean(n: number, back = 0, of: (c: C) => number = (c) => c.c): number {
    if (this.s.length < n + back) return NaN;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += of(this.at(back + i));
    return sum / n;
  }
  /** A mean in which the newest of `n` closes counts `n` times and the oldest once. */
  weighted(n: number, back = 0): number {
    const a = this.series(`weighted${n}`, (i) => {
      if (i < n - 1) return NaN;
      let sum = 0;
      for (let k = 0; k < n; k++) sum += (n - k) * this.s[i - k]!.c;
      return (2 * sum) / (n * (n + 1));
    });
    return this.last(a, back);
  }
  deviation(n: number, back = 0): number {
    const m = this.mean(n, back);
    return Math.sqrt(this.mean(n, back, (c) => (c.c - m) ** 2));
  }
  high(n: number, back = 0): number {
    let x = -Infinity;
    for (let i = 0; i < n; i++) x = Math.max(x, this.s[this.s.length - 1 - back - i]?.h ?? NaN);
    return x;
  }
  low(n: number, back = 0): number {
    let x = Infinity;
    for (let i = 0; i < n; i++) x = Math.min(x, this.s[this.s.length - 1 - back - i]?.l ?? NaN);
    return x;
  }

  private range(i: number): number {
    const c = this.s[i]!;
    const p = this.s[i - 1]?.c ?? c.o;
    return Math.max(c.h, p) - Math.min(c.l, p);
  }
  atr(n = 14, back = 0): number {
    return this.smooth(`atr${n}`, 1 / n, (i) => this.range(i), back);
  }
  rsi(n: number, back = 0): number {
    const change = (i: number) => (i ? this.s[i]!.c - this.s[i - 1]!.c : 0);
    const up = this.smooth(`up${n}`, 1 / n, (i) => Math.max(change(i), 0), back);
    const down = this.smooth(`down${n}`, 1 / n, (i) => Math.max(-change(i), 0), back);
    return up + down === 0 ? 50 : (100 * up) / (up + down);
  }
  /** Strength of a movement, whichever its side, and who is ahead (positive = buyers). */
  adx(n = 14, back = 0): { adx: number; ahead: number } {
    const move = (i: number, side: 1 | -1) => {
      if (!i) return 0;
      const [up, down] = [this.s[i]!.h - this.s[i - 1]!.h, this.s[i - 1]!.l - this.s[i]!.l];
      const [mine, other] = side > 0 ? [up, down] : [down, up];
      return mine > other && mine > 0 ? mine : 0;
    };
    const plus = this.series(`plus${n}`, (i, b) => (b === undefined ? move(i, 1) : b + (move(i, 1) - b) / n));
    const minus = this.series(`minus${n}`, (i, b) => (b === undefined ? move(i, -1) : b + (move(i, -1) - b) / n));
    this.atr(n);
    const gap = (i: number) => (plus[i]! + minus[i]! === 0 ? 0 : (100 * (plus[i]! - minus[i]!)) / (plus[i]! + minus[i]!));
    const value = this.smooth(`adx${n}`, 1 / n, (i) => Math.abs(gap(i)), back);
    return { adx: value, ahead: gap(this.s.length - 1 - back) };
  }
  /** Near 100 going sideways, near 0 in a straight line. */
  choppiness(n = 14): number {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += this.range(this.s.length - 1 - i);
    return (100 * Math.log10(sum / (this.high(n) - this.low(n)))) / Math.log10(n);
  }
  stochastic(n: number, back = 0): number {
    const [h, l] = [this.high(n, back), this.low(n, back)];
    return h > l ? (100 * (this.at(back).c - l)) / (h - l) : 50;
  }
  macd(back = 0, [a, b, c]: readonly [number, number, number] = [12, 26, 9]): { line: number; signal: number } {
    this.ema(a);
    this.ema(b);
    const [fast, slow] = [this.kept.get(`ema${a}`)!, this.kept.get(`ema${b}`)!];
    return { line: this.last(fast, back) - this.last(slow, back), signal: this.smooth(`signal${a}-${b}-${c}`, 2 / (c + 1), (i) => fast[i]! - slow[i]!, back) };
  }
  /** The usual distance of today's prices from their average, by volume. */
  spread(back = 0): number {
    const now = this.at(back);
    let sum = 0;
    let vol = 0;
    for (let i = this.first; i < this.s.length - back; i++) {
      const c = this.s[i]!;
      sum += c.vol * ((c.h + c.l + c.c) / 3 - now.vwap) ** 2;
      vol += c.vol;
    }
    return vol ? Math.sqrt(sum / vol) : NaN;
  }
}

/** The same market upside down. */
export const turned = (c: C): C => ({ ...c, o: -c.o, h: -c.l, l: -c.h, c: -c.c, vwap: -c.vwap });
