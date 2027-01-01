import { describe, expect, it } from "vitest";
import { FACTORY, tasteIn } from "../dashboard/src/b3Taste.js";

describe("the owner's choice of indicators", () => {
  it("comes back as it was kept", () => {
    const mine = { off: ["ifr", "macd"], over: ["sar", "hull"], settings: { ifr: [9] } };
    expect(tasteIn(JSON.stringify(mine))).toEqual({ ...mine, off: ["macd", "ifr"] });
    expect(tasteIn('{"off":[],"over":[],"settings":{}}').over).toEqual([]);
  });
  it("drops what makes no sense", () => {
    for (const bad of [null, "", "{", "7", "null"]) expect(tasteIn(bad)).toEqual(FACTORY);
    expect(tasteIn('{"off":["xis",3],"over":["ifr","sar","sar","hull","vwap","medias"],"settings":{"ifr":[0],"cci":[20],"macd":[5],"roc":["7"],"pivos":[1],"xis":[2]}}')).toEqual({ off: [], over: ["sar", "hull", "vwap"], settings: {} });
    expect(tasteIn('{"off":5,"over":5,"settings":5}')).toEqual(FACTORY);
  });
});
