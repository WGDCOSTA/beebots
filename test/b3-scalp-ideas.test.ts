import { describe, expect, it } from "vitest";
import type { C } from "../src/b3/scalp/candles.js";
import { IDEAS, votes } from "../src/b3/scalp/ideas.js";
import { Look, turned } from "../src/b3/scalp/look.js";
import type { Order } from "../src/b3/scalp/sim.js";
import { b3Time } from "../src/b3/calendar.js";

type Row = [o: number, h: number, l: number, c: number, vol?: number, vwap?: number];
const MIN = 60_000;
const TODAY = b3Time("2026-12-22", "09:00");
const BEFORE = b3Time("2026-12-21", "09:00");
/** Candles of `m` minutes from the opening. */
const candles = (rows: Row[], from = TODAY, m = 5): C[] => rows.map(([o, h, l, c, vol, vwap], i) => ({ ts: from + i * m * MIN, end: from + (i + 1) * m * MIN, o, h, l, c, vol: vol ?? 10, vwap: vwap ?? 10000 }));
const same = (n: number, r: Row): Row[] => Array.from({ length: n }, () => r);
/** n candles that go up (or down) by `step`. */
const climb = (n: number, from: number, step: number): Row[] => Array.from({ length: n }, (_, i) => [from + (i - 1) * step, from + i * step + 5, from + i * step - 5, from + i * step]);
/** Yesterday: opened and closed at 10000, from 9900 to 10100. */
const YESTERDAY = candles([[10000, 10100, 10000, 10000], [10000, 10000, 9900, 10000], ...same(100, [10000, 10010, 9990, 10000])], BEFORE);

function play(id: string, today: C[], past: C[] = YESTERDAY, busy: number[] = []): Array<Order | null | undefined> {
  const s = IDEAS.find((m) => m.id === id)!.start(past, 1);
  return today.map((c, i) => s.next(c, i, !busy.includes(i)));
}
const last = (id: string, rows: Row[], past?: C[]) => play(id, candles(rows), past).at(-1);

describe("the list", () => {
  it("has 42 methods", () => {
    expect(IDEAS).toHaveLength(42);
  });
});

/** A market that wanders, always the same one. */
function wander(days: number, m: number, seed: number): C[][] {
  let x = seed;
  const random = () => ((x = (x * 16807) % 2147483647) / 2147483647);
  let p = 100000;
  let drift = 0;
  return Array.from({ length: days }, (_, d) => {
    p += Math.round((random() - 0.5) * 160) * 5;
    let [money, vol] = [0, 0];
    return Array.from({ length: Math.floor(560 / m) }, (_, i) => {
      if (random() < 0.05) drift = (random() - 0.5) * 60;
      const o = p;
      const path = Array.from({ length: 6 }, () => (p += Math.round((random() - 0.5) * 24 + drift / 6) * 5));
      const [h, l] = [Math.max(o, ...path), Math.min(o, ...path)];
      const v = 100 + Math.round(random() * 400);
      money += ((h + l + p) / 3) * v;
      vol += v;
      const ts = BEFORE + d * 86_400_000 + i * m * MIN;
      return { ts, end: ts + m * MIN, o, h, l, c: p, vol: v, vwap: money / vol };
    });
  });
}
const MARKETS = [wander(16, 5, 7), wander(16, 5, 99), wander(16, 5, 12345)];

describe.each(IDEAS.map((m) => [m.id, m] as const))("%s", (_id, m) => {
  const run = (days: C[][], cut = Infinity) => {
    const out: Array<Order | null | undefined> = [];
    let past: C[] = [];
    for (const day of days) {
      const s = m.start(past, 5);
      day.slice(0, cut).forEach((c, i) => out.push(s.next(c, i, true)));
      past = past.concat(day);
    }
    return out;
  };
  const all = MARKETS.map((d) => run(d));

  it("gives orders, always with the stop on the losing side and the target on the winning side", () => {
    const orders = all.flat().filter((o): o is Order => !!o);
    expect(orders.length).toBeGreaterThan(0);
    const closes = MARKETS.flat(2).map((c) => c.c);
    all.flat().forEach((o, i) => {
      if (!o) return;
      expect(((o.level ?? closes[i]!) - o.stop) * o.side).toBeGreaterThan(0);
      expect(o.target.short).toBeGreaterThan(0);
      expect(o.target.long).toBeGreaterThanOrEqual(o.target.short);
    });
  });
  it("sells where it would buy with the chart upside down", () => {
    const down = run(MARKETS[0]!.map((d) => d.map(turned)));
    down.forEach((o, i) => {
      const a = all[0]![i];
      // With both sides wanted at once, buying goes first in either chart.
      if (!o || !a || o.side === a.side) return expect(!!o).toBe(!!a);
      expect(o.stop).toBeCloseTo(-a.stop, 6);
      expect(o.level === null).toBe(a.level === null);
    });
  });
});

