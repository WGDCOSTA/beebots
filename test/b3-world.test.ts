import { describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { changesOf, hoursOf, MARKETS, phaseOf, World } from "../src/b3/world/markets.js";

const at = (iso: string) => Date.parse(iso);
const market = (id: string) => MARKETS.find((m) => m.id === id)!;
const MIN = 60_000;

describe("the changes of an index", () => {
  // 2026-12: 17 is a Thursday. The last one is today's.
  const bars = [["2025-12-30", 80], ["2026-11-30", 100], ["2026-12-17", 104], ["2026-12-18", 110], ["2026-12-21", 108], ["2026-12-22", 112], ["2026-12-23", 111]].map(([date, c]) => ({ date: date as string, c: c as number }));
  it("are counted from the close before today, of last week, of last month and of last year", () => {
    const c = changesOf(bars, "2026-12-23", 112.2);
    expect(c.day).toBeCloseTo(112.2 / 112 - 1, 9);
    expect(c.before).toBeCloseTo(112 / 108 - 1, 9);
    expect(c.week).toBeCloseTo(112.2 / 110 - 1, 9);
    expect(c.month).toBeCloseTo(112.2 / 100 - 1, 9);
    expect(c.year).toBeCloseTo(112.2 / 80 - 1, 9);
  });
  it("before the market opens, are those of its last session", () => expect(changesOf(bars.slice(0, -1), "2026-12-22", 112).day).toBeCloseTo(112 / 108 - 1, 9));
  it("are not guessed from days that are missing", () => {
    expect(changesOf([], "2026-12-23", 1)).toEqual({ day: null, before: null, week: null, month: null, year: null });
    // The whole series starts this month.
    expect(changesOf(bars.slice(3), "2026-12-23", 111)).toMatchObject({ month: null, year: null });
  });
});

describe("opening hours", () => {
  it("in Brasília's time, with each country's own clock change", () => {
    const ny = (d: string) => hoursOf(market("sp500"), at(`${d}T12:00:00Z`)).map(([a, b]) => [a, b]);
    expect(ny("2027-01-06")).toEqual([[b3Time("2027-01-06", "11:30"), b3Time("2027-01-06", "18:00")]]);
    expect(ny("2027-07-06")).toEqual([[b3Time("2027-07-06", "10:30"), b3Time("2027-07-06", "17:00")]]);
    expect(hoursOf(market("nikkei"), at("2027-01-06T03:00:00Z"))).toEqual([[at("2027-01-06T00:00:00Z"), at("2027-01-06T02:30:00Z")], [at("2027-01-06T03:30:00Z"), at("2027-01-06T06:30:00Z")]]);
  });
  const say = (id: string, now: string, last = now) => phaseOf(market(id), at(now), at(last));
  it("open, at lunch, closed, and when it opens next", () => {
    expect(say("nikkei", "2027-01-06T01:00:00Z")).toEqual({ state: "aberta", until: at("2027-01-06T02:30:00Z") });
    expect(say("nikkei", "2027-01-06T03:00:00Z")).toEqual({ state: "almoco", until: at("2027-01-06T03:30:00Z") });
    expect(say("nikkei", "2027-01-06T07:00:00Z")).toEqual({ state: "fechada", until: at("2027-01-07T00:00:00Z") });
    // Friday night: Monday.
    expect(say("sp500", "2027-01-08T22:00:00Z")).toEqual({ state: "fechada", until: at("2027-01-11T14:30:00Z") });
    expect(say("sp500", "2027-01-08T12:00:00Z")).toEqual({ state: "fechada", until: at("2027-01-08T14:30:00Z") });
  });
  it("a holiday, or a shorter day, shows in the prices that stopped", () => {
    expect(say("sp500", "2027-01-18T15:00:00Z", "2027-01-15T21:00:00Z").state).toBe("aberta");
    expect(say("sp500", "2027-01-18T15:31:00Z", "2027-01-15T21:00:00Z")).toEqual({ state: "parada", until: at("2027-01-19T14:30:00Z") });
  });
  it("where the week starts on Sunday", () => {
    expect(say("tasi", "2027-01-10T09:00:00Z").state).toBe("aberta");
    expect(say("tasi", "2027-01-08T09:00:00Z")).toEqual({ state: "fechada", until: at("2027-01-10T07:00:00Z") });
  });
  it("all of them have hours that end after they start, in a zone that exists", () => {
    for (const m of MARKETS.filter((x) => x.hours.length)) for (const [a, b] of hoursOf(m, at("2027-01-06T12:00:00Z"))) expect(b, m.id).toBeGreaterThan(a);
    expect(new Set(MARKETS.map((m) => m.id)).size).toBe(MARKETS.length);
  });
});

describe("the prices of the world", () => {
  const NOW = at("2026-12-23T16:00:00Z");
  const days = ["2026-12-21", "2026-12-22", "2026-12-23"];
  const chart = (price = 112, last = NOW - 15 * MIN) => ({ chart: { result: [{ meta: { regularMarketPrice: price, regularMarketTime: last / 1000, exchangeTimezoneName: "America/New_York", fiftyTwoWeekHigh: 120, fiftyTwoWeekLow: 80 }, timestamp: days.map((d) => at(`${d}T14:30:00Z`) / 1000), indicators: { quote: [{ close: [100, 110, null] }] } }] } });
  const world = (answer: (url: string) => Response) => {
    const s = { now: NOW, asked: [] as string[] };
    return { s, w: new World({ now: () => s.now, fetch: (async (url: string) => (s.asked.push(url), answer(url))) as typeof fetch }) };
  };
  it("brings each one once, and again only when asked for after some minutes", async () => {
    const { s, w } = world(() => Response.json(chart()));
    const v = await w.view();
    expect(s.asked).toHaveLength(MARKETS.length);
    expect(v.markets).toHaveLength(MARKETS.length);
    expect(v.markets.find((m) => m.id === "sp500")).toMatchObject({ price: 112, at: NOW - 15 * MIN, day: expect.closeTo(112 / 110 - 1, 9), before: expect.closeTo(0.1, 9), high: 120, low: 80, phase: { state: "aberta" }, line: [100, 110, 112] });
    await w.view();
    expect(s.asked).toHaveLength(MARKETS.length);
    s.now += 4 * MIN;
    await w.view();
    expect(s.asked).toHaveLength(2 * MARKETS.length);
  });
  it("one that does not answer is shown without numbers, and the last price stays with its time", async () => {
    let down = false;
    const { s, w } = world((url) => (url.includes("GSPC") && down ? new Response("", { status: 500 }) : url.includes("BVSP") ? Response.json({ chart: { result: null } }) : Response.json(chart())));
    const v = await w.view();
    expect(v.markets.find((m) => m.id === "ibovespa")).toMatchObject({ price: null, day: null, line: [] });
    down = true;
    s.now += 4 * MIN;
    expect((await w.view()).markets.find((m) => m.id === "sp500")).toMatchObject({ price: 112, at: NOW - 15 * MIN });
  });
  it("strange numbers are not shown", async () => {
    const { w } = world(() => Response.json(chart(-3)));
    expect((await w.view()).markets[0]).toMatchObject({ price: null });
  });
});
