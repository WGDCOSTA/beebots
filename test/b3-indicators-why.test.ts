import { describe, expect, it } from "vitest";
import { IDS, type Id } from "../src/b3/indicators/calc.js";
import { why, type Around, type Seen } from "../src/b3/indicators/why.js";

const M = 60_000;
const END = 1000 * 5 * M;
/** Candles of five minutes that go up and down by `usual` every six, and end with a move of `last`. */
const seen = (last: number, turns: Partial<Record<Id, Array<[number, 1 | -1]>>> = {}, usual = 100): Seen => ({
  market: "WIN",
  minutes: 5,
  candles: Array.from({ length: 120 }, (_, i) => ({ at: END - (119 - i) * 5 * M, c: i === 119 ? 170_000 + last : 170_000 + (Math.floor(i / 6) % 2 && i < 113 ? usual : 0) })),
  items: IDS.map((id) => ({ id, side: 0 as const, last: [1, 169_000, 168_000, 1, 1], turns: turns[id] ?? [] })),
});
const NOTHING: Around = { cause: null, alert: null, event: null, five: null };
const hour = (ts: number) => `${(END - ts) / M} min antes`;
const kinds = (s: Seen, a: Around = NOTHING) => why(s, a, hour).reasons.map((r) => r.kind);

describe("why the price moves", () => {
  it("measures the last six candles against what is usual", () => {
    expect(why(seen(300), NOTHING, hour)).toMatchObject({ points: 300, usual: 100, size: "forte", side: 1 });
    expect(why(seen(-110), NOTHING, hour)).toMatchObject({ points: -110, size: "comum", side: -1 });
    expect(why(seen(20), NOTHING, hour)).toMatchObject({ size: "parado", side: 0, reasons: [] });
  });

  it("does not count a move from one session to the next", () => {
    const s = seen(300);
    s.candles = s.candles.map((c, i) => (i < 118 ? { ...c, at: c.at - 15 * 60 * M } : c));
    // Only the last two candles are of today.
    expect(why(s, NOTHING, hour).candles).toBe(1);
  });

  it("says nothing without prices", () => {
    expect(why({ ...seen(0), candles: [] }, NOTHING, hour)).toMatchObject({ points: null, reasons: [] });
  });

  it("puts what goes the same way first, and says when the aggressors go against it", () => {
    const five = (buy: number, sell: number) => ({ buy, sell });
    const w = why(seen(300, { ontem: [[END - 5 * M, 1]] }), { ...NOTHING, five: five(40_000, 60_000) }, hour);
    expect(w.reasons.map((r) => [r.kind, r.fits])).toEqual([["nivel", true], ["agressao", false]]);
    expect(w.reasons[1]!.text).toContain("ao contrário");
    expect(why(seen(300), { ...NOTHING, five: five(60_000, 40_000) }, hour).reasons[0]).toMatchObject({ kind: "agressao", side: 1, fits: true });
    // Balanced: explains nothing.
    expect(kinds(seen(300), { ...NOTHING, five: five(51_000, 49_000) })).toEqual([]);
    expect(kinds(seen(300), { ...NOTHING, five: five(0, 0) })).toEqual([]);
  });

  it("only takes levels crossed during the move", () => {
    expect(kinds(seen(300, { redondos: [[END, 1], [END - 40 * M, -1]], donchian: [[END - 35 * M, 1]] }))).toEqual(["nivel"]);
    expect(why(seen(300, { redondos: [[END - 10 * M, 1]] }), NOTHING, hour).reasons[0]!.text).toContain("10 min antes");
  });

  it("tells of news and events without a side, and only those of this market", () => {
    const alert = { name: "Guerra ou ataque militar", markets: ["WDO"], at: END - 5 * M };
    expect(kinds(seen(300), { ...NOTHING, alert })).toEqual([]);
    const w = why(seen(300), { ...NOTHING, alert: { ...alert, markets: ["WIN"] }, event: "Copom" }, hour);
    expect(w.reasons.map((r) => [r.kind, r.side])).toEqual([["noticia", 0], ["agenda", 0]]);
  });

  it("uses what comes from abroad for the mini index alone, unless the day is calm", () => {
    const cause = { index: 0.01, expected: 0.008, from: "fora" as const };
    expect(why(seen(300), { ...NOTHING, cause }, hour).reasons[0]).toMatchObject({ kind: "fora", side: 1, fits: true });
    expect(kinds(seen(300), { ...NOTHING, cause: { ...cause, from: "calmo" } })).toEqual([]);
    expect(kinds({ ...seen(300), market: "XAU" }, { ...NOTHING, cause })).toEqual([]);
  });
});
