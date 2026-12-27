// A session as the simulator needs it: candles to decide on, and the prices inside them to trade on.
import { b3Time, sessionOn } from "../calendar.js";
import type { Bar } from "../types.js";
import type { Asset } from "./download.js";
import type { Ticks } from "./trades.js";

export type Minutes = 1 | 2 | 5;
const MINUTE = 60_000;

export interface C {
  ts: number;
  /** When it closes: only from here on may anything use it. */
  end: number;
  o: number;
  h: number;
  l: number;
  c: number;
  vol: number;
  /** The day's average price by volume, up to this close. */
  vwap: number;
}

export interface Day {
  date: string;
  symbol: string;
  asset: Asset;
  closeMs: number;
  candles: C[];
  /** Every price, when it is known... */
  ts: Float64Array;
  price: Float64Array;
  /** ...or bars, of one minute except in the old years, which hide the order of the prices inside them. */
  bars: Bar[] | null;
  /** The contract changed: how much higher this one was than the last. Without it, the past is forgotten. */
  gap?: number | undefined;
}

/** Without a rule in the calendar (years past), the close is the end of the last minute traded. The opening is 9:00: B3's
 * files also hold a few trades of the small hours, which are not the start of the session. */
function hours(asset: Asset, date: string, last: number): { open: number; close: number } {
  const s = sessionOn(asset === "WIN" ? "win" : "wdo", date);
  return s.status === "open" ? { open: s.openMs, close: s.closeMs } : { open: b3Time(date, "09:00"), close: (Math.floor(last / MINUTE) + 1) * MINUTE };
}

class Builder {
  candles: C[] = [];
  private money = 0;
  private vol = 0;
  constructor(private ms: number, private closeMs: number) {}

  add(ts: number, o: number, h: number, l: number, c: number, vol: number, typical: number): void {
    const start = Math.floor(ts / this.ms) * this.ms;
    this.money += typical * vol;
    this.vol += vol;
    const vwap = this.vol ? this.money / this.vol : c;
    const last = this.candles[this.candles.length - 1];
    if (last?.ts !== start) {
      this.candles.push({ ts: start, end: Math.min(start + this.ms, this.closeMs), o, h, l, c, vol, vwap });
      return;
    }
    if (h > last.h) last.h = h;
    if (l < last.l) last.l = l;
    last.c = c;
    last.vol += vol;
    last.vwap = vwap;
  }
}

export function fromTicks(t: Ticks, asset: Asset, minutes: Minutes): Day {
  const { open, close } = hours(asset, t.date, t.ts[t.ts.length - 1] ?? 0);
  let from = 0;
  while (from < t.ts.length && t.ts[from]! < open) from++;
  let to = t.ts.length;
  while (to > from && t.ts[to - 1]! >= close) to--;
  const b = new Builder(minutes * MINUTE, close);
  for (let i = from; i < to; i++) {
    const p = t.price[i]!;
    b.add(t.ts[i]!, p, p, p, p, t.vol[i]!, p);
  }
  return { date: t.date, symbol: t.symbol, asset, closeMs: close, candles: b.candles, ts: t.ts.subarray(from, to), price: t.price.subarray(from, to), bars: null };
}

/** `length`: minutes in each bar. */
export function fromBars(symbol: string, date: string, bars: Bar[], asset: Asset, minutes: Minutes, length: Minutes = 1): Day {
  const { open, close } = hours(asset, date, (bars[bars.length - 1]?.ts ?? 0) + (length - 1) * MINUTE);
  const kept = bars.filter((x) => x.ts >= open && x.ts < close);
  const b = new Builder(minutes * MINUTE, close);
  for (const x of kept) b.add(x.ts, x.o, x.h, x.l, x.c, x.vol, (x.h + x.l + x.c) / 3);
  return { date, symbol, asset, closeMs: close, candles: b.candles, ts: new Float64Array(), price: new Float64Array(), bars: kept };
}
