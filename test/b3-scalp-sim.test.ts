import { describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { fromBars, fromTicks, type C, type Day } from "../src/b3/scalp/candles.js";
import { simulate, single, type Method, type Order, type Target } from "../src/b3/scalp/sim.js";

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
const run = (d: Day, orders: Record<number, Order | null>, target: Target = "curto", x: 1 | 2 = 1) => simulate(method(orders), [d], target, x);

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

  describe("a change of contract", () => {
    const two = () => day([[0, 100000], [60, 100000], [120, 100010], [180, 100000]]);
    const next = (d: Day, date: string, symbol: string, up: number, gap?: number): Day => ({
      ...d, date, symbol, price: d.price.map((p) => p + up), candles: d.candles.map((c) => ({ ...c, o: c.o + up, h: c.h + up, l: c.l + up, c: c.c + up, vwap: c.vwap + up })), gap,
    });
    const watch = (seen: C[][]): Method => ({ id: "x", name: "x", warmup: 0, start: (past) => (seen.push(past), { next: () => null }) });

    it("without a gap, a new contract starts from nothing", () => {
      const seen: C[][] = [];
      simulate(watch(seen), [two(), next(two(), "2026-12-23", "WINJ27", 20)], "curto");
      expect(seen[1]).toEqual([]);
    });
    it("with a gap, the past moves to the new contract's prices", () => {
      const seen: C[][] = [];
      const first = two();
      simulate(watch(seen), [first, next(two(), "2026-12-23", "WINJ27", 20, 20), next(two(), "2026-12-24", "WINM27", 50, 30)], "curto");
      const c = first.candles[2]!;
      expect(seen[1]).toHaveLength(4);
      expect(seen[1]![2]).toEqual({ ...c, o: c.o + 20, h: c.h + 20, l: c.l + 20, c: c.c + 20, vwap: c.vwap + 20 });
      // Two changes add up, and the days themselves stay as they were.
      expect(seen[2]!.map((x) => x.c - 50)).toEqual([...first.candles, ...first.candles].map((x) => x.c));
      expect(first.candles[2]!.c).toBe(100010);
    });
    it("a gap means nothing while the contract is the same", () => {
      const seen: C[][] = [];
      simulate(watch(seen), [two(), { ...two(), date: "2026-12-23", gap: 20 }], "curto");
      expect(seen[1]![0]!.c).toBe(100000);
    });
    it("a rule sees no jump", () => {
      // Needs yesterday, and buys whenever the price is over the average of all it has seen.
      const m: Method = { id: "x", name: "x", warmup: 5, start: (past) => {
        const all = [...past];
        return { next: (c) => (all.push(c), c.c > all.reduce((a, x) => a + x.c, 0) / all.length ? buy({ stop: c.c - 100 }) : null) };
      } };
      const one = simulate(m, [two(), { ...two(), date: "2026-12-23" }], "curto");
      const joined = simulate(m, [two(), next(two(), "2026-12-23", "WINJ27", 2000, 2000)], "curto");
      expect(one.trades).toHaveLength(1);
      expect(joined.trades.map((t) => t.reais)).toEqual(one.trades.map((t) => t.reais));
      expect(joined.trades[0]!.entry).toBe(one.trades[0]!.entry + 2000);
    });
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

  it("short profit: leaves with the reais asked for, after fees, and never moves the stop", () => {
    // R$ 10 + R$ 0.50 of fees = 52.5 points, so 55.
    expect(run(day([[0, 100000], [70, 100065], [80, 99900]]), { 0: buy() }, "lucro10").trades[0]).toMatchObject({ why: "stop", exit: 99895 });
    const [t] = run(day([[0, 100000], [70, 100070]]), { 0: buy() }, "lucro10").trades;
    expect(t).toMatchObject({ why: "alvo", points: 55 });
    expect(t!.reais).toBeCloseTo(10.5);
    // The owner chose the profit, so even one smaller than twice the cost is taken.
    const small = run(day([[0, 100000], [70, 100045]]), { 0: buy() }, "lucro5");
    expect(small.trades[0]).toMatchObject({ points: 30 });
    expect(small.skippedCost).toBe(0);
  });

  describe("zero to zero", () => {
    // Entry at 100010 with the stop at 99900: the risk is 110 points.
    it("once the gain equals the risk, the stop goes where the fees are paid too", () => {
      const [t] = run(day([[0, 100000], [70, 100120], [80, 100020], [90, 99900]]), { 0: buy() }, "zero").trades;
      expect(t).toMatchObject({ why: "zero a zero", exit: 100015, points: 5 });
      expect(t!.reais).toBeCloseTo(0.5);
      expect(run(day([[0, 100000], [70, 100115], [80, 99900]]), { 0: buy() }, "zero").trades[0]).toMatchObject({ why: "stop", exit: 99895 });
    });
    it("or as soon as the gain leaves room for it", () => {
      expect(run(day([[0, 100000], [70, 100030], [80, 100020], [90, 99900]]), { 0: buy() }, "zerocedo").trades[0]).toMatchObject({ why: "zero a zero", exit: 100015 });
      expect(run(day([[0, 100000], [70, 100025], [80, 99900]]), { 0: buy() }, "zerocedo").trades[0]).toMatchObject({ why: "stop", exit: 99895 });
    });
    it("goes on to the long target, and mirrors for a sale", () => {
      expect(run(day([[0, 100000], [70, 100120], [80, 100030], [90, 100215]]), { 0: buy() }, "zero").trades[0]).toMatchObject({ why: "alvo", points: 200 });
      expect(run(day([[0, 100000], [70, 99970], [80, 99980], [90, 100100]]), { 0: buy({ side: -1, stop: 100100 }) }, "zerocedo").trades[0]).toMatchObject({ why: "zero a zero", exit: 99985, points: 5 });
    });
    it("a gap through the new stop still loses", () => {
      expect(run(day([[0, 100000], [70, 100120], [80, 99950]]), { 0: buy() }, "zero").trades[0]!.exit).toBe(99945);
    });
    it("in the mini dollar, two ticks pay the way out", () => {
      const d = fromTicks({ symbol: "WDOF27", date: DATE, ts: Float64Array.from([0, 70, 80], (s) => at("10:00", s)), price: Float64Array.from([5500, 5510, 5490]), vol: Float64Array.from([1, 1, 1]) }, "WDO", 1);
      expect(run(d, { 0: buy({ stop: 5493, target: { short: 20, long: 40 } }) }, "zero").trades[0]!.why).toBe("zero a zero");
    });
    it("with one-minute bars too, and a target under twice the cost is skipped", () => {
      expect(run(bars([[100000, 100000, 100000, 100000], [100000, 100130, 100000, 100125], [100125, 100125, 99990, 99990]]), { 0: buy() }, "zero").trades[0]).toMatchObject({ why: "zero a zero", exit: 100015 });
      expect(run(day([[0, 100000], [70, 100120]]), { 0: buy({ target: { short: 10, long: 30 } }) }, "zero").skippedCost).toBe(1);
    });
  });

  /** Entry at 100010 with the stop at 99900: the risk is 110 points, so the stop follows from 100120 on. */
  const ride: Array<[number, number]> = [[0, 100000], [70, 100100], [130, 100090], [190, 100150], [220, 100140], [250, 100200], [260, 100160]];
  it("surf: the stop follows the last two candles once the gain equals the risk", () => {
    const [t] = run(day([...ride, [310, 100100], [370, 100000]]), { 0: buy() }, "surf").trades;
    // Closed candles 100140-100150 and 100160-100200: the stop goes to 100135, one second after 10:05.
    expect(t).toMatchObject({ why: "stop móvel", exit: 100095, out: at("10:05", 10) });
    // Below the risk nothing moves.
    expect(run(day([[0, 100000], [70, 100100], [130, 100090], [190, 100000], [250, 99900]]), { 0: buy() }, "surf").trades[0]).toMatchObject({ why: "stop", exit: 99895 });
  });

  it("surf: the new stop only exists one second after the close", () => {
    expect(run(day([...ride, [300.5, 100100], [300.8, 100200], [370, 100130]]), { 0: buy() }, "surf").trades[0]).toMatchObject({ exit: 100125, out: at("10:06", 10) });
  });

  it("surf: climbs with the market, and mirrors for a sale", () => {
    const rows: Array<[number, number]> = [...ride, [310, 100300], [370, 100290], [430, 100290], [490, 100290]];
    const sold = rows.map(([t, p]) => [t, 200000 - p] as [number, number]);
    const [b] = run(day([...rows, [550, 100200]]), { 0: buy() }, "surf").trades;
    const [s] = run(day([...sold, [550, 99800]]), { 0: buy({ side: -1, stop: 100100 }) }, "surf").trades;
    expect(b).toMatchObject({ why: "stop móvel", exit: 100195 });
    expect(s!.points).toBe(b!.points);
  });

  it("surf: what the price did before the entry does not count as gain", () => {
    // The candle of the entry had reached 100300 before the order existed; counting it would bring the stop to 99995.
    const d = day([[0, 100000], [60.5, 100300], [60.8, 100000], [70, 100050], [130, 100040], [190, 99990], [250, 99900]]);
    expect(run(d, { 0: buy({ level: 100050 }) }, "surf").trades[0]).toMatchObject({ entry: 100060, why: "stop", exit: 99895 });
  });

  it("surf: rides past 20 candles, ignores the method's own exit and is flat before the close", () => {
    const up = Array.from({ length: 480 }, (_, i): [number, number] => [i * 60 + 5, 100000 + i * 10]);
    const [t] = simulate(method({ 0: buy() }, { exit: () => true }), [day(up)], "surf").trades;
    expect(t).toMatchObject({ why: "fechamento", out: at("18:10") });
  });

  it("surf: a random entry follows the market in the same way", () => {
    const d = day([...ride, [310, 100100], [370, 100000]]);
    const [t] = run(d, { 0: buy() }, "surf").trades;
    expect(single(d, at("10:01", 1), { ...buy(), stop: 100 }, "surf", d.closeMs)).toMatchObject({ entry: t!.entry, exit: t!.exit, why: t!.why, out: t!.out });
  });

  it("surf works with one-minute bars too", () => {
    const flat: [number, number, number, number] = [100000, 100000, 100000, 100000];
    const d = bars([flat, [100000, 100060, 99990, 100050], [100050, 100200, 100040, 100190], [100190, 100260, 100180, 100250], [100250, 100255, 100000, 100010]]);
    // After the bar that ends at 100250, the stop goes behind the lows of 100040 and 100180.
    expect(run(d, { 0: buy() }, "surf").trades[0]).toMatchObject({ why: "stop móvel", exit: 100030 });
  });
});
