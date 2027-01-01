// B3 (Brazilian exchange) data types. Prices are in the asset's own unit: index points, R$ per US$ 1,000, or R$ per share.
export const B3_TZ = "America/Sao_Paulo";

export type Kind = "win" | "wdo" | "stock";
export type Root = "WIN" | "WDO" | "PETR4" | "VALE3" | "ITUB4" | "BBDC4" | "BBAS3";

export interface AssetSpec {
  root: Root;
  kind: Kind;
  /** R$ per 1.0 of price, for one contract or one share. */
  pointValue: number;
  tickSize: number;
  lot: number;
  /** A quote older than this during the session is not trusted. */
  staleMs: number;
}

const stock = (root: Root): AssetSpec => ({ root, kind: "stock", pointValue: 1, tickSize: 0.01, lot: 100, staleMs: 60_000 });

/** In the order the page shows them. */
export const ASSETS: readonly AssetSpec[] = [
  { root: "WIN", kind: "win", pointValue: 0.2, tickSize: 5, lot: 1, staleMs: 10_000 },
  { root: "WDO", kind: "wdo", pointValue: 10, tickSize: 0.5, lot: 1, staleMs: 10_000 },
  stock("PETR4"),
  stock("VALE3"),
  stock("ITUB4"),
  stock("BBDC4"),
  stock("BBAS3"),
];

export const ROOTS = ASSETS.map((a) => a.root);
export const assetOf = (root: Root): AssetSpec => ASSETS.find((a) => a.root === root)!;

// A dated contract (month letter + year) or one of MT5's continuous series (WIN$, WIN$N, WIN$D).
const FUTURE = /^(WIN|WDO)(?:[FGHJKMNQUVXZ]\d{2}|\$[A-Z]?)$/;

export function rootOf(symbol: string): Root | null {
  const m = FUTURE.exec(symbol);
  if (m) return m[1] as Root;
  return ASSETS.find((a) => a.kind === "stock" && a.root === symbol)?.root ?? null;
}

/** One closed minute. `ts` is its start, UTC ms. `vol` is contracts or shares; `trades` is the tick count. */
export interface Bar {
  ts: number;
  o: number;
  h: number;
  l: number;
  c: number;
  vol: number;
  trades: number;
}

export interface Quote {
  symbol: string;
  ts: number;
  bid: number;
  ask: number;
  last: number;
  volume: number;
}

/** Without a normal book (an empty side, or bid at or above ask) nobody can trade at the quoted prices. */
export const inAuction = (q: Pick<Quote, "bid" | "ask">) => q.bid <= 0 || q.ask <= 0 || q.bid >= q.ask;

/** Ten seconds of trades: contracts that took the offers, that took the bids, and those whose aggressor the source does not name. */
export interface Hit {
  ts: number;
  buy: number;
  sell: number;
  other: number;
  /** The last one. */
  price: number;
}

/** Price, contracts, and orders when the source counts them. */
export type Level = [price: number, quantity: number, orders: number | null];
/** The offers waiting on each side, best price first. */
export interface Book {
  bids: Level[];
  asks: Level[];
}
/** One order that hit the market: every trade of the same instant, side and broker. */
export interface Order {
  ts: number;
  /** 0: the source does not tell who hit. */
  side: 1 | -1 | 0;
  quantity: number;
  from: number;
  to: number;
  trades: number;
  /** The one that hit, by its B3 code; only ProfitDLL names it. */
  broker: number | null;
}
export interface TapeNews {
  symbol: string;
  ts: number;
  book: Book | null;
  orders: Order[];
}
