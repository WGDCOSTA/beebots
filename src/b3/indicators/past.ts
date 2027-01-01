// How often each reading came true, counted once over the old years and kept in `counts.ts` (docs/B3_SCALPER.md, "A página de
// indicadores"). A case is a candle that enters a reading; the price is followed from the open of the next candle, the first
// price that can be had, to the close of so many candles later, within the same day.
import type { Asset } from "../scalp/download.js";
import { specOf, type Id } from "./calc.js";

export type Market = Asset | "XAU";
export const MINUTES = [1, 5, 15, 30, 60] as const;
export type Frame = (typeof MINUTES)[number];
/** Candles after the reading began. */
export const AFTER = [1, 3, 6] as const;
/** What each market takes for a round number. */
export const ROUND: Record<Market, number> = { WIN: 1000, WDO: 50, XAU: 10 };

/** In each of two periods: times that the price moved, times that it went the way expected, and the mean of all cases in
 * millionths of the price. Last, how far luck alone may go, in thousandths: three deviations, with the days as the units. */
export type Row = readonly [n: number, right: number, mean: number, n: number, right: number, mean: number, luck: number];
/** Of the readings of size: cases, and how much the price moved, either way, for each 1,000 that is usual at that time of
 * the day. */
export type SizeRow = readonly [n: number, moved: number, n: number, moved: number, luck: number];
type Three<R> = readonly [R, R, R];
/** `up`: thousandths of all candles after which the price was higher. `late`: the same in the later years alone. */
export type Table = { up: Three<number>; late?: Three<number> } & Partial<Record<Id | "placar", readonly [rise: Three<Row | SizeRow>, fall: Three<Row | SizeRow>]>>;

/** The old candles of the mini index, up to 2014, hold no volume: what needs it was only counted from 2021 on. */
const later = (market: Market, minutes: Frame, id: Id | "placar") => market === "WIN" && minutes > 1 && (id === "placar" || !!specOf(id).volume);
/** The share of rises that luck gives, in the years where this one was counted. */
export const upOf = (t: Table, market: Market, minutes: Frame, id: Id | "placar"): Three<number> => (later(market, minutes, id) ? t.late! : t.up);

export function periodsOf(market: Market, minutes: Frame, id: Id | "placar"): readonly [string, string] {
  if (market === "XAU") return minutes === 1 ? ["2018 e 2019", "jan/2025 a mai/2026"] : ["2006 a 2019", "2020 a abr/2026"];
  if (minutes === 1) return ["27/11 a 10/12/2026", "11 a 23/12/2026"];
  if (market === "WDO") return ["mai/2017 a 2018", "2019 a jan/2021"];
  return later(market, minutes, id) ? ["jun/2021 a ago/2022", "ago/2022 a out/2023"] : ["dez/2010 a jun/2014", "jun/2021 a out/2023"];
}
