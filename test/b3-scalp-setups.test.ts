import { describe, expect, it } from "vitest";
import type { C } from "../src/b3/scalp/candles.js";
import { METHODS, SETUPS } from "../src/b3/scalp/setups.js";
import { b3Time } from "../src/b3/calendar.js";
import { fromTicks } from "../src/b3/scalp/candles.js";
import { simulate, type Order } from "../src/b3/scalp/sim.js";

type Row = [number, number, number, number?]; // high, low, close, vwap
const MIN = 60_000;
const candles = (rows: Row[]): C[] => rows.map(([h, l, c, vwap], i) => ({ ts: i * MIN, end: (i + 1) * MIN, o: c, h, l, c, vol: 1, vwap: vwap ?? c }));
const method = (id: string) => METHODS.find((m) => m.id === id)!;
type Out = Array<Order | null | undefined>;
const play = (id: string, rows: Row[], busy: number[] = [], past: C[] = []): Out => {
  const s = method(id).start(past, 1);
  return candles(rows).map((c, i) => s.next(c, i, !busy.includes(i)));
};
const flip = (rows: Row[]): Row[] => rows.map(([h, l, c, v]) => [20000 - l, 20000 - h, 20000 - c, v === undefined ? undefined : 20000 - v]);
/** The same picture upside down must give the same orders on the other side. */
function mirrored(id: string, rows: Row[]) {
  const [a, b] = [play(id, rows), play(id, flip(rows))];
  expect(b.map((o) => o && { ...o, side: -o.side, level: o.level === null ? null : 20000 - o.level, stop: 20000 - o.stop })).toEqual(a.map((o) => o && { ...o }));
}
const flat = (n: number, p: number): Row[] => Array.from({ length: n }, () => [p + 2, p - 2, p]);
/** n candles, each `step` above the last, starting at p. */
const climb = (n: number, p: number, step: number): Row[] => Array.from({ length: n }, (_, i) => [p + i * step + 2, p + i * step - 2, p + i * step]);
const count = (o: Out) => o.filter(Boolean).length;

describe("9.1", () => {
  const rows: Row[] = [...climb(20, 10000, -10), [9870, 9805, 9868]];
  it("buys above the candle that turns the average up", () => {
    const o = play("9.1", rows);
    expect(count(o)).toBe(1);
    expect(o[20]).toMatchObject({ side: 1, level: 9871, stop: 9804, target: { short: 67, long: 134 }, breakeven: 67 });
    mirrored("9.1", rows);
  });
  it("needs a turn", () => expect(count(play("9.1", climb(30, 10000, 10)))).toBe(0));
  it("waits while the average rises, for 5 candles", () => {
    const quiet: Row[] = Array.from({ length: 7 }, () => [9870, 9860, 9868]);
    expect(count(play("9.1", [...rows, ...quiet]))).toBe(5);
    expect(play("9.1", [...rows, [9865, 9700, 9702]])[21]).toMatchObject({ side: -1 });
  });
  it("is used up once its level trades, or while in a position", () => {
    expect(play("9.1", [...rows, [9871, 9860, 9868], [9870, 9860, 9868]])[21]).toBeFalsy();
    expect(play("9.1", [...rows, [9870, 9860, 9868], [9870, 9860, 9868]], [21])[22]).toBeFalsy();
  });
});

describe("9.2", () => {
  const up = climb(20, 10000, 10); // last: 10192, 10188, 10190
  const rows: Row[] = [...up, [10192, 10184, 10186]];
  it("buys above a candle that closes under the previous low, with the average rising", () => {
    const o = play("9.2", rows);
    expect(count(o)).toBe(1);
    expect(o[20]).toMatchObject({ side: 1, level: 10193, stop: 10183 });
    mirrored("9.2", rows);
  });
  it("needs the close under the previous low", () => expect(count(play("9.2", [...up, [10192, 10184, 10188]]))).toBe(0));
  it("moves the order to the next candle", () => {
    expect(play("9.2", [...rows, [10190, 10182, 10189]])[21]).toMatchObject({ level: 10191, stop: 10181 });
  });
  it("cancels when the average turns", () => expect(play("9.2", [...rows, [10186, 10000, 10002]])[21]?.side).not.toBe(1));
});

