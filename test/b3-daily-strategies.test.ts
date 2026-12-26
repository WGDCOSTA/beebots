import { describe, expect, it } from "vitest";
import { adjust } from "../src/b3/daily/adjust.js";
import type { DailyRow } from "../src/b3/daily/cotahist.js";
import { context, type Ctx } from "../src/b3/daily/context.js";
import { neighbours } from "../src/b3/daily/rules.js";
import { FAMILIES } from "../src/b3/daily/strategies.js";
import { paper, random, weekdays } from "./b3-daily-util.js";

const ctxOf = (papers: DailyRow[][], dates: string[], rate = 0): Ctx =>
  context(new Map(papers.map((p) => [p[0]!.ticker, adjust(p, [], []).days])), dates, new Map(dates.map((d) => [d, rate])));

/** Signals of one paper with the given closes: "B" buy, "S" sell, "." nothing. */
function trace(family: string, params: Record<string, number>, closes: number[], o: { rate?: number; tweak?: (rows: DailyRow[]) => void } = {}): string {
  const dates = weekdays(closes.length);
  const rows = paper("AAAA3", dates, closes);
  o.tweak?.(rows);
  const s = FAMILIES[family]!.make(params).prepare(ctxOf([rows], dates, o.rate));
  return closes.map((_, i) => (s.score("AAAA3", i) !== null ? "B" : s.exit("AAAA3", i) ? "S" : ".")).join("");
}
const up = (n: number, from = 100, step = 0.1) => Array.from({ length: n }, (_, i) => from + step * i);

describe("signals by family", () => {
  it("medias", () => expect(trace("medias", { curta: 2, longa: 3 }, [10, 10, 10, 13, 13, 7, 7])).toBe("...BBSS"));
  it("media200", () => expect(trace("media200", { n: 3 }, [10, 10, 13, 9, 9])).toBe("..BSS"));
  it("rompimento", () => expect(trace("rompimento", { n: 4 }, [10, 11, 10, 11, 12, 11, 9, 9])).toBe("....B.S."));
  it("momento", () => {
    expect(trace("momento", { n: 2 }, [10, 10, 11, 10, 10])).toBe("..BSS");
    expect(trace("momento", { n: 2 }, [100, 100, 101, 101, 103], { rate: 0.01 })).toBe("..SSS");
  });
  it("ifr2", () => {
    const t = trace("ifr2", { x: 10 }, [...up(205), 120.2, 118, 121, 122]);
    expect(t.slice(-5)).toBe("S.BSS"); // one small fall is not enough: it must be oversold
    expect(trace("ifr2", { x: 10 }, [...up(205, 200, -0.1), 170, 160]).slice(-2)).not.toContain("B");
  });
  it("ifr14", () => expect(trace("ifr14", { x: 30 }, [...up(15, 100, -1), 100, 110]).slice(-4)).toBe(".B.S"));
  it("bollinger", () => expect(trace("bollinger", { k: 2 }, [...Array.from({ length: 20 }, (_, i) => 100 + (i % 2)), 90, 101]).slice(-2)).toBe("BS"));
  it("media5", () => expect(trace("media5", { x: 3 }, [...up(205, 100, 0.2), 134, 141]).slice(-2)).toBe("BS"));
  it("contracao", () => {
    const wide = Array.from({ length: 30 }, (_, i) => (i % 2 ? 110 : 90));
    const tight = Array.from({ length: 12 }, (_, i) => (i % 2 ? 101 : 100));
    expect(trace("contracao", { n: 20 }, [...wide, ...tight, 104, 95]).slice(-3)).toBe(".BS");
    expect(trace("contracao", { n: 20 }, [...wide, ...tight, ...wide.slice(0, 14), 120]).slice(-1)).toBe(".");
  });
  it("volume", () => {
    const burst = (last: number) => trace("volume", { k: 3 }, [...up(20), last], { tweak: (r) => (r.at(-1)!.volume *= 4) }).slice(-1);
    expect(burst(110)).toBe("B");
    expect(burst(90)).toBe(".");
    expect(FAMILIES.volume!.make({ k: 3 }).maxDays).toBe(10);
  });
  it("momentoRelativo buys the 10 strongest and leaves only past the 20th place", () => {
    const dates = weekdays(200);
    const papers = Array.from({ length: 30 }, (_, k) => paper(`P${String(k).padStart(3, "0")}3`, dates, up(200, 100, (30 - k) / 100)));
    const s = FAMILIES.momentoRelativo!.make({ n: 126 }).prepare(ctxOf(papers, dates));
    const at = (k: number) => [s.score(papers[k]![0]!.ticker, 199) !== null, s.exit(papers[k]![0]!.ticker, 199)];
    expect([at(0), at(9), at(10), at(19), at(20)]).toEqual([[true, false], [true, false], [false, false], [false, false], [false, true]]);
    expect(s.score("P0003", 199)!).toBeGreaterThan(s.score("P0013", 199)!);
  });
  it("forca compares with the basket, not with the price", () => {
    const dates = weekdays(200);
    const papers = [paper("SLOW3", dates, up(200, 100, 0.1)), paper("FAST3", dates, up(200, 100, 1))];
    const s = FAMILIES.forca!.make({ n: 20 }).prepare(ctxOf(papers, dates));
    expect(s.score("FAST3", 199)).not.toBeNull();
    expect(s.score("SLOW3", 199)).toBeNull(); // at its own high, but losing to the basket
    expect(s.exit("SLOW3", 199)).toBe(true);
  });
});

