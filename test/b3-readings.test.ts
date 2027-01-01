import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { readingOdds, Readings } from "../src/b3/stats/readings.js";
import type { Reading } from "../src/b3/stats/tape.js";
import { B3Store, type ReadingRow } from "../src/b3/store.js";

const SECOND = 1000;
const MINUTE = 60_000;
const WALL: Reading = { id: "parede", name: "Lote muito acima dos outros no book", text: "500 contratos", side: -1 };

describe("the readings kept with what the price did next", () => {
  let store: B3Store;
  let readings: Readings;
  let now: number;
  let price: number | null;
  /** One look a second, up to `ms` from now. */
  const pass = (ms: number, seen: Reading[]) => {
    for (const end = now + ms; now < end; ) {
      now += SECOND;
      readings.tick("WIN", "WING27", price, seen);
    }
  };
  const rows = () => store.readings("WIN");
  beforeEach(() => {
    store = new B3Store(":memory:");
    now = b3Time("2027-01-12", "11:00");
    price = 168000;
    readings = new Readings(store, () => now);
  });
  afterEach(() => store.close());

  it("starts two seconds after it is seen, so that its own move does not count", () => {
    pass(SECOND, [WALL]);
    expect(rows()).toEqual([]);
    price = 167900;
    pass(2 * SECOND, [WALL]);
    expect(rows()).toMatchObject([{ asset: "WIN", symbol: "WING27", date: "2027-01-12", id: "parede", side: -1, text: "500 contratos", price: 167900, after: { 1: null, 5: null, 15: null, 30: null } }]);
  });
  it("keeps the points in favour after 1, 5, 15 and 30 minutes", () => {
    pass(3 * SECOND, [WALL]);
    price = 167950;
    pass(MINUTE, []);
    price = 168100;
    pass(4 * MINUTE, []);
    pass(25 * MINUTE, []);
    expect(rows()).toMatchObject([{ after: { 1: 50, 5: -100, 15: -100, 30: -100 } }]);
  });
  it("counts a reading that flickers once, and again after a minute away", () => {
    for (let i = 0; i < 20; i++) pass(5 * SECOND, i % 2 ? [] : [WALL]);
    expect(rows()).toHaveLength(1);
    pass(61 * SECOND, []);
    pass(3 * SECOND, [WALL]);
    expect(rows()).toHaveLength(2);
  });
  it("tells the two sides apart, and leaves out a reading without a side", () => {
    pass(3 * SECOND, [WALL, { ...WALL, side: 1 }, { ...WALL, id: "ritmo", side: 0 }]);
    expect(rows().map((r) => [r.id, r.side])).toEqual([["parede", -1], ["parede", 1]]);
  });
  it("does not guess a price that was not there", () => {
    price = null;
    pass(20 * SECOND, [WALL]);
    price = 168000;
    pass(10 * SECOND, [WALL]);
    expect(rows()).toEqual([]);
    pass(61 * SECOND, []);
    pass(3 * SECOND, [WALL]);
    price = null;
    pass(2 * MINUTE, []);
    price = 167000;
    pass(4 * MINUTE, []);
    expect(rows()).toMatchObject([{ after: { 1: null, 5: 1000 } }]);
  });
  it("goes on after the engine is opened again", () => {
    pass(3 * SECOND, [WALL]);
    readings = new Readings(store, () => now);
    price = 167990;
    pass(MINUTE, []);
    expect(rows()).toMatchObject([{ after: { 1: 10 } }]);
  });
  it("keeps the file between openings", () => {
    const dir = mkdtempSync(join(tmpdir(), "b3-"));
    try {
      const a = new B3Store(join(dir, "b3.sqlite"));
      readings = new Readings(a, () => now);
      pass(3 * SECOND, [WALL]);
      a.prune(now + 400 * 86_400_000);
      a.close();
      const b = new B3Store(join(dir, "b3.sqlite"));
      expect(b.readings("WIN")).toHaveLength(1);
      expect(b.readings("WDO")).toEqual([]);
      b.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the odds of the readings", () => {
  const row = (day: number, minute: number, points: number | null, x: Partial<ReadingRow> = {}): ReadingRow => {
    const date = `2027-${String(1 + Math.floor(day / 28)).padStart(2, "0")}-${String(1 + (day % 28)).padStart(2, "0")}`;
    return { asset: "WIN", symbol: "WING27", date, id: "parede", side: 1, at: b3Time(date, "10:00") + minute * MINUTE, price: 168000, text: "", after: { 1: points, 5: points, 15: points, 30: points }, ...x };
  };
  const wall = (rows: ReadingRow[]) => readingOdds(rows, "WIN").rows.find((r) => r.kind === "parede")!;
  /** `days` sessions with `each` readings, 30 minutes apart, of which `won` go the right way. */
  const month = (days: number, each: number, won: number) => Array.from({ length: days }, (_, d) => Array.from({ length: each }, (_, i) => row(d, 30 * i, i < won ? 10 : -10))).flat();

  it("has every reading, also those never seen", () => {
    const o = readingOdds([], "WDO");
    expect(o).toMatchObject({ sessions: 0, enough: 20, since: null });
    expect(o.rows.map((r) => r.kind)).toEqual(["fila", "parede", "ritmo", "lotes", "varrida"]);
    expect(o.rows[0]).toMatchObject({ n: 0, after: { 1: null, 30: null } });
  });
  it("counts the cases that moved, and the mean of all", () => {
    const w = wall([row(0, 0, 20), row(0, 30, -5), row(0, 60, 0), row(0, 90, null)]);
    expect(w.n).toBe(4);
    expect(w.after[5]).toMatchObject({ n: 2, share: 0.5, points: 5 });
  });
  it("does not count twice what the price did once", () => {
    const w = wall([row(0, 0, 10), row(0, 2, 10), row(0, 6, 10), row(0, 31, 10)]);
    expect([w.after[1]!.n, w.after[5]!.n, w.after[15]!.n, w.after[30]!.n]).toEqual([4, 3, 2, 2]);
  });
  it("says nothing before twenty sessions, however good it looks", () => {
    expect(wall(month(19, 10, 9)).after[5]).toMatchObject({ share: 0.9, beyondLuck: false });
    expect(wall(month(20, 10, 9)).after[5]).toMatchObject({ share: 0.9, beyondLuck: true });
    expect(wall(month(20, 1, 1)).after[5]).toMatchObject({ n: 20, beyondLuck: false });
  });
  it("is not fooled by a few days that went one way", () => {
    // 60% of 400, which luck alone would rarely give; but 4 days in 20 hold all of it.
    const rows = month(20, 20, 10).map((r) => (Number(r.date.slice(-2)) <= 4 ? { ...r, after: { 1: 10, 5: 10, 15: 10, 30: 10 } } : r));
    const a = wall(rows).after[5]!;
    expect(a.share).toBeCloseTo(0.6);
    expect(a.beyondLuck).toBe(false);
    expect(a.luck).toBeGreaterThan(0.1);
  });
});
