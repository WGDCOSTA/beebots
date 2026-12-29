import { describe, expect, it } from "vitest";
import { COST } from "../src/b3/gold/rules.js";
import { goodCost, goodMargin, goodOf, goodPlan } from "../src/b3/goods.js";

describe("the size of a trade in gold, silver or oil", () => {
  it("fits the risk in hundredths of a lot, with the cost in", () => {
    // 20.65 dollars an ounce at R$ 5: R$ 103.25, so four ounces.
    const gold = goodPlan({ good: "XAUUSD", account: "comum", stop: 20, risk: 500, dollar: 5 })!;
    expect(gold.lots).toBe(0.04);
    expect(gold.loss).toBeCloseTo(413);
    expect(gold.cost).toBeCloseTo(13);
    expect(gold.verdict).toBe("bom");
    // 0.01 lot of silver is 50 ounces: 0.60 at R$ 5 is R$ 150.
    const silver = goodPlan({ good: "XAGUSD", account: "comum", stop: 0.5, risk: 500, dollar: 5 })!;
    expect(silver.lots).toBe(0.03);
    expect(silver.loss).toBeCloseTo(450);
    expect(silver.verdict).toBe("atenção");
    // 0.01 lot of oil is one barrel: 1.074 at R$ 5 is R$ 5.37.
    const oil = goodPlan({ good: "WTI", account: "comum", stop: 1, risk: 500, dollar: 5 })!;
    expect(oil.lots).toBe(0.93);
    expect(oil.loss).toBeCloseTo(93 * 5.37);
  });
  it("charges for gold what the bees pay, and less on the account with the smaller spread", () => {
    expect(goodCost("XAUUSD", "comum")).toBe(COST);
    expect(goodCost("XAGUSD", "comum")).toBeCloseTo(0.1);
    for (const id of ["XAUUSD", "XAGUSD", "WTI"] as const) expect(goodCost(id, "baixa")).toBeLessThan(goodCost(id, "comum"));
  });
  it("has no plan without the dollar, a stop or room for the smallest lot", () => {
    expect(goodPlan({ good: "XAUUSD", account: "comum", stop: 20, risk: 500, dollar: null })).toBeNull();
    for (const stop of [0, -1, NaN]) expect(goodPlan({ good: "WTI", account: "comum", stop, risk: 500, dollar: 5 })).toBeNull();
    expect(goodPlan({ good: "XAGUSD", account: "comum", stop: 2, risk: 500, dollar: 5 })).toBeNull();
  });
  it("says what the broker holds, by the leverage it allows in each", () => {
    expect(goodMargin("XAUUSD", 0.04, 888, 4000, 5)).toEqual({ reais: expect.closeTo((4 * 4000 * 5) / 888), leverage: 888 });
    expect(goodMargin("XAGUSD", 0.03, 888, 42, 5)).toEqual({ reais: expect.closeTo((150 * 42 * 5) / 400), leverage: 400 });
    expect(goodMargin("WTI", 0.93, 888, 80, 5)).toEqual({ reais: expect.closeTo((93 * 80 * 5) / 200), leverage: 200 });
    expect(goodMargin("WTI", 0.93, 100, 80, 5)!.leverage).toBe(100);
    expect(goodMargin("XAUUSD", 0.04, 888, null, 5)).toBeNull();
    expect(goodMargin("XAUUSD", 0.04, 888, 4000, null)).toBeNull();
    expect(goodOf("WTI").units).toBe(100);
  });
});
