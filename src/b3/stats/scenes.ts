// How each pattern of the aggressors ended in earlier sessions: how often it was complete after its first sign, and what
// its made-up trade gave. From the owner's own data once it holds as many sessions as were counted in December 2026.
import { b3Date, sessionOn } from "../calendar.js";
import { KIND } from "../scalp/diary.js";
import type { Asset } from "../scalp/download.js";
import { LIVE, type Episode, type LiveKind } from "../scalp/reactions.js";
import { roundTrip } from "../scalp/sim.js";
import type { B3Store } from "../store.js";
import { LUCK } from "./odds.js";
import { notTold, scenesOf } from "./pressure.js";

/** `signs`: those seen before they were complete. `lead`: seconds until then, the middle one. */
export type Counted = readonly [signs: number, completed: number, lead: number, trades: number, won: number, points: number];
/** Sessions of 27 November to 23 December 2026, with the trades as B3 published them. */
export const DECEMBER_SCENES: Record<Asset, { sessions: number; kinds: Record<LiveKind, Counted> }> = {
  WIN: {
    sessions: 19,
    kinds: { impulso: [410, 139, 30, 213, 108, 290], absorcao: [355, 23, 50, 31, 19, 4405], "absorcao-extremo": [211, 38, 40, 82, 43, 455], exaustao: [404, 133, 30, 203, 106, 1035], divergencia: [157, 25, 40, 34, 12, -2210] },
  },
  WDO: {
    sessions: 16,
    kinds: { impulso: [210, 91, 40, 125, 62, 36], absorcao: [296, 58, 50, 104, 49, -9], "absorcao-extremo": [133, 32, 80, 97, 50, 11.5], exaustao: [203, 79, 50, 115, 59, 27.5], divergencia: [168, 66, 80, 109, 52, -7.5] },
  },
};

export interface SceneOdds {
  source: "seus" | "dezembro";
  sessions: number;
  /** Of the owner's own, so far. */
  own: number;
  need: number;
  cost: number;
  rows: Array<{
    kind: LiveKind;
    name: string;
    bet: "a favor" | "contra";
    signs: number;
    completed: number;
    lead: number;
    trades: number;
    won: number;
    /** The mean of all trades, less the cost. */
    net: number;
    beyondLuck: boolean;
  }>;
}

export function countScenes(episodes: Episode[]): Record<LiveKind, Counted> {
  return Object.fromEntries(
    LIVE.map((kind) => {
      const mine = episodes.filter((e) => e.kind === kind);
      const signs = mine.filter((e) => e.doneAt !== e.at);
      const leads = signs.flatMap((e) => (e.doneAt ? [(e.doneAt - e.at) / 1000] : [])).sort((a, b) => a - b);
      const points = mine.flatMap((e) => e.trade?.points ?? []);
      return [kind, [signs.length, leads.length, leads[leads.length >> 1] ?? 0, points.length, points.filter((x) => x > 0).length, points.reduce((a, x) => a + x, 0)]];
    }),
  ) as unknown as Record<LiveKind, Counted>;
}

export function sceneOdds(asset: Asset, own: Episode[][]): SceneOdds {
  const old = DECEMBER_SCENES[asset];
  const mine = own.length >= old.sessions;
  const counted = mine ? countScenes(own.flat()) : old.kinds;
  const cost = roundTrip(asset);
  return {
    source: mine ? "seus" : "dezembro",
    sessions: mine ? own.length : old.sessions,
    own: own.length,
    need: old.sessions,
    cost,
    rows: LIVE.map((kind) => {
      const [signs, completed, lead, trades, won, points] = counted[kind];
      return { kind, name: KIND[kind][0], bet: KIND[kind][1], signs, completed, lead, trades, won, net: trades ? points / trades - cost : 0, beyondLuck: trades > 0 && Math.abs(2 * won - trades) / Math.sqrt(trades) >= LUCK };
    }),
  };
}

const LATE = 30 * 60_000;

/** The sessions of the reader that are over. One that it missed the start or the end of does not count. */
export class SceneBook {
  private read = new Map<string, Episode[] | null>();

  constructor(
    private store: B3Store,
    private now: () => number = Date.now,
  ) {}

  async odds(asset: Asset): Promise<SceneOdds> {
    const days: Episode[][] = [];
    for (const { symbol, first, last } of this.store.hitDays(asset)) {
      const date = b3Date(first);
      if (date === b3Date(this.now())) continue;
      const key = `${symbol} ${date}`;
      if (!this.read.has(key)) {
        this.read.set(key, this.day(asset, symbol, date, first, last));
        // One day at a time, so that the live data is not kept waiting.
        await new Promise((done) => setImmediate(done));
      }
      const got = this.read.get(key);
      if (got) days.push(got);
    }
    return sceneOdds(asset, days);
  }

  private day(asset: Asset, symbol: string, date: string, first: number, last: number): Episode[] | null {
    const s = sessionOn(asset === "WIN" ? "win" : "wdo", date);
    if (s.status !== "open" || first > s.openMs + LATE || last < s.closeMs - 2 * LATE) return null;
    const hits = this.store.hits(symbol, s.openMs, s.closeMs);
    const all = hits.reduce((a, h) => ({ buy: a.buy + h.buy, sell: a.sell + h.sell }), { buy: 0, sell: 0 });
    return notTold(all) ? null : scenesOf(asset, symbol, hits).episodes;
  }
}