describe("pullbacks", () => {
  const up = climb(110, 9000, 10); // ends at 10090
  it("PFR: a new low that closes above the last close, in a rise", () => {
    const rows: Row[] = [...up, [10090, 10092, 10080, 10082], [10082, 10095, 10070, 10088]];
    expect(last("pfr", rows, [])).toMatchObject({ side: 1, level: 10096, stop: 10069, target: { short: 27, long: 54 } });
    expect(last("pfr", [...rows.slice(0, -1), [10082, 10095, 10070, 10081]], [])).toBeFalsy();
  });
  it("123: the middle candle has the lowest low", () => {
    const rows: Row[] = [...up, [10090, 10105, 10092, 10100], [10100, 10102, 10088, 10095], [10095, 10104, 10093, 10103]];
    expect(last("123", rows, [])).toMatchObject({ side: 1, level: 10105, stop: 10087 });
    expect(last("123", [...rows.slice(0, -1), [10095, 10104, 10087, 10103]], [])).toBeFalsy();
  });
  it("9.3: two closes under a reference, and the order follows the market while the average rises", () => {
    const rows: Row[] = [...up, [10090, 10135, 10089, 10130], [10130, 10131, 10110, 10115], [10115, 10125, 10110, 10120]];
    const o = play("9.3", candles([...rows, [10120, 10124, 10112, 10131]]), []);
    expect(o.at(-2)).toMatchObject({ side: 1, level: 10126, stop: 10109 });
    expect(o.at(-1)).toMatchObject({ side: 1, level: 10125, stop: 10111 });
  });
});

describe("reversals", () => {
  it("Bollinger: closed outside, closed inside, back to the average", () => {
    const calm: Row[] = Array.from({ length: 100 }, (_, i) => [10000, 10006, 9994, i % 2 ? 10004 : 9996]);
    const o = last("bollinger", [...calm, [10000, 10000, 9970, 9972], [9972, 9992, 9968, 9990]], []);
    expect(o).toMatchObject({ side: 1, level: null, stop: 9967 });
    expect(o!.target.short).toBeCloseTo((49 * 0 + 10000 * 18 + 9972 + 9990) / 20 - 9990, 0);
  });
  it("DT Trap: only the first candle under yesterday's low", () => {
    const o = play("dt-trap", candles([[9950, 9960, 9940, 9945], [9945, 9946, 9890, 9895], [9895, 9900, 9880, 9890]]));
    expect(o.map(Boolean)).toEqual([false, true, false]);
    expect(o[1]).toMatchObject({ side: 1, level: 9947, stop: 9889 });
  });
  it("sweep: closed under yesterday's low and came back, in the first 90 minutes", () => {
    const rows: Row[] = [[9950, 9960, 9940, 9945], [9945, 9946, 9890, 9895], [9895, 9915, 9885, 9910]];
    expect(last("varrida", rows)).toMatchObject({ side: 1, level: null, stop: 9884 });
    expect(last("varrida", [...same(20, [9950, 9960, 9940, 9945] as Row), ...rows])).toBeFalsy();
  });
  it("Oops: opened under yesterday's low, buys if it comes back", () => {
    const o = play("oops", candles([[9880, 9890, 9860, 9885], [9885, 9895, 9850, 9870], [9870, 9905, 9870, 9900], [9900, 9902, 9880, 9890]]));
    expect(o[0]).toMatchObject({ side: 1, level: 9901, stop: 9859 });
    expect(o[1]).toMatchObject({ level: 9901, stop: 9849 });
    expect(o.slice(2).some(Boolean)).toBe(false);
  });
  it("gap: aims at yesterday's close", () => {
    expect(last("fecha-gap", [[9970, 9985, 9965, 9980]])).toMatchObject({ side: 1, level: null, stop: 9964, target: { short: 20, long: 32 } });
    expect(last("fecha-gap", [[9900, 9915, 9895, 9910]])).toBeFalsy(); // 1%: too wide
  });
});

