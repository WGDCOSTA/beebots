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
import { Tape, type TapeView } from "../src/b3/stats/tape.js";
import { ABROAD, DAY } from "../src/b3/stats/tables.js";
import { B3Store } from "../src/b3/store.js";
import type { Hit } from "../src/b3/types.js";
import type { Episode } from "../src/b3/scalp/reactions.js";
import { countScenes, sceneOdds, SceneBook } from "../src/b3/stats/scenes.js";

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
    expect(row.after[5]).toMatchObject({ n: 3, share: 2 / 3, points: 25 / 4, luck: 1.5 / Math.sqrt(3), beyondLuck: false });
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
  it("follows a pattern as it forms, with a made-up trade once it is complete", () => {
    const form = () => new Pressure(store, () => now).forming("WIN", "WING27", null);
    now = at("12:05");
    expect(form()).toMatchObject({ until: null, now: null, episodes: [] });
    feed("12:05");
    const v = form();
    expect(v).toMatchObject({ gray: null, until: at("12:05") });
    expect(v.now!.find((s) => s.kind === "impulso")).toMatchObject({ side: 1, state: "completo" });
    expect(v.episodes.find((e) => e.kind === "impulso" && e.at > at("12:00"))).toMatchObject({ side: 1, doneAt: expect.any(Number) });
    // What was forming says nothing once the data stop.
    now = at("12:07");
    expect(form()).toMatchObject({ gray: "Agressão parada", now: null });
  });
  it("counts its own past sessions, but not one that it saw in part, nor today", async () => {
    now = at("18:00") + 86_400_000;
    const odds = () => new SceneBook(store, () => now).odds("WIN");
    feed("12:05");
    expect(await odds()).toMatchObject({ source: "dezembro", own: 0, need: 19 });
    feed("18:00");
    expect(await odds()).toMatchObject({ source: "dezembro", own: 1 });
    now = at("18:20");
    expect(await odds()).toMatchObject({ own: 0 });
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
  it("draws the day minute by minute, and the contracts by price", () => {
    feed("12:05");
    now = at("12:05") + 3000;
    const f = new Pressure(store, () => now).flow("WIN", "WING27")!;
    expect(f.minutes).toHaveLength(185);
    expect(f.minutes[0]).toEqual([at("09:00"), 168000, 6]);
    expect(f.minutes.at(-1)![2]).toBe(view().day.buy - view().day.sell);
    expect(f.levels.length).toBeLessThanOrEqual(24);
    expect(f.levels.reduce((a, l) => a + l.buy + l.sell, 0)).toBe(view().day.buy + view().day.sell);
    expect(f.levels[0]!.price).toBeGreaterThan(f.levels.at(-1)!.price);
    expect(f.step % 5).toBe(0);
    expect(f.average).toBeGreaterThan(168000);
    expect(f.busiest).toBe(f.levels.reduce((a, l) => (l.buy + l.sell > a.buy + a.sell ? l : a)).price);
  });
  it("draws nothing without data, or when the source does not tell who hit", () => {
    now = at("12:00");
    expect(new Pressure(store, () => now).flow("WIN", "WING27")).toBeNull();
    expect(new Pressure(store, () => now).flow("WIN", null)).toBeNull();
    store.addHits("WING27", Array.from({ length: 60 }, (_, i) => ({ ts: open + i * 10_000, buy: 1000, sell: 0, other: 0, price: 168000 })));
    expect(new Pressure(store, () => now).flow("WIN", "WING27")).toBeNull();
  });
});