describe("ponto contínuo", () => {
  const up = climb(30, 10000, 10); // close 10290; average of 21 near 10195
  const touch: Row = [10292, 10190, 10280];
  it("buys above the candle that touches the average", () => {
    const o = play("ponto-continuo", [...up, touch]);
    expect(count(o)).toBe(1);
    expect(o[30]).toMatchObject({ side: 1, level: 10293, stop: 10189 });
    mirrored("ponto-continuo", [...up, touch]);
  });
  it("needs the touch, and a rising average", () => {
    expect(count(play("ponto-continuo", [...up, [10292, 10240, 10280]]))).toBe(0);
    expect(count(play("ponto-continuo", [...flat(30, 10000), [10002, 9990, 10000]]))).toBe(0);
  });
  it("moves the level but keeps the stop", () => {
    expect(play("ponto-continuo", [...up, touch, [10288, 10250, 10285]])[31]).toMatchObject({ level: 10289, stop: 10189 });
  });
  it("cancels when the average turns", () => expect(play("ponto-continuo", [...up, touch, [10280, 10000, 10010]])[31]).toBeFalsy());
});

describe("Holy Grail", () => {
  const up = climb(60, 10000, 10); // close 10590; average of 20 near 10495
  it("buys the first pullback to the average in a strong trend", () => {
    // The last candles climb faster, so that the ADX is still rising.
    const rows: Row[] = [...flat(30, 10000), ...climb(25, 10010, 10), [10253, 10100, 10240]];
    const o = play("holy-grail", rows);
    expect(count(o)).toBe(1);
    expect(o[55]).toMatchObject({ side: 1, level: 10254, stop: 10099 });
    mirrored("holy-grail", rows);
    // Next candle: above its high, under the lowest low of the pullback.
    expect(play("holy-grail", [...rows, [10245, 10090, 10200]])[56]).toMatchObject({ level: 10246, stop: 10089 });
  });
  it("needs a rising ADX", () => {
    // A straight climb holds the ADX at 100: strong, but no longer rising.
    expect(count(play("holy-grail", [...up, [10592, 10480, 10580]]))).toBe(0);
  });
});

describe("second entry", () => {
  const up = climb(30, 10000, 10); // top 10292
  const legs: Row[] = [[10288, 10270, 10272], [10290, 10268, 10280], [10285, 10262, 10284]];
  it("buys the second attempt after a pullback", () => {
    const o = play("segunda-entrada", [...up, ...legs]);
    expect(o.slice(30).map(Boolean)).toEqual([false, false, true]);
    expect(o[32]).toMatchObject({ side: 1, level: 10286, stop: 10261 });
    mirrored("segunda-entrada", [...up, ...legs]);
  });
  it("ignores the first attempt and a weak close", () => {
    expect(play("segunda-entrada", [...up, [10288, 10270, 10287]])[30]).toBeFalsy();
    expect(play("segunda-entrada", [...up, legs[0]!, legs[1]!, [10285, 10262, 10270]])[32]).toBeFalsy();
  });
  it("ends with the second attempt", () => {
    expect(play("segunda-entrada", [...up, ...legs, [10289, 10280, 10288], [10287, 10270, 10286]]).slice(33).some(Boolean)).toBe(false);
  });
});

describe("opening range", () => {
  const range: Row[] = [[10050, 10000, 10040], ...flat(14, 10030)];
  it("buys above the first 15 minutes, with the stop in the middle", () => {
    const o = play("faixa-abertura", range);
    expect(o.slice(0, 14).some(Boolean)).toBe(false);
    expect(o[14]).toMatchObject({ side: 1, level: 10051, stop: 10025, target: { short: 26, long: 52 } });
    mirrored("faixa-abertura", range);
  });
  it("waits on the side nearest to the price", () => {
    expect(play("faixa-abertura", [...range, [10010, 10005, 10006]])[15]).toMatchObject({ side: -1, level: 9999, stop: 10025 });
  });
  it("trades once per side", () => {
    const o = play("faixa-abertura", [...range, [10060, 10030, 10040], [10041, 10038, 10040], [10020, 9990, 10010], [10040, 10030, 10040]]);
    expect(o[15]).toMatchObject({ side: -1 });
    expect(o[16]).toMatchObject({ side: -1 });
    expect(o.slice(17).some(Boolean)).toBe(false);
  });
  it("measures 15 minutes of clock in larger candles", () => {
    const s = method("faixa-abertura").start([], 1);
    const o = range.slice(0, 4).map(([h, l, c], i) => s.next({ ts: i * 5 * MIN, end: (i + 1) * 5 * MIN, o: c, h, l, c, vol: 1, vwap: c }, i, true));
    expect(o.map(Boolean)).toEqual([false, false, true, true]);
  });
});

