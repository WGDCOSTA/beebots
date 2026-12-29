import { describe, expect, it } from "vitest";
import { defaults, FAMILIES, group, IDS, INDICATORS, majority, read, scoreOf, Series, specOf, votesOf, type Candle, type Id } from "../src/b3/indicators/calc.js";
import { ABOUT, FAMILY } from "../src/b3/indicators/about.js";

const M = 60_000;
const START = 1_798_459_200_000;
/** A made-up walk of three sessions, a hundred candles each. */
const walk = (n: number, vol = true): Candle[] =>
  Array.from({ length: n }, (_, i) => {
    const at = (k: number) => 1000 + 30 * Math.sin(k / 5) + 7 * Math.sin(k * 1.7) + k * 0.4;
    const [o, c] = [at(i - 1), at(i)];
    return { ts: START + Math.floor(i / 100) * 86_400_000 + (i % 100) * 5 * M, o, h: Math.max(o, c) + 3 + 2 * Math.sin(i * 2.3), l: Math.min(o, c) - 3 - 2 * Math.cos(i * 1.1), c, vol: vol ? 100 + 60 * Math.sin(i * 0.9) : 0 };
  });
/** Closes only, in candles without shadows. */
const closes = (xs: number[], vol = 1): Candle[] => xs.map((c, i) => ({ ts: i * M, o: xs[i - 1] ?? c, h: Math.max(c, xs[i - 1] ?? c), l: Math.min(c, xs[i - 1] ?? c), c, vol }));
const last = (x: ArrayLike<number>) => x[x.length - 1]!;

/** Of the walk: the last value of each line, and how many candles expected a rise and a fall. They came from a separate
 * program, written from the textbook definitions, which also agreed on 28 thousand real candles. */
const WANT: Record<Id, [number[], [number, number]]> = {
  medias: [[1128.229192, 1125.439823], [161, 119]],
  media: [[1080.906014], [101, 0]],
  hull: [[1134.464589], [145, 132]],
  vwma: [[1128.190512], [152, 129]],
  macd: [[5.28419, 8.5603], [140, 127]],
  adx: [[23.514422, 18.937232, 23.473458], [87, 32]],
  ichimoku: [[1132.997649, 1113.391582, 1103.490896, 1100.938305], [114, 31]],
  sar: [[1150.554342], [156, 143]],
  supertrend: [[1109.946261], [149, 141]],
  aroon: [[76.0, 0.0], [65, 38]],
  vortex: [[0.998454, 1.084763], [150, 136]],
  trix: [[0.116677, 0.104665], [124, 125]],
  ifr: [[44.485068], [0, 2]],
  ifrest: [[1.171888, 4.675485], [99, 104]],
  estocastico: [[22.982631, 39.367673], [92, 106]],
  williams: [[-95.895557], [94, 105]],
  cci: [[-68.272118], [63, 75]],
  roc: [[-1.724273], [151, 137]],
  ultimate: [[38.257759], [0, 1]],
  awesome: [[15.345524], [159, 108]],
  tsi: [[10.632562, 16.738736], [125, 132]],
  bollinger: [[1128.739494, 1161.41759, 1096.061399], [15, 22]],
  keltner: [[1125.873214, 1153.295508, 1098.45092], [33, 9]],
  donchian: [[1120.046006, 1155.714901, 1084.37711], [26, 15]],
  atr: [[13.597985, 13.237629], [0, 0]],
  desvio: [[16.339048, 19.365038], [27, 39]],
  choppiness: [[53.655325], [83, 0]],
  aperto: [[161.425409], [0, 0]],
  mfi: [[53.061157], [13, 19]],
  obv: [[113.732964, 236.047716], [145, 136]],
  cmf: [[0.053194], [115, 90]],
  ad: [[509.868763, 581.218421], [148, 133]],
  vwap: [[1100.237239, 1152.238022, 1048.236456], [11, 19]],
  forcaindex: [[-164.464143], [139, 148]],
  perfil: [[1110.674153, 1144.157671, 1080.159616], [67, 44]],
  volrel: [[46.001902], [0, 53]],
  pivos: [[1076.195929, 1142.921984, 1032.896887, 1186.221025, 966.170832], [0, 14]],
  camarilla: [[1129.879844, 1069.366041, 1160.136745, 1039.109139], [28, 35]],
  fibonacci: [[1106.730017, 1118.290449, 1095.169584], [61, 0]],
  ontem: [[1099.622942, 1119.49497, 1009.469874], [64, 0]],
  abertura: [[1099.622942, 1111.846655, 1074.210425], [97, 62]],
  redondos: [[1100.0], [21, 20]],
};

