// The numbers of the owner's panels of gold and forex, and of the indices: every decision of their bees, added up by period. Pure: what the
// agents wrote down goes in, and nothing here asks a price or places an order. Everything is made-up money, in reais.
export const PERIODS = { "24h": { hours: 24, bucketH: 1 }, "7d": { hours: 168, bucketH: 6 }, "30d": { hours: 720, bucketH: 24 }, "90d": { hours: 2160, bucketH: 24 } } as const;
export type Period = keyof typeof PERIODS;
export const isPeriod = (x: unknown): x is Period => typeof x === "string" && Object.hasOwn(PERIODS, x);

/** One decision of a bee: a trade, or why it stayed out. */
export interface Deal {
  bee: string;
  market: string;
  signalAt: number;
  side: 1 | -1;
  /** Null when the price was not known in time. */
  entry: number | null;
  stop: number;
  lots: number;
  /** In reais, both ends. */
  cost: number;
  /** In reais, if the stop is hit. */
  atStop: number;
  skipped: string | null;
  /** In reais, with the costs, while it is open and there is a price. */
  now: number | null;
  /** `counts`: false when its end could not be worked out. */
  result: { at: number; price: number; why: string; reais: number; counts: boolean } | null;
}
export interface Bee {
  id: string;
  team: "ouro" | "forex" | "indices" | "equipe" | "treino" | "minhas" | "fora";
  name: string;
  /** When its agent was first opened. */
  since: number | null;
}

const H = 3_600_000;
/** How many of the latest go to the page. */
const LATEST = 200;
type Done = Deal & { result: NonNullable<Deal["result"]> };
const done = (d: Deal): d is Done => d.result !== null && d.result.counts;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export interface Sums {
  net: number;
  cost: number;
  trades: number;
  wins: number;
  /** The mean of the ones that gained, and of the ones that lost. */
  gain: number | null;
  loss: number | null;
  /** Reais gained for each one lost. Null without a loss. */
  factor: number | null;
}
function sumsOf(deals: Done[]): Sums {
  const all = deals.map((d) => d.result.reais);
  const [up, down] = [all.filter((x) => x > 0), all.filter((x) => x <= 0)];
  const lost = -sum(down);
  return { net: sum(all), cost: sum(deals.map((d) => d.cost)), trades: all.length, wins: up.length, gain: up.length ? sum(up) / up.length : null, loss: down.length ? -lost / down.length : null, factor: lost > 0 ? sum(up) / lost : null };
}
/** The deepest fall of the balance from its highest point. */
function fallOf(deals: Done[]): number {
  let [balance, peak, fall] = [0, 0, 0];
  for (const d of deals) {
    balance += d.result.reais;
    peak = Math.max(peak, balance);
    fall = Math.max(fall, peak - balance);
  }
  return fall;
}
function groups(deals: Done[], key: (d: Done) => string): Array<{ key: string; net: number; trades: number; wins: number }> {
  return [...new Set(deals.map(key))]
    .map((k) => {
      const { net, trades, wins } = sumsOf(deals.filter((d) => key(d) === k));
      return { key: k, net, trades, wins };
    })
    .sort((a, b) => b.net - a.net);
}

export function fxMetrics(deals: Deal[], bees: Bee[], period: Period, now: number) {
  const { hours, bucketH } = PERIODS[period];
  const size = bucketH * H;
  // The last bucket is the one that now is in.
  const end = (Math.floor(now / size) + 1) * size;
  const n = hours / bucketH;
  const start = end - n * size;
  const buckets = Array.from({ length: n }, (_, i) => start + i * size);
  const at = (ts: number) => Math.floor((ts - start) / size);
  const within = (ts: number) => ts >= start && ts < end;
  const count = (list: Deal[]) => {
    const out = new Array<number>(n).fill(0);
    for (const d of list) out[at(d.signalAt)]!++;
    return out;
  };

  const ended = deals.filter(done).sort((a, b) => a.result.at - b.result.at);
  const closed = ended.filter((d) => within(d.result.at));
  const decided = deals.filter((d) => within(d.signalAt));
  const [went, out] = [decided.filter((d) => !d.skipped), decided.filter((d) => d.skipped)];
  const open = deals.filter((d) => !d.skipped && !d.result);

  /** After each bucket. Before the first day there is no account. */
  const balanceOf = (list: Done[], since: number | null): Array<number | null> => buckets.map((b) => (since === null || b + size <= since || b > now ? null : sum(list.filter((d) => d.result.at < b + size).map((d) => d.result.reais))));
  const net = new Array<number>(n).fill(0);
  for (const d of closed) net[at(d.result.at)]! += d.result.reais;
  const first = bees.map((b) => b.since).filter((x) => x !== null);

  const why = new Map<string, number>();
  // "notícia: Emprego dos EUA" and "notícia: Fed" are one reason.
  for (const d of out) {
    const reason = d.skipped!.split(":")[0]!;
    why.set(reason, (why.get(reason) ?? 0) + 1);
  }
  const floating = (list: Deal[]) => (list.length && list.every((d) => d.now !== null) ? sum(list.map((d) => d.now!)) : null);

  return {
    period,
    at: now,
    bucketMs: size,
    buckets,
    series: { total: balanceOf(ended, first.length ? Math.min(...first) : null), byBee: Object.fromEntries(bees.map((b) => [b.id, balanceOf(ended.filter((d) => d.bee === b.id), b.since)])), net, went: count(went), out: count(out) },
    totals: { ...sumsOf(closed), went: went.length, out: out.length, balance: sum(ended.map((d) => d.result.reais)), fall: fallOf(ended), ever: ended.length, open: open.length, floating: floating(open), atStop: sum(open.map((d) => d.atStop)), lost: deals.filter((d) => d.result && !d.result.counts).length },
    bees: bees.map((b) => {
      const mine = <T extends Deal>(list: T[]) => list.filter((d) => d.bee === b.id);
      return { ...b, ...sumsOf(mine(closed)), balance: sum(mine(ended).map((d) => d.result.reais)), fall: fallOf(mine(ended)), went: mine(went).length, out: mine(out).length, open: mine(open).length, floating: floating(mine(open)) };
    }),
    markets: groups(closed, (d) => d.market),
    exits: groups(closed, (d) => d.result.why),
    reasons: [...why].map(([key, count]) => ({ key, n: count })).sort((a, b) => b.n - a.n),
    open: [...open].sort((a, b) => b.signalAt - a.signalAt),
    closed: [...closed].reverse().slice(0, LATEST),
    decisions: [...decided].sort((a, b) => b.signalAt - a.signalAt).slice(0, LATEST),
  };
}
export type FxMetrics = ReturnType<typeof fxMetrics>;