describe("VWAP pullback", () => {
  const up = climb(30, 10000, 10).map(([h, l, c]): Row => [h, l, c, 10100]);
  const dip: Row[] = [[10290, 10190, 10230, 10100], [10275, 10220, 10272, 10100]];
  it("buys at the market when the price takes the short average back", () => {
    const o = play("recuo-vwap", [...up, ...dip]);
    expect(o.slice(30).map(Boolean)).toEqual([false, true]);
    expect(o[31]).toMatchObject({ side: 1, level: null, stop: 10189, target: { short: 83, long: 166 } });
    mirrored("recuo-vwap", [...up, ...dip]);
  });
  it("needs the price above the day's average", () => {
    expect(count(play("recuo-vwap", [...up, ...dip].map(([h, l, c]): Row => [h, l, c, 10500])))).toBe(0);
  });
  it("leaves on the other side of the day's average", () => {
    const s = method("recuo-vwap").start([], 1);
    const [above, below] = candles([[10, 9, 10, 9], [10, 7, 8, 9]]);
    expect([s.exit!(above!, 1), s.exit!(below!, 1), s.exit!(above!, -1), s.exit!(below!, -1)]).toEqual([false, true, true, false]);
  });
});

describe("every method", () => {
  const FIRST = METHODS.slice(0, 9);
  it("has the first 9, with the warm-up of the design", () => {
    expect(FIRST.map((m) => m.id)).toEqual(["fimathe", "fimathe-pcm", "9.1", "9.2", "ponto-continuo", "holy-grail", "segunda-entrada", "faixa-abertura", "recuo-vwap"]);
    expect(FIRST.filter((m) => m.warmup === 0).map((m) => m.id)).toEqual(["fimathe", "fimathe-pcm", "faixa-abertura"]);
    expect(SETUPS.filter((m) => m.warmup).every((m) => m.warmup === 50)).toBe(true);
  });

  it("yesterday's orders do not wait today", () => {
    const past = candles([...climb(20, 10000, -10), [9870, 9805, 9868]]);
    expect(play("9.1", [[9869, 9860, 9868]], [], past)[0]).toBeFalsy();
  });

  it("gives signals in a random market, always with the stop behind the entry", () => {
    let x = 3;
    const rnd = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648;
    let p = 10000;
    const rows: Row[] = Array.from({ length: 1500 }, () => {
      const o = p;
      p += Math.round((rnd() - 0.5) * 24);
      return [Math.max(o, p) + Math.floor(rnd() * 6), Math.min(o, p) - Math.floor(rnd() * 6), p, 10000];
    });
    for (const m of FIRST) {
      const all = play(m.id, rows);
      expect(count(all), m.id).toBeGreaterThan(0);
      all.forEach((o, i) => o && expect(((o.level ?? rows[i]![2]) - o.stop) * o.side, m.id).toBeGreaterThan(0));
    }
  });

  it("never looks ahead: erasing the future changes nothing before it", () => {
    let x = 11;
    const rnd = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648;
    let p = 170000;
    const n = 20000;
    const start = b3Time("2026-12-22", "09:00");
    const all = { symbol: "WING27", date: "2026-12-22", ts: Float64Array.from({ length: n }, (_, i) => start + i * 1500), price: Float64Array.from({ length: n }, () => (p += Math.round((rnd() - 0.5) * 6) * 5)), vol: new Float64Array(n).fill(1) };
    const cut = 13217;
    const until = all.ts[cut - 1]!;
    const early = { ...all, ts: all.ts.slice(0, cut), price: all.price.slice(0, cut), vol: all.vol.slice(0, cut) };
    for (const m of METHODS) {
      // The last candle of the cut day is not over: nothing that depends on it counts.
      const keep = (t: { out: number }) => t.out < until - 120_000;
      const [a, b] = [all, early].map((t) => simulate(m, [fromTicks(t, "WIN", 1)], "curto").trades.filter(keep));
      expect(b, m.id).toEqual(a);
      // A random market has no trend strong enough for the Holy Grail.
      if (FIRST.includes(m) && m.id !== "holy-grail") expect(a!.length, m.id).toBeGreaterThan(0);
    }
  });
});
