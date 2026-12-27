// Made-up sessions, the same in every run, for the diary and for the live signals.
import { b3Time } from "../src/b3/calendar.js";
import { contractOn, nextSession, type Asset } from "../src/b3/scalp/download.js";
import { COST } from "../src/b3/scalp/sim.js";
import type { Ticks } from "../src/b3/scalp/trades.js";
import type { Bar } from "../src/b3/types.js";

/** A long random walk, one price every ten seconds, the same in every run. `level` moves it to another contract's prices. */
const cache = new Map<string, number[]>();
export function walk(asset: Asset, date: string): number[] {
  const key = `${asset} ${date}`;
  let out = cache.get(key);
  if (!out) {
    // Each day starts where the last one ended, moved by its opening gap.
    let x = (Date.parse(date) / 86_400_000) * (asset === "WIN" ? 7919 : 104729) % 2147483647;
    const random = () => (x = (x * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 5; i++) random();
    let p = (asset === "WIN" ? 34000 : 11200) + Math.round((random() - 0.5) * 150);
    const lean = (random() - 0.5) * 0.12;
    cache.set(key, (out = Array.from({ length: 3240 }, () => (p += Math.round((random() - 0.5) * 6 + lean)))));
  }
  return out;
}
export const ticks = (asset: Asset, date: string, symbol = contractOn(asset, date), level = 0): Ticks => ({
  symbol, date, ts: Float64Array.from({ length: 3240 }, (_, i) => b3Time(date, "09:00") + i * 10_000 + 1), price: Float64Array.from(walk(asset, date), (p) => (p + level) * COST[asset].tick), vol: new Float64Array(3240).fill(3),
});
export const sessions = (from: string, n: number): string[] => { const out = [from]; while (out.length < n) out.push(nextSession(out.at(-1)!)); return out; };
/** Ends before 16/12, when WIN changes contract. */
export const BEFORE = sessions("2026-12-01", 11);
export const AROUND = sessions("2026-12-07", 13); // until 23/12
/** The same prices in minutes. */
export function minutes(t: Ticks): Bar[] {
  const out: Bar[] = [];
  for (let i = 0; i < t.ts.length; i++) {
    const [ts, p] = [Math.floor(t.ts[i]! / 60_000) * 60_000, t.price[i]!];
    const b = out.at(-1);
    if (b?.ts !== ts) out.push({ ts, o: p, h: p, l: p, c: p, vol: t.vol[i]!, trades: 1 });
    else Object.assign(b, { h: Math.max(b.h, p), l: Math.min(b.l, p), c: p, vol: b.vol + t.vol[i]!, trades: b.trades + 1 });
  }
  return out;
}
