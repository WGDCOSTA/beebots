import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { b3Date, b3Time, sessionOn } from "../src/b3/calendar.js";
import { decide, explain, NightAgent, STOP, type Dollar, type Index } from "../src/b3/night/agent.js";
import { lastSession } from "../src/b3/scalp/download.js";
import type { Bar } from "../src/b3/types.js";

const MIN = 60_000;
const DAY = "2027-01-12";
const EVE = "2027-01-11";
const SIGNAL = b3Time(DAY, "09:05");
const CLOSE = b3Time(DAY, "18:30");

describe("the rule of the night", () => {
  const nights = Array.from({ length: 20 }, (_, i) => (i % 2 ? 0.01 : -0.01));
  const ranges = new Array<number>(20).fill(0.01);
  it("goes with a strong night of the S&P, with the stop a share of the dollar's usual day", () => {
    expect(decide(0.011, nights, ranges)).toMatchObject({ side: 1 });
    expect(decide(-0.03, nights, ranges)).toMatchObject({ side: -1 });
    expect(decide(0.011, nights, ranges)!.strength).toBeCloseTo(1.1);
    expect(decide(0.011, nights, ranges)!.stop).toBeCloseTo(STOP * 0.01);
  });
  it("stays out after a calm night", () => {
    expect(decide(0.01, nights, ranges)).toMatchObject({ side: null });
    expect(decide(0, nights, ranges)).toMatchObject({ side: null });
  });
  it("needs fifteen nights and fifteen days, and looks at the last twenty", () => {
    expect(decide(0.02, nights.slice(0, 14), ranges)).toBeNull();
    expect(decide(0.02, nights, ranges.slice(0, 14))).toBeNull();
    expect(decide(0.02, [...new Array<number>(9).fill(9), ...nights], [9, ...ranges])!.stop).toBeCloseTo(STOP * 0.01);
  });
});

describe("abroad or here", () => {
  const by = (sp500: number) => ({ sp500, cobre: 0, coreia: 0, taiwan: 0 });
  it("says whether what happened abroad explains the index", () => {
    expect(explain(0.01, by(0.03))).toMatchObject({ from: "fora" });
    expect(explain(0.01, by(0.03)).expected).toBeCloseTo(0.0072);
    expect(explain(-0.01, by(-0.03))).toMatchObject({ from: "fora" });
    expect(explain(0.01, by(0.015))).toMatchObject({ from: "misto" });
    expect(explain(0.01, by(0.001))).toMatchObject({ from: "daqui" });
    expect(explain(-0.03, by(0.03))).toMatchObject({ from: "daqui" });
  });
  it("adds the markets up", () => {
    expect(explain(0.01, { sp500: 0.01, cobre: 0.01, coreia: 0.01, taiwan: 0.01 }).expected).toBeCloseTo(0.004);
  });
  it("has nothing to explain while the index hardly moves", () => {
    expect(explain(0.0039, by(0.03))).toMatchObject({ from: "calmo" });
    expect(explain(-0.0041, by(-0.03))).toMatchObject({ from: "fora" });
  });
});

