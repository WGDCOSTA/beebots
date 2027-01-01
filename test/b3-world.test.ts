import { describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { FEATURED, leftOf, nightOf, nightPath, PLACES, turnOf } from "../dashboard/src/b3Places.js";
import { dayHere, hourHere, nameOf, shifted } from "../dashboard/src/b3Time.js";
import { HOLIDAYS } from "../src/b3/world/holidays.js";
import { changesOf, hoursOf, MARKETS, phaseOf, daysOff, sessionNear, World } from "../src/b3/world/markets.js";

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
  it("a stop that no list has shows in the prices that stopped", () => {
    expect(say("sp500", "2027-01-20T15:00:00Z", "2027-01-19T21:00:00Z").state).toBe("aberta");
    expect(say("sp500", "2027-01-20T15:31:00Z", "2027-01-19T21:00:00Z")).toEqual({ state: "parada", until: at("2027-01-21T14:30:00Z") });
  });
  it("a holiday is known before the prices stop, and what opens next skips it", () => {
    expect(say("sp500", "2027-01-18T12:00:00Z")).toEqual({ state: "feriado", until: at("2027-01-19T14:30:00Z") });
    expect(say("sp500", "2027-01-16T12:00:00Z")).toEqual({ state: "fechada", until: at("2027-01-19T14:30:00Z") });
    // Ten days of the Lunar New Year.
    expect(say("xangai", "2027-02-04T08:00:00Z")).toEqual({ state: "fechada", until: at("2027-02-15T01:30:00Z") });
    expect(say("ibovespa", "2027-01-01T15:00:00Z").state).toBe("feriado");
    expect(hoursOf(market("shenzhen"), at("2027-02-10T03:00:00Z"))).toEqual([]);
  });
  it("one that is only expected gives way to a price of that day", () => {
    expect(say("klci", "2027-03-10T02:00:00Z", "2027-03-09T09:00:00Z").state).toBe("feriado");
    expect(say("klci", "2027-03-10T02:00:00Z", "2027-03-10T01:45:00Z").state).toBe("aberta");
    // Not one that the exchange announced.
    expect(say("sp500", "2027-01-18T15:00:00Z", "2027-01-18T14:45:00Z").state).toBe("feriado");
  });
  it("a shorter day closes earlier, without the afternoon if it ends before lunch, or opens later", () => {
    expect(say("ftse", "2026-12-31T12:00:00Z")).toEqual({ state: "aberta", until: at("2026-12-31T12:30:00Z") });
    expect(say("ftse", "2026-12-31T13:00:00Z")).toEqual({ state: "fechada", until: at("2027-01-04T08:00:00Z") });
    expect(hoursOf(market("hangseng"), at("2026-12-31T03:00:00Z"))).toEqual([[at("2026-12-31T01:30:00Z"), at("2026-12-31T04:00:00Z")]]);
    expect(hoursOf(market("kospi"), at("2027-01-04T03:00:00Z"))).toEqual([[at("2027-01-04T01:00:00Z"), at("2027-01-04T06:30:00Z")]]);
    expect(hoursOf(market("ta35"), at("2027-01-08T10:00:00Z"))).toEqual([[at("2027-01-08T08:00:00Z"), at("2027-01-08T11:50:00Z")]]);
  });
  it("the lists have only days when it would open, in order, for every market", () => {
    for (const m of MARKETS.filter((x) => x.hours.length && x.id !== "ibovespa")) {
      const days = HOLIDAYS[m.id]!.split(" ").map((x) => /^(\d\d-\d\d-\d\d)(\?|@(\d\d:\d\d-)?(\d\d:\d\d)?)?$/.exec(x)?.[1]);
      expect(days, m.id).not.toContain(undefined);
      expect(days, m.id).toEqual([...new Set(days)].sort());
      for (const d of days) {
        const dow = new Date(`20${d}T00:00:00Z`).getUTCDay();
        expect(m.sunday ? dow < 5 : dow > 0 && dow < 6, `${m.id} ${d}`).toBe(true);
      }
    }
    expect(Object.keys(HOLIDAYS).every((id) => MARKETS.some((m) => m.id === id))).toBe(true);
  });
  it("has the holidays of the end of 2026 and of Euronext's calendar of 2027", () => {
    const days = (id: string) => HOLIDAYS[id]!.split(" ");
    for (const id of ["nifty", "sti", "cac", "iseq"]) expect(days(id), id).toContain("26-12-25");
    expect(days("iseq")).toEqual(expect.arrayContaining(["26-12-28", "27-05-03", "27-12-24@12:35", "27-12-27", "27-12-28"]));
    expect(days("mib")).toContain("27-12-31@14:05");
    expect(days("atenas")).toContain("27-12-31");
  });
  it("tells the next days off and the shorter ones", () => {
    expect(daysOff(market("sp500"), at("2026-12-28T12:00:00Z"), 30)).toEqual([{ date: "2027-01-01", sure: true, hours: null }, { date: "2027-01-18", sure: true, hours: null }]);
    expect(daysOff(market("ftse"), at("2026-12-29T12:00:00Z"), 5)).toEqual([{ date: "2026-12-31", sure: true, hours: [at("2026-12-31T08:00:00Z"), at("2026-12-31T12:30:00Z")] }, { date: "2027-01-01", sure: true, hours: null }]);
    expect(daysOff(market("klci"), at("2027-03-09T03:00:00Z"), 5).map((d) => [d.date, d.sure])).toEqual([["2027-03-10", false], ["2027-03-11", false]]);
    expect(daysOff(market("ibovespa"), at("2026-12-30T12:00:00Z"), 4).map((d) => d.date)).toEqual(["2026-12-31", "2027-01-01"]);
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
    expect(v.markets.find((m) => m.id === "sp500")).toMatchObject({ price: 112, at: NOW - 15 * MIN, day: expect.closeTo(112 / 110 - 1, 9), before: expect.closeTo(0.1, 9), high: 120, low: 80, phase: { state: "aberta" }, session: [expect.any(Number), expect.any(Number)], line: [100, 110, 112] });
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
  it("the day and its hours are those of who looks", async () => {
    const { w } = world(() => Response.json(chart()));
    const [here, there] = [await w.view(), await w.view("Europe/Dublin")];
    expect([here.day, here.end]).toEqual([at("2026-12-23T03:00:00Z"), at("2026-12-24T03:00:00Z")]);
    expect([there.day, there.end]).toEqual([at("2026-12-23T00:00:00Z"), at("2026-12-24T00:00:00Z")]);
    // Tokyo opens at midnight in Dublin.
    expect(there.markets.find((m) => m.id === "nikkei")!.hours[0]).toEqual([at("2026-12-23T00:00:00Z"), at("2026-12-23T02:30:00Z")]);
    // 25 hours: the clocks go back.
    const autumn = new World({ now: () => at("2027-10-31T12:00:00Z"), fetch: (async () => Response.json(chart())) as unknown as typeof fetch });
    const v = await autumn.view("Europe/Dublin");
    expect(v.end - v.day).toBe(25 * 60 * MIN);
    expect((await w.view("Marte/Cratera")).day).toBe(here.day);
  });
  it("strange numbers are not shown", async () => {
    const { w } = world(() => Response.json(chart(-3)));
    expect((await w.view()).markets[0]).toMatchObject({ price: null });
  });
});

describe("the session of the clocks", () => {
  const near = (id: string, now: string, idle = false) => sessionNear(market(id), at(now), idle);
  it("is the one under way, lunch included, also when it crosses midnight in Brasília", () => {
    expect(near("nikkei", "2027-01-06T01:00:00Z")).toEqual([at("2027-01-06T00:00:00Z"), at("2027-01-06T06:30:00Z")]);
    expect(near("nikkei", "2027-01-06T03:10:00Z")).toEqual([at("2027-01-06T00:00:00Z"), at("2027-01-06T06:30:00Z")]);
  });
  it("is the next one when it is closed, and skips today's in a holiday", () => {
    expect(near("sp500", "2027-01-08T22:00:00Z")).toEqual([at("2027-01-11T14:30:00Z"), at("2027-01-11T21:00:00Z")]);
    expect(near("sp500", "2027-01-20T16:00:00Z", true)).toEqual([at("2027-01-21T14:30:00Z"), at("2027-01-21T21:00:00Z")]);
  });
});

describe("the map", () => {
  it("has each exchange in one city, and each city in a clock that exists", () => {
    expect(PLACES.flatMap((p) => p.markets).sort()).toEqual(MARKETS.filter((m) => m.hours.length).map((m) => m.id).sort());
    for (const p of PLACES) {
      expect(() => new Intl.DateTimeFormat("pt-BR", { timeZone: p.tz }), p.name).not.toThrow();
      expect(Math.abs(p.lon) <= 180 && p.lat < 80 && p.lat > -56, p.name).toBe(true);
    }
    for (const id of FEATURED) expect(PLACES.some((p) => p.id === id), id).toBe(true);
  });
  it("is dark where the sun is down", () => {
    // Noon in Greenwich, in December and in June.
    const [winter, summer] = [at("2026-12-21T12:00:00Z"), at("2026-06-21T12:00:00Z")];
    expect([nightOf(winter, 0, 0), nightOf(winter, 179, 0), nightOf(winter, 0, 75), nightOf(winter, 90, -50)]).toEqual([false, true, true, false]);
    expect([nightOf(summer, 0, 75), nightOf(summer, 179, 75), nightOf(summer, 179, 0)]).toEqual([false, false, true]);
    // São Paulo, 2027-01-06: the sun sets at about 18:58 in Brasília.
    expect([nightOf(at("2027-01-06T21:50:00Z"), -46.6, -23.5), nightOf(at("2027-01-06T22:06:00Z"), -46.6, -23.5)]).toEqual([false, true]);
  });
  it("draws the night to the pole that has none of the sun, also at the equinox", () => {
    expect(nightPath(at("2026-12-21T12:00:00Z"))).toMatch(/^M0 0L/);
    expect(nightPath(at("2026-06-21T12:00:00Z"))).toMatch(/^M0 136L/);
    for (let h = 0; h < 72; h++) expect(nightPath(at("2027-03-20T00:00:00Z") + h * 60 * MIN)).not.toMatch(/NaN|Infinity/);
  });
});

describe("the countdown", () => {
  it("goes down to zero and no further", () => {
    const now = at("2027-01-06T12:00:00Z");
    expect([0, 1, 1000, 61_000, 3_600_000 * 5 + 3000, 86_400_000 * 2 + 1000, -5000].map((x) => leftOf(now + x, now))).toEqual(["00:00:00", "00:00:01", "00:00:01", "00:01:01", "05:00:03", "2 d 00:00:01", "00:00:00"]);
  });
  it("the hands follow the time of the city", () => {
    const noon = at("2027-01-06T15:00:30Z");
    expect(turnOf(noon, "America/Sao_Paulo")).toMatchObject({ text: "12:00", hour: 360.25, minute: 4323, second: 43230 * 6 });
    expect(turnOf(noon, "Asia/Kolkata").text).toBe("20:30");
  });
});

describe("the owner's time", () => {
  const [winter, summer] = [at("2027-01-06T12:00:00Z"), at("2027-07-06T12:00:00Z")];
  it("turns an hour of Brasília into the one here, in winter and in summer", () => {
    expect([hourHere("09:00", winter, "Europe/Dublin"), hourHere("09:00", summer, "Europe/Dublin"), hourHere("21:00", winter, "Europe/Dublin"), hourHere("10:30", winter, "America/Sao_Paulo")]).toEqual(["12:00", "13:00", "00:00", "10:30"]);
  });
  it("names the place", () => expect([nameOf("Europe/Dublin"), nameOf("America/Sao_Paulo"), nameOf("America/New_York")]).toEqual(["Irlanda", "Brasília", "New York"]));
  it("moves the candles to the time here, for a chart that knows no zones", () => {
    expect(new Date(shifted(summer, "Europe/Dublin")).toISOString()).toBe("2027-07-06T13:00:00.000Z");
    expect(new Date(shifted(winter, "America/Sao_Paulo")).toISOString()).toBe("2027-01-06T09:00:00.000Z");
  });
  it("knows which day it is here", () => expect([dayHere(at("2027-01-06T01:00:00Z"), "Europe/Dublin"), dayHere(at("2027-01-06T01:00:00Z"), "America/Sao_Paulo")]).toEqual(["2027-01-06", "2027-01-05"]));
});