describe("indicators", () => {
  it("match the textbook", () => {
    const x = new Series(walk(300), { round: 50 });
    for (const id of IDS) {
      const { lines, side } = read(x, id);
      const [values, [up, down]] = WANT[id];
      expect(lines.length, id).toBe(values.length);
      values.forEach((v, i) => expect(last(lines[i]!), `${id} ${i}`).toBeCloseTo(v, 5));
      expect([side.filter((v) => v > 0).length, side.filter((v) => v < 0).length], id).toEqual([up, down]);
    }
  });

  it("never use a later candle", () => {
    const [all, part] = [new Series(walk(300), { round: 50 }), new Series(walk(230), { round: 50 })];
    for (const id of IDS) {
      const [a, b] = [read(all, id), read(part, id)];
      expect([...a.side.slice(0, 230)], id).toEqual([...b.side]);
      b.lines.forEach((x, i) => expect([...a.lines[i]!.slice(0, 230)], id).toEqual([...x]));
    }
  });

  it("say nothing until there is enough past", () => {
    const x = new Series(walk(20));
    for (const id of ["macd", "media", "ichimoku", "atr", "pivos", "ontem", "fibonacci"] as const) {
      const { lines, side } = read(x, id);
      expect(last(side), id).toBe(0);
      expect(last(lines.at(-1)!), id).toBeNaN();
    }
    for (const id of IDS) expect(() => read([], id), id).not.toThrow();
  });

  it("expect what the books say", () => {
    const rising = closes(Array.from({ length: 260 }, (_, i) => 1000 + i * i));
    const falling = closes(Array.from({ length: 260 }, (_, i) => 90_000 - i * i));
    const trend: Id[] = ["medias", "media", "hull", "macd", "adx", "ichimoku", "sar", "supertrend", "aroon", "vortex", "roc", "awesome", "donchian", "obv", "forcaindex"];
    const back: Id[] = ["ifr", "estocastico", "williams", "cci", "mfi", "ultimate"];
    for (const id of trend) expect([last(read(rising, id).side), last(read(falling, id).side)], id).toEqual([1, -1]);
    for (const id of back) expect([last(read(rising, id).side), last(read(falling, id).side)], id).toEqual([-1, 1]);
  });

  it("take a still market for neutral", () => {
    const x = new Series(closes(Array(260).fill(1000)), { round: 50 });
    expect(last(read(x, "ifr").lines[0]!)).toBe(50);
    expect(last(read(x, "cci").lines[0]!)).toBe(0);
    // The parabolic is always on one side, and quiet is what the volume of every candle is.
    for (const id of IDS) if (!["sar", "supertrend", "atr", "desvio"].includes(id)) expect(last(read(x, id).side), id).toBe(0);
  });

  it("count a value on the line as past it, whatever the rounding", () => {
    for (const low of [0.1, 0.7, 1.3, 3.7, 1000.3]) {
      const c = low + 0.8 * 0.3;
      const r = read(Array.from({ length: 30 }, (_, i): Candle => ({ ts: i * M, o: low, h: low + 0.3, l: low, c, vol: 1 })), "estocastico");
      expect(last(r.side), `${low}: ${last(r.lines[0]!)}`).toBe(-1);
    }
  });

  it("mark a round number only where the price crosses it, and not from one day to the next", () => {
    const day = (ts: number) => Math.floor(ts / (4 * M));
    const x = new Series(closes([990, 1010, 1020, 1000, 990, 1060, 1040]), { round: 50, day });
    expect([...read(x, "redondos").side]).toEqual([0, 1, 0, -1, 0, 1, -1]);
  });

  it("obey other settings", () => {
    const x = new Series(walk(300));
    expect(last(read(x, "ifr", [2]).lines[0]!)).not.toBeCloseTo(last(read(x, "ifr").lines[0]!), 1);
    // Both averages alike: neither is on top.
    expect(read(x, "medias", [9, 9]).side.some(Boolean)).toBe(false);
    expect([...read(x, "medias", [21, 9]).side]).toEqual([...read(x, "medias").side]);
  });

  it("each have words, settings within their limits, and a family", () => {
    expect(IDS).toHaveLength(42);
    for (const id of IDS) {
      const { params, family } = specOf(id);
      expect(FAMILIES).toContain(family);
      expect(FAMILY[family].name).toBeTruthy();
      for (const p of params) expect(p.value >= p.min && p.value <= p.max, id).toBe(true);
      const { lines } = INDICATORS[id].read(new Series(walk(10)), defaults(id) as never);
      expect(ABOUT[id].lines.length, id).toBe(lines.length);
    }
  });
});

describe("the votes", () => {
  const all = (side: number) => IDS.map((id) => ({ id, side }));
  it("are one for each family, however many agree", () => {
    const votes = votesOf(all(1));
    expect(votes.map((v) => v.vote)).toEqual([1, 1, 1, 1, 1]);
    // What tells only how much the price moves has none.
    expect(votes.find((v) => v.family === "volatilidade")!.all).toBe(3);
    expect(scoreOf(votes)).toBe(5);
    expect(votesOf([{ id: "ifr", side: -1 }])).toEqual([{ family: "forca", up: 0, down: 1, all: 1, vote: -1 }]);
    expect(votesOf([{ id: "atr", side: 1 }])).toEqual([]);
  });
  it("need a lead of a third of the family, and two families for a majority", () => {
    const trend = IDS.filter((id) => specOf(id).family === "tendencia");
    const some = (up: number, down: number) => votesOf(trend.map((id, i) => ({ id, side: i < up ? 1 : i < up + down ? -1 : 0 })))[0]!.vote;
    expect([some(4, 0), some(3, 0), some(6, 3), some(6, 2), some(2, 8)]).toEqual([1, 0, 0, 1, -1]);
    expect([majority(1), majority(2), majority(-2), majority(0)]).toEqual([0, 1, -1, 0]);
  });
});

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
