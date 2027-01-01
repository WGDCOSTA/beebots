// How often each reaction to the aggressors went the way of its bet. From the owner's own diary once it holds as many
// sessions as were counted for him in December 2026.
import type { DiaryDay } from "../scalp/diary-store.js";
import { KIND } from "../scalp/diary.js";
import type { Asset } from "../scalp/download.js";
import { AFTER, KINDS, type Kind } from "../scalp/reactions.js";
import { roundTrip } from "../scalp/sim.js";
import { DECEMBER, type Followed } from "./tables.js";

export type After = (typeof AFTER)[number];
export interface Odd {
  /** Cases in which the price moved. */
  n: number;
  /** Of those, how many went the way of the bet. */
  share: number;
  /** The mean of all cases, before costs. */
  points: number;
  /** How far from half luck alone may go. */
  luck: number;
  beyondLuck: boolean;
}
export interface Odds {
  asset: Asset;
  source: "diario" | "dezembro";
  sessions: number;
  /** What it costs to go in and out, in points. */
  cost: number;
  rows: Array<{ kind: Kind; name: string; bet: "a favor" | "contra"; n: number; after: Record<After, Odd | null> }>;
}

/** Thirty-two shares are looked at together: at 3 deviations, luck alone puts one of them beyond in 1 table of 12. */
export const LUCK = 3;

const odd = ([cases, n, k, points]: Followed): Odd | null =>
  n ? { n, share: k / n, points: points / cases, luck: LUCK / 2 / Math.sqrt(n), beyondLuck: Math.abs(2 * k - n) / Math.sqrt(n) >= LUCK } : null;

function count(days: DiaryDay[], kind: Kind, minutes: After): Followed {
  const after = days.flatMap((d) => d.reactions!.filter((r) => r.kind === kind).flatMap((r) => r.after[minutes] ?? []));
  return [after.length, after.filter((x) => x !== 0).length, after.filter((x) => x > 0).length, after.reduce((a, x) => a + x, 0)];
}

export function oddsOf(days: DiaryDay[], asset: Asset): Odds {
  const mine = days.filter((d) => d.asset === asset && d.reactions);
  const own = mine.length >= DECEMBER[asset].sessions;
  return {
    asset,
    source: own ? "diario" : "dezembro",
    sessions: own ? mine.length : DECEMBER[asset].sessions,
    cost: roundTrip(asset),
    rows: KINDS.map((kind) => {
      const counts = Object.fromEntries(AFTER.map((m) => [m, own ? count(mine, kind, m) : DECEMBER[asset].kinds[kind][m]])) as Record<After, Followed>;
      const after = Object.fromEntries(AFTER.map((m) => [m, odd(counts[m])])) as Record<After, Odd | null>;
      return { kind, name: KIND[kind][0], bet: KIND[kind][1], n: Math.max(...AFTER.map((m) => counts[m][0])), after };
    }),
  };
}