describe("averages of 5 and 10 against the candle", () => {
  // Yesterday closed at 10000. Falls, jumps over both averages, and closes back under the one of 5 as it crosses the one of 10.
  const rows: Row[] = [...climb(10, 9999, -1), [9990, 10010, 9989, 10008], [10008, 10009, 9990, 9995]];
  const early = (r: Row[], from = TODAY) => play("medias-5-10", candles(r, from, 1)).at(-1);
  it("buys at the high of the candle that closes into the averages as they cross", () => {
    expect(early(rows)).toMatchObject({ side: 1, level: 10009, stop: 10009 - 40, target: { short: 10 }, candles: 1 });
  });
  it("sells at the low, the other way round", () => {
    expect(early(rows.map(([o, h, l, c]): Row => [20000 - o, 20000 - l, 20000 - h, 20000 - c]))).toMatchObject({ side: -1, level: 9991, stop: 9991 + 40, target: { short: 10 } });
  });
  it("wants the last close over both averages, this one not over them, and the crossing", () => {
    expect(early([...rows.slice(0, -1), [10008, 10012, 9990, 10010]])).toBeFalsy();
    expect(early([...rows.slice(0, -2), [9990, 9992, 9989, 9990], [9990, 9994, 9989, 9993]])).toBeFalsy();
    expect(early([...rows.slice(0, -1), [10008, 10009, 9970, 9971]])).toBeFalsy(); // so low that the averages do not cross
  });
  it("only until the 11:30 candle", () => {
    const from = (start: string) => b3Time("2026-12-22", start);
    expect(early(rows, from("11:19"))).toBeTruthy(); // signal in the 11:30 candle
    expect(early(rows, from("11:20"))).toBeFalsy();
  });
});

describe("breakouts", () => {
  const five: Row = [10000, 10020, 9990, 10010];
  it("first five minutes: needs the close outside and more volume; one trade a day", () => {
    const rows: Row[] = [five, [10010, 10018, 10005, 10015], [10015, 10040, 10012, 10030, 50], [10030, 10031, 10000, 10010], [10010, 10050, 10010, 10045, 90]];
    const o = play("primeiros-5", candles(rows));
    expect(o.map(Boolean)).toEqual([false, false, true, false, false]);
    expect(o[2]).toMatchObject({ side: 1, level: null, stop: 9989 });
    expect(play("primeiros-5", candles([...rows.slice(0, 2), [10015, 10040, 10012, 10030, 5]])).at(-1)).toBeFalsy();
  });
  it("direction of the first five minutes, at one time only, with candles of any size", () => {
    expect(play("direcao-5", candles([five, five])).map(Boolean)).toEqual([true, false]);
    // No candle of 2 minutes ends at minute 5: the second one, at minute 4, is the last inside.
    expect(play("direcao-5", candles([five, five, five], TODAY, 2)).map(Boolean)).toEqual([false, true, false]);
    const o = play("direcao-5", candles([[10000, 10005, 9995, 9998], [9998, 10003, 9990, 10001], [10001, 10008, 10000, 10006], [10006, 10009, 10002, 10004], [10004, 10012, 10003, 10011], five], TODAY, 1));
    expect(o.map(Boolean)).toEqual([false, false, false, false, true, false]);
    expect(o[4]).toMatchObject({ side: 1, stop: 9989 });
  });
  it("volatility: half of yesterday's range above the opening", () => {
    const o = play("volatilidade", candles([five, [10010, 10102, 10010, 10090], five]));
    expect(o[0]).toMatchObject({ side: 1, level: 10100, stop: 10050 });
    expect(o.slice(1).some(Boolean)).toBe(false);
  });
  it("13:00: near the day's high", () => {
    const rows: Row[] = [[10000, 10100, 9900, 10000], ...same(46, [10000, 10010, 9990, 10000]), [10000, 10095, 9990, 10090], [10090, 10099, 10080, 10095]];
    expect(play("meio-dia", candles(rows)).map(Boolean).lastIndexOf(true)).toBe(47);
    expect(play("meio-dia", candles(rows))[47]).toMatchObject({ side: 1, stop: 10000 });
  });
  it("noise area: only at half hours, beyond the usual distance, and leaves when it comes back", () => {
    const usual = Array.from({ length: 5 }, (_, d) => candles([...same(5, [10000, 10020, 9990, 10010]), [10010, 10020, 9990, 10050], ...same(6, [10050, 10060, 10000, 10000])], b3Time(`2026-12-${15 + d + (d > 3 ? 2 : 0)}`, "09:00"))).flat();
    const rows = (c: number): Row[] => [...same(5, [10000, 10090, 9990, 10080]), [10080, 10090, 10000, c]];
    expect(play("area-de-ruido", candles(rows(10051)), usual).map(Boolean)).toEqual([false, false, false, false, false, true]);
    expect(play("area-de-ruido", candles(rows(10049)), usual).some(Boolean)).toBe(false);
    const s = IDEAS.find((m) => m.id === "area-de-ruido")!.start(usual, 1);
    const [a, b] = [candles(rows(10051)), candles(rows(10049))];
    a.forEach((c, i) => s.next(c, i, false));
    expect(s.exit!(a[5]!, 1)).toBe(false);
    const t = IDEAS.find((m) => m.id === "area-de-ruido")!.start(usual, 1);
    b.forEach((c, i) => t.next(c, i, false));
    expect(t.exit!(b[5]!, 1)).toBe(true);
  });
});

