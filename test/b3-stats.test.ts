import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import type { DiaryDay } from "../src/b3/scalp/diary-store.js";
import { packFlow, type Step } from "../src/b3/scalp/flow.js";
import { Brokers } from "../src/b3/stats/brokers.js";
import { oddsOf } from "../src/b3/stats/odds.js";
import { outlook } from "../src/b3/stats/outlook.js";
import { Pressure } from "../src/b3/stats/pressure.js";
import { ABROAD, DAY } from "../src/b3/stats/tables.js";
import { B3Store } from "../src/b3/store.js";
import type { Hit } from "../src/b3/types.js";

const DATE = "2027-01-12";
const at = (time: string) => b3Time(DATE, time);

describe("where the day may close", () => {
  it("counts the days that were as far at the same time", () => {
    const o = outlook("WIN", at("14:20"), 0.0052, 0.006)!;
    const [a, b] = DAY.WIN["14:00"].p;
    expect(o).toMatchObject({ asset: "WIN", from: "14:00", side: 1, abroad: "igual" });
    expect(o.day).toMatchObject({ n: a[0] + b[0], low: a[1] / a[0], high: b[1] / b[0] });
    expect(o.day!.share).toBeCloseTo((a[1] + b[1]) / (a[0] + b[0]));
    expect(o.rest!.share).toBeCloseTo((a[3] + b[3]) / (a[2] + b[2]));
  });
  it("reads a fall as it reads a rise, and the dollar against the S&P", () => {
    expect(outlook("WIN", at("14:20"), -0.0052, 0.006)).toMatchObject({ side: -1, abroad: "contra", day: outlook("WIN", at("14:20"), 0.0052, 0)!.day });
    expect(outlook("WDO", at("14:20"), -0.0052, 0.006)).toMatchObject({ side: -1, abroad: "igual" });
    expect(outlook("WDO", at("14:20"), -0.0052, 0.001)).toMatchObject({ abroad: "calmo" });
    expect(outlook("WDO", at("14:20"), -0.0052, null)).toMatchObject({ side: -1, abroad: null });
  });
  it("has no direction while the market is quiet, before 9:30 or without a price", () => {
    expect(outlook("WIN", at("14:20"), 0.0029, 0.02)).toMatchObject({ side: 0, day: null, rest: null });
    expect(outlook("WIN", at("09:29"), 0.02, 0.02)).toBeNull();
    expect(outlook("WIN", at("14:20"), null, 0.02)).toBeNull();
  });
  it("the counts make sense", () => {
    for (const a of ["WIN", "WDO"] as const) for (const t of [...Object.values(DAY[a]).flatMap((s) => Object.values(s)), ...Object.values(ABROAD[a])]) for (const [n, k, m, j] of t) expect(k <= n && j <= m && m <= n + 5 && n > 0).toBe(true);
  });
});

describe("the odds after each reaction", () => {
  const day = (date: string, after: Array<number | null>): DiaryDay => ({ asset: "WIN", date, state: "ok", example: false, joined: true, source: "negocios", skippedCost: 0, entries: [], reactions: after.map((x, i) => ({ kind: "impulso", at: i, side: 1, price: 1, after: { 1: x, 5: x, 15: null, 30: x } })) });
  /** As many sessions as December has. */
  const month = (first: Array<number | null>) => [day("2027-01-04", first), ...Array.from({ length: 18 }, (_, i) => day(`2027-02-${String(i + 1).padStart(2, "0")}`, []))];
  it("come from the owner's diary, once it is as long as December", () => {
    const o = oddsOf(month([10, -5, 20, 0, null]), "WIN");
    expect(o).toMatchObject({ source: "diario", sessions: 19 });
    const row = o.rows.find((r) => r.kind === "impulso")!;
    expect(row.after[5]).toMatchObject({ n: 3, share: 2 / 3, points: 25 / 4, beyondLuck: false });
    expect(row.after[15]).toBeNull();
    expect(row).toMatchObject({ name: "Impulso", bet: "a favor", n: 4 });
  });
  it("come from December until then", () => {
    expect(oddsOf(month([10]).slice(1), "WIN")).toMatchObject({ source: "dezembro", sessions: 19 });
    expect(oddsOf([{ ...day("2027-01-11", []), reactions: null }], "WDO")).toMatchObject({ source: "dezembro", sessions: 18 });
  });
  it("tell when a share is beyond luck", () => {
    expect(oddsOf(month(new Array<number>(100).fill(5)), "WIN").rows.find((r) => r.kind === "impulso")!.after[5]!.beyondLuck).toBe(true);
    for (const a of ["WIN", "WDO"] as const) for (const r of oddsOf([], a).rows) for (const x of Object.values(r.after)) expect(x!.beyondLuck).toBe(false);
  });
});

