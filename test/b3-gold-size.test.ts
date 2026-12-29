import { describe, expect, it } from "vitest";
import { COST } from "../src/b3/gold/rules.js";
import { goldCost, goldMargin, goldPlan } from "../src/b3/gold/size.js";

describe("the size of a gold trade", () => {
  it("fits the risk in whole ounces, a hundredth of a lot each, with the cost in", () => {
    // 20.65 dollars an ounce at R$ 5: R$ 103.25, so four ounces.
    const p = goldPlan({ account: "comum", stop: 20, risk: 500, dollar: 5 })!;
    expect(p.lots).toBe(0.04);
    expect(p.loss).toBeCloseTo(413);
    expect(p.cost).toBeCloseTo(13);
    expect(p.verdict).toBe("bom");
  });
  it("charges what the bees pay, and less on the account with the smaller spread", () => {
    expect(goldCost("comum")).toBe(COST);
    expect(goldCost("baixa")).toBeCloseTo(0.36);
    expect(goldPlan({ account: "comum", stop: 3, risk: 500, dollar: 5 })!.verdict).toBe("caro");
    expect(goldPlan({ account: "baixa", stop: 3, risk: 500, dollar: 5 })!.verdict).toBe("atenção");
  });
  it("has no plan without the dollar, a stop or room for one ounce", () => {
    expect(goldPlan({ account: "comum", stop: 20, risk: 500, dollar: null })).toBeNull();
    for (const stop of [0, -1, NaN]) expect(goldPlan({ account: "comum", stop, risk: 500, dollar: 5 })).toBeNull();
    expect(goldPlan({ account: "comum", stop: 20, risk: 100, dollar: 5 })).toBeNull();
  });
  it("says what the broker holds", () => {
    expect(goldMargin(0.04, 888, 4000, 5)).toBeCloseTo((4 * 4000 * 5) / 888);
    expect(goldMargin(0.04, 888, null, 5)).toBeNull();
    expect(goldMargin(0.04, 888, 4000, null)).toBeNull();
  });
});
