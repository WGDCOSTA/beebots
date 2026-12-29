import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GoldAgent, LIMITS } from "../src/b3/gold/agent.js";
import { BAR_MS, COST, play, sessionOf, type Bar } from "../src/b3/gold/rules.js";

const at = (iso: string) => Date.parse(iso);
/** Winter: New York 18:00 is 23:00 UTC. The gold day of the 11th starts on the evening of the 10th. */
const OPEN = at("2027-01-10T23:00:00Z");
const START = OPEN - 37 * 86_400_000;

/** Quiet flat bars at `level`, each day moving `range` dollars once; `last` is yesterday's range. */
function past(level = 3655, range = 20, last = 10): Bar[] {
  const out: Bar[] = [];
  const days: string[] = [];
  for (let ts = START; ts < OPEN; ts += BAR_MS) {
    const s = sessionOf(ts);
    if (!s) continue;
    if (days.at(-1) !== s.date) days.push(s.date);
    out.push({ ts, o: level, h: level, l: level, c: level });
  }
  const eve = days.at(-1);
  const seen = new Set<string>();
  for (const b of out) {
    const { date } = sessionOf(b.ts)!;
    if (seen.has(date)) continue;
    seen.add(date);
    b.h = level + (date === eve ? last : range);
  }
  return out;
}
/** Closes from the open of the day, one bar each; the high and low hug them unless given. */
function today(closes: Array<number | [c: number, h: number, l: number]>, first = 3655): Bar[] {
  let o = first;
  return closes.map((x, i) => {
    const [c, h, l] = typeof x === "number" ? [x, Math.max(o, x), Math.min(o, x)] : x;
    const b = { ts: OPEN + i * BAR_MS, o, h, l, c };
    o = c;
    return b;
  });
}

describe("the day of gold", () => {
  it("runs from 18:00 to 17:00 in New York, all year, and closes at the weekend", () => {
    expect(sessionOf(OPEN)).toMatchObject({ date: "2027-01-11" });
    expect(sessionOf(OPEN - 1)).toBeNull();
    expect(sessionOf(at("2027-01-11T22:00:00Z"))).toBeNull();
    expect(sessionOf(at("2027-07-12T22:00:00Z"))).toMatchObject({ date: "2027-07-13" });
    expect(sessionOf(at("2027-01-15T21:55:00Z"))).toMatchObject({ date: "2027-01-15" });
    expect(sessionOf(at("2027-01-16T15:00:00Z"))).toBeNull();
  });
});

describe("the rules of gold", () => {
  const run = (bars: Bar[], rule: "redondo-10" | "redondo-50", done = true) => play(bars, rule, done ? bars.length : bars.length - 1);
  it("follows the crossing of a round number after a calm day, with the stop a share of the usual range", () => {
    const { trades, day } = run([...past(), ...today([3656, 3661, 3663])], "redondo-10");
    expect(day).toMatchObject({ date: "2027-01-11", calm: true });
    expect(trades).toHaveLength(1);
    // The mean of twenty days: nineteen of 20 and one of 10.
    expect(trades[0]).toMatchObject({ side: 1, level: 3660, entry: 3661, signalAt: OPEN + 2 * BAR_MS, exit: null });
    expect(trades[0]!.risk).toBeCloseTo(0.2 * 19.5);
  });
  it("sells when it falls through, and the fifty has its own wider stop", () => {
    const { trades } = run([...past(3655), ...today([3652, 3649, 3648])], "redondo-50");
    expect(trades[0]).toMatchObject({ side: -1, level: 3650, entry: 3649 });
    expect(trades[0]!.risk).toBeCloseTo(0.35 * 19.5);
  });
  it("stays out after an agitated day, and the ten also once the day has moved half its usual range", () => {
    expect(run([...past(3655, 20, 40), ...today([3656, 3661, 3662])], "redondo-10").trades).toEqual([]);
    const late = [...past(), ...today([3655, [3655, 3655, 3644], 3661, 3662])];
    expect(run(late, "redondo-10").trades).toEqual([]);
  });
  it("ends at the stop, at the worse opening after a gap, and pays the costs", () => {
    const stopped = run([...past(), ...today([3656, 3661, 3662, [3659, 3662, 3650]])], "redondo-10").trades[0]!;
    expect(stopped.exit).toMatchObject({ why: "stop", at: OPEN + 4 * BAR_MS });
    expect(stopped.exit!.gross).toBeCloseTo(-0.2 * 19.5);
    const bars = [...past(), ...today([3656, 3661, 3662])];
    bars.push({ ts: OPEN + 3 * BAR_MS, o: 3640, h: 3641, l: 3639, c: 3640 });
    expect(run(bars, "redondo-10").trades[0]!.exit!.gross).toBeCloseTo(3640 - 3661);
  });
  it("holds to 16:45 in New York and takes one position at a time", () => {
    const day = today([3656, 3661, 3671, 3672, ...new Array(280).fill(3672)]).filter((b) => sessionOf(b.ts)?.date === "2027-01-11");
    const { trades } = run([...past(), ...day], "redondo-10");
    expect(trades).toHaveLength(1);
    expect(trades[0]!.exit).toEqual({ at: at("2027-01-11T21:45:00Z"), price: 3672, gross: 11, why: "fim do dia" });
  });
  it("a candle still forming gives the entry and never the exit", () => {
    const bars = [...past(), ...today([3656, 3661, [3650, 3661, 3650]])];
    expect(run(bars, "redondo-10", false).trades[0]).toMatchObject({ entry: 3661, exit: null });
    expect(run(bars.slice(0, -1), "redondo-10").trades).toEqual([]);
  });
  it("does not count a first day that the data cuts short", () => {
    // Twenty days and a piece of another: the piece, which would complete the twenty with ten dollars, is left out.
    const cut = [...past(), ...today([3656, 3661, 3662])];
    const dates = [...new Set(cut.map((b) => sessionOf(b.ts)!.date))].slice(-21);
    const kept = cut.filter((b) => dates.includes(sessionOf(b.ts)!.date));
    expect(run(kept.slice(100), "redondo-10").trades).toEqual([]);
  });
  it("needs twenty full days", () => {
    expect(run([...past().filter((b) => b.ts > OPEN - 20 * 86_400_000), ...today([3656, 3661, 3662])], "redondo-10").trades).toEqual([]);
  });
});