describe("who hits, live", () => {
  let store: B3Store;
  let now: number;
  const open = at("09:00");
  /** Ten seconds each, until `until`: a quiet market, and from 12:00 five minutes of buyers who take the price along. */
  const feed = (until: string) => {
    const hits: Hit[] = [];
    for (let i = 0, p = 168000; open + i * 10_000 < at(until); i++) {
      const ts = open + i * 10_000;
      const push = ts >= at("12:00") && ts < at("12:05");
      p += push ? 10 : i % 2 ? 5 : -5;
      hits.push({ ts, buy: push ? 900 : 100 + (i % 3), sell: 100, other: 0, price: p });
    }
    store.addHits("WING27", hits);
  };
  const view = (gray: string | null = null) => new Pressure(store, () => now).view("WIN", "WING27", gray);
  beforeEach(() => {
    store = new B3Store(":memory:");
  });
  afterEach(() => store.close());

  it("adds up the day, the last five minutes and each quarter of an hour", () => {
    feed("12:05");
    now = at("12:05") + 3000;
    const v = view();
    expect(v).toMatchObject({ asset: "WIN", gray: null, until: at("12:05"), five: { buy: 27000, sell: 3000 } });
    expect(v.five!.points).toBeGreaterThan(280);
    expect(v.blocks.at(-1)).toEqual({ at: at("12:00"), net: 24000 });
    expect(v.blocks).toHaveLength(13);
  });
  it("finds the reactions so far, and what came after only once it came", () => {
    feed("12:05");
    now = at("12:05") + 3000;
    const first = view().moves.find((m) => m.kind === "impulso")!;
    expect(first).toMatchObject({ side: 1, name: "Impulso", bet: "a favor" });
    expect(first.at).toBeGreaterThan(at("12:00"));
    expect(first.after[5]).toBeNull();
    feed("12:09");
    now = at("12:09") + 3000;
    expect(view().moves.find((m) => m.at === first.at && m.kind === "impulso")!.after[5]).toBeGreaterThan(0);
  });
  it("only shows the kinds that totals can tell", () => {
    feed("17:00");
    now = at("17:00") + 3000;
    for (const m of view().moves) expect(["impulso", "absorcao", "absorcao-extremo", "exaustao", "divergencia"]).toContain(m.kind);
  });
  it("tells how much of the volume it knows", () => {
    feed("09:10");
    now = at("09:10") + 3000;
    expect(view().coverage).toBeNull();
    store.upsertBars("WING27", Array.from({ length: 10 }, (_, i) => ({ ts: open + i * 60_000, o: 1, h: 1, l: 1, c: 1, vol: 2412, trades: 1 })));
    expect(view().coverage).toBeCloseTo(0.5, 1);
  });
  it("does not believe a source that calls every trade a buy", () => {
    // Some brokers' MetaTrader 5 mark them so.
    store.addHits("WING27", Array.from({ length: 60 }, (_, i) => ({ ts: open + i * 10_000, buy: 1000, sell: i ? 0 : 5, other: 0, price: 168000 })));
    now = at("09:10") + 3000;
    expect(view()).toMatchObject({ gray: "A corretora não informa quem agrediu", five: null, blocks: [], moves: [], day: { buy: 0, sell: 0 } });
  });
  it("says nothing about now when the data stopped or never came", () => {
    now = at("12:00");
    expect(view()).toMatchObject({ gray: "Sem dados de agressão hoje", five: null, until: null, moves: [] });
    feed("11:00");
    expect(view()).toMatchObject({ gray: "Agressão parada", five: null });
    expect(view().day.buy).toBeGreaterThan(0);
    expect(view("Leitor parado")).toMatchObject({ gray: "Leitor parado", five: null });
    expect(new Pressure(store, () => now).view("WIN", null, null)).toMatchObject({ gray: "Sem dados de agressão hoje" });
  });
});

describe("the brokers behind the orders", () => {
  let dir: string;
  const step = (broker: number, x: Partial<Step>): Step => ({ at: open, broker, buyHit: 0, sellHit: 0, buyRest: 0, sellRest: 0, orders: 0, bigBuy: 0, bigSell: 0, ...x });
  const open = at("09:00");
  const save = (date: string, steps: Step[], symbol = "WING27") => writeFileSync(join(dir, "agressao", `${symbol}_${date}.gz`), packFlow({ symbol, date, sure: 1, steps, sweeps: [] }));
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "b3-brokers-"));
    mkdirSync(join(dir, "agressao"));
  });
  afterEach(() => rmSync(dir, { recursive: true }));
  it("have a size, a weight and a side", async () => {
    save("2027-01-08", [step(3, { buyHit: 60, orders: 10 }), step(8, { sellHit: 40, orders: 2, bigSell: 40 })], "WING27");
    save("2027-01-11", [step(3, { buyHit: 10, sellHit: 30, orders: 10 })]);
    save("2027-01-11", [step(85, { buyHit: 500, orders: 1 })], "WDOG27");
    const r = (await new Brokers(dir).of("WIN"))!;
    expect(r).toMatchObject({ sessions: 2, last: "2027-01-11" });
    expect(r.rows).toEqual([
      { code: 3, name: "XP", share: 100 / 140, perOrder: 5, big: 0, net: -20 },
      { code: 8, name: "UBS", share: 40 / 140, perOrder: 20, big: 1, net: 0 },
    ]);
  });
  it("are unknown before the first night, and a broken file is left out", async () => {
    expect(await new Brokers(join(dir, "nada")).of("WIN")).toBeNull();
    expect(await new Brokers(dir).of("WIN")).toBeNull();
    save("2027-01-11", [step(999, { buyHit: 10, orders: 1 })]);
    writeFileSync(join(dir, "agressao", "WING27_2027-01-12.gz"), "x");
    expect(await new Brokers(dir).of("WIN")).toMatchObject({ sessions: 1, rows: [{ name: "Corretora 999" }] });
  });
});
