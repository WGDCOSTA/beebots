import { describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import type { C, Day } from "../src/b3/scalp/candles.js";
import { turned } from "../src/b3/scalp/look.js";
import { OWN } from "../src/b3/scalp/own.js";
import { METHODS } from "../src/b3/scalp/setups.js";
import { simulate, type Method, type Order } from "../src/b3/scalp/sim.js";

type Row = [o: number, h: number, l: number, c: number];
const MIN5 = 300_000;
const make = (date: string, rows: Row[], from = "09:00"): C[] => rows.map(([o, h, l, c], i) => ({ ts: b3Time(date, from) + i * MIN5, end: b3Time(date, from) + (i + 1) * MIN5, o, h, l, c, vol: 10, vwap: 10000 }));
const flat = (n: number, p = 10000): Row[] => Array.from({ length: n }, () => [p, p + 10, p - 10, p]);
/** A session of 100 candles: opens at `o`, closes at `c`, between `l` and `h`. */
const session = (date: string, o: number, h: number, l: number, c: number): C[] => make(date, [[o, h, l, c], ...flat(99, c).map(([a, , , d]): Row => [a, Math.min(h, a + 10), Math.max(l, a - 10), d])]);
const DATES = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"];
/** Five ordinary sessions of 1000 points, and yesterday. */
const past = (yesterday: C[]) => [...DATES.flatMap((d) => session(d, 10000, 10500, 9500, 10000)), ...yesterday];
/** Fell, from 10200 to 10000, with its lowest price at 9900. */
const FELL = past(session("2026-12-21", 10200, 10900, 9900, 10000));
const ROSE = past(session("2026-12-21", 9950, 10900, 9900, 10000));
/** The same, but only 500 points from top to bottom. */
const NARROW = past(session("2026-12-21", 10200, 10400, 9900, 10000));

function play(id: string, rows: Row[], before: C[], from = "09:00", tick = 1, vol = 10): Order | null | undefined {
  const s = OWN.find((m) => m.id === id)!.start(before, tick);
  return make("2026-12-22", rows, from).map((c, i) => s.next(i === rows.length - 1 ? { ...c, vol } : c, i, true)).at(-1);
}

describe("methods made here", () => {
  it("are twenty-two, known to come from the old years, and held until their stop, target or the close", () => {
    expect(OWN).toHaveLength(22);
    expect(METHODS).toHaveLength(75);
    expect(new Set(METHODS.map((m) => m.id)).size).toBe(75);
    expect(OWN.every((m) => m.fromOld && m.hold === Infinity)).toBe(true);
    expect(METHODS.filter((m) => m.fromOld)).toHaveLength(24);
  });
  it("wait for five sessions of the same contract", () => {
    const sweep: Row[] = [[9950, 9960, 9850, 9880], [9880, 9960, 9870, 9950]];
    expect(play("varrida-queda", sweep, FELL)).toBeTruthy();
    expect(play("varrida-queda", sweep, FELL.slice(-300))).toBeNull();
  });

  const SWEEP: Row[] = [...flat(3, 9950), [9950, 9960, 9850, 9880], [9880, 9960, 9870, 9950]];
  it("varrida-queda: back above yesterday's low, after a day of falls, against the average", () => {
    const o = play("varrida-queda", SWEEP, FELL)!;
    // Mean range: five days of 1000 and one of 1000. The stop is a fifth of it.
    expect(o).toMatchObject({ side: 1, level: null, stop: 9750, candles: 1 });
    expect(o.target).toEqual({ short: 400, long: 800 });
    expect(o.breakeven).toBe(800);
    expect(play("varrida-queda", SWEEP, ROSE)).toBeNull();
    expect(play("varrida-queda", [...flat(3, 9950), [9950, 9960, 9905, 9940], [9940, 9960, 9930, 9950]], FELL)).toBeNull();
  });
  it("varrida-queda-larga: the same entry and targets, with a stop of R$ 1.000", () => {
    const wide = (before: C[], tick: number) => play("varrida-queda-larga", SWEEP, before, "09:00", tick);
    expect(wide(FELL, 5)).toEqual({ ...play("varrida-queda", SWEEP, FELL, "09:00", 5)!, stop: 9950 - 5000 });
    expect(wide(ROSE, 5)).toBeNull();
    // The mini dollar pays R$ 10 a point.
    expect(wide(FELL, 0.5)!.stop).toBe(9950 - 100);
  });
  it("varrida-abaixo: the same sweep, in a day that rises and is still under yesterday's close", () => {
    const rows: Row[] = [[9890, 9895, 9850, 9880], [9880, 9960, 9870, 9950]];
    const o = play("varrida-abaixo", rows, ROSE)!;
    expect(o).toMatchObject({ side: 1, stop: 9600 });
    expect(o.target).toEqual({ short: 700, long: 1400 });
    expect(play("varrida-abaixo", [[9990, 9995, 9850, 9880], [9880, 9960, 9870, 9950]], ROSE)).toBeNull();
    expect(play("varrida-abaixo", [[9890, 9895, 9850, 9880], [9880, 10060, 9870, 10050]], ROSE)).toBeNull();
  });
  it("recuo-dia-estreito: touches the average of 21 between 11:00 and 14:00, after a narrow day", () => {
    const rows: Row[] = [...Array.from({ length: 30 }, (_, i): Row => [10000 + i * i * 0.5, 10010 + i * i * 0.5, 9995 + i * i * 0.5, 10005 + (i + 1) ** 2 * 0.5]), [10460, 10640, 10100, 10630]];
    expect(play("recuo-dia-estreito", rows, NARROW)).toMatchObject({ side: 1, target: { long: Infinity } });
    expect(play("recuo-dia-estreito", rows, FELL)).toBeNull();
    expect(play("recuo-dia-estreito", rows, NARROW, "12:00")).toBeNull();
  });
  it("engolfo-manha: covers the last candle, before 11:00, on a short day under yesterday's close", () => {
    const rows: Row[] = [...flat(5, 9950), [9955, 9958, 9935, 9940], [9940, 9970, 9935, 9965]];
    const o = play("engolfo-manha", rows, ROSE)!;
    expect(o).toMatchObject({ side: 1, stop: 9615 });
    expect(o.target).toEqual({ short: 350, long: 1400 });
    expect(play("engolfo-manha", rows, ROSE, "11:00")).toBeNull();
    expect(play("engolfo-manha", rows.map((r) => r.map((x) => x + 100) as Row), ROSE)).toBeNull();
  });
  it("ifr2-topo: a quick dip near the day's high, after a day of falls", () => {
    const rows: Row[] = [[10000, 10010, 9500, 10000], ...flat(8), [10000, 10005, 9980, 9985], [9985, 9990, 9960, 9965]];
    expect(play("ifr2-topo", rows, FELL)).toMatchObject({ side: 1, stop: 9615 });
    expect(play("ifr2-topo", rows, ROSE)).toBeNull();
    expect(play("ifr2-topo", rows.slice(1), FELL)).toBeNull();
  });
  it("macd-manha: the MACD turns near the day's high, before 11:00, after a narrow day", () => {
    const rows: Row[] = [...Array.from({ length: 10 }, (_, i): Row => [10000 - i * 8, 10005 - i * 8, 9985 - i * 8, 9992 - i * 8]), [9920, 10040, 9918, 10035]];
    expect(play("macd-manha", rows, NARROW)).toMatchObject({ side: 1 });
    expect(play("macd-manha", rows, FELL)).toBeNull();
    expect(play("macd-manha", rows, NARROW, "11:00")).toBeNull();
  });
  /** Yesterday was wider than usual, and ended in a fall. */
  const WIDE = past(session("2026-12-21", 10200, 11200, 9900, 10000));
  /** A slide of a few points a candle, then one candle up to `c`. */
  const slide = (n: number, from: number, c: number): Row[] => [...Array.from({ length: n }, (_, i): Row => [from - i * 4, from - i * 4 + 5, from - i * 4 - 9, from - i * 4 - 4]), [from - n * 4, c + 5, from - n * 4 - 5, c]];
  it("di-meio-dia: buyers overtake sellers between 11:00 and 14:00, after a narrow day", () => {
    const rows = slide(30, 10000, 10100);
    const o = play("di-meio-dia", rows, NARROW)!; // stop: a quarter of the mean range, (4 x 1000 + 1000 + 500) / 6
    expect(o).toMatchObject({ side: 1, level: null, stop: 10100 - 230, target: { long: Infinity } });
    expect(play("di-meio-dia", [...rows, [10100, 10110, 10095, 10105]], NARROW)).toBeNull(); // already ahead
    expect(play("di-meio-dia", rows, FELL)).toBeNull();
    expect(play("di-meio-dia", slide(20, 10000, 10100), NARROW)).toBeNull(); // 10:45
    expect(play("di-meio-dia", rows, NARROW, "12:00")).toBeNull();
  });
  it("vwap-contra: buys when the average of 5 falls through the VWAP, under yesterday's close, after a wide day", () => {
    const rows: Row[] = [...flat(6, 10030), [10030, 10032, 9880, 9890]]; // VWAP at 10000
    const o = play("vwap-contra", rows, WIDE)!;
    expect(o).toMatchObject({ side: 1, level: null });
    expect(o.target.short).toBeCloseTo(2 * (9890 - o.stop));
    expect(play("vwap-contra", [...rows, [9890, 9895, 9880, 9885]], WIDE)).toBeNull(); // crossed before
    expect(play("vwap-contra", rows, FELL)).toBeNull();
    expect(play("vwap-contra", rows.map((r) => r.map((x) => x + 200) as Row), WIDE)).toBeNull();
  });
  /** Far over today's prices, so that the averages of 20 and 80 point down. */
  const HIGH = [...DATES, "2026-12-21"].flatMap((d) => session(d, 11000, 11500, 10500, 11000));
  it("macd-topo: the quick MACD turns up near the day's high, with the averages pointing down", () => {
    // Falls faster and faster, so that the MACD only turns with the last candle.
    const p = (i: number) => 10800 - (i / 40) ** 4 * 100;
    const rows: Row[] = [...Array.from({ length: 40 }, (_, i): Row => [p(i), p(i) + 3, p(i + 1) - 3, p(i + 1)]), [10700, 10803, 10697, 10800]];
    const o = play("macd-topo", rows, HIGH)!;
    expect(o).toMatchObject({ side: 1, level: null, stop: 10800 - 400 });
    expect(o.target.short).toBe(800);
    expect(play("macd-topo", [...rows, [10800, 10803, 10790, 10801]], HIGH)).toBeNull();
    expect(play("macd-topo", rows, FELL)).toBeNull(); // the averages point up
    expect(play("macd-topo", [[10800, 11200, 10790, 10800], ...rows.slice(1)], HIGH)).toBeNull(); // far from the high
  });
  it("di-contra: buys when sellers overtake over the VWAP, with the averages pointing down", () => {
    const rows: Row[] = [...Array.from({ length: 30 }, (_, i): Row => [10100 + i * 10, 10115 + i * 10, 10095 + i * 10, 10110 + i * 10]), [10400, 10402, 10280, 10290]];
    const o = play("di-contra", rows, HIGH)!; // VWAP at 10000
    expect(o).toMatchObject({ side: 1, level: null, stop: 10290 - 400, target: { long: Infinity } });
    expect(play("di-contra", rows, FELL)).toBeNull();
    expect(play("di-contra", rows.map((r) => r.map((x) => x - 300) as Row), HIGH)).toBeNull(); // under the VWAP
    expect(play("di-contra", rows.slice(0, -1), HIGH)).toBeNull();
  });
  /** Up by `step` a candle, `n` times. */
  const climb = (n: number, from: number, step: number): Row[] => Array.from({ length: n }, (_, i) => [from + i * step, from + (i + 1) * step + 2, from + i * step - 2, from + (i + 1) * step]);
  it("ifr3-topo: the RSI of 3 leaves 95 near the day's high, after a narrow day", () => {
    const rows: Row[] = [...climb(10, 10000, 20), [10200, 10202, 10180, 10185]];
    const o = play("ifr3-topo", rows, NARROW)!; // stop: 15% of the mean range, 5500 / 6
    expect(o).toMatchObject({ side: 1, level: null, stop: 10185 - 138, target: { short: 276 } });
    expect(play("ifr3-topo", rows.slice(0, -1), NARROW)).toBeNull(); // still over 95
    expect(play("ifr3-topo", rows, FELL)).toBeNull();
    expect(play("ifr3-topo", [[10000, 10400, 9999, 10000], ...rows], NARROW)).toBeNull(); // far from the high
  });
  it("repique-21: buys when a fall climbs back to the average of 21, between 11:00 and 14:00, after a narrow day", () => {
    const rows: Row[] = [...climb(30, 10000, -10), [9700, 9800, 9695, 9790]];
    expect(play("repique-21", rows, NARROW)).toMatchObject({ side: 1, level: null, stop: 9790 - 138, target: { long: Infinity } });
    expect(play("repique-21", [...rows.slice(0, -1), [9700, 9730, 9695, 9720]], NARROW)).toBeNull(); // did not reach it
    expect(play("repique-21", [...rows, [9790, 9800, 9785, 9795]], NARROW)).toBeNull(); // reached it before
    expect(play("repique-21", rows, FELL)).toBeNull();
    expect(play("repique-21", rows, NARROW, "12:00")).toBeNull();
  });
  it("macd-contra: buys when the quick MACD turns down over zero, between the VWAP and yesterday's close", () => {
    const rows: Row[] = [...climb(40, 10100, 10), [10500, 10502, 10470, 10475]];
    expect(play("macd-contra", rows, HIGH)).toMatchObject({ side: 1, level: null, stop: 10475 - 400, target: { long: Infinity } });
    expect(play("macd-contra", rows.slice(0, -1), HIGH)).toBeNull();
    expect(play("macd-contra", rows, FELL)).toBeNull(); // over yesterday's close
    expect(play("macd-contra", rows.map((r) => r.map((x) => x - 500) as Row), HIGH)).toBeNull(); // under the VWAP
  });
  it("repique-200: buys when the price climbs back to the average of 9, under a falling one of 200, on a day that rises over the VWAP", () => {
    const rows: Row[] = [[10050, 10602, 10040, 10600], ...climb(15, 10600, -10), [10450, 10520, 10445, 10515]];
    expect(play("repique-200", rows, HIGH)).toMatchObject({ side: 1, level: null, stop: 10515 - 400, target: { long: Infinity } });
    expect(play("repique-200", [...rows.slice(0, -1), [10450, 10462, 10445, 10455]], HIGH)).toBeNull(); // did not reach it
    expect(play("repique-200", [[10650, 10652, 10590, 10600], ...rows.slice(1)], HIGH)).toBeNull(); // the day falls
    expect(play("repique-200", rows.map((r) => r.map((x) => x - 520) as Row), HIGH)).toBeNull(); // under the VWAP
  });
  it("minima-contra: buys when the lowest of 6 candles is lost, on a day that rises, with the averages pointing down", () => {
    const rows: Row[] = [[10050, 10602, 10040, 10600], ...flat(10, 10600), [10600, 10602, 10560, 10570]];
    expect(play("minima-contra", rows, HIGH)).toMatchObject({ side: 1, level: null, stop: 10570 - 400, target: { long: Infinity } });
    expect(play("minima-contra", [...rows, [10570, 10572, 10550, 10555]], HIGH)).toBeNull(); // lost it before
    expect(play("minima-contra", rows, FELL)).toBeNull(); // the averages point up
    expect(play("minima-contra", [[10650, 10652, 10590, 10600], ...rows.slice(1)], HIGH)).toBeNull(); // the day falls
  });
  it("macd-vwap: the MACD turns up over the VWAP, with the averages pointing down", () => {
    const p = (i: number) => 10800 - (i / 40) ** 4 * 100;
    const rows: Row[] = [...Array.from({ length: 40 }, (_, i): Row => [p(i), p(i) + 3, p(i + 1) - 3, p(i + 1)]), [10700, 10803, 10697, 10800]];
    expect(play("macd-vwap", rows, HIGH)).toMatchObject({ side: 1, level: null, stop: 10800 - 250, target: { long: Infinity } });
    expect(play("macd-vwap", [...rows, [10800, 10803, 10790, 10801]], HIGH)).toBeNull();
    expect(play("macd-vwap", rows, FELL)).toBeNull();
    expect(play("macd-vwap", rows.map((r) => r.map((x) => x - 900) as Row), HIGH.map((c) => ({ ...c, o: c.o - 900, h: c.h - 900, l: c.l - 900, c: c.c - 900 })))).toBeNull(); // under the VWAP
  });
  // Yesterday closed at 11000 with 1000 points of range: the nearest line is at 10835.
  const DIP: Row[] = [[11000, 11002, 10950, 10950], [10950, 10952, 10900, 10900], [10900, 10902, 10820, 10850]];
  it("camarilla-volume: the same line, after a day of falls, on a candle of much volume", () => {
    const rows: Row[] = DIP.map((r) => r.map((x) => x - 1000) as Row);
    expect(play("camarilla-volume", rows, FELL, "09:00", 1, 20)).toMatchObject({ side: 1, level: null, stop: 9850 - 400, target: { short: 800 } });
    expect(play("camarilla-volume", rows, FELL)).toBeNull(); // ordinary volume
    expect(play("camarilla-volume", rows, ROSE, "09:00", 1, 20)).toBeNull();
    expect(play("camarilla-volume", [...rows.slice(0, -1), [9900, 9902, 9840, 9850]], FELL, "09:00", 1, 20)).toBeNull();
  });
  it("camarilla-vwap: back within a deviation of the VWAP, beside the third line, with the MACD down", () => {
    // Lines of 9725; the VWAP is 10000, and prices are usually some 200 points from it.
    const rows: Row[] = [...climb(10, 9850, -3), ...climb(4, 9820, -30), [9700, 9840, 9690, 9830]];
    expect(play("camarilla-vwap", rows, FELL)).toMatchObject({ side: 1, level: null, stop: 9830 - 250, target: { short: 500 } });
    expect(play("camarilla-vwap", rows.slice(0, -1), FELL)).toBeNull(); // not back yet
    expect(play("camarilla-vwap", [...rows.slice(0, -1), [9700, 9840, 9660, 9830]], FELL)).toBeNull(); // away from the line
    expect(play("camarilla-vwap", rows.slice(-5), FELL)).toBeNull(); // too early
  });
  /** Closes at `a` points under and over the VWAP, in turns, and then two candles. */
  const around = (a: number, before: number, now: number): Row[] => [...Array.from({ length: 20 }, (_, i): Row => (i % 2 ? [10000 - a, 10000 + a, 10000 - a, 10000 + a] : [10000 + a, 10000 + a, 10000 - a, 10000 - a])), [10000 + a, before + 2, 10000 + a, before], [before, before + 2, now - 5, now]];
  /** Yesterday closed lower, so that the average of 80 rises. */
  const LOWER = past(session("2026-12-21", 9800, 10900, 9700, 9900));
  it("vwap-aperto: buys when the price gives back two deviations over the VWAP, in a tight market near the high", () => {
    const rows = around(30, 10036, 10022);
    expect(play("vwap-aperto", rows, LOWER)).toMatchObject({ side: 1, level: null, stop: 10022 - 155, target: { long: Infinity } });
    expect(play("vwap-aperto", rows.slice(0, -1), LOWER)).toBeNull(); // still beyond them
    expect(play("vwap-aperto", rows, HIGH)).toBeNull(); // the average falls
    expect(play("vwap-aperto", [[10000, 10100, 9970, 9970], ...rows.slice(1)], LOWER)).toBeNull(); // far from the high
  });
  it("vwap-topo: buys when the price gives back one deviation, still over the VWAP and near the high, after a day of falls", () => {
    const steps: Row[] = [...climb(6, 9750, 5), ...climb(6, 10180, 3), [10198, 10260, 10190, 10250], [10250, 10252, 10180, 10190]];
    expect(play("vwap-topo", steps, FELL)).toMatchObject({ side: 1, level: null, stop: 10190 - 400, target: { short: 800 } });
    expect(play("vwap-topo", steps, ROSE)).toBeNull();
    expect(play("vwap-topo", steps.slice(0, -1), FELL)).toBeNull();
    expect(play("vwap-topo", [[9750, 10900, 9748, 9755], ...steps.slice(1)], FELL)).toBeNull(); // far from the high
  });
  it("vwap-macd: buys when the price gives back a deviation and a half, on a day that rises with the averages down and the MACD up", () => {
    const steps: Row[] = [...climb(6, 9850, 5), ...climb(6, 10050, 3), [10068, 10260, 10060, 10250], [10250, 10252, 10130, 10140]];
    expect(play("vwap-macd", steps, HIGH)).toMatchObject({ side: 1, level: null, stop: 10140 - 400, target: { long: Infinity } });
    expect(play("vwap-macd", steps, FELL)).toBeNull(); // the averages point up
    expect(play("vwap-macd", steps.slice(0, -1), HIGH)).toBeNull();
    expect(play("vwap-macd", [[10200, 10202, 9850, 9855], ...steps.slice(1)], HIGH)).toBeNull(); // the day falls
  });
  it("sell by the same rule, upside down", () => {
    const cases: Array<[string, Row[], C[]]> = [["varrida-queda", SWEEP, FELL], ["varrida-abaixo", [[9890, 9895, 9850, 9880], [9880, 9960, 9870, 9950]], ROSE], ["engolfo-manha", [...flat(5, 9950), [9955, 9958, 9935, 9940], [9940, 9970, 9935, 9965]], ROSE]];
    for (const [id, rows, before] of cases) {
      const buy = play(id, rows, before)!;
      const s = OWN.find((m) => m.id === id)!.start(before.map(turned), 1);
      const sell = make("2026-12-22", rows).map((c, i) => s.next(turned(c), i, true)).at(-1)!;
      expect(sell).toEqual({ ...buy, side: -1, stop: -buy.stop });
    }
  });
});

describe("how long a trade is held", () => {
  const candles = make("2026-12-22", flat(100));
  const day: Day = { date: "2026-12-22", symbol: "WING27", asset: "WIN", closeMs: candles[99]!.end, candles, ts: new Float64Array(), price: new Float64Array(), bars: candles.map((c) => ({ ...c, trades: 1 })) };
  const m = (hold?: number): Method => ({ id: "x", name: "x", warmup: 0, ...(hold ? { hold } : {}), start: () => ({ next: (_c, i) => (i === 5 ? { side: 1, level: null, stop: 9000, target: { short: 900, long: 900 }, breakeven: 900, candles: 1 } : null) }) });
  it("is 20 candles, or what the method says", () => {
    expect(simulate(m(), [day], "curto").trades[0]).toMatchObject({ why: "tempo", in: candles[6]!.ts, out: candles[26]!.ts });
    expect(simulate(m(Infinity), [day], "curto").trades[0]).toMatchObject({ why: "fechamento", out: candles[97]!.ts });
  });
});
