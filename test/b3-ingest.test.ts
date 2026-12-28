import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Ingest } from "../src/b3/ingest.js";
import { B3Store } from "../src/b3/store.js";

const T0 = Date.UTC(2026, 11, 28, 15, 0); // 12:00 in Brasilia
const M = 60_000;
const NOW = T0 + 10 * M;
const bar = (ts: number, x: object = {}) => ({ ts, o: 160000, h: 160020, l: 159990, c: 160010, vol: 12, trades: 5, ...x });

describe("Ingest", () => {
  let store: B3Store;
  let ing: Ingest;
  let seq: number;

  const env = (type: string, data: unknown, x: object = {}) => ({ v: 1, reader: "r1", seq: ++seq, sentAt: NOW, type, data, ...x });
  const instr = (x: object = {}, extra: object = {}) =>
    env("instruments", [{ symbol: "WING27", pointValue: 0.2, tickSize: 5, lot: 1, expiresAt: null, limitLow: 150000, limitHigh: 170000, ...x }], extra);
  const quote = (x: object = {}) => env("quotes", [{ symbol: "WING27", ts: NOW, bid: 160000, ask: 160005, last: 160000, volume: 1, ...x }]);
  const bars = (list: object[], x: object = {}) => env("bars_m1", { symbol: "WING27", bars: list }, x);

  beforeEach(() => {
    store = new B3Store(":memory:");
    ing = new Ingest(store, () => NOW);
    seq = 0;
    ing.accept(instr());
  });
  afterEach(() => store.close());

  it("ignores a repeated message", () => {
    const m = bars([bar(T0)]);
    expect(ing.accept(m)).toMatchObject({ duplicate: false, rejected: 0 });
    expect(ing.accept({ ...m, data: { symbol: "WING27", bars: [bar(T0 + M)] } }).duplicate).toBe(true);
    expect(store.lastBarTs("WING27")).toBe(T0);
  });

  it("accepts seq 1 again from a restarted reader", () => {
    ing.accept(bars([bar(T0)], { seq: 50 }));
    expect(ing.accept(bars([bar(T0 + M)], { seq: 1, reader: "r2" })).duplicate).toBe(false);
    expect(store.lastBarTs("WING27")).toBe(T0 + M);
  });

  it.each([{ pointValue: 1 }, { tickSize: 1 }, { lot: 100 }])("refuses a wrong contract spec %o", (x) => {
    expect(ing.accept(instr({ symbol: "WINJ27", ...x })).rejected).toBe(1);
    expect(store.instrument("WINJ27")).toBeNull();
    expect(store.rejects(0)).toEqual([{ kind: "instrument", reason: "spec_mismatch", n: 1 }]);
  });

  it("refuses a symbol outside the seven assets", () => {
    expect(ing.accept(instr({ symbol: "MGLU3" })).rejected).toBe(1);
  });

  it("accepts an auction quote with no book, and a crossed one", () => {
    expect(ing.accept(quote({ bid: 0, ask: 0 })).quotes).toHaveLength(1);
    expect(ing.accept(quote({ bid: 160010, ask: 160000 })).quotes).toHaveLength(1);
  });

  it("accepts a contract in auction that has not traded yet", () => {
    expect(ing.accept(quote({ last: 0, bid: 0, ask: 0 })).quotes).toHaveLength(1);
    expect(ing.accept(quote({ last: 0, bid: 160010, ask: 160000 })).quotes).toHaveLength(1);
  });

  it("accepts quotes from a PC clock up to 30 s slow", () => {
    expect(ing.accept(quote({ ts: NOW + 30_000 })).quotes).toHaveLength(1);
  });

  it("logs a repeated bad quote once a minute, not once a second", () => {
    let now = NOW;
    ing = new Ingest(store, () => now);
    for (let i = 0; i < 120; i++, now += 1000) expect(ing.accept(quote({ last: 999999, ts: NOW + i })).rejected).toBe(1);
    ing.accept(quote({ last: -1, ts: NOW }));
    expect(store.rejects(0)).toEqual([{ kind: "quote", reason: "bad_price", n: 1 }, { kind: "quote", reason: "out_of_limits", n: 2 }]);
  });

  it.each([
    [{ last: 0 }, "bad_price"],
    [{ ts: NOW + 30_001 }, "future"],
    [{ last: 999999 }, "out_of_limits"],
    [{ last: 149995 }, "out_of_limits"],
    [{ symbol: "WINJ27" }, "unknown_symbol"],
  ])("rejects quote %o as %s", (q, reason) => {
    const r = ing.accept(quote(q));
    expect([r.rejected, r.quotes.length]).toEqual([1, 0]);
    expect(store.rejects(0)).toEqual([{ kind: "quote", reason, n: 1 }]);
  });

  it.each([
    [{ l: 160015 }, "bad_bar"],
    [{ o: 0, l: 0 }, "bad_bar"],
    [{ vol: -1 }, "bad_bar"],
    [{ ts: T0 + 1000 }, "misaligned"],
    [{ ts: NOW }, "future"],
    [{ h: 170005 }, "out_of_limits"],
  ])("rejects bar %o as %s", (x, reason) => {
    expect(ing.accept(bars([bar(T0, x)])).rejected).toBe(1);
    expect(store.rejects(0)).toEqual([{ kind: "bar", reason, n: 1 }]);
    expect(store.lastBarTs("WING27")).toBeNull();
  });

  it("keeps good bars next to a bad one", () => {
    expect(ing.accept(bars([bar(T0), bar(T0 + M, { h: 1 }), bar(T0 + 2 * M)])).rejected).toBe(1);
    expect(store.bars("WING27", 0, NOW).map((b) => b.ts)).toEqual([T0, T0 + 2 * M]);
  });

  it("checks limits only on today's bars", () => {
    const y = T0 - 5 * 86_400_000;
    expect(ing.accept(bars([bar(y, { h: 180000 }), bar(T0, { h: 180000 })])).rejected).toBe(1);
    expect(store.bars("WING27", 0, NOW).map((b) => b.ts)).toEqual([y]);
  });

  it("does not advance seq when the write fails", () => {
    const spy = vi.spyOn(store, "upsertBars").mockImplementationOnce(() => {
      throw new Error("disk full");
    });
    const m = bars([bar(T0)]);
    expect(() => ing.accept(m)).toThrow("disk full");
    expect(ing.accept(m).duplicate).toBe(false);
    expect(store.lastBarTs("WING27")).toBe(T0);
    spy.mockRestore();
  });

  it("reports state for the reader, and keeps the day's contract", () => {
    ing.accept(instr({}, { active: { date: "2026-12-28", symbols: { WIN: "WING27" } } }));
    ing.accept(instr({ symbol: "WINJ27" }, { active: { date: "2026-12-28", symbols: { WIN: "WINJ27" } } }));
    ing.accept(bars([bar(T0)]));
    expect(ing.state("2026-12-28")).toEqual({ active: { WIN: "WING27" }, lastBar: { WING27: T0 }, lastHit: {} });
  });

  it("refuses an active contract it does not know or of another root", () => {
    expect(ing.accept(instr({}, { active: { date: "2026-12-28", symbols: { WIN: "WINZ27", WDO: "WING27" } } })).rejected).toBe(2);
    expect(store.active("2026-12-28")).toEqual({});
  });

  it("keeps the reader's source", () => {
    const data = { mt5: "ok", clockSkewMs: 1, version: "1", source: "profit" };
    expect(ing.accept(env("status", data)).status).toEqual(data);
  });

  it("hands over the reader status", () => {
    const data = { mt5: "not_running", clockSkewMs: null, version: "1" };
    expect(ing.accept(env("status", data)).status).toEqual(data);
  });

  it("throws on a malformed envelope", () => {
    for (const bad of [null, {}, { ...quote(), v: 2 }, env("quotes", [{ symbol: "WING27" }]), env("orders", [])]) expect(() => ing.accept(bad)).toThrow();
  });

  describe("aggression", () => {
    const hit = (ts: number, x: object = {}) => ({ ts, buy: 30, sell: 20, other: 0, price: 160000, ...x });
    const hits = (list: object[], symbol = "WING27") => env("aggression", { symbol, steps: list });
    it("is kept, and sent again it replaces the first", () => {
      ing.accept(hits([hit(T0), hit(T0 + 10_000)]));
      ing.accept(hits([hit(T0, { buy: 31 })]));
      expect(store.hits("WING27", 0, NOW)).toEqual([hit(T0, { buy: 31 }), hit(T0 + 10_000)]);
    });
    it("tells a restarted reader where it stopped today", () => {
      store.setActive("2026-12-28", "WIN", "WING27");
      ing.accept(hits([hit(T0 - 86_400_000)]));
      expect(ing.state("2026-12-28").lastHit).toEqual({});
      ing.accept(hits([hit(T0)]));
      expect(ing.state("2026-12-28").lastHit).toEqual({ WING27: T0 });
    });
    it.each([
      ["misaligned", hit(T0 + 1)],
      ["future", hit(NOW + 10_000)],
      ["bad_price", hit(T0, { price: 0 })],
      ["out_of_limits", hit(T0, { price: 180000 })],
    ])("refuses %s", (reason, h) => {
      expect(ing.accept(hits([h])).rejected).toBe(1);
      expect(store.rejects(0)).toEqual([{ kind: "aggression", reason, n: 1 }]);
    });
    it("refuses an unknown contract and a negative count", () => {
      expect(ing.accept(hits([hit(T0)], "WDOF27")).rejected).toBe(1);
      expect(() => ing.accept(hits([hit(T0, { sell: -1 })]))).toThrow();
    });
    it("is trimmed after two months", () => {
      ing.accept(hits([hit(T0)]));
      store.prune(T0 + 61 * 86_400_000);
      expect(store.hits("WING27", 0, NOW)).toEqual([]);
    });
  });
});
