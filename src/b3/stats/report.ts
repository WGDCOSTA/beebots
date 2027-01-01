// All that the page of statistics asks for at once: the old years, the reactions and the brokers of one asset.
import type { DiaryDay } from "../scalp/diary-store.js";
import type { Asset } from "../scalp/download.js";
import type { BrokersView } from "./brokers.js";
import { oddsOf, type Odds } from "./odds.js";
import type { SceneOdds } from "./scenes.js";
import type { ReadingOdds } from "./readings.js";
import { abroadShares, share, sharesOf, type Share } from "./outlook.js";
import { DAY, GAPS, HOURS, PERIODS, SIZES, TIMES, type Abroad, type Size, type Time } from "./tables.js";

type Both = { day: Share; rest: Share };
export interface StatsReport {
  asset: Asset;
  periods: readonly [string, string];
  sizes: Array<{ id: Size; from: number; to: number | null }>;
  times: Array<{ time: Time } & Record<Size, Both>>;
  abroad: Array<{ id: Abroad } & Both>;
  /** Of the newer period: half of the days had less than `middle`, and 1 in 4 less than `low` or more than `high`. 0 is the session. */
  hours: Array<{ hour: number; low: number; middle: number; high: number }>;
  /** Openings away from the eve's close, and how many went back to it that day. */
  gaps: Array<{ upTo: number | null; share: Share }>;
  odds: Odds;
  readings: ReadingOdds;
  scenes: SceneOdds;
  brokers: BrokersView | null;
}

export function statsReport(asset: Asset, days: DiaryDay[], brokers: BrokersView | null, readings: ReadingOdds, scenes: SceneOdds): StatsReport {
  const of = (time: Time, size: Size) => sharesOf(DAY[asset][time][size]);
  return {
    asset,
    periods: PERIODS[asset],
    sizes: [{ id: "p", from: SIZES.p, to: SIZES.m }, { id: "m", from: SIZES.m, to: SIZES.g }, { id: "g", from: SIZES.g, to: null }],
    times: TIMES.map((time) => ({ time, p: of(time, "p"), m: of(time, "m"), g: of(time, "g") })),
    abroad: abroadShares(asset),
    hours: Object.entries(HOURS[asset]).map(([hour, [, [low, middle, high]]]) => ({ hour: Number(hour), low, middle, high })),
    gaps: GAPS[asset].map(({ upTo, days: pair }) => ({ upTo, share: share(pair) })),
    odds: oddsOf(days, asset),
    readings,
    scenes,
    brokers,
  };
}