describe("confluence", () => {
  const look = (rows: Row[]) => {
    const x = new Look(YESTERDAY, 1);
    for (const c of candles(rows)) x.add(c);
    return x;
  };
  it("in a rise, most families agree; in a market without direction, none is counted as a trend", () => {
    const up = votes(look(climb(60, 10000, 10).map((r, i): Row => [r[0], r[1], r[2], r[3] + (i % 4 === 0 ? -3 : 3), 10, r[3] - 60])));
    expect(up.regime).toBe("tendência");
    expect(up.count).toBeGreaterThanOrEqual(4);
    expect(votes(look(Array.from({ length: 60 }, (_, i): Row => (i % 2 ? [9995, 10012, 9992, 10005] : [10005, 10008, 9988, 9995])))).regime).toBe("lateral");
  });
  it("orders once when the votes arrive, not at every candle", () => {
    const o = MARKETS.map((d) => play("confluencia", d.at(-1)!, d.slice(0, -1).flat()));
    for (const day of o) for (let i = 1; i < day.length; i++) if (day[i] && day[i - 1]) expect(day[i]!.side).not.toBe(day[i - 1]!.side);
  });
});

describe("measures", () => {
  it("knows yesterday, today and the hour", () => {
    const x = new Look(YESTERDAY, 1);
    for (const c of candles(same(6, [10000, 10010, 9990, 10005]))) x.add(c);
    expect(x.yesterday).toMatchObject({ o: 10000, h: 10100, l: 9900, c: 10000 });
    expect([x.n, x.minutes, x.clock]).toEqual([6, 30, 9.5 * 3_600_000]);
    expect(x.dayRange()).toBe(200);
    expect(x.dayRange(2)).toBeNaN();
  });
  it("agrees with sums done by hand", () => {
    const x = new Look([], 1);
    for (const c of candles([[10, 12, 9, 11], [11, 14, 10, 13], [13, 13, 8, 9]])) x.add(c);
    expect(x.ema(3)).toBeCloseTo(10.5, 9); // 11, 12, 10.5
    expect(x.mean(3)).toBe(11);
    expect(x.deviation(3)).toBeCloseTo(Math.sqrt(8 / 3), 9);
    expect(x.atr(2)).toBeCloseTo(4.25, 9); // 3, 3.5, 4.25
    expect(x.rsi(2)).toBeCloseTo(20, 9); // up 0, 1, .5; down 0, 0, 2
    expect(x.stochastic(3)).toBeCloseTo(100 / 6, 9);
    expect(x.weighted(3)).toBeCloseTo(64 / 6, 9); // 11, 13 twice, 9 three times
    expect(x.weighted(3, 1)).toBeNaN();
    expect([x.high(3), x.low(2, 1)]).toEqual([14, 9]);
  });
});
