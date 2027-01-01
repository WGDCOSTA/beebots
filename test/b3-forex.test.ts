import { describe, expect, it } from "vitest";
import { costOf, dollarSide, marginOf, PAIRS, pairOf, planOf, reaisOfPip } from "../src/b3/forex/pairs.js";

/** Reais for one of each. */
const RATES = { USD: 5, JPY: 0.03, CAD: 3.5, CHF: 5.8, GBP: 6.4 };

describe("the pairs", () => {
  it("knows ten pairs, with the yen counted in hundredths", () => {
    expect(PAIRS).toHaveLength(10);
    expect(pairOf("EURUSD").pip).toBe(0.0001);
    expect(pairOf("GBPJPY").pip).toBe(0.01);
  });
  it("a pip of the smallest lot, a thousand units, is worth its price in the second currency", () => {
    expect(reaisOfPip("EURUSD", RATES)).toBeCloseTo(0.5);
    expect(reaisOfPip("USDJPY", RATES)).toBeCloseTo(0.3);
    expect(reaisOfPip("USDCAD", RATES)).toBeCloseTo(0.35);
    expect(reaisOfPip("EURGBP", { USD: 5 })).toBeNull();
  });
  it("says which way a trade leaves the owner in dollars", () => {
    expect(dollarSide("EURUSD", 1)).toBe(-1);
    expect(dollarSide("USDJPY", 1)).toBe(1);
    expect(dollarSide("USDJPY", -1)).toBe(-1);
    expect(dollarSide("EURGBP", 1)).toBe(0);
  });
});

describe("the size of a trade", () => {
  it("fits the risk with the cost inside, rounded down to a hundredth of a lot", () => {
    const p = planOf({ pair: "EURUSD", account: "comum", stop: 20, risk: 500, rates: RATES })!;
    // 22.2 pips at R$ 0.50 a pip: R$ 11.10 each.
    expect(costOf("EURUSD", "comum")).toBeCloseTo(2.2);
    expect(p.lots).toBeCloseTo(0.45);
    expect(p.loss).toBeCloseTo(45 * 11.1);
    expect(p.cost).toBeCloseTo(45 * 1.1);
  });
  it("shows how much of the stop the spread eats, and warns when it is too much", () => {
    const at = (stop: number, account: "comum" | "baixa" = "comum") => planOf({ pair: "EURUSD", account, stop, risk: 500, rates: RATES })!;
    expect(at(5).eaten).toBeCloseTo(0.44);
    expect(at(5).verdict).toBe("caro");
    expect(at(15).verdict).toBe("atenção");
    expect(at(30).verdict).toBe("bom");
    expect(at(15, "baixa").verdict).toBe("bom");
  });
  it("has no plan without a rate, a stop or room for the smallest lot", () => {
    expect(planOf({ pair: "EURUSD", account: "comum", stop: 20, risk: 500, rates: {} })).toBeNull();
    for (const stop of [0, -3, NaN]) expect(planOf({ pair: "EURUSD", account: "comum", stop, risk: 500, rates: RATES })).toBeNull();
    expect(planOf({ pair: "EURUSD", account: "comum", stop: 20, risk: 5, rates: RATES })).toBeNull();
  });
  it("says what the broker holds while a trade is open", () => {
    // 0.32 of a lot is 32,000 euros.
    expect(marginOf("EURUSD", 0.32, 888, { EUR: 6 })).toEqual({ reais: expect.closeTo((32_000 * 6) / 888), leverage: 888 });
    expect(marginOf("USDJPY", 1, 888, { USD: 5 })!.reais).toBeCloseTo(500_000 / 888);
    // The broker stops at 1:400 in the franc.
    expect(marginOf("USDCHF", 1, 888, { USD: 5 })).toEqual({ reais: 1250, leverage: 400 });
    expect(marginOf("EURUSD", 1, 888, {})).toBeNull();
  });
});
