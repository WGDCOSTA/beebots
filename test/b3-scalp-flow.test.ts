import { describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { FlowBuilder, packFlow, unpackFlow, type Flow, type Step } from "../src/b3/scalp/flow.js";
import { readTrades } from "../src/b3/scalp/trades.js";
import { trade, tradesZip } from "./b3-scalp-util.js";

type T = [ms: number, price: number, q: number, buyer: number, seller: number];
const T0 = b3Time("2026-12-22", "10:00");
function flow(rows: T[], asset: "WIN" | "WDO" = "WIN"): Flow {
  const b = new FlowBuilder("WING27", "2026-12-22", asset);
  b.begin();
  for (const [ms, price, q, buyer, seller] of rows) b.trade({ ts: T0 + ms, price, q, buyer, seller });
  return b.end();
}
const of = (f: Flow, broker: number): Partial<Step> => f.steps.find((s) => s.broker === broker) ?? {};
const sum = (f: Flow, k: "buyHit" | "sellHit" | "buyRest" | "sellRest") => f.steps.reduce((a, s) => a + s[k], 0);

describe("who hit the market", () => {
  it("one broker against many is the aggressor", () => {
    const f = flow([[0, 100, 10, 8, 3], [0, 100, 10, 8, 85], [0, 100, 10, 8, 39]]);
    expect(of(f, 8)).toMatchObject({ at: T0, buyHit: 30, orders: 1, sellRest: 0 });
    for (const b of [3, 85, 39]) expect(of(f, b)).toMatchObject({ sellRest: 10, sellHit: 0, orders: 0 });
    expect(f.sure).toBe(1);
    const sold = flow([[0, 100, 10, 3, 8], [0, 100, 10, 85, 8]]);
    expect(of(sold, 8)).toMatchObject({ sellHit: 20, buyHit: 0 });
    expect(of(sold, 3)).toMatchObject({ buyRest: 10 });
  });

  it("a tie follows the last price change", () => {
    const f = flow([[0, 100, 1, 3, 85], [5, 105, 2, 3, 85], [9, 105, 4, 3, 85], [12, 100, 7, 3, 85]]);
    expect(of(f, 3)).toMatchObject({ buyHit: 6, buyRest: 7 });
    expect(of(f, 85)).toMatchObject({ sellRest: 6, sellHit: 7 });
    expect(f.sure).toBe(0);
  });

  it("before any price change, a tie has no aggressor", () => {
    const f = flow([[0, 100, 5, 3, 85]]);
    expect(f.steps).toEqual([]);
    expect(f.sure).toBe(0);
  });

  it("joins trades of the same millisecond only", () => {
    const pair = (ms: number): T[] => [[ms, 100, 10, 8, 3], [ms, 100, 10, 8, 85]];
    expect(of(flow([...pair(0), ...pair(1)]), 8)).toMatchObject({ orders: 2, buyHit: 40 });
  });

  it("keeps steps of ten seconds, in order", () => {
    const pair = (ms: number, b: number): T[] => [[ms, 100, 10, b, 3], [ms, 100, 10, b, 39]];
    const f = flow([...pair(9_999, 85), ...pair(9_999, 8), ...pair(10_000, 8)]);
    expect(f.steps.filter((s) => s.orders).map((s) => [s.at - T0, s.broker])).toEqual([[0, 8], [0, 85], [10_000, 8]]);
  });

  it("a sweep crosses six ticks", () => {
    const up = (to: number): T[] => [[0, 100, 10, 8, 3], [0, to, 5, 8, 85]];
    expect(flow(up(130)).sweeps).toEqual([{ ts: T0, broker: 8, side: 1, q: 15, from: 100, to: 130 }]);
    expect(flow(up(125)).sweeps).toEqual([]);
    expect(flow([[0, 130, 1, 3, 8], [0, 100, 1, 85, 8]]).sweeps).toMatchObject([{ side: -1, from: 130, to: 100 }]);
    // Against the side that hits, it is not a sweep.
    expect(flow([[0, 130, 1, 8, 3], [0, 100, 1, 8, 85]]).sweeps).toEqual([]);
  });

  it("big orders by asset", () => {
    const one = (q: number): T[] => [[0, 100, q - 1, 8, 3], [0, 100, 1, 8, 85]];
    expect(of(flow(one(100)), 8).bigBuy).toBe(100);
    expect(of(flow(one(99)), 8).bigBuy).toBe(0);
    expect(of(flow(one(20), "WDO"), 8).bigBuy).toBe(20);
    expect(of(flow(one(19), "WDO"), 8).bigBuy).toBe(0);
    expect(of(flow([[0, 100, 99, 3, 8], [0, 100, 1, 85, 8]]), 8)).toMatchObject({ bigSell: 100, bigBuy: 0 });
  });

  const lines = (extra: string[] = []) => [
    trade("100000000", "100,000", 10, 1, { buyer: 8, seller: 3 }), trade("100000000", "100,000", 10, 2, { buyer: 8, seller: 85 }),
    ...extra,
    trade("100011000", "105,000", 7, 5, { buyer: 3, seller: 85 }),
  ];
  const read = async (l: string[]) => {
    const b = new FlowBuilder("WING27", "2026-12-22", "WIN");
    const ticks = await readTrades(tradesZip(l), "WING27", "2026-12-22", b);
    return { ticks, flow: b.end() };
  };
  it("a cancelled trade is not counted, nor anything twice", async () => {
    const clean = await read(lines());
    const cancelled = [trade("100005000", "200,000", 50, 9, { buyer: 39, seller: 8 }), trade("100006000", "200,000", 50, 9, { action: 2 })];
    const other = await read(lines(cancelled));
    expect(other.flow).toEqual(clean.flow);
    expect(sum(clean.flow, "buyHit")).toBe(27);
  });
  it("without a listener gives the same ticks, and asks for the brokers only with one", async () => {
    expect(await readTrades(tradesZip(lines()), "WING27", "2026-12-22")).toEqual((await read(lines())).ticks);
  });

  it("hits and rests add up, and the file comes back the same", () => {
    let x = 3;
    const n = (k: number) => (x = (x * 48271) % 2147483647) % k;
    const f = flow(Array.from({ length: 3000 }, (_, i): T => [Math.floor(i / 3) * 40, 100 + 5 * n(12), 1 + n(60), [3, 8, 85, 39][n(4)]!, [3, 8, 85, 39][n(4)]!]));
    expect(sum(f, "buyHit")).toBe(sum(f, "sellRest"));
    expect(sum(f, "sellHit")).toBe(sum(f, "buyRest"));
    expect(f.sweeps.length).toBeGreaterThan(0);
    expect(unpackFlow(packFlow(f))).toEqual(f);
    expect(() => unpackFlow(packFlow(f).subarray(0, 60))).toThrow();
  });
});