describe("how the patterns ended", () => {
  const e = (kind: Episode["kind"], at: number, doneAt: number | null, points: number | null = null): Episode => ({ kind, side: 1, at, doneAt, trade: doneAt === null ? null : { price: 1, size: 300, end: points === null ? null : "alvo", endAt: null, points } });
  it("counts first signs, the wait until complete, and the trades that ended", () => {
    const c = countScenes([e("impulso", 0, 20_000, 300), e("impulso", 0, 40_000, -300), e("impulso", 0, null), e("impulso", 5, 5, 200), e("impulso", 0, 60_000)]);
    expect(c.impulso).toEqual([4, 3, 40, 3, 2, 200]);
    expect(c.absorcao).toEqual([0, 0, 0, 0, 0, 0]);
  });
  it("uses the owner's sessions once there are as many as in December, and takes the cost off", () => {
    expect(sceneOdds("WIN", []).rows[0]).toMatchObject({ kind: "impulso", name: "Impulso", trades: 213, won: 108, beyondLuck: false });
    const own = sceneOdds("WIN", Array.from({ length: 19 }, () => [e("impulso", 0, 20_000, 300)]));
    expect(own).toMatchObject({ source: "seus", sessions: 19 });
    expect(own.rows[0]).toMatchObject({ trades: 19, won: 19, beyondLuck: true, net: 300 - own.cost });
  });
  it("none of December's leaves the range of luck", () => {
    for (const a of ["WIN", "WDO"] as const) expect(sceneOdds(a, []).rows.some((r) => r.beyondLuck)).toBe(false);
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
    expect(r.rows).toMatchObject([
      { code: 3, name: "XP", share: 100 / 140, perOrder: 5, big: 0, net: -20 },
      { code: 8, name: "UBS", share: 40 / 140, perOrder: 20, big: 1, net: 0 },
    ]);
  });
  it("have hours, and insist on a side or go back on it", async () => {
    const later = (min: number, x: Partial<Step>) => step(3, { at: open + min * 60_000, orders: 1, ...x });
    save(DATE, [later(0, { buyHit: 30 }), later(5, { buyHit: 30 }), later(10, { sellHit: 20 }), later(65, { buyHit: 20, bigBuy: 20 })]);
    const r = (await new Brokers(dir).of("WIN"))!;
    // After 9:10 it stopped until 10:05: that is no pair.
    expect(r.rows[0]).toMatchObject({ again: { n: 2, k: 1 }, lean: 0.6 });
    expect(r.rows[0]!.hours.slice(0, 3)).toEqual([0.8, 0.2, 0]);
    expect(r).toMatchObject({ from: 9 });
    expect(r.hours.slice(0, 3)).toEqual([{ contracts: 80, big: 0 }, { contracts: 20, big: 1 }, { contracts: 0, big: 0 }]);
  });
  it("are unknown before the first night, and a broken file is left out", async () => {
    expect(await new Brokers(join(dir, "nada")).of("WIN")).toBeNull();
    expect(await new Brokers(dir).of("WIN")).toBeNull();
    save("2027-01-11", [step(999, { buyHit: 10, orders: 1 })]);
    writeFileSync(join(dir, "agressao", "WING27_2027-01-12.gz"), "x");
    expect(await new Brokers(dir).of("WIN")).toMatchObject({ sessions: 1, rows: [{ name: "Corretora 999" }] });
  });
});

