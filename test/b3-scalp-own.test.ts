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

function play(id: string, rows: Row[], before: C[], from = "09:00"): Order | null | undefined {
  const s = OWN.find((m) => m.id === id)!.start(before, 1);
  return make("2026-12-22", rows, from).map((c, i) => s.next(c, i, true)).at(-1);
}

describe("methods made here", () => {
  it("are six, known to come from the old years, and held until their stop, target or the close", () => {
    expect(OWN).toHaveLength(6);
    expect(METHODS).toHaveLength(57);
    expect(new Set(METHODS.map((m) => m.id)).size).toBe(57);
    expect(OWN.every((m) => m.fromOld && m.hold === Infinity)).toBe(true);
    expect(METHODS.filter((m) => m.fromOld)).toHaveLength(6);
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
