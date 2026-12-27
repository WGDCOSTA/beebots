import { describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { fromBars, fromTicks, type Day } from "../src/b3/scalp/candles.js";
import { simulate, type Method, type Order } from "../src/b3/scalp/sim.js";

const DATE = "2026-12-22";
const at = (time: string, s = 0) => b3Time(DATE, time) + s * 1000;
/** Prices as [seconds after 10:00, price]. One-minute candles. */
const day = (rows: Array<[number, number]>, start = "10:00"): Day =>
  fromTicks({ symbol: "WING27", date: DATE, ts: Float64Array.from(rows, (r) => at(start, r[0])), price: Float64Array.from(rows, (r) => r[1]), vol: Float64Array.from(rows, () => 1) }, "WIN", 1);
const bars = (rows: Array<[number, number, number, number]>): Day =>
  fromBars("WING27", DATE, rows.map(([o, h, l, c], i) => ({ ts: at("10:00", i * 60), o, h, l, c, vol: 1, trades: 1 })), "WIN", 1);

const buy = (o: Partial<Order> = {}): Order => ({ side: 1, level: null, stop: 99900, target: { short: 100, long: 200 }, breakeven: 100, candles: 5, ...o });
/** Gives these orders at the close of these candles. */
const method = (orders: Record<number, Order | null>, more: Partial<Method> & { exit?: (i: number) => boolean } = {}): Method => ({
  id: "x", name: "x", warmup: 0, ...more,
  start: () => {
    let now = -1;
    return { next: (_c, i) => ((now = i), orders[i]), exit: more.exit ? () => more.exit!(now) : undefined };
  },
});
const run = (d: Day, orders: Record<number, Order | null>, target: "curto" | "longo" = "curto", x: 1 | 2 = 1) => simulate(method(orders), [d], target, x);

describe("scalp simulator", () => {
  it("pays spread, slippage and fees", () => {
    const [t] = run(day([[0, 100000], [90, 99900]]), { 0: buy() }).trades;
    expect(t).toMatchObject({ side: 1, entry: 100010, exit: 99895, points: -115, why: "stop", in: at("10:01", 1), out: at("10:01", 30) });
    expect(t!.reais).toBeCloseTo(-23.5);
    const [s] = run(day([[0, 100000], [90, 100100]]), { 0: buy({ side: -1, stop: 100100 }) }).trades;
    expect(s).toMatchObject({ side: -1, entry: 99990, exit: 100105, points: -115 });
  });

  it("doubles ticks and fees", () => {
    const [t] = run(day([[0, 100000], [90, 99900]]), { 0: buy() }, "curto", 2).trades;
    expect(t).toMatchObject({ entry: 100020, exit: 99890, points: -130 });
    expect(t!.reais).toBeCloseTo(-27);
  });

  it("has no order until one second after the close", () => {
    const o = { 0: buy({ level: 100050 }) };
    expect(run(day([[0, 100000], [60.5, 100050], [60.7, 100000], [170, 100000]]), o).trades).toEqual([]);
    expect(run(day([[0, 100000], [61.5, 100050], [61.7, 100000], [170, 99900]]), o).trades[0]).toMatchObject({ entry: 100060, in: at("10:01", 1.5) });
  });

  it("enters at the market if the level was already passed, and at the traded price on a jump", () => {
    const o = { 0: buy({ level: 100050 }) };
    expect(run(day([[0, 100000], [60.5, 100070], [170, 99900]]), o).trades[0]).toMatchObject({ entry: 100080, in: at("10:01", 1) });
    expect(run(day([[0, 100000], [70, 100090], [170, 99900]]), o).trades[0]).toMatchObject({ entry: 100100 });
  });

  it("the target must be traded through", () => {
    expect(run(day([[0, 100000], [70, 100110], [80, 99900]]), { 0: buy() }).trades[0]).toMatchObject({ why: "stop" });
    expect(run(day([[0, 100000], [70, 100115], [80, 99900]]), { 0: buy() }).trades[0]).toMatchObject({ why: "alvo", exit: 100110, points: 100 });
  });

  it("a gap through the stop exits at the traded price", () => {
    expect(run(day([[0, 100000], [70, 99800]]), { 0: buy() }).trades[0]).toMatchObject({ exit: 99795 });
    expect(run(bars([[100000, 100000, 100000, 100000], [100000, 100005, 99995, 100000], [99800, 99850, 99700, 99800]]), { 0: buy() }).trades[0]).toMatchObject({ exit: 99795 });
  });

  it("with bars, the stop comes first", () => {
    const flat: [number, number, number, number] = [100000, 100000, 100000, 100000];
    expect(run(bars([flat, flat, [100000, 100200, 99900, 100000]]), { 0: buy() }).trades[0]).toMatchObject({ why: "stop", exit: 99895 });
    // The bar that fills a waiting order also touches the stop: which came first is unknown.
    expect(run(bars([flat, [100000, 100200, 99900, 100200]]), { 0: buy({ level: 100050 }) }).trades[0]).toMatchObject({ entry: 100060, why: "stop" });
    // It never gets its target in that bar either.
    expect(run(bars([flat, [100000, 100300, 100000, 100100], [100100, 100100, 99900, 99900]]), { 0: buy({ level: 100050 }) }).trades[0]).toMatchObject({ why: "stop" });
    // Entering at the opening leaves the whole bar to reach the target.
    expect(run(bars([flat, [100000, 100300, 99990, 100100]]), { 0: buy() }).trades[0]).toMatchObject({ why: "alvo" });
  });

  it("moves the stop to the entry in the long target only", () => {
    const d = () => day([[0, 100000], [70, 100110], [80, 100000], [90, 99900]]);
    expect(run(d(), { 0: buy() }, "longo").trades[0]).toMatchObject({ why: "stop", exit: 99995, points: -15 });
    expect(run(d(), { 0: buy() }, "curto").trades[0]).toMatchObject({ exit: 99895 });
    expect(run(day([[0, 100000], [70, 100215], [80, 99900]]), { 0: buy() }, "longo").trades[0]).toMatchObject({ why: "alvo", points: 200 });
  });

  it("leaves after 20 candles", () => {
    const d = day(Array.from({ length: 40 }, (_, i) => [i * 60, 100000 + (i % 2) * 5]));
    expect(run(d, { 0: buy() }).trades[0]).toMatchObject({ why: "tempo", out: at("10:21", 1) });
  });

  it("opens nothing in the last 30 minutes and is flat 15 minutes before the close", () => {
    const d = () => day(Array.from({ length: 60 }, (_, i) => [i * 60, 100000 + (i % 2) * 5]), "17:25");
    // Close at 18:25. Candle 29 closes at 17:55.
    expect(run(d(), { 29: buy() }).trades).toEqual([]);
    expect(run(d(), { 28: buy() }).trades).toHaveLength(1);
    const wait = run(day(Array.from({ length: 60 }, (_, i) => [i * 60, i > 29 ? 100060 : 100000]), "17:25"), { 28: buy({ level: 100050 }) });
    expect(wait.trades).toEqual([]);
    const five = fromTicks({ symbol: "WING27", date: DATE, ts: Float64Array.from({ length: 90 }, (_, i) => at("16:55", i * 60)), price: Float64Array.from({ length: 90 }, (_, i) => 100000 + (i % 2) * 5), vol: new Float64Array(90).fill(1) }, "WIN", 5);
    expect(run(five, { 10: buy() }).trades[0]).toMatchObject({ why: "fechamento", out: at("18:10") });
  });

  it("skips a target under twice the cost", () => {
    const r = run(day([[0, 100000], [70, 100200]]), { 0: buy({ target: { short: 30, long: 60 } }) });
    expect(r.trades).toEqual([]);
    expect(r.skippedCost).toBe(1);
  });

  it("holds one position at a time", () => {
    const r = run(day([[0, 100000], [130, 100005], [190, 99900], [250, 99900]]), { 0: buy(), 1: buy() });
    expect(r.trades).toHaveLength(1);
    expect(r.orders).toHaveLength(1);
  });

  it("an order dies when cancelled, replaced or old", () => {
    const rows: Array<[number, number]> = [[0, 100000], [60, 100000], [120, 100000], [180, 100000], [250, 100050], [310, 99900]];
    expect(run(day(rows), { 0: buy({ level: 100050 }) }).trades).toHaveLength(1);
    expect(run(day(rows), { 0: buy({ level: 100050 }), 2: null }).trades).toEqual([]);
    expect(run(day(rows), { 0: buy({ level: 100050 }), 2: buy({ level: 100500 }) }).trades).toEqual([]);
    expect(run(day(rows), { 0: buy({ level: 100050, candles: 2 }) }).trades).toEqual([]);
  });

  it("leaves at the market when the method says so", () => {
    const m = method({ 0: buy() }, { exit: (i) => i === 2 });
    const [t] = simulate(m, [day([[0, 100000], [60, 100000], [120, 100020], [185, 100020]])], "curto").trades;
    expect(t).toMatchObject({ why: "regra", exit: 100015, out: at("10:03", 1) });
  });

  it("waits for the indicators, and starts over with a new contract", () => {
    const seen: number[] = [];
    const m: Method = { id: "x", name: "x", warmup: 3, start: (past) => (seen.push(past.length), { next: () => buy() }) };
    const d = day([[0, 100000], [60, 100000], [120, 100000], [180, 100000]]);
    const r = simulate(m, [d, { ...d, date: "2026-12-23" }, { ...d, symbol: "WINJ27" }], "curto");
    expect(seen).toEqual([0, 4, 0]);
    expect(r.trades.map((t) => t.in)).toEqual([at("10:03", 1), at("10:01", 1), at("10:03", 1)]);
  });

  it("finds the same exits with and without the price index", () => {
    // Long enough for several index blocks.
    let p = 100000;
    let x = 7;
    const rows: Array<[number, number]> = Array.from({ length: 6000 }, (_, i) => ((x = (x * 1103515245 + 12345) % 2147483648), (p += (x % 3 - 1) * 5), [i * 0.5, p]));
    const d = day(rows);
    for (const o of [buy({ stop: p - 1e9 }), buy({ stop: 99960, target: { short: 40, long: 80 } }), buy({ side: -1, stop: 100040, target: { short: 40, long: 80 } })]) {
      const [t] = simulate(method({ 0: o }), [d], "curto").trades;
      const s = o.side;
      const from = rows.findIndex((r) => r[0] >= 61);
      const until = rows.findIndex((r) => r[0] > 21 * 60 + 1);
      const j = rows.findIndex((r, i) => i >= from - 1 && i < until && ((r[1] - o.stop) * s <= 0 || (r[1] - t!.entry) * s >= o.target.short + 5));
      if (j < 0) expect(t!.why).toBe("tempo");
      else expect(t!.out).toBe(at("10:00", rows[j]![0]));
    }
  });
});
