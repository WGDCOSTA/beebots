import { describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import type { C } from "../src/b3/scalp/candles.js";
import { METHODS } from "../src/b3/scalp/setups.js";
import { decidedDay } from "../src/b3/scalp/decided.js";

const MIN5 = 300_000;
const make = (date: string, closes: number[]): C[] => {
  const t = b3Time(date, "09:00");
  return closes.map((c, i) => {
    const o = closes[i - 1] ?? c;
    return { ts: t + i * MIN5, end: t + (i + 1) * MIN5, o, h: Math.max(o, c) + 50, l: Math.min(o, c) - 50, c, vol: 10, vwap: c };
  });
};
const DATES = ["2026-12-10", "2026-12-11", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21"];
/** Quiet days that end where they began. */
const PAST = DATES.flatMap((d) => make(d, Array.from({ length: 110 }, (_, i) => 160_000 + 5 * Math.round(100 * Math.sin((i * 2 * Math.PI) / 109)))));
/** Flat until 12:00, then away. */
const today = (side: number) => make("2026-12-22", Array.from({ length: 110 }, (_, i) => 160_000 + side * Math.max(0, i - 36) * 60));
const orders = (past: C[], candles: C[], tick = 5) => {
  const s = decidedDay.start(past, tick);
  return candles.map((c, i) => s.next(c, i, true));
};
const mirror = (c: C): C => ({ ...c, o: 320_000 - c.o, h: 320_000 - c.l, l: 320_000 - c.h, c: 320_000 - c.c, vwap: 320_000 - c.vwap });

describe("the day that has made up its mind", () => {
  it("is one of the methods, made from the old years", () => {
    expect(METHODS).toContain(decidedDay);
    expect(decidedDay).toMatchObject({ id: "dia-decidido", hold: Infinity, fromOld: true });
  });
  it("buys a day that runs up and only at the half hours, from 10:00 to 15:30", () => {
    const day = today(1);
    const got = orders(PAST, day);
    const at = got.flatMap((o, i) => (o ? [day[i]!.end] : []));
    expect(at.length).toBeGreaterThan(2);
    for (const t of at) {
      expect(t % 1_800_000).toBe(0);
      expect(t).toBeGreaterThanOrEqual(b3Time("2026-12-22", "10:00"));
      expect(t).toBeLessThanOrEqual(b3Time("2026-12-22", "15:30"));
    }
    for (const o of got) if (o) expect(o).toMatchObject({ side: 1, level: null, target: { short: Infinity, long: Infinity } });
  });
  it("sells the same day upside down, at the same times", () => {
    const up = orders(PAST, today(1));
    const down = orders(PAST.map(mirror), today(1).map(mirror));
    expect(down.map((o) => o && -o.side)).toEqual(up.map((o) => o && o.side));
  });
  it("stops at half of the usual day, and never beyond R$ 1.000 a contract", () => {
    const day = today(1);
    const i = orders(PAST, day).findIndex(Boolean);
    // The quiet days go from 159.450 to 160.550: 1.100 points.
    expect(day[i]!.c - orders(PAST, day)[i]!.stop).toBeCloseTo(550, 0);
    const wild = PAST.map((c, k) => (k % 110 === 50 ? { ...c, h: c.h + 40_000 } : c));
    for (const [k, o] of orders(wild, make("2026-12-22", Array.from({ length: 110 }, (_, n) => 160_000 + n * 900))).entries()) if (o) expect(160_000 + k * 900 - o.stop).toBe(5000);
  });
  it("says nothing on a quiet day, nor before it has seen six sessions", () => {
    expect(orders(PAST, today(0)).some(Boolean)).toBe(false);
    expect(orders(PAST.slice(-5 * 110), today(1)).some(Boolean)).toBe(false);
    expect(orders([], today(1)).some(Boolean)).toBe(false);
  });
});