describe("no peeking and no memory across breaks", () => {
  const dates = weekdays(620);
  const r = random(7);
  const papers = Array.from({ length: 12 }, (_, k) => {
    let p = 50;
    const rows = paper(`P${10 + k}X3`, dates, dates.map(() => (p *= 1 + (r() - 0.495) * 0.05)));
    for (const x of rows) x.volume = 1e7 * (0.3 + r() * 4);
    // A split in two and, later, a reverse one.
    rows.forEach((x, i) => {
      const f = i >= 560 ? 5 : i >= 450 ? 0.5 : 1;
      x.dist = i >= 560 ? 102 : i >= 450 ? 101 : 100;
      x.mark = i === 450 ? "EB" : i === 560 ? "EG" : "";
      for (const key of ["open", "high", "low", "close"] as const) x[key] *= f;
    });
    return rows;
  });
  const cut = (n: number) => ctxOf(papers.map((p) => p.slice(0, n)), dates.slice(0, n), 0.0004);

  it.each(Object.keys(FAMILIES))("%s gives the same signals when the future is deleted", (family) => {
    const s = FAMILIES[family]!.make(FAMILIES[family]!.grid[0]!);
    const whole = s.prepare(cut(620));
    let buys = 0;
    let exits = 0;
    for (const n of [300, 449, 450, 451, 559, 560, 600]) {
      const past = s.prepare(cut(n));
      for (const [p] of papers.map((x) => [x[0]!.ticker] as const))
        for (let i = n - 60; i < n; i++) {
          const [a, b] = [past.score(p, i), whole.score(p, i)];
          expect(a === null).toBe(b === null);
          if (a !== null) expect(a).toBeCloseTo(b!, 6);
          expect(past.exit(p, i)).toBe(whole.exit(p, i));
          buys += a === null ? 0 : 1;
          exits += past.exit(p, i) ? 1 : 0;
        }
    }
    expect(buys).toBeGreaterThan(0);
    if (family !== "volume" && family !== "momentoRelativo") expect(exits).toBeGreaterThan(0);
  });

  it("restarts indicators after a break", () => {
    const n = 12;
    const d = weekdays(n);
    const rows = paper("AAAA3", d, [10, 11, 12, 13, 14, 15, 5, 6, 7, 8, 9, 10]);
    rows.forEach((x, i) => i >= 6 && (x.dist = 101)); // 15 → 5 with no known factor
    rows[6]!.open = 5;
    const s = FAMILIES.media200!.make({ n: 4 }).prepare(ctxOf([rows], d));
    expect(d.map((_, i) => (s.score("AAAA3", i) !== null ? "B" : s.exit("AAAA3", i) ? "S" : ".")).join("")).toBe("...BBB...BBB");
  });
});

it("neighbours move one parameter at a time by 20%", () => {
  expect(neighbours(FAMILIES.medias!.make({ curta: 20, longa: 100 })).map((s) => s.params)).toEqual([
    { curta: 16, longa: 100 }, { curta: 24, longa: 100 }, { curta: 20, longa: 80 }, { curta: 20, longa: 120 },
  ]);
  expect(neighbours(FAMILIES.bollinger!.make({ k: 1.5 })).map((s) => s.params.k)).toEqual([1.2, 1.8]);
});

it("has 12 families with 3 settings each", () => {
  expect(Object.values(FAMILIES).map((f) => f.grid.length)).toEqual(Array(12).fill(3));
});
