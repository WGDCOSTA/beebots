// The size, the cost and the margin of the owner's own trade in gold, silver or oil, by the same rules as the forex pairs.
// Pure, and shared with the page.
import { heldAt, sizeOf, type AccountKind, type Margin, type Plan } from "./forex/pairs.js";
import { COST } from "./gold/rules.js";

export type GoodId = "XAUUSD" | "XAGUSD" | "WTI";
interface Good {
  id: GoodId;
  /** Ounces or barrels in one lot. */
  units: number;
  /** Dollars a unit, in and out: the spread measured in December 2026 and a little slippage. docs/B3_OURO.md has the sources. */
  cost: Record<AccountKind, number>;
  /** The most the broker gives, whatever the account has. */
  leverage: number;
}
export const GOODS: readonly Good[] = [
  { id: "XAUUSD", units: 100, cost: { comum: COST, baixa: 0.36 }, leverage: 1000 },
  { id: "XAGUSD", units: 5000, cost: { comum: 0.08 + 0.02, baixa: 0.05 + 0.02 }, leverage: 400 },
  { id: "WTI", units: 100, cost: { comum: 0.054 + 0.02, baixa: 0.034 + 0.02 }, leverage: 200 },
];
export const goodOf = (id: GoodId): Good => GOODS.find((g) => g.id === id)!;
export const goodCost = (id: GoodId, account: AccountKind): number => goodOf(id).cost[account];

/** The stop is in dollars a unit, `dollar` in reais. */
export function goodPlan(q: { good: GoodId; account: AccountKind; stop: number; risk: number; dollar: number | null }): Plan | null {
  return q.dollar === null ? null : sizeOf({ stop: q.stop, cost: goodCost(q.good, q.account), pip: (goodOf(q.good).units / 100) * q.dollar, risk: q.risk });
}

export function goodMargin(id: GoodId, lots: number, leverage: number, price: number | null, dollar: number | null): Margin | null {
  const g = goodOf(id);
  return price === null || dollar === null ? null : heldAt(lots * g.units * price * dollar, Math.min(leverage, g.leverage));
}
