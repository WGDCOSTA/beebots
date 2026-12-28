// The page of indicators: where each one is now, since when, and how often that reading came true in the old years. It
// describes and never says to buy or to sell; no agent reads it.
import { b3Date } from "../calendar.js";
import { COST as GOLD_COST } from "../gold/rules.js";
import { fromBars, type C } from "../scalp/candles.js";
import { contractOn, type Asset } from "../scalp/download.js";
import { roundTrip } from "../scalp/sim.js";
import type { B3Store } from "../store.js";
import type { Bar } from "../types.js";
import { group, IDS, read, type Candle, type Id } from "./calc.js";
import { AFTER, PAST, periodsOf, type Frame, type Market, type Row } from "./past.js";

export interface Past {
  /** Times that the price moved. */
  n: number;
  /** Of those, how many went the way that the books say. */
  share: number;
  /** The same share for any candle at all, and how far from it luck alone may go. */
  chance: number;
  luck: number;
  /** In each period: the share, and the mean of all cases in points of today's price, before costs. */
  shares: [number, number];
  points: [number, number];
  /** "paga" only when both periods were past the cost of going in and out. */
  verdict: "acaso" | "contra" | "nao-paga" | "paga";
}
type After = [Past | null, Past | null, Past | null];
export interface Item {
  id: Id;
  value: number | null;
  /** For the chart, one value for each candle shown. */
  lines: Array<Array<number | null>>;
  /** What the books expect of the price: up 1, down -1, nothing 0. */
  side: -1 | 0 | 1;
  /** Candles since the reading began, that one included. */
  age: number;
  past: { rise: After; fall: After };
}
/** `at`: when it closes. */
interface Shown extends Omit<Candle, "ts"> {
  at: number;
}
export interface BoardView {
  market: Market;
  minutes: Frame;
  /** When the last candle closed. */
  at: number | null;
  price: number | null;
  /** The market is closed, or the prices stopped coming. */
  stale: boolean;
  /** Closed candles at hand, and how many the slowest indicator needs. */
  have: number;
  need: number;
  candles: Shown[];
  /** Not closed yet, or its last minute did not come: for the chart, and for nothing else. */
  open: Shown[];
  items: Item[];
  /** To go in and out, in points. */
  cost: number;
  periods: readonly [string, string];
}

const MINUTE = 60_000;
const DAY = 86_400_000;
const SHOWN = 300;
const NEED = 34;
/** What the reader has not sent by then never traded. */
const LATE_MS = 10_000;
/** Of the contract's own minutes: enough for the slowest indicator at one minute, and at one hour. */
const DAYS = { fast: 5, slow: 40 };
const NOTHING: After = [null, null, null];

const number = (x: number | undefined): number | null => (x === undefined || Number.isNaN(x) ? null : x);

function pastOf([n1, k1, m1, n2, k2, m2, luck]: Row, chance: number, price: number, cost: number): Past | null {
  if (!n1 || !n2) return null;
  const n = n1 + n2;
  const share = (k1 + k2) / n;
  const shares: [number, number] = [k1 / n1, k2 / n2];
  const points: [number, number] = [(m1 * price) / 1e6, (m2 * price) / 1e6];
  const far = share - chance;
  const beyond = Math.abs(far) > luck / 1000 && shares.every((x) => (x - chance) * far > 0);
  return { n, share, chance, luck: luck / 1000, shares, points, verdict: !beyond ? "acaso" : far < 0 ? "contra" : points.every((x) => x > cost) ? "paga" : "nao-paga" };
}

export class Board {
  constructor(
    private d: {
      store: Pick<B3Store, "bars">;
      /** The candles of five minutes before today, at the prices of today's contract. */
      before: (asset: Asset) => C[];
      gold: (minutes: 1 | 5) => Promise<Candle[]>;
      now?: () => number;
    },
  ) {}

  async view(market: Market, minutes: Frame): Promise<BoardView> {
    const now = (this.d.now ?? Date.now)();
    const size = minutes === 1 ? 1 : 5;
    const { base, until } = market === "XAU" ? this.metal(await this.d.gold(size), size) : this.contract(market, size, now);
    const s = group(base, minutes, Math.max(until, now - LATE_MS));
    const from = Math.max(0, s.length - SHOWN);
    const shown = ({ ts, o, h, l, c, vol }: Candle): Shown => ({ at: ts + minutes * MINUTE, o, h, l, c, vol });
    const price = s.at(-1)?.c ?? null;
    const at = s.length ? s.at(-1)!.ts + minutes * MINUTE : null;
    const cost = market === "XAU" ? GOLD_COST : roundTrip(market);
    const table = PAST[market][minutes];
    const readings = read(s);
    const items = IDS.flatMap((id): Item[] => {
      const rows = table[id];
      if (!rows) return [];
      const { lines, side } = readings[id];
      const now = (side.at(-1) ?? 0) as Item["side"];
      let age = 0;
      while (age < side.length && side[side.length - 1 - age] === now && !Number.isNaN(lines[0]![side.length - 1 - age]!)) age++;
      const after = (which: 0 | 1): After =>
        price === null ? NOTHING : (AFTER.map((_, i) => pastOf(rows[which][i]!, which ? 1 - table.up[i]! / 1000 : table.up[i]! / 1000, price, cost)) as After);
      return [{ id, value: number(lines[0]!.at(-1)), lines: lines.map((x) => Array.from(x.subarray(from), number)), side: now, age, past: { rise: after(0), fall: after(1) } }];
    });
    return {
      market,
      minutes,
      at,
      price,
      stale: at === null || now > at + (minutes + 2) * MINUTE,
      have: s.length,
      need: NEED,
      candles: s.slice(from).map(shown),
      open: group(base, minutes, Infinity).slice(s.length).map(shown),
      items,
      cost,
      periods: periodsOf(market, minutes),
    };
  }

  private metal(base: Candle[], size: 1 | 5): { base: Candle[]; until: number } {
    return { base, until: (base.at(-1)?.ts ?? 0) + size * MINUTE };
  }

  /** The earlier sessions and today's; without the earlier ones joined by the signals, the contract's own minutes. */
  private contract(asset: Asset, size: 1 | 5, now: number): { base: Candle[]; until: number } {
    const today = b3Date(now);
    const symbol = contractOn(asset, today);
    const before = size === 5 ? this.d.before(asset) : [];
    const from = before.length ? before.at(-1)!.end : now - (size === 1 ? DAYS.fast : DAYS.slow) * DAY;
    const days = new Map<string, Bar[]>();
    const bars = this.d.store.bars(symbol, from, now);
    for (const b of bars) {
      const date = b3Date(b.ts);
      const day = days.get(date);
      if (day) day.push(b);
      else days.set(date, [b]);
    }
    const own = [...days].flatMap(([date, day]) => fromBars(symbol, date, day, asset, size).candles);
    return { base: [...before, ...own], until: (bars.at(-1)?.ts ?? 0) + MINUTE };
  }
}
