import { describe, expect, it } from "vitest";
import { ranked, running, said, share, startOf } from "../dashboard/src/predioModel.js";
import { careersView } from "../src/b3/careers.js";
import { FROZEN } from "../src/b3/scalp/frozen.js";

const v = careersView({ rules: FROZEN.rules, days: [], retired: [FROZEN.rules[0].method], vault: () => null, draws: () => new Map() }, Date.parse("2026-12-30T12:00:00Z"));

describe("the page O Prédio", () => {
  it("has words and a bar for every proof, before there is any number", () => {
    for (const c of v.candidates) for (const p of c.proofs) {
      expect(said(p, (x) => `R$ ${x}`)).not.toMatch(/null|undefined|NaN/);
      expect(share(p)).toBeGreaterThanOrEqual(0);
      expect(share(p)).toBeLessThanOrEqual(1);
    }
  });

  it("starts with the rehearsal until a session counts, and leaves the retired for last", () => {
    expect(startOf(v)).toBe("rehearsal");
    expect(startOf({ ...v, dates: { ...v.dates, counting: ["2027-01-04"] } })).toBe("counting");
    expect(ranked(v.candidates, "rehearsal").at(-1)!.id).toBe(FROZEN.rules[0].method);
    expect(running([10, -4.5, 0])).toEqual([10, 5.5, 5.5]);
  });
});
