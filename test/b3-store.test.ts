import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { B3Store } from "../src/b3/store.js";

const T0 = Date.UTC(2026, 11, 28, 12, 0);
const M = 60_000;
const b1 = { ts: T0, o: 160000, h: 160020, l: 159990, c: 160010, vol: 12, trades: 5 };
const b2 = { ts: T0 + M, o: 160010, h: 160050, l: 160000, c: 160045, vol: 10, trades: 4 };
const DAY = 86_400_000;

describe("B3Store", () => {
  let s: B3Store;
  beforeEach(() => {
    s = new B3Store(":memory:");
  });
  afterEach(() => s.close());

  it("stores a bar once and counts a changed one as revised", () => {
    expect(s.upsertBars("WING27", [b1, b2])).toEqual({ inserted: 2, revised: 0 });
    expect(s.upsertBars("WING27", [b1, { ...b2, c: b2.c + 5 }])).toEqual({ inserted: 0, revised: 1 });
    expect(s.bars("WING27", b1.ts, b2.ts + M)).toEqual([b1, { ...b2, c: b2.c + 5 }]);
    expect(s.bars("WING27", b1.ts, b2.ts)).toEqual([b1]);
    expect(s.bars("WINJ27", 0, Infinity)).toEqual([]);
  });

  it("keeps the day's first active contract", () => {
    expect(s.setActive("2026-12-28", "WIN", "WING27")).toBe("WING27");
    expect(s.setActive("2026-12-28", "WIN", "WINJ27")).toBe("WING27");
    expect(s.setActive("2026-12-29", "WIN", "WINJ27")).toBe("WINJ27");
    expect(s.active("2026-12-28")).toEqual({ WIN: "WING27" });
  });

  it("keeps the latest version of an instrument", () => {
    const i = { symbol: "WING27", root: "WIN" as const, kind: "win" as const, pointValue: 0.2, tickSize: 5, lot: 1, expiresAt: T0, limitLow: 150000, limitHigh: 170000 };
    expect(s.instrument("WING27")).toBeNull();
    s.upsertInstrument(i, T0);
    s.upsertInstrument({ ...i, limitHigh: null }, T0 + 1);
    expect(s.instrument("WING27")).toEqual({ ...i, limitHigh: null });
  });

  it("computes latency percentiles from buckets", () => {
    for (const ms of [50, 150, 150, 950]) s.addLatency("2026-12-28", ms);
    expect(s.latency("2026-12-28")).toEqual({ n: 4, p50: 200, p95: 1000 });
    expect(s.latency("2026-12-29")).toBeNull();
    s.addLatency("2026-12-30", 10 * M);
    expect(s.latency("2026-12-30")).toEqual({ n: 1, p50: M, p95: M });
  });

  it("rolls back a failed transaction", () => {
    expect(() =>
      s.transaction(() => {
        s.upsertBars("WING27", [b1]);
        throw new Error("x");
      }),
    ).toThrow("x");
    expect(s.lastBarTs("WING27")).toBeNull();
  });

  it("remembers each reader's sequence", () => {
    expect(s.lastSeq("a")).toBe(0);
    s.setSeq("a", 7);
    expect([s.lastSeq("a"), s.lastSeq("b")]).toEqual([7, 0]);
  });

  it("counts rejects and prunes the old ones, never bars", () => {
    s.upsertBars("WING27", [b1]);
    s.reject({ ts: T0, kind: "bar", symbol: "WING27", reason: "bad_bar" });
    s.reject({ ts: T0 + 6 * DAY, kind: "bar", symbol: "WING27", reason: "bad_bar" });
    expect(s.rejects(0)).toEqual([{ kind: "bar", reason: "bad_bar", n: 2 }]);
    s.prune(T0 + 8 * DAY);
    expect(s.rejects(0)).toEqual([{ kind: "bar", reason: "bad_bar", n: 1 }]);
    expect(s.lastBarTs("WING27")).toBe(T0);
  });

  it("counts coverage in Brasilia days", () => {
    const night = Date.UTC(2026, 11, 29, 1, 0); // 22:00 on the 28th
    s.upsertBars("PETR4", [b1, { ...b1, ts: night }, { ...b1, ts: T0 + DAY }]);
    expect(s.coverage()).toEqual([{ symbol: "PETR4", first: T0, last: T0 + DAY, bars: 3, days: 2 }]);
  });

  it("survives reopening", () => {
    const dir = mkdtempSync(join(tmpdir(), "b3-"));
    try {
      const path = join(dir, "sub", "b3.sqlite");
      const a = new B3Store(path);
      a.upsertBars("WING27", [b1]);
      a.close();
      const b = new B3Store(path);
      expect(b.lastBarTs("WING27")).toBe(b1.ts);
      b.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
