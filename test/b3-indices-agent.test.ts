import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Bar } from "../src/b3/gold/rules.js";
import { IndexAgent } from "../src/b3/indices/agent.js";
import type { DayBar } from "../src/b3/indices/rules.js";
import type { Notice } from "../src/b3/phone.js";

/** Reopens on Tuesday, 5 January 2027, at 18:00 in New York, for the session of the 6th. */
const OPEN = Date.parse("2027-01-05T18:00:00-05:00");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** 260 sessions that rise slowly and, when `drop`, end with two sharp falls on the 5th. */
function past(drop: boolean, scale = 1): DayBar[] {
  const out: DayBar[] = [];
  let ts = Date.parse("2027-01-05");
  while (out.length < 260) {
    const w = new Date(ts).getUTCDay();
    if (w && w < 6) out.unshift({ date: new Date(ts).toISOString().slice(0, 10), o: 0, h: 0, l: 0, c: 0 });
    ts -= DAY;
  }
  out.forEach((d, i) => {
    const c = (7000 + 2 * i + (i % 2) * 6 - (drop && i >= 258 ? 60 * (i - 257) : 0)) * scale;
    Object.assign(d, { o: c, h: c + 25 * scale, l: c - 25 * scale, c });
  });
  return out;
}

describe("the agent of the indices", () => {
  let now: number;
  let days: Record<string, DayBar[]>;
  let bars: Record<string, Bar[]>;
  let price: Record<string, number>;
  /** Yahoo writes the session that has just begun over the row of the last closed day. */
  let over: boolean;
  let holes: boolean;
  let down: boolean;
  let news: { name: string } | null;
  let paused: boolean;
  let told: Notice[];
  let agent: IndexAgent;

  const web = (async (u: string) => {
    if (down) throw new Error("sem internet");
    const url = new URL(u);
    const symbol = decodeURIComponent(url.pathname.split("/").at(-1)!);
    const daily = url.searchParams.get("interval") === "1d";
    const all = days[symbol] ?? [];
    const rows: Array<{ ts: number; o: number; h: number; l: number; c: number }> = daily ? all.map((d, i) => ({ ...(over && i === all.length - 1 ? { o: 7300, h: 7300, l: 7300, c: 7300 } : d), ts: Date.parse(`${d.date}T00:00:00-05:00`) })) : [...(holes ? [] : all.slice(-3).map((d) => ({ ...d, ts: Date.parse(`${d.date}T12:00:00-05:00`) }))), ...(bars[symbol] ?? [])].sort((a, b) => a.ts - b.ts);
    return Response.json({ chart: { result: [{ meta: { regularMarketPrice: price[symbol], regularMarketTime: Math.floor((now - 10 * 60_000) / 1000) }, timestamp: rows.map((r) => r.ts / 1000), indicators: { quote: [{ open: rows.map((r) => r.o), high: rows.map((r) => r.h), low: rows.map((r) => r.l), close: rows.map((r) => r.c) }] } }] } });
  }) as unknown as typeof fetch;
  const make = () => new IndexAgent({ path: ":memory:", fetch: web, now: () => now, limits: () => ({ risk: 500, day: 2000, contracts: 5 }), paused: () => paused, pause: () => news, tell: (n) => told.push(n), log: () => {} });
  const see = async (ts: number) => ((now = ts), agent.refresh());
  const add = (date: string, c: number) => days["ES=F"]!.push({ date, o: c, h: c + 25, l: c - 25, c });
  const bar = (ts: number, o: number): Bar => ({ ts, o, h: o + 2, l: o - 2, c: o });

  beforeEach(async () => {
    [down, news, paused, told] = [false, null, false, []];
    over = holes = false;
    days = { "ES=F": past(true), "NQ=F": past(false, 4), "NKD=F": past(false, 8) };
    bars = {};
    price = { "ES=F": 7400, "NQ=F": 28_000, "NKD=F": 60_000, "USDBRL=X": 5, "USDJPY=X": 160 };
    now = OPEN - 3 * HOUR;
    agent = make();
    await agent.refresh();
  });
  afterEach(() => agent.stop());
  const bee = () => agent.view().bees[0]!;

  it("buys the fall once the session is over, with the size that fits the risk", async () => {
    expect(bee().positions).toEqual([]);
    await see(OPEN + 15 * 60_000);
    const [p] = bee().positions;
    expect(p).toMatchObject({ market: "US500", side: 1, entry: 7400, date: "2027-01-06" });
    const points = (7400 - p!.stop) + (1.1 / 7400) * 7400;
    expect(p!.lots).toBeCloseTo(Math.floor((100 * 500) / (points * 5)) / 100, 5);
    expect(p!.atStop).toBeGreaterThanOrEqual(-500);
    expect(p!.atStop).toBeLessThan(-450);
    expect(told[0]!.title).toMatch(/COMPRA.*S&P 500/);
    expect(told[0]!.message).toMatch(/fictício/);
    await see(OPEN + 20 * 60_000);
    expect(bee().positions).toHaveLength(1);
  });

  it("does not take the day that is still running for a closed one", async () => {
    days["ES=F"] = past(false);
    add("2027-01-06", 7000);
    await see(OPEN + 5 * HOUR);
    expect(bee().positions).toEqual([]);
  });

  it("does not write the new session over the one that has just closed", async () => {
    over = true;
    await see(OPEN + HOUR);
    expect(agent.view().markets[0]!.reading).toMatchObject({ date: "2027-01-05", close: days["ES=F"]!.at(-1)!.c });
  });

  it("does not trust the last day without its candles", async () => {
    holes = true;
    await see(OPEN + HOUR);
    expect(bee().positions).toEqual([]);
    expect(agent.view().error).toMatch(/Yahoo/);
  });

  it("goes in until New York's exchange opens, and calls it late after that", async () => {
    await see(OPEN + 15 * HOUR);
    expect(bee().positions).toHaveLength(1);
    agent.stop();
    now = OPEN - 3 * HOUR;
    agent = make();
    await agent.refresh();
    await see(OPEN + 16 * HOUR);
    expect(bee().positions).toEqual([]);
    expect(bee().last[0]).toMatchObject({ skipped: "atrasado" });
  });

  it("says nothing of a signal from before it was first opened, when it is late", async () => {
    agent.stop();
    now = OPEN + 16 * HOUR;
    agent = make();
    await agent.refresh();
    expect(bee().last).toEqual([]);
  });

  it("waits for the news to pass, and for a price", async () => {
    news = { name: "Emprego dos EUA" };
    await see(OPEN + HOUR);
    expect([bee().positions, bee().last]).toEqual([[], []]);
    news = null;
    await see(OPEN + 2 * HOUR);
    expect(bee().positions).toHaveLength(1);
  });

  it("stays out when the owner paused it", async () => {
    paused = true;
    await see(OPEN + HOUR);
    expect(bee().last[0]).toMatchObject({ skipped: "pausada por você" });
  });

  it("leaves at the opening after the close over the mean of five days, and pays for the nights", async () => {
    await see(OPEN + HOUR);
    const { lots } = bee().positions[0]!;
    add("2027-01-06", 7600);
    bars["ES=F"] = [bar(OPEN + 2 * HOUR, 7450), bar(OPEN + DAY, 7590)];
    price["ES=F"] = 7590;
    await see(OPEN + DAY + 20 * 60_000);
    expect(bee().positions).toEqual([]);
    const cost = 1.1 + (7400 * 0.062) / 365;
    expect(bee().last[0]!.result).toMatchObject({ why: "média", price: 7590 });
    expect(bee().last[0]!.result!.reais).toBeCloseTo((190 - cost) * 5 * lots, 1);
    expect(told.at(-1)!.title).toMatch(/fechou/);
    const [d] = agent.deals();
    expect(d).toMatchObject({ bee: "ifr2-diario", market: "US500", result: { counts: true } });
    expect(d!.cost).toBeCloseTo(cost * 5 * lots, 1);
  });

  it("loses no more than the risk at the stop, and does not go in again on the same signal", async () => {
    await see(OPEN + HOUR);
    const { stop } = bee().positions[0]!;
    bars["ES=F"] = [bar(OPEN + 2 * HOUR, stop + 1)];
    await see(OPEN + 3 * HOUR);
    expect(bee().last[0]!.result).toMatchObject({ why: "stop" });
    expect(bee().last[0]!.result!.reais).toBeGreaterThanOrEqual(-505);
    expect(bee().positions).toEqual([]);
    await see(OPEN + 4 * HOUR);
    expect(bee().last).toHaveLength(1);
  });

  it("the point of Japan is in yen", async () => {
    days = { "ES=F": past(false), "NQ=F": past(false, 4), "NKD=F": past(true, 8) };
    price["NKD=F"] = 59_000;
    await see(OPEN + HOUR);
    const [p] = bee().positions;
    expect(p).toMatchObject({ market: "JP225" });
    expect(p!.atStop).toBeCloseTo(-(59_000 - p!.stop + (11 / 60_700) * 59_000) * (5 / 160) * p!.lots, 4);
  });

  it("shows how far each index is from a signal, and says when the prices do not come", async () => {
    const v = agent.view();
    expect(v.markets.map((m) => m.id)).toEqual(["US500", "US100", "JP225"]);
    expect(v.markets[0]!).toMatchObject({ above: true, next: 1 });
    expect(v.markets[1]!.next).toBe(0);
    down = true;
    await see(OPEN + HOUR);
    expect(agent.view().error).toMatch(/Yahoo/);
  });

});
