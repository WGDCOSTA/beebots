// Who hits the market now: contracts that took the offers and contracts that took the bids, ten seconds at a time, from the
// reader. These are totals without brokers, so only five of the eight reactions can be seen live. Nothing here is a signal.
import { b3Date, b3Time, sessionOn } from "../calendar.js";
import { fromTicks } from "../scalp/candles.js";
import { KIND } from "../scalp/diary.js";
import type { Asset } from "../scalp/download.js";
import { STEP_MS } from "../scalp/flow.js";
import { reactions, scenes, type Episode, type Reaction, type Scene } from "../scalp/reactions.js";
import { assetOf, type Hit } from "../types.js";
import type { B3Store } from "../store.js";

/** The patterns now, and those seen today with their made-up trades. */
export interface Forming {
  gray: string | null;
  until: number | null;
  now: Scene[] | null;
  /** The newest first. */
  episodes: Episode[];
}
export type Move = Reaction & { name: string; bet: "a favor" | "contra" };
export interface PressureView {
  asset: Asset;
  /** Why nothing can be said about now. */
  gray: string | null;
  /** The end of the last ten seconds known. */
  until: number | null;
  five: { buy: number; sell: number; points: number } | null;
  day: { buy: number; sell: number };
  /** Bought less sold in each quarter of an hour. */
  blocks: Array<{ at: number; net: number }>;
  /** The newest first. */
  moves: Move[];
  /** Of the contracts traded since the opening, the share these totals hold; far from 1, something is missing. */
  coverage: number | null;
}

/** The day so far, for the charts. */
export interface Flow {
  /** Start of the minute, last price, and all that was bought less all that was sold until its end. */
  minutes: Array<[at: number, price: number, net: number]>;
  /** The highest first; each covers `step` from its price up. Within ten seconds everything counts at the last price. */
  levels: Array<{ price: number; buy: number; sell: number }>;
  step: number;
  /** The level with most contracts, and the mean price of all of them. */
  busiest: number;
  average: number;
}

const MINUTE = 60_000;
const LEVELS = 24;
const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
const FIVE = 5 * MINUTE;
const BLOCK = 15 * MINUTE;
const STALE_MS = MINUTE;
const SHOWN = 12;
/** No session is this one-sided: past these contracts, the source is not telling who hit. */
const [ENOUGH, ONE_SIDED] = [5000, 0.02];
export const NOT_TOLD = "A corretora não informa quem agrediu";
export const notTold = (x: { buy: number; sell: number }) => x.buy + x.sell >= ENOUGH && Math.min(x.buy, x.sell) < ONE_SIDED * (x.buy + x.sell);
const NOBODY = 0;

const total = <T>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);

export class Pressure {
  private seen = new Map<Asset, { key: string; body: Omit<PressureView, "asset" | "gray"> }>();
  private formed = new Map<string, ReturnType<typeof scenes>>();

  constructor(
    private store: B3Store,
    private now: () => number = Date.now,
  ) {}

  /** `gray`: why the live data as a whole cannot be trusted, if so. */
  view(asset: Asset, symbol: string | null, gray: string | null): PressureView {
    const now = this.now();
    const empty = { asset, until: null, five: null, day: { buy: 0, sell: 0 }, blocks: [], moves: [], coverage: null };
    const body = symbol ? this.body(asset, symbol, b3Date(now)) : null;
    if (!body) return { ...empty, gray: gray ?? "Sem dados de agressão hoje" };
    if (notTold(body.day)) return { ...empty, gray: NOT_TOLD };
    const why = gray ?? (now - body.until! > STALE_MS ? "Agressão parada" : null);
    return { asset, gray: why, ...body, five: why ? null : body.five };
  }

  forming(asset: Asset, symbol: string | null, gray: string | null): Forming {
    const v = this.view(asset, symbol, gray);
    if (!v.until) return { gray: v.gray, until: null, now: null, episodes: [] };
    const key = `${symbol} ${v.until} ${v.day.buy} ${v.day.sell}`;
    let got = this.formed.get(key);
    if (!got) {
      const { openMs, closeMs } = sessionOn(asset === "WIN" ? "win" : "wdo", b3Date(this.now())) as { openMs: number; closeMs: number };
      got = scenesOf(asset, symbol!, this.store.hits(symbol!, openMs, closeMs));
      for (const k of this.formed.keys()) if (k.startsWith(asset)) this.formed.delete(k);
      this.formed.set(key, got);
    }
    return { gray: v.gray, until: v.until, now: v.gray ? null : got.now, episodes: [...got.episodes].reverse() };
  }

