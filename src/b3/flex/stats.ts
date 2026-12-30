// More ways to look at the same trades, for the charts of B3-flex: by day, by hour, by size. Pure.
import { b3Date, b3Time } from "../calendar.js";
import type { Deal } from "../fx-metrics.js";

const H = 3_600_000;
/** The hours of the session, in Brasília. */
export const HOURS = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18] as const;
/** Trades in each point of the hit rate. */
const WINDOW = 20;

export interface Sum {
  net: number;
  trades: number;
  wins: number;
}
type Ended = Deal & { result: NonNullable<Deal["result"]> };
const sumOf = (ds: Ended[]): Sum => ({ net: ds.reduce((a, d) => a + d.result.reais, 0), trades: ds.length, wins: ds.filter((d) => d.result.reais > 0).length });
const hourOf = (ts: number) => Math.floor((ts - b3Time(b3Date(ts), "00:00")) / H);
function by<K>(ds: Ended[], key: (d: Ended) => K): Map<K, Ended[]> {
  const out = new Map<K, Ended[]>();
  for (const d of ds) out.set(key(d), [...(out.get(key(d)) ?? []), d]);
  return out;
}

/** `now`: the last day of the calendar. */
export function flexStats(deals: Deal[], since: number) {
  const ended = deals.filter((d): d is Ended => d.result !== null && d.result.counts && d.result.at >= since).sort((a, b) => a.result.at - b.result.at);
  const reais = ended.map((d) => d.result.reais);
  let [balance, peak] = [0, 0];
  const falls = ended.map((d) => {
    balance += d.result.reais;
    peak = Math.max(peak, balance);
    return { at: d.result.at, balance, fall: balance - peak };
  });
  const run = (won: boolean) => reais.reduce(({ now, most }, x) => (x > 0 === won ? { now: now + 1, most: Math.max(most, now + 1) } : { now: 0, most }), { now: 0, most: 0 }).most;
  // Round steps, so that the edges can be read.
  const widest = Math.max(1, ...reais.map(Math.abs));
  const step = [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000].find((s) => widest / s <= 6) ?? 5000;
  const bins = new Map<number, number>();
  for (const x of reais) bins.set(Math.floor(x / step) * step, (bins.get(Math.floor(x / step) * step) ?? 0) + 1);
  const edges = reais.length ? [Math.min(...bins.keys()), Math.max(...bins.keys())] : null;
  return {
    days: [...by(ended, (d) => b3Date(d.result.at))].map(([date, ds]) => ({ date, ...sumOf(ds) })),
    hours: HOURS.map((hour) => ({ hour, ...sumOf(ended.filter((d) => hourOf(d.signalAt) === hour)) })),
    /** 1 is Monday. */
    weekdays: [1, 2, 3, 4, 5].map((day) => ({ day, ...sumOf(ended.filter((d) => new Date(`${b3Date(d.signalAt)}T12:00:00Z`).getUTCDay() === day)) })),
    sides: ([1, -1] as const).map((side) => ({ side, ...sumOf(ended.filter((d) => d.side === side)) })),
    /** Bees that traded, the hours each one went in. */
    heat: [...by(ended, (d) => d.bee)].map(([bee, ds]) => ({ bee, ...sumOf(ds), hours: HOURS.map((h) => sumOf(ds.filter((d) => hourOf(d.signalAt) === h))) })).sort((a, b) => b.net - a.net),
    sizes: edges ? Array.from({ length: (edges[1]! - edges[0]!) / step + 1 }, (_, i) => ({ from: edges[0]! + i * step, to: edges[0]! + (i + 1) * step, n: bins.get(edges[0]! + i * step) ?? 0 })) : [],
    falls,
    /** Share of gains in the last trades, one point for each trade. */
    hit: ended.length < WINDOW ? [] : ended.slice(WINDOW - 1).map((d, i) => ({ at: d.result.at, share: reais.slice(i, i + WINDOW).filter((x) => x > 0).length / WINDOW })),
    streaks: { wins: run(true), losses: run(false) },
  };
}
export type FlexStats = ReturnType<typeof flexStats>;
