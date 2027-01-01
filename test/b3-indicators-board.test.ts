import { COST } from "../src/b3/gold/rules.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { Board, idsIn, settingsIn } from "../src/b3/indicators/board.js";
import type { Candle } from "../src/b3/indicators/calc.js";
import { PAST } from "../src/b3/indicators/counts.js";
import { MINUTES, periodsOf, type Row, type SizeRow } from "../src/b3/indicators/past.js";
import { IDS, specOf, type Id } from "../src/b3/indicators/calc.js";
import type { C } from "../src/b3/scalp/candles.js";
import { B3Store } from "../src/b3/store.js";

const M = 60_000;
const TODAY = "2027-01-12";
const OPEN = b3Time(TODAY, "09:00");

describe("indicators board", () => {
  let store: B3Store;
  let now: number;
  let earlier: C[];
  let gold: Candle[];
  let board: Board;
  const item = (v: Awaited<ReturnType<Board["view"]>>, id: Id) => v.items.find((x) => x.id === id)!;
  const bars = (symbol: string, from: number, prices: number[]) =>
    store.upsertBars(symbol, prices.map((c, i) => ({ ts: from + i * M, o: c, h: c + 5, l: c - 5, c, vol: 10, trades: 1 })));

  beforeEach(() => {
    store = new B3Store(":memory:");
    now = OPEN + 60 * M + 3000;
    earlier = [];
    gold = [];
    board = new Board({ store, before: () => earlier, gold: async () => gold, now: () => now });
  });
  afterEach(() => store.close());

  /** The eve, in candles of five minutes. */
  const eve = (n: number, price: (i: number) => number): C[] =>
    Array.from({ length: n }, (_, i) => {
      const ts = b3Time("2027-01-11", "09:00") + i * 5 * M;
      return { ts, end: ts + 5 * M, o: price(i), h: price(i) + 5, l: price(i) - 5, c: price(i), vol: 10, vwap: price(i) };
    });

  it("joins the earlier sessions with today's minutes, closed candles only", async () => {
    earlier = eve(100, (i) => 170_000 + 10 * i);
    bars("WING27", OPEN, Array.from({ length: 58 }, (_, i) => 171_000 + 10 * i));
    now = OPEN + 58 * M + 2000;
    const v = await board.view("WIN", 5);
    expect(v).toMatchObject({ market: "WIN", minutes: 5, at: OPEN + 55 * M, price: 171_540, stale: false, cost: 17.5 });
    expect(v.items.map((x) => x.id)).toEqual([...IDS]);
    const ifr = item(v, "ifr");
    expect(ifr.value).toBe(100);
    expect(ifr.side).toBe(-1);
    // Overbought since long before: 111 candles, of which the first 14 have no value.
    expect(ifr.age).toBe(97);
    expect(v.candles).toHaveLength(111);
    expect(v.candles.at(-1)).toEqual({ at: OPEN + 55 * M, o: 171_500, h: 171_545, l: 171_495, c: 171_540, vol: 50 });
    expect(ifr.lines[0]).toHaveLength(111);
    // Still being made: for the chart only, no indicator uses it.
    expect(v.open).toEqual([{ at: OPEN + 60 * M, o: 171_550, h: 171_575, l: 171_545, c: 171_570, vol: 30 }]);
    // The last minute came: the candle is ready although its time has only just passed.
    bars("WING27", OPEN + 58 * M, [171_580, 171_590]);
    now = OPEN + 60 * M + 1000;
    expect(await board.view("WIN", 5)).toMatchObject({ at: OPEN + 60 * M, open: [] });
  });

  it("shows three hundred candles at most", async () => {
    gold = Array.from({ length: 500 }, (_, i) => ({ ts: OPEN - (500 - i) * 5 * M, o: 3600, h: 3602, l: 3599, c: 3601, vol: 0 }));
    const v = await board.view("XAU", 5);
    expect(v.have).toBe(500);
    expect(v.candles).toHaveLength(300);
    expect(v.items[0]!.lines[0]).toHaveLength(300);
  });

  it("waits for the last minute of a candle, but not for ever", async () => {
    earlier = eve(100, (i) => 170_000 + 10 * i);
    bars("WING27", OPEN, Array(59).fill(171_000));
    now = OPEN + 60 * M + 1000;
    expect((await board.view("WIN", 5)).at).toBe(OPEN + 55 * M);
    now = OPEN + 60 * M + 11_000;
    expect((await board.view("WIN", 5)).at).toBe(OPEN + 60 * M);
  });

  it("falls back on the contract's own minutes, and reads one minute from them", async () => {
    bars("WING27", b3Time("2027-01-11", "09:00"), Array.from({ length: 540 }, (_, i) => 170_000 + 5 * (i % 7)));
    bars("WING27", OPEN, Array(30).fill(170_000));
    now = OPEN + 30 * M + 2000;
    expect(item(await board.view("WIN", 5), "ifr").value).not.toBeNull();
    const one = await board.view("WIN", 1);
    expect(one.at).toBe(OPEN + 30 * M);
    expect(item(one, "macd").value).not.toBeNull();
  });

  it("says how many candles are missing, and that a reading is old", async () => {
    bars("WDOG27", OPEN, Array.from({ length: 60 }, (_, i) => 5500 + (i % 3) * 0.5));
    const v = await board.view("WDO", 15);
    expect(["ifr", "macd", "media", "pivos"].every((id) => item(v, id as Id).value === null && item(v, id as Id).side === 0)).toBe(true);
    expect(v).toMatchObject({ have: 4, cost: 1.74 });
    now = OPEN + 5 * 60 * M;
    expect((await board.view("WDO", 15)).stale).toBe(true);
    store.close();
    store = new B3Store(":memory:");
    board = new Board({ store, before: () => [], gold: async () => [], now: () => now });
    expect(await board.view("WIN", 60)).toMatchObject({ at: null, price: null, stale: true, have: 0, candles: [], open: [] });
  });

  it("reads gold without what needs volume", async () => {
    gold = Array.from({ length: 200 }, (_, i) => ({ ts: OPEN - (200 - i) * 5 * M, o: 3600 + i, h: 3602 + i, l: 3599 + i, c: 3601 + i, vol: 0 }));
    now = OPEN + 1000;
    const v = await board.view("XAU", 15);
    expect(v.cost).toBe(COST);
    expect(v.price).toBe(3800);
    expect(v.items.map((x) => x.id)).toEqual(IDS.filter((id) => !specOf(id).volume));
  });

  it("tells how often each reading came true, in points of today's price", async () => {
    earlier = eve(100, () => 200_000);
    const v = await board.view("WIN", 5);
    const p = item(v, "ifr").past!.fall[1]!;
    const [n1, k1, m1, n2, k2, m2, luck] = PAST.WIN[5].ifr![1][1] as Row;
    expect(p.n).toBe(n1 + n2);
    expect(p.share).toBeCloseTo((k1 + k2) / (n1 + n2));
    expect(p.shares).toEqual([k1 / n1, k2 / n2]);
    expect(p.points[0]).toBeCloseTo(m1 * 0.2);
    expect(p.points[1]).toBeCloseTo(m2 * 0.2);
    // Falls came after 1 less the share of rises.
    expect(p.chance).toBeCloseTo(1 - PAST.WIN[5].up[1] / 1000);
    expect(p.luck).toBe(luck / 1000);
    // 55% of right is past luck, but in the newer period it would not have paid the way in and out.
    expect(p.verdict).toBe("nao-paga");
    expect(item(v, "ifr").periods).toEqual(periodsOf("WIN", 5, "ifr"));
    // Up to 2014 the candles have no volume.
    expect(item(v, "mfi").periods).toEqual(["jun/2021 a ago/2022", "ago/2022 a out/2023"]);
    expect(item(v, "mfi").past!.rise[1]!.chance).toBe(PAST.WIN[5].late![1] / 1000);
    const verdicts = (["WIN", "WDO", "XAU"] as const).map(async (m) => {
      if (m === "XAU") gold = earlier.map((c) => ({ ...c, c: 3600, o: 3600, h: 3600, l: 3600 }));
      return (await board.view(m, 5)).items.flatMap((x) => (x.past ? [...x.past.rise, ...x.past.fall] : [])).map((x) => x?.verdict);
    });
    expect((await verdicts[2])!).toContain("contra");
    expect((await verdicts[1])!).toContain("acaso");
  });

  it("tells of the volatility how much the price moved, not the way", async () => {
    earlier = eve(300, (i) => 170_000 + 50 * (i % 5));
    const atr = item(await board.view("WIN", 5), "atr");
    expect(atr.past).toBeNull();
    const [n1, a, n2, b] = PAST.WIN[5].atr![0][1] as SizeRow;
    const got = atr.size!.rise[1]!;
    expect(got.n).toBe(n1 + n2);
    expect(got.times).toBeCloseTo((n1 * a + n2 * b) / (n1 + n2) / 1000);
    expect(got.verdict).toBe("mais");
  });

  it("has no past for settings that were never counted, and sends only the lines asked for", async () => {
    earlier = eve(300, (i) => 170_000 + 50 * (i % 5));
    const v = await board.view("WIN", 5, { settings: { ifr: [9], cci: [20] }, lines: ["macd"] });
    expect(item(v, "ifr")).toMatchObject({ params: [9], own: true, past: null, lines: [] });
    expect(item(v, "cci")).toMatchObject({ params: [20], own: false });
    expect(item(v, "cci").past).not.toBeNull();
    expect(item(v, "macd").lines).toHaveLength(2);
    expect(item(v, "ifr").last).toHaveLength(1);
  });

  it("marks when each one entered a reading, and what it would say with the candle still being made", async () => {
    earlier = eve(100, () => 170_000);
    bars("WING27", OPEN, [...Array(30).fill(170_000), ...Array(5).fill(172_000), 168_000]);
    now = OPEN + 36 * M + 2000;
    const v = await board.view("WIN", 5);
    const r = item(v, "redondos");
    expect(r.turns).toEqual([[OPEN + 35 * M, 1]]);
    expect(r.side).toBe(1);
    expect(r.soon!.side).toBe(-1);
    now = OPEN + 35 * M;
    store.close();
    store = new B3Store(":memory:");
    board = new Board({ store, before: () => earlier, gold: async () => gold, now: () => now });
    expect(item(await board.view("WIN", 5), "redondos").soon).toBeNull();
  });

  it("tells how often the majority of the families was right", async () => {
    earlier = eve(300, (i) => 170_000 + 50 * i);
    const { score } = await board.view("WIN", 5);
    expect([-1, 0, 1]).toContain(score.side);
    expect(score.past.rise[1]!.n).toBeGreaterThan(300);
    expect(score.periods).toEqual(periodsOf("WIN", 5, "placar"));
  });

  it("reads settings from an address, and leaves out what makes no sense", () => {
    expect(settingsIn("ifr.9,medias.9.34")).toEqual({ ifr: [9], medias: [9, 34] });
    expect(settingsIn("ifr.0,ifr.9.9,medias.9,xis.3,pivos,cci.2.5,cci.1e9,constructor.3,")).toEqual({});
    expect(idsIn("macd,ifr,xis")).toEqual(["macd", "ifr"]);
  });

  it("has a full table for every market, size and reading", () => {
    for (const market of ["WIN", "WDO", "XAU"] as const)
      for (const m of MINUTES)
        for (const id of [...IDS, "placar"] as const) {
          const spec = id === "placar" ? null : specOf(id);
          const rows = PAST[market][m][id]?.flat();
          if (market === "XAU" && spec?.volume) expect(rows).toBeUndefined();
          else {
            expect(rows, `${market} ${m} ${id}`).toHaveLength(6);
            for (const r of rows!) {
              expect(r.length, id).toBe(spec?.kind === "size" ? 5 : 7);
              if (r.length === 7) expect(r[1] <= r[0] && r[4] <= r[3], `${market} ${m} ${id}`).toBe(true);
            }
          }
        }
  });
});