  /** Null without data, or when the source does not tell who hit. */
  flow(asset: Asset, symbol: string | null): Flow | null {
    const s = sessionOn(asset === "WIN" ? "win" : "wdo", b3Date(this.now()));
    if (!symbol || s.status !== "open" || !this.view(asset, symbol, null).until) return null;
    const hits = this.store.hits(symbol, s.openMs, s.closeMs);
    const minutes = new Map<number, [number, number, number]>();
    let net = 0;
    for (const h of hits) {
      net += h.buy - h.sell;
      const at = h.ts - (h.ts % MINUTE);
      minutes.set(at, [at, h.price, net]);
    }
    const prices = hits.map((h) => h.price);
    const range = Math.max(...prices) - Math.min(...prices);
    const { tickSize } = assetOf(asset);
    const step = tickSize * (STEPS.find((k) => range / (k * tickSize) < LEVELS - 1) ?? STEPS.at(-1)!);
    const levels = new Map<number, { price: number; buy: number; sell: number }>();
    for (const h of hits) {
      const price = Math.floor(h.price / step) * step;
      const l = levels.get(price) ?? { price, buy: 0, sell: 0 };
      levels.set(price, l);
      l.buy += h.buy;
      l.sell += h.sell;
    }
    const all = [...levels.values()].sort((a, b) => b.price - a.price);
    const traded = (h: { buy: number; sell: number }) => h.buy + h.sell;
    return {
      minutes: [...minutes.values()],
      levels: all,
      step,
      busiest: all.reduce((a, l) => (traded(l) > traded(a) ? l : a)).price,
      average: total(hits, (h) => h.price * traded(h)) / Math.max(1, total(hits, traded)),
    };
  }

  /** Worked out again only when something new came. */
  private body(asset: Asset, symbol: string, date: string): Omit<PressureView, "asset" | "gray"> | null {
    const s = sessionOn(asset === "WIN" ? "win" : "wdo", date);
    if (s.status !== "open") return null;
    const mark = this.store.hitsMark(symbol, s.openMs, s.closeMs);
    if (!mark.n) return null;
    const key = `${symbol} ${mark.n} ${mark.last} ${mark.total} ${this.store.lastBarTs(symbol)}`;
    const had = this.seen.get(asset);
    if (had?.key === key) return had.body;
    const hits = this.store.hits(symbol, s.openMs, s.closeMs);
    const until = hits.at(-1)!.ts + STEP_MS;
    const recent = hits.filter((h) => h.ts >= until - FIVE);
    const before = hits.findLast((h) => h.ts < until - FIVE) ?? recent[0]!;
    const blocks = new Map<number, number>();
    for (const h of hits) {
      const at = Math.floor(h.ts / BLOCK) * BLOCK;
      blocks.set(at, (blocks.get(at) ?? 0) + h.buy - h.sell);
    }
    const body = {
      until,
      five: { buy: total(recent, (h) => h.buy), sell: total(recent, (h) => h.sell), points: hits.at(-1)!.price - before.price },
      day: { buy: total(hits, (h) => h.buy), sell: total(hits, (h) => h.sell) },
      blocks: [...blocks].map(([at, net]) => ({ at, net })),
      moves: movesOf(asset, symbol, hits),
      coverage: this.coverage(symbol, hits, until),
    };
    this.seen.set(asset, { key, body });
    return body;
  }

  private coverage(symbol: string, hits: Hit[], until: number): number | null {
    const bars = this.store.bars(symbol, b3Time(b3Date(until), "00:00"), until - (until % MINUTE));
    const last = bars.at(-1);
    const traded = total(bars, (b) => b.vol);
    if (!last || !traded) return null;
    return total(hits.filter((h) => h.ts < last.ts + MINUTE), (h) => h.buy + h.sell) / traded;
  }
}

/** A day of the reader as the lab sees one, closed at the last data: what has not happened yet stays unknown. */
function asDay(asset: Asset, symbol: string, hits: Hit[]): Parameters<typeof reactions> {
  const [date, until] = [b3Date(hits[0]!.ts), hits.at(-1)!.ts + STEP_MS];
  const ticks = { symbol, date, ts: Float64Array.from(hits, (h) => h.ts + STEP_MS / 2), price: Float64Array.from(hits, (h) => h.price), vol: Float64Array.from(hits, (h) => h.buy + h.sell + h.other) };
  const steps = hits.map((h) => ({ at: h.ts, broker: NOBODY, buyHit: h.buy, sellHit: h.sell, buyRest: 0, sellRest: 0, orders: 0, bigBuy: 0, bigSell: 0 }));
  return [{ ...fromTicks(ticks, asset, 5), closeMs: until }, { symbol, date, sure: 1, steps, sweeps: [] }];
}

export const scenesOf = (asset: Asset, symbol: string, hits: Hit[]) => scenes(...asDay(asset, symbol, hits), assetOf(asset).tickSize);

const movesOf = (asset: Asset, symbol: string, hits: Hit[]): Move[] =>
  reactions(...asDay(asset, symbol, hits)).slice(-SHOWN).reverse().map((r) => ({ ...r, name: KIND[r.kind][0], bet: KIND[r.kind][1] }));
