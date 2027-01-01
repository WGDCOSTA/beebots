import { describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import type { C, Day } from "../src/b3/scalp/candles.js";
import type { Flow, Step, Sweep } from "../src/b3/scalp/flow.js";
import { MARKERS, snapshot, type Seen } from "../src/b3/scalp/markers.js";

const DATE = "2026-12-22";
const OPEN = b3Time(DATE, "09:00");
const FIVE = 300_000;
type Row = [o: number, h: number, l: number, c: number, vol?: number, vwap?: number];
const candles = (rows: Row[], open = OPEN): C[] => rows.map(([o, h, l, c, vol = 10, vwap = 100], i) => ({ ts: open + i * FIVE, end: open + (i + 1) * FIVE, o, h, l, c, vol, vwap }));
const day = (rows: Row[], asset: "WIN" | "WDO" = "WDO"): Day =>
  ({ date: DATE, symbol: `${asset}G27`, asset, closeMs: b3Time(DATE, "18:25"), candles: candles(rows), ts: new Float64Array(), price: new Float64Array(), bars: null });
const step = (at: number, broker: number, s: Partial<Step>): Step => ({ at, broker, buyHit: 0, sellHit: 0, buyRest: 0, sellRest: 0, orders: 1, bigBuy: 0, bigSell: 0, ...s });
const flow = (steps: Step[], sweeps: Sweep[] = []): Flow => ({ symbol: "WING27", date: DATE, sure: 1, steps, sweeps });
const seen = (d: Day, more: Partial<Seen> = {}): Seen => ({ past: [], day: d, flow: null, usual: [], other: null, ...more });
const last = (d: Day) => d.candles.at(-1)!.end;
/** Every candle moves up one, with one point above and below: an ATR close to 3 from any start. */
const climb = (n: number, from = 100): Row[] => Array.from({ length: n }, (_, i) => [from + i, from + i + 2, from + i - 1, from + i + 1]);
const ONE: Row[] = [[100, 104, 98, 103]];

describe("market markers", () => {
  it("are twelve and sixteen, with no repeated id", () => {
    expect(MARKERS.WIN).toHaveLength(12);
    expect(MARKERS.WDO).toHaveLength(16);
    for (const list of Object.values(MARKERS)) expect(new Set(list.map((m) => m.id)).size).toBe(list.length);
    const unsided = Object.values(MARKERS).flat().filter((m) => !m.sided).map((m) => m.id);
    expect([...new Set(unsided)].sort()).toEqual(["atr", "bollinger", "esforco", "maior", "volume-hora"]);
    expect(Object.keys(snapshot("WIN", last(day(ONE)), 1, seen(day(ONE, "WIN"))))).toEqual(MARKERS.WIN.map((m) => m.id));
  });

  // Two candles: the last five minutes hold the second only.
  const two = day([[100, 110, 100, 110], [110, 112, 104, 105]], "WIN");
  const T = OPEN + FIVE;
  const f = flow([
    step(OPEN, 3, { buyHit: 60 }),
    step(T, 3, { buyHit: 10, sellHit: 40, bigSell: 30 }), step(T, 85, { sellHit: 10 }),
    step(T + 10_000, 8, { buyHit: 20, bigBuy: 20 }), step(T + 10_000, 4090, { sellHit: 20 }),
    step(T + FIVE, 8, { buyHit: 999 }),
  ], [{ ts: T + 5, broker: 3, side: -1, q: 25, from: 110, to: 80 }, { ts: OPEN, broker: 3, side: 1, q: 50, from: 0, to: 40 }]);
  it("read who hits", () => {
    const m = snapshot("WIN", last(two), 1, seen(two, { flow: f }));
    // 100 contracts in five minutes: 30 bought, 70 sold.
    expect(m["saldo5"]).toBeCloseTo(-0.4);
    expect(m["saldo-dia"]).toBeCloseTo(20 / 160);
    expect(m["grandes"]).toBeCloseTo(-0.1);
    expect(m["varridas"]).toBeCloseTo(-0.25);
    expect(m["xp-btg-toro"]).toBeCloseTo(-0.6);
    expect(m["ubs"]).toBeCloseTo(0.2);
    expect(m["maior"]).toBeCloseTo(0.5);
    // Fell 5 as they sold; the usual is (10 + 5) / 2.
    expect(m["esforco"]).toBeCloseTo(5 / 7.5);
  });

  it("selling turns the sided ones only", () => {
    const s = seen(two, { flow: f, usual: [5, 5, 5, 5, 5] });
    const [buy, sell] = [snapshot("WIN", last(two), 1, s), snapshot("WIN", last(two), -1, s)];
    for (const { id, sided } of MARKERS.WIN) if (buy[id] !== null) expect(sell[id]).toBeCloseTo(sided ? -buy[id]! : buy[id]!);
    expect(buy["volume-hora"]).toBe(2);
  });

  it("no flow, no guess", () => {
    const m = snapshot("WIN", last(two), 1, seen(two));
    for (const id of ["saldo5", "saldo-dia", "esforco", "grandes", "varridas", "xp-btg-toro", "ubs", "maior", "volume-hora", "atr", "outro"]) expect(m[id]).toBeNull();
    expect(m["vwap"]).not.toBeNull();
    expect(snapshot("WIN", last(two), 1, seen(two, { flow: flow([]) }))["saldo5"]).toBeNull();
    expect(snapshot("WIN", last(two), 1, seen(two, { usual: [5, 5, 5, 5] }))["volume-hora"]).toBeNull();
  });

  const wdo = (rows: Row[], more: Partial<Seen> = {}) => snapshot("WDO", last(day(rows)), 1, seen(day(rows), more));
  it("measure size", () => {
    // Five earlier sessions of 30 points.
    const past = Array.from({ length: 5 }, (_, i) => candles([[100, 130, 100, 100]], OPEN - (5 - i) * 86_400_000)).flat();
    const flat: Row[] = Array.from({ length: 300 }, () => [100, 103, 97, 100]);
    expect(wdo(flat, { past })["atr"]).toBeCloseTo(6 / 30, 2);
    const jump: Row[] = Array.from({ length: 300 }, (_, i) => (i % 2 ? [98, 103, 97, 102] : [102, 103, 97, 98]));
    expect(wdo(jump)["bollinger"]).toBeCloseTo((4 * 2) / 6, 2);
  });
  it("measure the trend", () => {
    const m = wdo(climb(300));
    // Range 3; the close is 399+1. Stop: 2.5 ranges under the last close, which is its highest.
    expect(m["vol-stop"]).toBeCloseTo(2.5, 2);
    // Middle of 9 candles against the middle of 26: 8.5 candles apart.
    expect(m["tenkan-kijun"]).toBeCloseTo(8.5 / 3, 2);
    // Smoothed averages of 5 and 13 lag 4 and 12; moved 3 and 8: 13 points apart.
    expect(m["alligator"]).toBeCloseTo(13 / 3, 2);
    expect(m["adx"]).toBeCloseTo(100, 0);
    expect(wdo(climb(300).map(([o, h, l, c]): Row => [-o, -l, -h, -c]))["adx"]).toBeCloseTo(-100, 0);
    expect(wdo(climb(300).map(([o, h, l, c]): Row => [-o, -l, -h, -c]))["vol-stop"]).toBeCloseTo(-2.5, 2);
  });
  it("measure the pace", () => {
    const m = wdo(climb(300));
    expect(m["awesome"]).toBeCloseTo(14.5 / 3, 2);
    // Close over the middle of 20 candles (11) and over their mean (9.5), always the same.
    expect(m["squeeze"]).toBeCloseTo((10 + 9.5) / 2 / 3, 2);
    expect(m["ifr14"]).toBeCloseTo(50);
  });
  it("place the price in the day", () => {
    const m = wdo([[100, 104, 98, 103, 10, 101]]);
    expect(m["posicao"]).toBeCloseTo(2 * (5 / 6) - 1);
    expect(m["abertura"]).toBeCloseTo(3 / 6);
    // Typical price 101.67, average 101: two thirds of a point away.
    expect(m["vwap"]).toBeCloseTo(2 / (305 / 3 - 101));
    expect(wdo(climb(9))["td"]).toBe(5);
    expect(wdo([...climb(9), [109, 109, 90, 90]])["td"]).toBe(-1);
    expect(wdo([[100, 100, 100, 100]])["posicao"]).toBeNull();
  });
  it("look at the other market", () => {
    const other = day(climb(60), "WIN");
    // Three candles of one point each.
    expect(snapshot("WDO", last(other), 1, seen(other, { other }))["outro"]).toBeCloseTo(1, 2);
    expect(snapshot("WDO", last(other), 1, seen(other, { other: day(climb(3), "WIN") }))["outro"]).toBeNull();
  });

  it("cutting the future changes nothing already said", () => {
    let x = 7;
    const n = (k: number) => (x = (x * 48271) % 2147483647) % k;
    const rows = Array.from({ length: 80 }, (): Row => { const [a, b] = [100 + n(20), 100 + n(20)]; return [a, Math.max(a, b) + n(5), Math.min(a, b) - n(5), b, 1 + n(50), 100 + n(20)]; });
    const steps = Array.from({ length: 2400 }, (_, i) => step(OPEN + i * 10_000, [3, 8, 85, 4090][n(4)]!, { buyHit: n(50), sellHit: n(50), bigBuy: n(10) }));
    for (const asset of ["WIN", "WDO"] as const) {
      const at = OPEN + 50 * FIVE;
      const whole = seen(day(rows, asset), { flow: flow(steps), other: day(rows, asset), usual: [1, 2, 3, 4, 5] });
      const cut = seen(day(rows.slice(0, 50), asset), { flow: flow(steps.filter((s) => s.at < at)), other: day(rows.slice(0, 50), asset), usual: [1, 2, 3, 4, 5] });
      const m = snapshot(asset, at, 1, whole);
      expect(m).toEqual(snapshot(asset, at, 1, cut));
      expect(Object.entries(m).filter(([, v]) => v === null).map(([k]) => k)).toEqual(["atr"]);
    }
  });
});
