import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { collect, contractOn, days, flowOf, gapBefore, nextSession } from "../src/b3/scalp/download.js";
import { pack, unpack } from "../src/b3/scalp/trades.js";
import { trade, tradesZip } from "./b3-scalp-util.js";

type Reply = { status: number; body?: Buffer };
const good = (symbol: string, date: string, price = "100,000"): Reply => ({
  status: 200,
  body: tradesZip([trade("090000000", price, 1, 1, { symbol, date, buyer: 8 }), trade("090000000", price, 1, 2, { symbol, date, buyer: 8, seller: 85 })]),
});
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

  it("keeps who hit the market beside the trades", async () => {
    const { d } = setup((s, day) => (day < "2026-12-22" ? none : good(s, day)));
    await collect(d);
    expect(flowOf(d.dir, "WING27", "2026-12-22")).toMatchObject({ symbol: "WING27", sure: 1, steps: [{ broker: 3 }, { broker: 8, buyHit: 2 }, { broker: 85 }] });
    expect(flowOf(d.dir, "WING27", "2026-12-21")).toBeNull();
  });

  it("asks again for a day saved before brokers were kept", async () => {
    const { d, asked } = setup((s, day) => (day < "2026-12-22" ? none : good(s, day)));
    await collect(d);
    const before = readFileSync(days(d.dir, "WIN")[0]!.path);
    rmSync(join(d.dir, "agressao", "WING27_2026-12-22.gz"));
    asked.length = 0;
    expect((await collect(d)).pending).toEqual([]);
    expect(asked.filter((x) => x.endsWith("-22"))).toEqual(["WING27 2026-12-22"]);
    expect(flowOf(d.dir, "WING27", "2026-12-22")).not.toBeNull();
    expect(readFileSync(days(d.dir, "WIN")[0]!.path)).toEqual(before);
  });

  it("an old day that B3 no longer has keeps its trades, and the days before it are still reached", async () => {
    let gone = false;
    const { d, asked } = setup((s, day) => (day < "2026-12-15" || gone ? none : good(s, day)));
    await collect(d);
    rmSync(join(d.dir, "agressao"), { recursive: true });
    rmSync(join(d.dir, "negocios", "WDOF27_2026-12-15.gz"));
    gone = true;
    asked.length = 0;
    expect(await collect(d)).toEqual({ saved: 0, pending: [] });
    expect(days(d.dir, "WIN")).toHaveLength(6);
    // Once is enough to know that the older ones are gone too.
    expect(asked[0]).toBe("WING27 2026-12-22");
    expect(asked[1]).toBe("WDOF27 2026-12-15");
  });

  it("a refusal keeps what was there", async () => {
    let refuse = false;
    const { d } = setup((s, day) => (day < "2026-12-22" ? none : refuse ? refused : good(s, day)));
    await collect(d);
    rmSync(join(d.dir, "agressao", "WING27_2026-12-22.gz"));
    refuse = true;
    await expect(collect(d)).rejects.toThrow(/tente mais tarde/);
    expect(days(d.dir, "WIN")).toHaveLength(1);
  });

  it("brings the next contract on the eve of a change", async () => {
    const { d, asked } = setup((s, day) => (day < "2026-12-15" ? none : good(s, day, s === "WING27" && day === "2026-12-15" ? "102,100" : "100,000")), "2026-12-16");
    expect(await collect(d)).toEqual({ saved: 4, pending: [] });
    expect(asked).toEqual(expect.arrayContaining(["WINZ26 2026-12-15", "WING27 2026-12-15"]));
    expect(days(d.dir, "WIN").map((x) => `${x.symbol} ${x.date}`)).toEqual(["WINZ26 2026-12-15", "WING27 2026-12-16"]);
    expect(gapBefore(d.dir, "WIN", "2026-12-16")).toBeCloseTo(2.1);
    expect(gapBefore(d.dir, "WIN", "2026-12-15")).toBeNull();
    expect(gapBefore(d.dir, "WDO", "2026-12-16")).toBeNull();
    asked.length = 0;
    await collect(d);
    expect(asked.filter((x) => x.endsWith("-15") || x.endsWith("-16"))).toEqual([]);
    rmSync(join(d.dir, "emendas"), { recursive: true });
    expect(gapBefore(d.dir, "WIN", "2026-12-16")).toBeNull();
  });

  it("one stray trade at the end does not move the averages", () => {
    const dir = mkdtempSync(join(tmpdir(), "scalp-"));
    const put = (folder: string, symbol: string, list: Array<[string, number]>) => {
      mkdirSync(join(dir, folder), { recursive: true });
      const of = (f: (x: [string, number]) => number) => Float64Array.from(list, f);
      writeFileSync(join(dir, folder, `${symbol}_2026-11-27.gz`), pack({ symbol, date: "2026-11-27", ts: of(([t]) => b3Time("2026-11-27", t)), price: of(([, p]) => p), vol: of(() => 1) }));
    };
    // 40 points apart at noon, 33 at the end, and the old one's last trade is ten points out.
    put("negocios", "WDOZ26", [["12:00", 5500], ["18:20", 5560], ["18:22", 5562], ["18:24", 5566], ["18:26", 5568], ["18:28", 5570], ["18:29", 5580]]);
    put("emendas", "WDOF27", [["12:01", 5540], ["18:21", 5593], ["18:23", 5595], ["18:25", 5599], ["18:27", 5601], ["18:29", 5603]]);
    expect(gapBefore(dir, "WDO", "2026-11-30")).toBe(33);
    // One trade is enough when there is no other, and none before it means that there is nothing to compare.
    put("emendas", "WDOF27", [["12:01", 5540]]);
    expect(gapBefore(dir, "WDO", "2026-11-30")).toBe(40);
    put("emendas", "WDOF27", [["11:00", 5540]]);
    expect(gapBefore(dir, "WDO", "2026-11-30")).toBeNull();
  });

  it("knows the next session", () => {
    expect(nextSession("2026-12-23")).toBe("2026-12-28");
    expect(nextSession("2026-12-28")).toBe("2026-12-29");
  });
});
