// The three indices that the bee follows, and what a trade in each costs. Pure, and shared with the page.
export type IndexId = "US500" | "US100" | "JP225";
export interface Index {
  id: IndexId;
  /** The future on Yahoo: the same prices as the broker's index but for a small distance, and open almost all day. */
  symbol: string;
  name: string;
  /** What one contract gains with one point. */
  currency: "USD" | "JPY";
  digits: number;
  /** In and out, as a share of the price: the spread measured in December 2026 and a little slippage. docs/B3_INDICES.md has the sources. */
  cost: number;
}
export const INDICES: readonly Index[] = [
  { id: "US500", symbol: "ES=F", name: "S&P 500", currency: "USD", digits: 2, cost: 1.1 / 7400 },
  { id: "US100", symbol: "NQ=F", name: "Nasdaq 100", currency: "USD", digits: 2, cost: 4 / 27_800 },
  { id: "JP225", symbol: "NKD=F", name: "Nikkei 225", currency: "JPY", digits: 0, cost: 11 / 60_700 },
];
export const indexOf = (id: IndexId): Index => INDICES.find((x) => x.id === id)!;

/** What the broker charges in a year to hold a position overnight, over its worth: the dollar's short rate of 2026 and an
 * assumed 2.5% of its own. A sale would receive the first part; here it receives nothing. */
export const YEARLY = { buy: 0.062, sell: 0 } as const;
