// Where the day may close, from what the old years did when they were as far from the eve at the same time. It describes
// the day: from there to the close, the side was close to a coin toss, and the page says so beside it.
import { b3Date, b3Time } from "../calendar.js";
import type { Asset } from "../scalp/download.js";
import { ABROAD, DAY, SIZES, TIMES, type Abroad, type Time, type Went } from "./tables.js";

export interface Share {
  /** Days counted. */
  n: number;
  share: number;
  /** In the worse and in the better of the two periods. */
  low: number;
  high: number;
}
export interface Outlook {
  asset: Asset;
  /** Since the eve's close. */
  move: number;
  /** 0: too little to speak of a direction. */
  side: 1 | -1 | 0;
  /** The time of the table that was read: the last one gone by. */
  from: Time;
  /** Null without a price of the S&P 500. */
  abroad: Abroad | null;
  /** The day closes on this side of the eve. */
  day: Share | null;
  /** The market goes on this way from now to the close. */
  rest: Share | null;
}

export const share = (pair: ReadonlyArray<readonly [number, number]>): Share => {
  const each = pair.map(([n, k]) => k / n);
  const n = pair.reduce((a, [x]) => a + x, 0);
  return { n, share: pair.reduce((a, [, k]) => a + k, 0) / n, low: Math.min(...each), high: Math.max(...each) };
};
export const sharesOf = (pair: readonly [Went, Went]): { day: Share; rest: Share } => ({
  day: share(pair.map(([n, k]) => [n, k] as const)),
  rest: share(pair.map(([, , n, k]) => [n, k] as const)),
});
export const abroadShares = (asset: Asset) => (Object.keys(ABROAD[asset]) as Abroad[]).map((id) => ({ id, ...sharesOf(ABROAD[asset][id]) }));

/** Null without a price, or before the first time that was counted. */
export function outlook(asset: Asset, now: number, move: number | null, sp500: number | null): Outlook | null {
  const from = TIMES.findLast((t) => now >= b3Time(b3Date(now), t));
  if (move === null || !from) return null;
  const far = Math.abs(move);
  const side = far < SIZES.p ? 0 : move > 0 ? 1 : -1;
  // The dollar rises when the S&P falls.
  const push = sp500 === null ? null : Math.abs(sp500) < SIZES.p ? 0 : Math.sign(sp500) * (asset === "WIN" ? 1 : -1);
  const base = { asset, move, side, from, abroad: push === null || !side ? null : push === 0 ? "calmo" : push === side ? "igual" : "contra" } as const;
  if (!side) return { ...base, day: null, rest: null };
  return { ...base, ...sharesOf(DAY[asset][from][far < SIZES.m ? "p" : far < SIZES.g ? "m" : "g"]) };
}
