// What the candle chart draws, worked out apart from the drawing.

export type Market = "WIN" | "WDO" | "XAU";
/** `at`: when it closes. */
export interface Bar {
  at: number;
  o: number;
  h: number;
  l: number;
  c: number;
  vol: number;
}
const MINUTE = 60_000;

/** The closed candles, then those the engine is still waiting for, the last one with the quote of this second inside. */
export function joined({ candles, open, minutes }: { candles: Bar[]; open: Bar[]; minutes: number }, quote: { price: number; at: number } | null): Bar[] {
  const all = [...candles, ...open];
  if (!quote) return all;
  const { price, at } = quote;
  const last = all[all.length - 1];
  const step = minutes * MINUTE;
  if (!last || at >= last.at) return [...all, { at: (Math.floor(at / step) + 1) * step, o: price, h: price, l: price, c: price, vol: 0 }];
  if (at < last.at - step || !open.length) return all;
  return [...all.slice(0, -1), { ...last, h: Math.max(last.h, price), l: Math.min(last.l, price), c: price }];
}

/** The candle being made at a moment. */
export function barAt(bars: Bar[], minutes: number, ts: number): number | null {
  const i = bars.findIndex((b) => ts < b.at);
  return i >= 0 && ts >= bars[i]!.at - minutes * MINUTE ? i : null;
}

/** The scale of prices, opened for the entry, stop and target that are near. A far stop would flatten the candles. */
export function fits([lo, hi]: [number, number], levels: Array<number | null>): [number, number] {
  const near = levels.filter((x) => x !== null && x >= lo - (hi - lo) && x <= hi + (hi - lo)) as number[];
  return [Math.min(lo, ...near), Math.max(hi, ...near)];
}

export interface Trade {
  key: string;
  name: string;
  /** Not one of the rules that are only watched. */
  team: boolean;
  side: 1 | -1;
  at: number;
  entry: number;
  stop: number;
  target: number | null;
  open: boolean;
  end: { at: number; price: number } | null;
  /** Of an accepted signal whose region the price has not touched: nothing was entered yet. */
  zone?: [number, number];
}

/** What is read of the engine's view, so that this file needs nothing of the page. */
interface Signal {
  side: 1 | -1;
  signalAt: number;
  entry: number | null;
  stop: number;
  target: number | null;
  result: { at: number; price: number; why: string } | null;
}
interface GoldTrade {
  side: 1 | -1;
  signalAt: number;
  entry: number;
  stop: number;
  skipped: string | null;
  result: { at: number; price: number } | null;
}
interface Suggested {
  id: number;
  name: string;
  market: Market;
  at: number;
  side: 1 | -1;
  low: number;
  high: number;
  stop: number;
  target: number;
  touched: { at: number; price: number } | null;
  end: { at: number; price: number | null } | null;
}
export interface Simulated {
  suggested: Suggested[];
  signals: { assets: Array<{ asset: string; gray: string | null }>; rules: Array<{ method: string; name: string; asset: string; watch: boolean; signal: Signal | null }> };
  gold: { gray: string | null; bees: Array<{ rule: string; name: string; position: GoldTrade | null; last: GoldTrade[] }> };
}

/** Simulated, of the rules, of the gold bees and of the signals of the AIs that the owner accepted. Without a live quote the open ones are left out, as in their cards. */
export function tradesOf({ signals, gold, suggested }: Simulated, market: Market): Trade[] {
  const all: Trade[] = [];
  if (market === "XAU")
    for (const b of gold.bees)
      for (const t of [b.position, ...b.last.filter((x) => x.result)])
        if (t && !t.skipped && (t.result || !gold.gray))
          all.push({ key: `${b.rule}${t.signalAt}`, name: b.name, team: true, side: t.side, at: t.signalAt, entry: t.entry, stop: t.stop, target: null, open: !t.result, end: t.result && { at: t.result.at, price: t.result.price } });
  const gray = signals.assets.find((a) => a.asset === market)?.gray;
  const endOf = ({ result: r }: Signal) => (r && r.why !== "sem dados" ? { at: r.at, price: r.price } : null);
  for (const { method, name, asset, watch, signal: x } of signals.rules)
    if (asset === market && x && x.entry !== null && (x.result || !gray))
      all.push({ key: `${method}${x.signalAt}`, name, team: !watch, side: x.side, at: x.signalAt, entry: x.entry, stop: x.stop, target: x.target, open: !x.result, end: endOf(x) });
  const ours = suggested.flatMap((s): Trade[] => {
    if (s.market !== market || (s.end && !s.touched)) return [];
    const base = { key: `ia${s.id}`, name: `sinal do ${s.name}`, team: true, side: s.side, stop: s.stop, target: s.target, open: !s.end };
    // The edge that the price meets first when it comes back to the region is the farther from the stop.
    if (!s.touched) return [{ ...base, at: s.at, entry: s.side > 0 ? s.high : s.low, zone: [s.low, s.high], end: null }];
    return [{ ...base, at: s.touched.at, entry: s.touched.price, end: s.end && s.end.price !== null ? { at: s.end.at, price: s.end.price } : null }];
  });
  all.push(...ours);
  const first = (t: Trade) => Number(t.key.startsWith("ia") && t.open);
  return all.sort((a, b) => first(b) - first(a) || Number(b.team) - Number(a.team) || Number(b.open) - Number(a.open) || b.at - a.at);
}
