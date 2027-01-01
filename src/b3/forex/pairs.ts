// The ten pairs of the forex team: what a pip is worth in reais, what the broker takes, and the size that fits a risk.
// Pure, and shared with the page, so both always agree.

/** The two kinds of account of the owner's broker: the ordinary one, and the one with a smaller spread. */
export type AccountKind = "comum" | "baixa";
export type PairId = "EURUSD" | "GBPUSD" | "USDJPY" | "AUDUSD" | "USDCAD" | "USDCHF" | "NZDUSD" | "EURJPY" | "GBPJPY" | "EURGBP";
interface Pair {
  id: PairId;
  pip: number;
  /** In pips. The ordinary account: what the broker measured in September and October 2026, away from the turn of the day in
   * New York, or over the whole day, which is a little more, where it is all there is. docs/B3_FOREX.md has the sources. */
  spread: Record<AccountKind, number>;
}
const pair = (id: PairId, comum: number, baixa: number): Pair => ({ id, pip: id.endsWith("JPY") ? 0.01 : 0.0001, spread: { comum, baixa } });
export const PAIRS: readonly Pair[] = [
  pair("EURUSD", 2, 1.1), pair("GBPUSD", 2.4, 1.3), pair("USDJPY", 2.6, 1.3), pair("AUDUSD", 2.7, 1.3), pair("USDCAD", 3.4, 1.5),
  pair("USDCHF", 3.3, 1.5), pair("NZDUSD", 3.1, 1.6), pair("EURJPY", 3.3, 1.7), pair("GBPJPY", 3.7, 2.3), pair("EURGBP", 2.7, 1.3),
];
export const pairOf = (id: PairId): Pair => PAIRS.find((p) => p.id === id)!;

/** Both ends of a trade together, in pips. */
export const SLIPPAGE = 0.2;
export const costOf = (id: PairId, account: AccountKind): number => pairOf(id).spread[account] + SLIPPAGE;

/** The smallest lot, 0.01, in units of the first currency. */
const MICRO = 1000;
/** Reais for one unit of each currency. */
export type Rates = Partial<Record<string, number>>;

/** One pip of 0.01 lot, in reais. */
export function reaisOfPip(id: PairId, rates: Rates): number | null {
  const rate = rates[id.slice(3)];
  return rate && rate > 0 ? pairOf(id).pip * MICRO * rate : null;
}

/** What the broker holds while the trade is open. It sets how many trades fit in the account, not what they lose. */
export interface Margin {
  reais: number;
  /** The one in force: some assets have less than the account. */
  leverage: number;
}
export const heldAt = (worth: number, leverage: number): Margin => ({ reais: worth / leverage, leverage });
/** The most the broker gives in the pairs with the franc. */
const FRANC = 400;
export function marginOf(id: PairId, lots: number, leverage: number, rates: Rates): Margin | null {
  const rate = rates[id.slice(0, 3)];
  return rate && rate > 0 ? heldAt(lots * 100 * MICRO * rate, id.includes("CHF") ? Math.min(leverage, FRANC) : leverage) : null;
}

/** 1: the trade gains when the dollar rises. */
export function dollarSide(id: PairId, side: 1 | -1): 1 | 0 | -1 {
  return id.startsWith("USD") ? side : id.endsWith("USD") ? (-side as 1 | -1) : 0;
}

/** Shares of the stop that the cost takes: above the first the trade starts too far behind. */
const [DEAR, FAIR] = [0.2, 0.1];
export interface Plan {
  lots: number;
  /** In reais, if the stop is hit, with the cost. */
  loss: number;
  cost: number;
  /** The cost as a share of the stop. */
  eaten: number;
  verdict: "bom" | "atenção" | "caro";
}
/** The size that fits `risk`, or null when there is none. The stop and the cost are in pips, `pip` in reais for 0.01 lot. */
export function sizeOf(q: { stop: number; cost: number; pip: number; risk: number }): Plan | null {
  const each = (q.stop + q.cost) * q.pip;
  const micros = q.stop > 0 && each > 0 ? Math.floor(q.risk / each) : 0;
  if (!(micros > 0)) return null;
  const eaten = q.cost / q.stop;
  return { lots: micros / 100, loss: micros * each, cost: micros * q.cost * q.pip, eaten, verdict: eaten > DEAR ? "caro" : eaten > FAIR ? "atenção" : "bom" };
}
/** The same for a pair, at the usual cost of an account. */
export function planOf(q: { pair: PairId; account: AccountKind; stop: number; risk: number; rates: Rates }): Plan | null {
  const pip = reaisOfPip(q.pair, q.rates);
  return pip === null ? null : sizeOf({ stop: q.stop, cost: costOf(q.pair, q.account), pip, risk: q.risk });
}
