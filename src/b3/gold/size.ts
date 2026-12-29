// The size of the owner's own gold trade, by the same rules as the forex pairs. Pure, and shared with the page.
import { sizeOf, type AccountKind, type Plan } from "../forex/pairs.js";
import { COST } from "./rules.js";

/** The smallest lot, 0.01, is one ounce. */
const OUNCES = 100;
/** Dollars an ounce, in and out. The smaller spread was measured at 0.26. docs/B3_OURO.md has the sources. */
export const goldCost = (account: AccountKind): number => (account === "comum" ? COST : 0.36);

/** The stop is in dollars an ounce, `dollar` in reais. */
export function goldPlan(q: { account: AccountKind; stop: number; risk: number; dollar: number | null }): Plan | null {
  return q.dollar === null ? null : sizeOf({ stop: q.stop, cost: goldCost(q.account), pip: q.dollar, risk: q.risk });
}

/** What the broker holds while the trade is open, in reais, if gold has the leverage of the account. */
export const goldMargin = (lots: number, leverage: number, price: number | null, dollar: number | null): number | null =>
  price === null || dollar === null ? null : (lots * OUNCES * price * dollar) / leverage;
