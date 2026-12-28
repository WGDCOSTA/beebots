import { describe, expect, it } from "vitest";
import { group, IDS, read, type Candle } from "../src/b3/indicators/calc.js";

const M = 60_000;
/** A made-up walk; the numbers expected below came from a separate program written from the textbook definitions. */
const walk = (n: number): Candle[] =>
  Array.from({ length: n }, (_, i) => {
    const at = (k: number) => 1000 + 30 * Math.sin(k / 5) + 7 * Math.sin(k * 1.7) + k * 0.4;
    const [o, c] = [at(i - 1), at(i)];
    return { ts: i * 5 * M, o, h: Math.max(o, c) + 3 + 2 * Math.sin(i * 2.3), l: Math.min(o, c) - 3 - 2 * Math.cos(i * 1.1), c, vol: 100 + 60 * Math.sin(i * 0.9) };
  });
/** Closes only, in candles without shadows. */
const closes = (xs: number[], vol = 1): Candle[] => xs.map((c, i) => ({ ts: i * M, o: xs[i - 1] ?? c, h: Math.max(c, xs[i - 1] ?? c), l: Math.min(c, xs[i - 1] ?? c), c, vol }));
const last = (x: Float64Array) => x[x.length - 1]!;

describe("indicators", () => {
  it("match the textbook", () => {
    const r = read(walk(80));
    const near = (id: (typeof IDS)[number], ...want: number[]) => want.forEach((w, i) => expect(last(r[id].lines[i]!)).toBeCloseTo(w, 8));
    near("ifr", 49.030015525592695);
    near("macd", 6.078196436124244, 8.490258426739178);
    near("estocastico", 16.08207579373357, 32.94310528122675);
    near("adx", 21.935064769597375, 19.40963935054362, 21.032042899559052);
    near("roc", -1.920026057421098);
    near("cci", -31.962784274387527);
    near("mfi", 42.286865087792705);
  });

  it("never use a later candle", () => {
    const [all, part] = [read(walk(80)), read(walk(60))];
    for (const id of IDS) {
      expect([...all[id].side.slice(0, 60)], id).toEqual([...part[id].side]);
      part[id].lines.forEach((x, i) => expect([...all[id].lines[i]!.slice(0, 60)], id).toEqual([...x]));
    }
  });

  it("say nothing until there is enough past", () => {
    const r = read(walk(20));
    expect(last(r.macd.lines[0]!)).toBeNaN();
    expect(last(r.ifr.lines[0]!)).not.toBeNaN();
    expect(last(r.placar.lines[0]!)).toBeNaN();
    expect([...r.macd.side].every((x) => x === 0)).toBe(true);
    expect(read([]).ifr.side).toHaveLength(0);
  });

  it("expect a fall when overbought and a rise when oversold, and to go on with a trend", () => {
    const rising = read(closes(Array.from({ length: 60 }, (_, i) => 1000 + i * i)));
    expect(last(rising.ifr.lines[0]!)).toBe(100);
    for (const id of ["ifr", "estocastico", "cci", "mfi"] as const) expect(last2(rising[id].side), id).toBe(-1);
    for (const id of ["macd", "adx", "roc"] as const) expect(last2(rising[id].side), id).toBe(1);
    const falling = read(closes(Array.from({ length: 60 }, (_, i) => 9000 - i * i)));
    for (const id of ["ifr", "estocastico", "cci", "mfi"] as const) expect(last2(falling[id].side), id).toBe(1);
    for (const id of ["macd", "adx", "roc"] as const) expect(last2(falling[id].side), id).toBe(-1);
    // Four against three: no majority to speak of.
    expect(last(rising.placar.lines[0]!)).toBe(-1);
    expect(last2(rising.placar.side)).toBe(0);
  });

  it("take a still market for neutral", () => {
    const r = read(closes(Array(60).fill(1000)));
    expect(last(r.ifr.lines[0]!)).toBe(50);
    expect(last(r.estocastico.lines[0]!)).toBe(50);
    expect(last(r.cci.lines[0]!)).toBe(0);
    for (const id of IDS) expect(last2(r[id].side), id).toBe(0);
  });

  it("count a value on the line as past it, whatever the rounding", () => {
    for (const low of [0.1, 0.7, 1.3, 3.7, 1000.3]) {
      const c = low + 0.8 * 0.3;
      const r = read(Array.from({ length: 30 }, (_, i): Candle => ({ ts: i * M, o: low, h: low + 0.3, l: low, c, vol: 1 }))).estocastico;
      expect(last2(r.side), `${low}: ${last(r.lines[0]!)}`).toBe(-1);
    }
  });

  it("have no MFI without volume, and count the others", () => {
    const r = read(walk(80).map((c) => ({ ...c, vol: 0 })));
    expect(last(r.mfi.lines[0]!)).toBeNaN();
    expect(last(r.placar.lines[0]!)).toBe(IDS.filter((x) => x !== "placar").reduce((a, id) => a + last2(r[id].side), 0));
  });
});

const last2 = (x: Int8Array) => x[x.length - 1]!;

describe("candles joined", () => {
  const five = [0, 5, 10, 15, 20].map((m, i): Candle => ({ ts: m * M, o: i, h: i + 10, l: i - 10, c: i + 1, vol: 2 }));
  it("keep the extremes, the ends and the volume", () => {
    expect(group(five, 15, 30 * M)).toEqual([
      { ts: 0, o: 0, h: 12, l: -10, c: 3, vol: 6 },
      { ts: 15 * M, o: 3, h: 14, l: -7, c: 5, vol: 4 },
    ]);
  });
  it("leave out the one that has not closed", () => {
    expect(group(five, 15, 25 * M)).toHaveLength(1);
    expect(group(five, 5, 25 * M)).toHaveLength(5);
    expect(group(five, 5, 24 * M)).toHaveLength(4);
  });
});
