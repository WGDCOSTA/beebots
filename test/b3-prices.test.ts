import { describe, expect, it } from "vitest";
import { barAt, fits, joined, tradesOf, type Bar, type Simulated } from "../dashboard/src/b3Prices.js";

type Rule = Simulated["signals"]["rules"][number];
type Signal = NonNullable<Rule["signal"]>;

const M = 60_000;
const T = Date.UTC(2027, 0, 12, 13, 0);
const bar = (at: number, c: number): Bar => ({ at, o: c - 5, h: c + 10, l: c - 10, c, vol: 3 });
const candles = [bar(T, 100), bar(T + 5 * M, 110)];

describe("the candles of the chart", () => {
  it("are the closed ones and the one being made, with the quote inside it", () => {
    const open = [bar(T + 10 * M, 120)];
    expect(joined({ candles, open, minutes: 5 }, null)).toEqual([...candles, ...open]);
    const at = T + 6 * M;
    expect(joined({ candles, open, minutes: 5 }, { price: 135, at }).at(-1)).toEqual({ at: T + 10 * M, o: 115, h: 135, l: 110, c: 135, vol: 3 });
    expect(joined({ candles, open, minutes: 5 }, { price: 105, at }).at(-1)).toMatchObject({ h: 130, l: 105, c: 105 });
    // The data handed over is left as it came.
    expect(open[0]!.c).toBe(120);
  });

  it("a quote opens the next candle, never changes a closed one", () => {
    const at = T + 5 * M + 200;
    expect(joined({ candles, open: [], minutes: 5 }, { price: 111, at })).toEqual([...candles, { at: T + 10 * M, o: 111, h: 111, l: 111, c: 111, vol: 0 }]);
    // The reader's last minute is late: that candle stays as it is.
    const late = bar(T + 10 * M, 120);
    expect(joined({ candles, open: [late], minutes: 5 }, { price: 90, at: T + 10 * M + 50 })).toEqual([...candles, late, { at: T + 15 * M, o: 90, h: 90, l: 90, c: 90, vol: 0 }]);
    expect(joined({ candles, open: [], minutes: 5 }, { price: 90, at: T + 4 * M })).toEqual(candles);
    expect(joined({ candles: [], open: [], minutes: 5 }, null)).toEqual([]);
  });

  it("finds the candle of a moment", () => {
    // Each covers from its opening up to, and without, its close.
    expect(barAt(candles, 5, T - 5 * M)).toBe(0);
    expect(barAt(candles, 5, T - 1)).toBe(0);
    expect(barAt(candles, 5, T)).toBe(1);
    expect(barAt(candles, 5, T + 5 * M)).toBeNull();
    expect(barAt(candles, 5, T - 6 * M)).toBeNull();
    // Nothing traded then: a gap.
    expect(barAt([candles[0]!, bar(T + 60 * M, 1)], 5, T + 20 * M)).toBeNull();
  });

  it("gives room to a stop that is near, not to one that would flatten the candles", () => {
    expect(fits([100, 200], [90, 150, null])).toEqual([90, 200]);
    expect(fits([100, 200], [90, 5000])).toEqual([90, 200]);
    expect(fits([100, 200], [])).toEqual([100, 200]);
  });
});

describe("the trades of the chart", () => {
  const signal = (x: Partial<Signal>): Signal => ({ side: 1, signalAt: T, entry: 100, stop: 90, target: 120, result: null, ...x });
  const done = { at: T + M, price: 95, why: "stop" };
  const rule = (method: string, x: Signal | null, more: Partial<Rule> = {}): Rule => ({ method, name: method, asset: "WIN", watch: false, signal: x, ...more });
  const gold = { signalAt: T, side: -1 as const, entry: 3600, stop: 3610, skipped: null, result: null };
  const live = (gray: string | null, rules: Rule[], bees: Simulated["gold"]["bees"] = []): Simulated => ({ signals: { assets: [{ asset: "WIN", gray }], rules }, gold: { gray, bees }, suggested: [] });

  it("team first, open before finished, newest first", () => {
    const rules = [
      rule("vigiada", signal({ signalAt: T + 9 * M }), { watch: true }),
      rule("velha", signal({ result: done, signalAt: T + 2 * M })),
      rule("aberta", signal({})),
      rule("nova", signal({ signalAt: T + M })),
      rule("quieta", null),
      rule("dolar", signal({}), { asset: "WDO" }),
    ];
    expect(tradesOf(live(null, rules), "WIN").map((t) => [t.name, t.team])).toEqual([["nova", true], ["aberta", true], ["velha", true], ["vigiada", false]]);
  });

  it("without a live quote only the finished ones are told", () => {
    const rules = [rule("aberta", signal({})), rule("fim", signal({ result: done })), rule("sem fim", signal({ result: { ...done, why: "sem dados" } }))];
    expect(tradesOf(live("Sem cotação", rules), "WIN").map((t) => [t.name, t.end])).toEqual([["fim", { at: T + M, price: 95 }], ["sem fim", null]]);
  });

  it("waits for the price of the entry", () => {
    expect(tradesOf(live(null, [rule("aberta", signal({ entry: null }))]), "WIN")).toEqual([]);
  });

  it("the accepted signals of the AIs come first, as a region until the price touches it", () => {
    const s = { id: 4, name: "Claude", market: "WIN" as const, at: T, side: -1 as const, low: 104, high: 105, stop: 110, target: 95, touched: null, end: null };
    const touched = { at: T + M, price: 104.5 };
    const got = tradesOf({ ...live(null, [rule("aberta", signal({}))]), suggested: [s, { ...s, id: 5, touched }, { ...s, id: 6, touched, end: { at: T + 2 * M, price: 95 } }, { ...s, id: 7, end: { at: T + 2 * M, price: null } }] }, "WIN");
    expect(got.map((t) => [t.key, t.entry, t.zone, t.open])).toEqual([["ia5", 104.5, undefined, true], ["ia4", 104, [104, 105], true], ["aberta" + T, 100, undefined, true], ["ia6", 104.5, undefined, false]]);
  });

  it("gold: the bees' own, without those not taken", () => {
    const bee = { rule: "r", name: "Ouro", position: gold, last: [{ ...gold, signalAt: T - M, result: { at: T, price: 3590 } }, { ...gold, skipped: "limite" }] };
    const got = tradesOf(live(null, [], [bee]), "XAU");
    expect(got.map((t) => [t.at, t.entry, t.stop, t.target, t.end?.price])).toEqual([[T, 3600, 3610, null, undefined], [T - M, 3600, 3610, null, 3590]]);
    expect(tradesOf(live("Fechado", [], [bee]), "XAU").map((t) => t.at)).toEqual([T - M]);
  });
});
