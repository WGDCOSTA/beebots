import { describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { fromBars, fromTicks } from "../src/b3/scalp/candles.js";
import type { Ticks } from "../src/b3/scalp/trades.js";
import type { Bar } from "../src/b3/types.js";

const DATE = "2026-12-22";
const at = (time: string, s = 0) => b3Time(DATE, time) + s * 1000;
const ticks = (rows: Array<[number, number, number]>, date = DATE): Ticks => ({
  symbol: "WING27", date, ts: Float64Array.from(rows, (r) => r[0]), price: Float64Array.from(rows, (r) => r[1]), vol: Float64Array.from(rows, (r) => r[2]),
});

describe("scalp candles", () => {
  it("aligns candles to the clock and skips empty ones", () => {
    const d = fromTicks(ticks([[at("09:02"), 100, 1], [at("09:06"), 105, 1], [at("09:16"), 90, 1]]), "WIN", 5);
    expect(d.candles.map((c) => c.ts)).toEqual([at("09:00"), at("09:05"), at("09:15")]);
    expect(d.candles[0]!.end).toBe(at("09:05"));
  });

  it("weighs the day's average price by volume", () => {
    const d = fromTicks(ticks([[at("09:00"), 100, 1], [at("09:00", 5), 110, 3], [at("09:01"), 100, 4]]), "WIN", 1);
    expect(d.candles.map((c) => c.vwap)).toEqual([107.5, 103.75]);
  });

  it("starts the average again each day", () => {
    fromTicks(ticks([[at("09:00"), 100, 1]]), "WIN", 1);
    const next = b3Time("2026-12-23", "09:00");
    expect(fromTicks(ticks([[next, 200, 1]], "2026-12-23"), "WIN", 1).candles[0]!.vwap).toBe(200);
  });

  it("gives the same candles from trades and from one-minute bars", () => {
    const rows: Array<[number, number, number]> = Array.from({ length: 600 }, (_, i) => [at("09:00", i * 3), 100 + ((i * 7) % 13), 1 + (i % 4)]);
    const bars = new Map<number, Bar>();
    for (const [ts, p, v] of rows) {
      const start = Math.floor(ts / 60_000) * 60_000;
      const b = bars.get(start);
      if (!b) bars.set(start, { ts: start, o: p, h: p, l: p, c: p, vol: v, trades: 1 });
      else Object.assign(b, { h: Math.max(b.h, p), l: Math.min(b.l, p), c: p, vol: b.vol + v });
    }
    for (const m of [1, 2, 5] as const) {
      const strip = (d: { candles: Array<{ vwap: number }> }) => d.candles.map(({ vwap: _, ...c }) => c);
      expect(strip(fromBars("WING27", DATE, [...bars.values()], "WIN", m))).toEqual(strip(fromTicks(ticks(rows), "WIN", m)));
    }
  });

  it("drops what comes before the opening and after the close", () => {
    const rows: Array<[number, number, number]> = [[at("08:59"), 100, 1], [at("18:24"), 101, 1], [at("18:25"), 102, 1], [at("18:31"), 103, 1]];
    const d = fromTicks(ticks(rows), "WIN", 5);
    expect(d.closeMs).toBe(at("18:25"));
    expect([...d.price]).toEqual([101]);
    expect(d.candles).toHaveLength(1);
    expect(fromBars("WING27", DATE, [{ ts: at("18:25"), o: 1, h: 1, l: 1, c: 1, vol: 1, trades: 1 }], "WIN", 1).candles).toEqual([]);
  });

  it("takes the close from the trades when the calendar has no rule", () => {
    const day = "2026-06-10";
    const d = fromBars("WINM26", day, [{ ts: b3Time(day, "09:00"), o: 1, h: 1, l: 1, c: 1, vol: 1, trades: 1 }, { ts: b3Time(day, "17:54"), o: 1, h: 1, l: 1, c: 1, vol: 1, trades: 1 }], "WIN", 1);
    expect(d.closeMs).toBe(b3Time(day, "17:55"));
  });

  it("ignores trades of the small hours when the calendar has no rule", () => {
    const day = "2027-04-30";
    const rows: Array<[number, number, number]> = [[b3Time(day, "01:48"), 90, 1], [b3Time(day, "09:00"), 100, 1], [b3Time(day, "09:01"), 101, 1]];
    expect([...fromTicks(ticks(rows, day), "WIN", 5).price]).toEqual([100, 101]);
    const bar = (ts: number) => ({ ts, o: 1, h: 1, l: 1, c: 1, vol: 1, trades: 1 });
    expect(fromBars("WINM27", day, rows.map((r) => bar(r[0])), "WIN", 1).candles.map((c) => c.ts)).toEqual([rows[1]![0], rows[2]![0]]);
  });
});