describe("the agent of the night", () => {
  let now: number;
  let night: Record<string, number>;
  let down: boolean;
  /** An instrument OKX no longer has. */
  let gone: string | null;
  let news: { name: string } | null;
  let dollar: Dollar;
  let index: Index;
  let bars: Bar[];
  let asked: string[];
  let agent: NightAgent;
  const answer = (data: unknown) => new Response(JSON.stringify({ code: "0", data }));
  /** Flat at 100, except each morning at 9:05, a point away from the eve; today `night`. */
  const at = (close: number) => {
    const date = b3Date(close);
    const s = sessionOn("wdo", date);
    return s.status === "open" && close === s.openMs + 5 * MIN ? 100 * Math.exp(night[date] ?? 0.01) : 100;
  };
  const okx = (async (u: string) => {
    asked.push(u);
    if (down) throw new Error("sem internet");
    const q = new URL(u).searchParams;
    if (q.get("instId") === gone) return new Response(JSON.stringify({ code: "51001", data: [] }));
    if (u.includes("/ticker?")) return answer([{ last: "102", ts: String(now) }]);
    const close = Number(q.get("after"));
    return answer([[String(close - 5 * MIN), "1", "1", "1", String(at(close)), "1", "1", "1", close <= now ? "1" : "0"]]);
  }) as unknown as typeof fetch;
  let limits = { risk: 500, day: 2000, contracts: 5 };
  let paused = false;
  const make = (path = ":memory:") =>
    new NightAgent({ limits: () => limits, paused: () => paused, path, fetch: okx, dollar: () => dollar, index: () => index, bars: (_, from, to) => bars.filter((b) => b.ts >= from && b.ts < to), pause: () => news, now: () => now, log: () => {}, sleep: async () => {} });
  const see = async (ts: number) => {
    now = ts;
    await agent.refresh();
    return agent.tick();
  };
  const quote = (bid: number) => ({ bid, ask: bid + 0.5 });
  const bar = (ts: number, o: number, h: number, l: number, c: number): Bar => ({ ts, o, h, l, c, vol: 1, trades: 1 });

  beforeEach(() => {
    [limits, paused] = [{ risk: 500, day: 2000, contracts: 5 }, false];
    [night, down, news, bars, asked] = [{ [DAY]: 0.03 }, false, null, [], []];
    dollar = { symbol: "WDOG27", quote: quote(5500), ranges: new Array<number>(20).fill(0.006), note: null };
    gone = null;
    index = { quote: { bid: 100_795, ask: 100_805 }, close: 100_000 };
    now = b3Time(DAY, "08:50");
    agent = make();
  });
  afterEach(() => agent.stop());
  const bee = () => agent.view().bee;

  it("shows each market since the dollar closed on the eve", async () => {
    await see(now);
    const v = agent.view();
    expect(v.markets.map((m) => m.id)).toEqual(["sp500", "petroleo", "ouro", "cobre", "coreia", "taiwan"]);
    expect(v.markets[0]!.price).toBe(102);
    expect(v.markets[0]!.change).toBeCloseTo(0.02);
    expect(v).toMatchObject({ since: b3Time(EVE, "18:30"), error: null });
    now += 5 * MIN;
    expect(agent.view().markets[0]).toMatchObject({ price: null, change: null });
  });
  it("compares the mini index with abroad, only with every price at hand", async () => {
    await see(SIGNAL + 3000);
    // Everything abroad is up 2%.
    expect(agent.view().cause).toMatchObject({ from: "fora" });
    expect(agent.view().cause!.index).toBeCloseTo(0.008);
    expect(agent.view().cause!.expected).toBeCloseTo(0.008);
    index = { ...index, quote: null };
    expect(agent.view().cause).toBeNull();
    index = { quote: { bid: 99_000, ask: 99_010 }, close: null };
    expect(agent.view().cause).toBeNull();
    index = { ...index, close: 100_000 };
    expect(agent.view().cause).toMatchObject({ from: "daqui" });
    now += 5 * MIN;
    expect(agent.view().cause).toBeNull();
  });
  it("buys the dollar at 9:05 after a strong rise, once, with what fits in the risk", async () => {
    await see(now);
    expect(bee()).toMatchObject({ position: null, waiting: "decide às 09:05" });
    expect(await see(SIGNAL + 3000)).toBe(true);
    // 0.6% a day of 5500 points: 33; 35% of it, 11.5.
    expect(bee().position).toMatchObject({ side: 1, entry: 5500.5, stop: 5489, contracts: 4 });
    expect(bee().position!.strength).toBeCloseTo(3);
    expect(await see(SIGNAL + 9000)).toBe(false);
    expect(bee().last).toHaveLength(1);
    expect(bee().position!.now).toBeCloseTo(4 * (-0.5 * 10 - 2.4));
  });
  it("uses at most the contracts that the owner chose, and stays out when paused", async () => {
    limits = { ...limits, contracts: 2 };
    await see(SIGNAL + 3000);
    expect(bee().position).toMatchObject({ contracts: 2 });
    agent.stop();
    paused = true;
    agent = make();
    await see(SIGNAL + 3000);
    expect(bee()).toMatchObject({ position: null, waiting: "pausada por você", last: [{ skipped: "pausada por você" }] });
  });
  it("sells after a strong fall and stays out after a calm night", async () => {
    night[DAY] = -0.03;
    await see(SIGNAL + 3000);
    expect(bee().position).toMatchObject({ side: -1, entry: 5500 });
    agent.stop();
    night[DAY] = 0.005;
    agent = make();
    await see(SIGNAL + 3000);
    expect(bee()).toMatchObject({ position: null, last: [], waiting: "noite calma no S&P 500" });
  });
  it("ends at the stop by the quote, or by a minute that nobody was watching", async () => {
    await see(SIGNAL + 3000);
    dollar.quote = quote(5489);
    expect(await see(SIGNAL + 60_000)).toBe(true);
    expect(bee().last[0]!.result).toMatchObject({ why: "stop", price: 5489, reais: 4 * (-11.5 * 10 - 2.4) });
    expect(bee().account).toMatchObject({ trades: 1, wins: 0 });
  });
  it("holds to the end of the session, through a restart", async () => {
    const { mkdtempSync, rmSync } = await import("node:fs");
    const dir = mkdtempSync("/tmp/noite-");
    agent.stop();
    agent = make(`${dir}/x.sqlite`);
    await see(SIGNAL + 3000);
    agent.stop();
    agent = make(`${dir}/x.sqlite`);
    dollar.quote = null;
    bars = [bar(SIGNAL, 5500, 5505, 5498, 5503), bar(SIGNAL + MIN, 5503, 5530, 5503, 5520)];
    await see(SIGNAL + 3 * MIN);
    expect(bee().position).toMatchObject({ entry: 5500.5, now: null });
    await see(CLOSE + 3 * MIN);
    expect(bee().last[0]!.result).toMatchObject({ why: "fechamento", price: 5519.5 });
    rmSync(dir, { recursive: true });
  });
  it("finds in the minutes a stop that the quotes missed", async () => {
    await see(SIGNAL + 3000);
    bars = [bar(SIGNAL + MIN, 5499, 5500, 5480, 5499)];
    await see(SIGNAL + 2 * MIN);
    expect(bee().last[0]!.result).toMatchObject({ why: "stop", price: 5488.5 });
  });
  it("without the end of the session, the trade does not count", async () => {
    await see(SIGNAL + 3000);
    dollar.quote = null;
    await see(CLOSE + 3 * MIN);
    expect(bee().last[0]!.result).toMatchObject({ why: "sem dados", reais: 0 });
    expect(bee().account.trades).toBe(0);
  });
  it("writes down why it stayed out", async () => {
    await see(SIGNAL + 90_000);
    expect(bee()).toMatchObject({ position: null, last: [{ skipped: "atrasado", contracts: 0 }] });
    for (const [set, why] of [
      [() => (news = { name: "IPCA" }), "notícia: IPCA"],
      [() => (dollar.quote = null), "sem cotação do mini dólar"],
      [() => (dollar.note = "Falta o pregão de 11/01/2027."), "faltam dados do mini dólar"],
    ] as Array<[() => void, string]>) {
      agent.stop();
      agent = make();
      set();
      await see(SIGNAL + 3000);
      await see(SIGNAL + 70_000);
      expect(bee().last[0]).toMatchObject({ skipped: why });
      [news, dollar] = [null, { ...dollar, quote: quote(5500), note: null }];
    }
  });
  it("waits for a quote inside the minute", async () => {
    dollar.quote = null;
    await see(SIGNAL + 3000);
    expect(bee()).toMatchObject({ position: null, last: [] });
    dollar.quote = quote(5502);
    await see(SIGNAL + 20_000);
    expect(bee().position).toMatchObject({ entry: 5502.5 });
  });
  it("goes on without a market that OKX no longer has", async () => {
    gone = "EWT-USDT-SWAP";
    expect(await see(SIGNAL + 3000)).toBe(true);
    expect(bee().position).toMatchObject({ side: 1 });
    const v = agent.view();
    expect(v.markets.at(-1)).toEqual({ id: "taiwan", price: null, change: null });
    expect(v.markets[0]!.change).toBeCloseTo(0.02);
    expect(v.cause).toBeNull();
    expect(v.error).toContain("Faltam preços de fora");
  });
  it("asks for the past once, and says when the source is down", async () => {
    await see(now);
    const points = asked.filter((u) => u.includes("candles")).length;
    expect(points).toBeLessThan(70);
    await see(now + 20_000);
    expect(asked.filter((u) => u.includes("candles"))).toHaveLength(points);
    down = true;
    await see(now + 40_000);
    expect(agent.view().error).toContain("OKX");
    down = false;
    await see(now + 60_000);
    expect(agent.view().error).toBeNull();
  });
  it("rests at the weekend but keeps the panel", async () => {
    await see(b3Time("2027-01-16", "09:05") + 3000);
    expect(bee()).toMatchObject({ position: null, last: [], waiting: "sem pregão hoje" });
    expect(agent.view().since).toBe(b3Time("2027-01-15", "18:30"));
    expect(lastSession("2027-01-16")).toBe("2027-01-15");
  });
  it("retires after a fall larger than the past allows", async () => {
    // A gap of a hundred points through a stop of 11.5 loses more than eight risks: the third is one too many.
    const days = [DAY, "2027-01-13", "2027-01-14", "2027-01-15"];
    [0.03, 0.05, -0.09, 0.2].forEach((x, i) => (night[days[i]!] = x));
    for (const date of days) {
      dollar.quote = quote(5500);
      await see(b3Time(date, "09:05") + 3000);
      dollar.quote = quote(night[date]! > 0 ? 5400 : 5600);
      await see(b3Time(date, "09:07"));
    }
    expect(bee()).toMatchObject({ retired: true, account: { trades: 3, wins: 0 } });
    expect(bee().last[0]).toMatchObject({ date: "2027-01-15", skipped: "regra aposentada" });
  });
});
