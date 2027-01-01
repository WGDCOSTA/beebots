// The page of indicators: where each one is now, since when, and how often that reading came true in the old years. It
// describes and never says to buy or to sell.
import { b3Date } from "../calendar.js";
import { COST as GOLD_COST, sessionOf } from "../gold/rules.js";
import { fromBars, type C } from "../scalp/candles.js";
import { contractOn, type Asset } from "../scalp/download.js";
import { roundTrip } from "../scalp/sim.js";
import type { B3Store } from "../store.js";
import type { Bar } from "../types.js";
import { defaults, group, IDS, majority, read, scoreOf, Series, specOf, votesOf, type Candle, type Id } from "./calc.js";
import { PAST } from "./counts.js";
import { AFTER, periodsOf, ROUND, upOf, type Frame, type Market, type Row, type SizeRow } from "./past.js";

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
/** Of a reading that tells how much the price moves, and not the way. */
export interface Stir {
  n: number;
  /** Times the usual move at that time of the day, in all, in each period, and how far from 1 luck alone may go. */
  times: number;
  each: [number, number];
  luck: number;
  verdict: "acaso" | "mais" | "menos";
}
type Three<T> = [T | null, T | null, T | null];
export interface Sides<T> {
  rise: Three<T>;
  fall: Three<T>;
}
export interface Item {
  id: Id;
  value: number | null;
  /** For the chart, one value for each candle shown; empty when nobody asked for them. */
  lines: Array<Array<number | null>>;
  /** The last value of each line. */
  last: Array<number | null>;
  /** What the books expect of the price: up 1, down -1, nothing 0. */
  side: -1 | 0 | 1;
  /** Candles since the reading began, that one included. */
  age: number;
  /** The latest times that it entered a reading, the newest first. */
  turns: Array<[at: number, side: 1 | -1]>;
  /** With the candle still being made: it may change until it closes. */
  soon: { value: number | null; side: -1 | 0 | 1 } | null;
  params: number[];
  /** Settings other than the factory's were never counted: no past. */
  own: boolean;
  past: Sides<Past> | null;
  size: Sides<Stir> | null;
  periods: readonly [string, string];
}
/** `at`: when it closes. */
export interface Shown extends Omit<Candle, "ts"> {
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
  /** Closed candles at hand. */
  have: number;
  candles: Shown[];
  /** Not closed yet, or its last minute did not come: for the chart, and for nothing else. */
  open: Shown[];
  items: Item[];
  /** To go in and out, in points. */
  cost: number;
  /** How often the majority of the families was right, with all the indicators as they come from the factory. */
  score: { side: -1 | 0 | 1; past: Sides<Past>; periods: readonly [string, string] };
}
export interface Asked {
  settings?: Partial<Record<Id, number[]>>;
  /** Whose lines to send. All of them unless told. */
  lines?: readonly Id[];
}

const MINUTE = 60_000;
const DAY = 86_400_000;
const SHOWN = 300;
/** More than enough for the slowest one to forget where it began. */
const READ = 1500;
const TURNS = 8;
/** What the reader has not sent by then never traded. */
const LATE_MS = 10_000;
/** Of the contract's own minutes: enough for the slowest indicator at one minute, and at one hour. */
const DAYS = { fast: 5, slow: 40 };

/** The gold's day begins the evening before; between two of them there is nothing. */
const goldDay = (ts: number) => Date.parse(sessionOf(ts)?.date ?? "1970-01-01");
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

function stirOf([n1, a, n2, b, luck]: SizeRow): Stir | null {
  if (!n1 || !n2) return null;
  const times = (n1 * a + n2 * b) / (n1 + n2);
  const beyond = Math.abs(times - 1000) > luck && (a - 1000) * (b - 1000) > 0;
  return { n: n1 + n2, times: times / 1000, each: [a / 1000, b / 1000], luck: luck / 1000, verdict: !beyond ? "acaso" : times > 1000 ? "mais" : "menos" };
}

