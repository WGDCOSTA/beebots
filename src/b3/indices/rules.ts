// The rule of the American and international indices, over daily candles: with the price above its mean of 200 days, a sharp
// fall of a few days is bought, and with it below, a sharp rise is sold; out when it crosses the mean of five days. Chosen on
// 2011 to 2018, it gained in 2019-21, in 2022-24, in 2025-26 and in 2001-10, the last one never seen by the search.
// docs/B3_INDICES.md has the numbers. Pure: the same candles always give the same trades.
import { BAR_MS, sessionOf, type Bar } from "../gold/rules.js";

export type IndexRuleId = "ifr2-diario";
/** `fall`: in risks. One that 250 trades drawn from 2001 to 2026 pass once in a hundred. */
export const RULE = { id: "ifr2-diario" as IndexRuleId, name: "Volta da queda forte de poucos dias", fall: 14 };

const [LONG, SHORT, USUAL] = [200, 5, 20];
/** Below it the falls of the last two days are strong; above 100 less it, the rises. */
export const WEAK = 20;
/** Usual days from the entry to the stop. */
const STOP = 3;
/** Sessions it can last. */
const MOST = 10;

/** A closed session, named after the date on which it ends in New York. */
export interface DayBar {
  date: string;
  o: number;
  h: number;
  l: number;
  c: number;
}
export interface Signal {
  date: string;
  side: 1 | -1;
  /** From the entry to the stop, in points. */
  risk: number;
}
export interface Reading {
  date: string;
  close: number;
  /** The strength index of two days, from 0 to 100. */
  force: number;
  mean5: number;
  mean200: number;
  /** The mean range of the last twenty sessions, in points. */
  usual: number;
}
export interface Leave {
  /** The session whose close says to go: out at the next opening. */
  date: string;
  why: "média" | "prazo";
}
export interface IndexExit {
  at: number;
  price: number;
  /** In points, before costs. */
  gross: number;
  why: "stop" | Leave["why"];
  /** The session it ended in. */
  date: string;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

function readings(days: readonly DayBar[]): Array<Reading | null> {
  let [up, down] = [0, 0];
  return days.map((d, i) => {
    const move = i ? d.c - days[i - 1]!.c : 0;
    [up, down] = [(up + Math.max(0, move)) / 2, (down + Math.max(0, -move)) / 2];
    if (i < LONG - 1) return null;
    const closes = days.slice(i - LONG + 1, i + 1).map((x) => x.c);
    return { date: d.date, close: d.c, force: up + down > 0 ? (100 * up) / (up + down) : 50, mean5: mean(closes.slice(-SHORT)), mean200: mean(closes), usual: mean(days.slice(i - USUAL + 1, i + 1).map((x) => x.h - x.l)) };
  });
}
export const readingOf = (days: readonly DayBar[]): Reading | null => readings(days.slice(-LONG - 60)).at(-1) ?? null;

export function signalOf(r: Reading): Signal | null {
  const side = r.force < WEAK && r.close > r.mean200 ? 1 : r.force > 100 - WEAK && r.close < r.mean200 ? -1 : 0;
  return side === 0 ? null : { date: r.date, side, risk: STOP * r.usual };
}
/** Every session that gives one, whether or not a trade is open. */
export const signals = (days: readonly DayBar[]): Signal[] => readings(days).flatMap((r) => (r && signalOf(r)) || []);

/** When a trade of the signal of `date` has to go, or null while it has not. */
export function leaveOf(date: string, side: 1 | -1, days: readonly DayBar[]): Leave | null {
  let held = 0;
  for (const [i, d] of days.entries()) {
    if (d.date <= date) continue;
    held++;
    if ((d.c - mean(days.slice(Math.max(0, i - SHORT + 1), i + 1).map((x) => x.c))) * side > 0) return { date: d.date, why: "média" };
    if (held >= MOST) return { date: d.date, why: "prazo" };
  }
  return null;
}

/** Where a trade ended over five-minute candles, or null while it is open. */
export function exitOf(t: { side: 1 | -1; entry: number; risk: number; enteredAt: number }, bars: readonly Bar[], leave: Leave | null): IndexExit | null {
  const stop = t.entry - t.side * t.risk;
  for (const bar of bars) {
    const s = sessionOf(bar.ts);
    // Of the candle it went in at, nobody knows which part came after.
    if (!s || bar.ts < t.enteredAt) continue;
    const end = (at: number, price: number, why: IndexExit["why"]): IndexExit => ({ at, price, gross: t.side * (price - t.entry), why, date: s.date });
    if (leave && s.date > leave.date) return end(bar.ts, bar.o, leave.why);
    if (t.side > 0 ? bar.l <= stop : bar.h >= stop) return end(bar.ts + BAR_MS, t.side > 0 ? Math.min(bar.o, stop) : Math.max(bar.o, stop), "stop");
  }
  return null;
}

export const nightsBetween = (from: string, to: string): number => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000));