describe("the book and the tape", () => {
  let now: number;
  let tape: Tape;
  const order = (x: object = {}) => ({ ts: now - 200, side: 1 as 1 | -1 | 0, quantity: 5, from: 168000, to: 168000, trades: 1, broker: null as number | null, ...x });
  const levels = (price: number, step: number, each: number) => Array.from({ length: 10 }, (_, i) => [price + i * step, each, 2] as [number, number, number]);
  const book = (bid = 50, ask = 50) => ({ bids: levels(168000, -5, bid), asks: levels(168005, 5, ask) });
  const send = (orders: ReturnType<typeof order>[], b: ReturnType<typeof book> | null = book()) => tape.apply({ symbol: "WING27", ts: now, book: b, orders }, now);
  const view = (gray: string | null = null): TapeView => tape.view("WIN", "WING27", gray);
  const reading = (id: string) => view().readings.find((r) => r.id === id);
  beforeEach(() => {
    now = at("11:00");
    tape = new Tape(() => now);
  });

  it("waits for the source, and says when it stops", () => {
    expect(view()).toMatchObject({ gray: "Esperando o book e a fita do leitor", book: null, orders: [], brokers: null });
    send([order()]);
    expect(view()).toMatchObject({ gray: null, orders: [{ quantity: 5, side: 1 }] });
    expect(view("Leitor parado")).toMatchObject({ gray: "Leitor parado", book: null, readings: [] });
    now += 6000;
    expect(view()).toMatchObject({ gray: "Book e fita parados", book: null, readings: [] });
    expect(view().orders).toHaveLength(1);
  });
  it("shows the ladder, the spread and who is heavier near the price", () => {
    send([], book(60, 20));
    expect(view().book).toMatchObject({ spread: 5, buy: 0.75 });
    expect(view().book!.bids[0]).toEqual([168000, 60, 2]);
    expect(reading("fila")).toMatchObject({ side: 1 });
    send([], book(50, 45));
    expect(reading("fila")).toBeUndefined();
  });
  it("knows an auction, and a source without a book", () => {
    const b = book();
    send([], { bids: b.asks, asks: b.bids });
    expect(view()).toMatchObject({ gray: null, book: null, auction: true });
    send([], null);
    expect(view()).toMatchObject({ gray: null, book: null, auction: false });
  });
  it("keeps the newest orders on top, and the big ones longer", () => {
    send([order({ quantity: 250 })]);
    for (let i = 0; i < 100; i++) send([order({ quantity: 1 })]);
    const v = view();
    expect(v.orders).toHaveLength(40);
    expect(v.orders[0]!.id).toBeGreaterThan(v.orders[1]!.id);
    expect(v.orders.some((o) => o.quantity === 250)).toBe(false);
    expect(v.big).toMatchObject([{ quantity: 250 }]);
    expect(v.bigFrom).toBe(100);
  });
  it("tells a hurried tape by its own last ten minutes", () => {
    for (let m = 0; m <= 10; m++) {
      now = at("11:00") + m * 60_000;
      send([order({ quantity: 100, side: m % 2 ? 1 : -1 })]);
    }
    expect(view().pace).toMatchObject({ usual: 100 });
    expect(reading("ritmo")).toBeUndefined();
    send([order({ quantity: 90 }), order({ quantity: 90 }), order({ quantity: 90 })]);
    expect(view().pace.minute).toBeGreaterThanOrEqual(270);
    expect(reading("ritmo")).toMatchObject({ side: 1 });
  });
  it("has no usual pace before three minutes of tape", () => {
    send([order({ quantity: 90 })]);
    expect(view().pace.usual).toBeNull();
  });
  it("points out sweeps, big lots on one side and a wall in the book", () => {
    send([order({ quantity: 40, to: 168035 }), order({ side: -1, quantity: 150 }), order({ side: -1, quantity: 200 }), order({ side: -1, quantity: 120 })]);
    expect(reading("varrida")).toMatchObject({ side: 1 });
    expect(reading("lotes")).toMatchObject({ side: -1 });
    const b = book();
    b.asks[4]![1] = 900;
    send([], b);
    expect(reading("parede")).toMatchObject({ side: -1 });
    now += 6 * 60_000;
    send([]);
    expect(view().readings).toEqual([]);
  });
  it("adds up the brokers since the tape began, when the source names them", () => {
    send([order({ broker: 3, quantity: 10 }), order({ broker: 3, side: -1, quantity: 4 }), order({ broker: 777, side: -1, quantity: 9 }), order({ side: 0, quantity: 99 })]);
    expect(view().brokers).toEqual({ since: now - 200, rows: [{ code: 777, name: "Corretora 777", buy: 0, sell: 9 }, { code: 3, name: "XP", buy: 10, sell: 4 }] });
    expect(view().orders.find((o) => o.quantity === 10)!.broker).toBe("XP");
  });
  it("does not believe a source that calls every trade a buy", () => {
    send([order({ quantity: 4900, to: 168050 })]);
    expect(view().note).toBeNull();
    send([order({ quantity: 200, broker: 3 }), order({ quantity: 200 }), order({ quantity: 200, to: 168050 })]);
    const v = view();
    expect(v.note).toBe("A corretora não informa quem agrediu");
    expect(new Set([...v.orders, ...v.big].map((o) => o.side))).toEqual(new Set([0]));
    expect(v).toMatchObject({ brokers: null, readings: [] });
    expect(v.book).not.toBeNull();
  });
  it("starts clean with another contract and on another day", () => {
    send([order({ broker: 3 })]);
    expect(tape.view("WIN", "WINJ27", null)).toMatchObject({ gray: "Esperando o book e a fita do leitor", orders: [] });
    now += 86_400_000;
    send([order({ broker: 8 })]);
    expect(view().brokers!.rows.map((r) => r.name)).toEqual(["UBS"]);
    expect(view().orders).toHaveLength(1);
  });
});
