import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { collect, contractOn, days } from "../src/b3/scalp/download.js";
import { unpack } from "../src/b3/scalp/trades.js";
import { trade, tradesZip } from "./b3-scalp-util.js";

type Reply = { status: number; body?: Buffer };
const good = (symbol: string, date: string): Reply => ({ status: 200, body: tradesZip([trade("090000000", "100,000", 1, 1, { symbol, date })]) });
const none: Reply = { status: 404 };
const refused: Reply = { status: 403, body: Buffer.from("<html>") };

/** `reply` sees the contract, the date and how many times this one was asked. */
function setup(reply: (symbol: string, date: string, time: number) => Reply, today = "2026-12-22", time = "22:00") {
  const asked: string[] = [];
  const slept: number[] = [];
  const d = {
    dir: mkdtempSync(join(tmpdir(), "scalp-")), now: b3Time(today, time), log: () => {},
    sleep: async (ms: number) => void slept.push(ms),
    fetch: (async (url: string) => {
      const [symbol, date] = url.split("/").slice(-2) as [string, string];
      asked.push(`${symbol} ${date}`);
      const r = reply(symbol, date, asked.filter((x) => x === `${symbol} ${date}`).length);
      return new Response(r.body ? new Uint8Array(r.body) : null, { status: r.status });
    }) as unknown as typeof fetch,
  };
  return { d, asked, slept };
}

describe("contract of the day", () => {
  it("changes on the last trading day", () => {
    expect(contractOn("WIN", "2026-12-15")).toBe("WINZ26");
    expect(contractOn("WIN", "2026-12-16")).toBe("WING27");
    expect(contractOn("WIN", "2027-01-20")).toBe("WING27");
    expect(contractOn("WDO", "2026-11-27")).toBe("WDOZ26");
    expect(contractOn("WDO", "2026-11-30")).toBe("WDOF27");
    expect(contractOn("WDO", "2026-12-22")).toBe("WDOF27");
  });

  it("knows the holidays around the turn of the year", () => {
    // 31/12 has no session: the 30th is the last one before the expiry on 04/01.
    expect(contractOn("WDO", "2026-12-29")).toBe("WDOF27");
    expect(contractOn("WDO", "2026-12-30")).toBe("WDOG27");
    expect(contractOn("WDO", "2027-01-04")).toBe("WDOG27");
  });
});

describe("collecting trades", () => {
  it("waits after a refusal and goes on", async () => {
    const { d, slept } = setup((s, day, n) => (day < "2026-12-21" ? none : s === "WING27" && day === "2026-12-22" && n === 1 ? refused : good(s, day)));
    expect(await collect(d)).toEqual({ saved: 4, pending: [] });
    expect(slept).toContain(30_000);
    expect(slept).toContain(8_000);
    const [first] = days(d.dir, "WIN");
    expect(first).toMatchObject({ date: "2026-12-21", symbol: "WING27" });
    expect(unpack(readFileSync(first!.path)).price[0]).toBe(100);
  });

  it("stops after 4 refusals and keeps what came", async () => {
    const { d, slept } = setup((s, day) => (s === "WDOF27" ? refused : good(s, day)));
    await expect(collect(d)).rejects.toThrow(/tente mais tarde/);
    expect(slept).toEqual([8_000, 30_000, 60_000, 120_000]);
    expect(days(d.dir, "WIN")).toHaveLength(1);
  });

  it("does not take a cut file for a day", async () => {
    const { d } = setup((s, day, n) => {
      if (day < "2026-12-22") return none;
      const whole = good(s, day);
      return n === 1 ? { status: 200, body: whole.body!.subarray(0, whole.body!.length - 30) } : whole;
    });
    expect(await collect(d)).toEqual({ saved: 2, pending: [] });
  });

  it("asks again for a header-only day", async () => {
    let published = false;
    const { d } = setup((s, day) => (day < "2026-12-22" ? none : s === "WDOF27" && !published ? { status: 200, body: tradesZip([]) } : good(s, day)));
    expect(await collect(d)).toEqual({ saved: 1, pending: ["WDOF27 2026-12-22"] });
    expect(days(d.dir, "WDO")).toEqual([]);
    published = true;
    expect(await collect(d)).toEqual({ saved: 1, pending: [] });
  });

  it("does not ask twice for a saved day, and stops at the end of what B3 keeps", async () => {
    const { d, asked } = setup((s, day) => (day < "2026-12-21" ? { status: 200, body: Buffer.alloc(0) } : good(s, day)));
    await collect(d);
    // Two days with trades, then three sessions without: 18, 17 and 16.
    expect(asked.at(-1)).toBe("WDOF27 2026-12-16");
    asked.length = 0;
    await collect(d);
    expect(asked.filter((x) => x.endsWith("-21") || x.endsWith("-22"))).toEqual([]);
  });

  it("skips weekends and holidays", async () => {
    const { d, asked } = setup((s, day) => (day < "2026-12-23" ? none : good(s, day)), "2026-12-28");
    await collect(d);
    expect([...new Set(asked.map((x) => x.slice(-10)))]).toEqual(["2026-12-28", "2026-12-23", "2026-12-22", "2026-12-21", "2026-12-18"]);
  });

  it("leaves no half-written file", async () => {
    const { d } = setup((s, day) => (day < "2026-12-22" ? none : good(s, day)));
    await collect(d);
    expect(readdirSync(join(d.dir, "negocios")).sort()).toEqual(["WDOF27_2026-12-22.gz", "WING27_2026-12-22.gz"]);
  });

  it("leaves today for the night: a file read during the session could be half a day", async () => {
    const { d, asked } = setup((s, day) => (day < "2026-12-21" ? none : good(s, day)), "2026-12-22", "20:59");
    await collect(d);
    expect(asked[0]).toBe("WING27 2026-12-21");
    expect(days(d.dir, "WIN").map((x) => x.date)).toEqual(["2026-12-21"]);
  });

  it("goes past a file it cannot read, so that older days are not lost", async () => {
    const broken = (s: string, day: string): Reply => ({ status: 200, body: tradesZip([trade("090000000", "abc", 1, 1, { symbol: s, date: day })]) });
    const { d } = setup((s, day) => (day < "2026-12-21" ? none : day === "2026-12-22" && s === "WING27" ? broken(s, day) : good(s, day)));
    expect(await collect(d)).toEqual({ saved: 3, pending: ["WING27 2026-12-22"] });
  });
});
