import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ForexAgent, LIMITS } from "../src/b3/forex/agent.js";
import { costOf } from "../src/b3/forex/pairs.js";
import type { Notice } from "../src/b3/phone.js";
import { BAR_MS, type Bar } from "../src/b3/gold/rules.js";
import { night, OPEN, past } from "./b3-forex-bars.js";

const at = (minutes: number, seconds = 5) => OPEN + minutes * 60_000 + seconds * 1000;

describe("the forex agent", () => {
  let now: number;
  /** Only these pairs move; the others are flat. */
  let bars: Record<string, Bar[]>;
  let down: boolean;
  let spread: number | null;
  let news: { name: string } | null;
  let told: Notice[];
  let asked: string[];
  let agent: ForexAgent;
  const flat = past(0, 0).map((b) => ({ ...b, h: b.h + 0.004, l: b.l - 0.004 }));

  const yahoo = (u: string) => {
    const symbol = /chart\/(\w+)(?:=X|%3DX)/.exec(u)![1]!;
    const q = new URL(u).searchParams;
    const [from, to] = [Number(q.get("period1")) * 1000, Math.min(now, Number(q.get("period2")) * 1000)];
    const all = (bars[symbol] ?? flat).filter((b) => b.ts >= from && b.ts <= to);
    const last = all.at(-1);
    const live = last && last.ts + BAR_MS > now;
    const quote = { open: all.map((b) => b.o), high: all.map((b) => b.h), low: all.map((b) => b.l), close: all.map((b) => b.c) };
    const price = symbol === "USDBRL" ? 5 : (last?.c ?? 1.1);
    // The candle that is forming comes with the time of its last price.
    return { chart: { result: [{ meta: { regularMarketPrice: price, regularMarketTime: Math.floor(now / 1000) }, timestamp: all.map((b) => (b === last && live ? now : b.ts) / 1000), indicators: { quote: [quote] } }] } };
  };
  const web = (async (u: string) => {
    asked.push(u);
    if (down) throw new Error("sem internet");
    if (u.includes("swissquote")) {
      if (spread === null) return new Response("", { status: 503 });
      const pip = u.endsWith("JPY") ? 0.01 : 0.0001;
      return Response.json([{ ts: now, spreadProfilePrices: [{ spreadProfile: "elite", bid: 1.1, ask: 1.1 }, { spreadProfile: "standard", bid: 1.1, ask: 1.1 + spread * pip }] }]);
    }
    return Response.json(yahoo(u));
  }) as unknown as typeof fetch;
  let limits = { risk: 500, day: 2000 , contracts: 5 };
  let paused = false;
  const make = () => new ForexAgent({ limits: () => limits, paused: () => paused, path: ":memory:", fetch: web, now: () => now, pause: () => news, tell: (n) => told.push(n), log: () => {} });
  const see = async (iso: number) => ((now = iso), agent.refresh());
  const bee = (i = 1) => agent.view().bees[i]!;

  beforeEach(async () => {
    [limits, paused] = [{ risk: 500, day: 2000, contracts: 5 }, false];
    [down, spread, news, told, asked] = [false, 1.5, null, [], []];
    // Falls slowly back after the jump.
    const jump = night(0.012, 90, 1420).map((b, i) => (i < 20 ? b : { ...b, o: 1.108, h: 1.108, l: 1.108, c: 1.108 }));
    bars = { EURUSD: [...past(), ...jump] };
    now = at(60);
    agent = make();
    await agent.refresh();
  });
  afterEach(() => agent.stop());

  it("sells the stretch on time, with the lots that fit the risk", async () => {
    await see(at(95));
    const [p] = bee().positions;
    const pips = (0.6 * (19 * 0.01 + 0.012)) / 20 / 0.0001;
    expect(p).toMatchObject({ pair: "EURUSD", side: -1, entry: 1.112, spread: 1.5 });
    expect(p!.lots).toBeCloseTo(Math.floor(LIMITS.risk / ((pips + costOf("EURUSD", "comum")) * 0.5)) / 100, 5);
    expect(p!.atStop).toBeGreaterThanOrEqual(-LIMITS.risk);
    expect(p!.stop).toBeCloseTo(1.112 + pips * 0.0001, 4);
    expect(told.some((n) => /EURUSD/.test(n.title) && /Stop/.test(n.message))).toBe(true);
  });
  it("risks what the owner chose, and stays out when paused", async () => {
    limits = { risk: 1000, day: 2000, contracts: 5 };
    await see(at(95));
    expect(bee().positions[0]!.atStop).toBeLessThan(-900);
    expect(bee().positions[0]!.atStop).toBeGreaterThanOrEqual(-1000);
    agent.stop();
    paused = true;
    now = at(60);
    agent = make();
    await agent.refresh();
    await see(at(95));
    expect(bee()).toMatchObject({ paused: true, positions: [], last: [{ skipped: "pausada por você" }] });
  });
  it("leaves at the end of the day in New York and pays the cost", async () => {
    await see(at(95));
    const { lots } = bee().positions[0]!;
    await see(at(1366));
    expect(bee().positions).toEqual([]);
    const { result } = bee().last[0]!;
    expect(result).toMatchObject({ why: "fim do dia", price: 1.108 });
    expect(result!.reais).toBeCloseTo((40 - costOf("EURUSD", "comum")) * 0.5 * lots * 100, 1);
    expect(agent.view().today).toBeGreaterThan(0);
    expect(told.at(-1)!.title).toMatch(/fechou/);
  });
  it("gives the panel each decision with its cost, its open result and its end", async () => {
    await see(at(95));
    const [d] = agent.deals().filter((x) => x.bee === "elastico-4h" && !x.skipped);
    const p = bee().positions[0]!;
    expect(d).toMatchObject({ bee: "elastico-4h", market: "EURUSD", side: -1, lots: p.lots, now: p.now, atStop: p.atStop, result: null });
    expect(d!.cost).toBeCloseTo(p.cost * 0.5 * p.lots * 100);
    expect(agent.feeds().pairs[0]).toMatchObject({ id: "EURUSD", spreadAt: at(95) });
    await see(at(1366));
    expect(agent.deals().find((x) => x.signalAt === d!.signalAt && x.bee === d!.bee)).toMatchObject({ now: null, result: { why: "fim do dia", counts: true } });
  });
  it("charges the spread of the moment when it is wider than usual, and stays out when it is twice that", async () => {
    spread = 3;
    await see(at(95));
    expect(bee().positions[0]!.cost).toBeCloseTo(3.2);
    agent.stop();
    now = at(60);
    agent = make();
    await agent.refresh();
    spread = 9;
    await see(at(95));
    expect(bee().positions).toEqual([]);
    expect(bee().last[0]!.skipped).toBe("spread largo demais: 9,0 pips");
  });
  it("without the live spread it takes the usual one", async () => {
    spread = null;
    await see(at(95));
    expect(bee().positions[0]).toMatchObject({ spread: null, cost: costOf("EURUSD", "comum") });
  });
  it("does not risk more than the limit of the day, however many pairs move together", async () => {
    agent.stop();
    for (const id of ["GBPUSD", "AUDUSD", "NZDUSD", "USDCHF", "EURGBP"]) bars[id] = bars.EURUSD!;
    now = at(60);
    agent = make();
    await agent.refresh();
    await see(at(95));
    const view = agent.view();
    const open = view.bees.flatMap((b) => b.positions);
    expect(open.length).toBe(4);
    expect(open.reduce((a, p) => a - p.atStop, 0)).toBeLessThanOrEqual(LIMITS.day);
    expect(view.bees.flatMap((b) => b.last).some((t) => t.skipped === "limite de perda do dia")).toBe(true);
  });
  it("writes down, and does not follow, what it found late or at news", async () => {
    await see(at(105));
    expect(bee().last[0]).toMatchObject({ skipped: "atrasado" });
    agent.stop();
    now = at(60);
    agent = make();
    await agent.refresh();
    news = { name: "Emprego dos EUA" };
    await see(at(95));
    expect(bee().last[0]).toMatchObject({ skipped: "notícia: Emprego dos EUA" });
  });
  it("one pair without prices does not stop the others; none at all is said", async () => {
    bars.GBPUSD = [];
    await see(at(95));
    expect(agent.view().pairs.find((p) => p.id === "GBPUSD")).toMatchObject({ price: null });
    expect(bee().positions).toHaveLength(1);
    down = true;
    await see(at(100));
    expect(agent.view().error).toContain("cotação");
    expect(bee().positions).toHaveLength(1);
  });
  it("shows each pair with its price, its spread and how stretched it is", async () => {
    await agent.quotes();
    const p = agent.view().pairs.find((x) => x.id === "EURUSD")!;
    expect(p).toMatchObject({ price: 1.1, spread: 1.5, usualSpread: 2 });
    expect(Object.keys(p.stretch)).toEqual(["elastico-20h", "elastico-4h"]);
    expect(agent.view().rates).toMatchObject({ USD: 5, EUR: 5.5, AUD: 5.5, NZD: 5.5 });
  });
  it("keeps the price until the next round", () => {
    now += 5 * 60_000 + 10_000;
    expect(agent.view().pairs[0]!.price).toBe(1.1);
    now += 5 * 60_000;
    expect(agent.view().pairs[0]!.price).toBeNull();
  });
  it("tells when it can go in next", () => {
    expect(agent.view().window).toEqual({ on: true, at: OPEN + 480 * 60_000 });
    now = at(700);
    expect(agent.view().window).toEqual({ on: false, at: OPEN + (24 * 60 + 60) * 60_000 });
    now = Date.parse("2027-01-16T15:00:00Z");
    expect(agent.view().gray).toContain("fechado");
  });
  it("has the price of the real for the sizes even when it opens with the market closed", async () => {
    agent.stop();
    now = Date.parse("2027-01-16T15:00:00Z");
    agent = make();
    agent.tick();
    await vi.waitFor(() => expect(agent.view().rates.USD).toBe(5));
    const before = asked.length;
    now += 3_600_000;
    agent.tick();
    expect(asked.length).toBe(before);
  });
  it("only reads public prices", () => {
    for (const u of asked) expect(u).toMatch(/^https:\/\/(query1\.finance\.yahoo\.com\/v8\/finance\/chart\/|forex-data-feed\.swissquote\.com\/public-quotes\/)/);
  });
});