/** Settings as they come in an address: "ifr.9,medias.9.34". Anything odd is left out. */
export function settingsIn(text: string): Partial<Record<Id, number[]>> {
  const out: Partial<Record<Id, number[]>> = {};
  for (const part of text.split(",")) {
    const [name, ...values] = part.split(".");
    const id = IDS.find((x) => x === name);
    if (!id) continue;
    const { params } = specOf(id);
    const got = values.map(Number);
    if (got.length === params.length && params.length && got.every((v, i) => Number.isInteger(v) && v >= params[i]!.min && v <= params[i]!.max)) out[id] = got;
  }
  return out;
}
export const idsIn = (text: string): Id[] => IDS.filter((id) => text.split(",").includes(id));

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

  async view(market: Market, minutes: Frame, { settings = {}, lines: wanted = IDS }: Asked = {}): Promise<BoardView> {
    const now = (this.d.now ?? Date.now)();
    const size = minutes === 1 ? 1 : 5;
    const { base, until } = market === "XAU" ? this.metal(await this.d.gold(size), size) : this.contract(market, size, now);
    const s = group(base, minutes, Math.max(until, now - LATE_MS));
    const from = Math.max(0, s.length - SHOWN);
    const shown = ({ ts, o, h, l, c, vol }: Candle): Shown => ({ at: ts + minutes * MINUTE, o, h, l, c, vol });
    const price = s.at(-1)?.c ?? null;
    const at = s.length ? s.at(-1)!.ts + minutes * MINUTE : null;
    const cost = market === "XAU" ? GOLD_COST : roundTrip(market);
    const open = group(base, minutes, Infinity).slice(s.length);
    const table = PAST[market][minutes];
    const where = { round: ROUND[market], ...(market === "XAU" && { day: goldDay }) };
    const recent = s.slice(-READ);
    const skipped = s.length - recent.length;
    const [series, next] = [new Series(recent, where), open.length ? new Series([...recent.slice(1), ...open], where) : null];
    /** Both sides of a row of counts, told in the prices of today. */
    const told = <R, T>(id: Id | "placar", f: (row: R, chance: number) => T | null): Sides<T> => {
      const up = upOf(table, market, minutes, id);
      const [rise, fall] = ([0, 1] as const).map((which) => AFTER.map((_, i) => (price === null ? null : f(table[id]![which][i] as R, which ? 1 - up[i]! / 1000 : up[i]! / 1000))) as Three<T>);
      return { rise: rise!, fall: fall! };
    };
    const ways = (id: Id | "placar") => told<Row, Past>(id, (row, chance) => pastOf(row, chance, price!, cost));
    const factory: Array<{ id: Id; side: number }> = [];
    const items = IDS.flatMap((id): Item[] => {
      if (!table[id]) return [];
      const params = settings[id] ?? defaults(id);
      const own = params.some((v, i) => v !== defaults(id)[i]);
      const { lines, side } = read(series, id, params);
      const n = side.length;
      const known = (i: number) => lines.some((x) => !Number.isNaN(x[i]!));
      const value = number(lines[0]!.at(-1));
      const now = (side.at(-1) ?? 0) as Item["side"];
      factory.push({ id, side: own ? (read(series, id).side.at(-1) ?? 0) : now });
      let age = 0;
      while (age < n && side[n - 1 - age] === now && known(n - 1 - age)) age++;
      const turns: Item["turns"] = [];
      for (let i = n - 1; i > 0 && i >= n - SHOWN && turns.length < TURNS; i--) if (side[i] && side[i] !== side[i - 1] && known(i - 1)) turns.push([recent[i]!.ts + minutes * MINUTE, side[i] as 1 | -1]);
      const later = next && read(next, id, params);
      const size = specOf(id).kind === "size";
      return [
        {
          id,
          value,
          last: lines.map((x) => number(x.at(-1))),
          lines: wanted.includes(id) ? lines.map((x) => Array.from(x.subarray(from - skipped), number)) : [],
          side: now,
          age,
          turns,
          soon: later && { value: number(later.lines[0]!.at(-1)), side: later.side.at(-1)! as Item["side"] },
          params,
          own,
          past: own || size ? null : ways(id),
          size: own || !size ? null : told<SizeRow, Stir>(id, stirOf),
          periods: periodsOf(market, minutes, id),
        },
      ];
    });
    return {
      market,
      minutes,
      at,
      price,
      stale: at === null || now > at + (minutes + 2) * MINUTE,
      have: s.length,
      candles: s.slice(from).map(shown),
      open: open.map(shown),
      items,
      cost,
      score: { side: majority(scoreOf(votesOf(factory))), past: ways("placar"), periods: periodsOf(market, minutes, "placar") },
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