describe("the gold agent", () => {
  let now: number;
  let bars: Bar[];
  let down: boolean;
  let noSilver: boolean;
  let news: { name: string } | null;
  let agent: GoldAgent;
  let asked: string[];
  const row = (b: Bar) => [String(b.ts), ...[b.o, b.h, b.l, b.c].map(String), "1", "1", "1", b.ts + BAR_MS <= now ? "1" : "0"];
  const answer = (data: unknown) => new Response(JSON.stringify({ code: "0", data }));
  const okx = (async (u: string) => {
    asked.push(u);
    if (down) throw new Error("sem internet");
    const q = new URL(u).searchParams;
    if (u.includes("index-tickers")) return answer([{ idxPx: "5" }]);
    if (u.includes("XAG-USDT")) return noSilver ? answer([]) : answer([{ last: "42.5", ts: String(now) }]);
    if (u.includes("/ticker?")) return answer([{ last: String(bars.filter((b) => b.ts <= now).at(-1)!.c), ts: String(now) }]);
    const after = Number(q.get("after") ?? Infinity);
    return answer(bars.filter((b) => b.ts <= now && b.ts < after).slice(-Number(q.get("limit"))).reverse().map(row));
  }) as unknown as typeof fetch;
  let limits = { risk: 500, day: 2000, contracts: 5 };
  let paused = false;
  const make = (path = ":memory:") => new GoldAgent({ limits: () => limits, paused: () => paused, path, fetch: okx, now: () => now, pause: () => news, log: () => {}, sleep: async () => {} });
  const see = async (iso: number) => ((now = iso), agent.refresh());

  beforeEach(async () => {
    [limits, paused] = [{ risk: 500, day: 2000, contracts: 5 }, false];
    [down, noSilver, news, asked] = [false, false, null, []];
    bars = [...past(), ...today([3656, 3661, 3663, 3664, [3650, 3664, 3650], 3650])];
    now = OPEN + BAR_MS + 2000;
    agent = make();
    await agent.refresh();
  });
  afterEach(() => agent.stop());
  const bee = () => agent.view().bees[0]!;

  it("goes in on time with the ounces that fit the risk, in reais at the day's dollar", async () => {
    await see(OPEN + 2 * BAR_MS + 2000);
    // 3.90 dollars of stop and 0.65 of costs at R$ 5: R$ 22.75 an ounce.
    expect(bee().position).toMatchObject({ side: 1, entry: 3661, ounces: Math.floor(LIMITS.risk / 22.75), rate: 5 });
    expect(bee().position!.stop).toBeCloseTo(3661 - 3.9);
    expect(agent.view()).toMatchObject({ price: 3663, rate: 5, gray: null, error: null });
    await see(OPEN + 5 * BAR_MS + 2000);
    expect(bee().position).toBeNull();
    expect(bee().last[0]!.result!.reais).toBeCloseTo(21 * 5 * (-3.9 - COST));
    expect(agent.view()).toMatchObject({ trades: 1, wins: 0 });
    expect(agent.view().balance).toBeCloseTo(21 * 5 * (-3.9 - COST));
  });
  it("risks what the owner chose, and stays out when paused", async () => {
    limits = { ...limits, risk: 1000 };
    await see(OPEN + 2 * BAR_MS + 2000);
    expect(bee().position!.ounces).toBe(Math.floor(1000 / 22.75));
    agent.stop();
    paused = true;
    now = OPEN + BAR_MS + 2000;
    agent = make();
    await agent.refresh();
    await see(OPEN + 2 * BAR_MS + 2000);
    expect(bee()).toMatchObject({ position: null, waiting: "pausada por você", last: [{ skipped: "pausada por você" }] });
  });
  it("writes down, and does not follow, what it found late or at news", async () => {
    await see(OPEN + 3 * BAR_MS + 2000);
    expect(bee()).toMatchObject({ position: null, last: [{ skipped: "atrasado" }] });
    agent.stop();
    agent = make();
    now = OPEN + BAR_MS + 2000;
    await agent.refresh();
    news = { name: "Emprego dos EUA" };
    await see(OPEN + 2 * BAR_MS + 2000);
    expect(bee()).toMatchObject({ position: null, last: [{ skipped: "notícia: Emprego dos EUA" }] });
    expect(agent.view().trades).toBe(0);
  });
  it("gives the panel each decision with its cost, its open result and its end", async () => {
    await see(OPEN + 2 * BAR_MS + 2000);
    const [d] = agent.deals();
    expect(d).toMatchObject({ bee: "redondo-10", market: "XAUUSD", lots: 0.21, skipped: null, result: null });
    expect(d!.now).toBeCloseTo((3663 - 3661 - COST) * 21 * 5);
    expect(d!.now).toBe(bee().position!.now);
    expect(d!.cost).toBeCloseTo(COST * 21 * 5);
    expect(agent.feeds()).toMatchObject({ barAt: OPEN + BAR_MS, news: null });
    await see(OPEN + 5 * BAR_MS + 2000);
    expect(agent.deals()[0]).toMatchObject({ now: null, result: { why: "stop", counts: true, reais: bee().last[0]!.result!.reais } });
  });
  it("does not count what came before it was first opened", async () => {
    agent.stop();
    agent = make();
    now = OPEN + 6 * BAR_MS;
    await agent.refresh();
    expect(bee().last).toEqual([]);
  });
  it("lends its candles to the indicators, and asks for the minutes once in a while", async () => {
    const five = await agent.candles(5);
    expect(five.at(-1)).toEqual({ ts: OPEN, o: expect.any(Number), h: expect.any(Number), l: expect.any(Number), c: 3656, vol: 0 });
    asked = [];
    const [one] = await Promise.all([agent.candles(1), agent.candles(1)]);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain("bar=1m");
    // The candle that is forming stays out, and so does the hour in which the market rests.
    expect(one.length).toBeGreaterThan(200);
    expect(one.at(-1)!.ts).toBe(OPEN);
    expect(one.every((c) => sessionOf(c.ts))).toBe(true);
    now += 11_000;
    await agent.candles(1);
    expect(asked).toHaveLength(2);
    now += 11_000;
    down = true;
    await expect(agent.candles(1)).rejects.toThrow();
    down = false;
    expect((await agent.candles(1)).length).toBeGreaterThan(200);
  });
  it("without the internet it says so, keeps its account and comes back", async () => {
    await see(OPEN + 2 * BAR_MS + 2000);
    down = true;
    await see(OPEN + 4 * BAR_MS);
    expect(agent.view().error).toContain("cotação do ouro");
    expect(bee().position).not.toBeNull();
    down = false;
    await see(OPEN + 5 * BAR_MS + 2000);
    expect(agent.view().error).toBeNull();
    expect(agent.view().trades).toBe(1);
  });
  it("does not go in without the value of the dollar", async () => {
    agent.stop();
    const blind = (async (u: string) => (u.includes("index-tickers") ? answer([]) : okx(u))) as unknown as typeof fetch;
    agent = new GoldAgent({ path: ":memory:", fetch: blind, now: () => now, pause: () => null, log: () => {}, sleep: async () => {} });
    now = OPEN + BAR_MS + 2000;
    await agent.refresh();
    await see(OPEN + 2 * BAR_MS + 2000);
    expect(bee().last[0]!.skipped).toBe("sem cotação do dólar");
  });
  it("has the price of silver for the calculator, and goes on without it", async () => {
    expect(agent.view().silver).toBe(42.5);
    now += 6 * 60_000;
    expect(agent.view().silver).toBeNull();
    agent.stop();
    noSilver = true;
    agent = make();
    await see(OPEN + BAR_MS + 2000);
    expect(agent.view()).toMatchObject({ silver: null, error: null, price: expect.any(Number) });
  });
  it("only reads public prices", async () => {
    expect(asked.length).toBeGreaterThan(2);
    for (const u of asked) expect(u).toMatch(/^https:\/\/www\.okx\.com\/api\/v5\/market\//);
  });
  it("closes without a result what it can no longer work out", async () => {
    await see(OPEN + 2 * BAR_MS + 2000);
    const later: Bar[] = [];
    for (let ts = OPEN + 6 * BAR_MS; ts < OPEN + 45 * 86_400_000; ts += BAR_MS) if (sessionOf(ts)) later.push({ ts, o: 3650, h: 3651, l: 3650, c: 3650 });
    bars.push(...later);
    await see(later.at(-1)!.ts + 2000);
    expect(bee()).toMatchObject({ position: null, account: { trades: 0, balance: 0 } });
    expect(bee().last.at(-1)!.result!.why).toBe("sem dados");
  });
  it("is quiet at the weekend", async () => {
    now = at("2027-01-16T15:00:00Z");
    expect(agent.view().gray).toContain("fechado");
  });
});
