import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { DailyRow } from "../src/b3/daily/cotahist.js";
import { update } from "../src/b3/daily/download.js";
import { DailyStore } from "../src/b3/daily/store.js";
import { line, row, text, zip } from "./b3-daily-util.js";

async function* rows(list: DailyRow[], fail = false): AsyncGenerator<DailyRow> {
  yield* list;
  if (fail) throw new Error("incompleto");
}

describe("DailyStore", () => {
  it("returns series in date order even if the file is not", async () => {
    const s = new DailyStore(":memory:");
    await s.replaceYear(2024, rows([row({ date: "2024-03-01" }), row({ date: "2024-01-02" }), row({ date: "2024-02-01", ticker: "BBBB3" })]), true);
    expect(s.series("AAAA3").map((r) => r.date)).toEqual(["2024-01-02", "2024-03-01"]);
    expect(s.series("AAAA3")[0]).toEqual(row());
    expect(s.sessions()).toEqual(["2024-01-02", "2024-02-01", "2024-03-01"]);
    expect(s.tickers()).toEqual(["AAAA3", "BBBB3"]);
  });

  it("keeps the old year when the new file breaks halfway", async () => {
    const s = new DailyStore(":memory:");
    await s.replaceYear(2024, rows([row(), row({ date: "2024-01-03" })]), false);
    await expect(s.replaceYear(2024, rows([row({ close: 99 })], true), true)).rejects.toThrow("incompleto");
    expect(s.series("AAAA3").map((r) => r.close)).toEqual([10, 10]);
    expect(s.years().get(2024)).toEqual({ rows: 2, complete: false });
  });

  it("refuses a file of another year", async () => {
    const s = new DailyStore(":memory:");
    await expect(s.replaceYear(2023, rows([row()]), true)).rejects.toThrow(/2023/);
  });
});

describe("update", () => {
  let store: DailyStore;
  let dir: string;
  let asked: string[];
  let slept: number;
  const html = () => new Response("<!DOCTYPE html>", { status: 200 });
  const none = () => new Response("The resource you are looking for has been removed", { status: 404 });
  const body = (b: Buffer) => new Response(new Uint8Array(b));
  const year = (y: string) => body(zip(text([line({ date: `${y}1228` })])));
  const cdi = (url: string) => {
    const [, from, to] = /dataInicial=([\d/]+)&dataFinal=([\d/]+)/.exec(url)!;
    return Response.json([...new Set([from, to])].map((data) => ({ data, valor: "0.050788" })));
  };
  let bank: (url: string) => Response;
  const run = (reply: (url: string, n: number) => Response, today = "2010-01-04") =>
    update(store, {
      dir, today,
      fetch: (async (u: string | URL | Request) => {
        const url = decodeURIComponent(String(u));
        asked.push(url);
        return url.includes("bcb.gov.br") ? bank(url) : reply(url, asked.length);
      }) as typeof fetch,
      sleep: async (ms) => void (slept += ms),
      log: () => {},
    });
  const files = () => asked.filter((u) => u.includes("COTAHIST")).map((u) => /COTAHIST_(\w+)\.ZIP/.exec(u)![1]);
  /** Every year has a file whose last session is 28/12; no other day has one. */
  const late = (url: string) => (/A(\d{4})/.test(url) ? year(/A(\d{4})/.exec(url)![1]!) : none());
  const day = (d: string) => body(zip(text([line({ date: d })])));

  beforeEach(() => {
    store = new DailyStore(":memory:");
    dir = mkdtempSync(join(tmpdir(), "b3-daily-"));
    asked = [];
    slept = 0;
    bank = cdi;
  });

  it("retries a page served in place of the ZIP", async () => {
    await run((u, n) => (n === 1 ? html() : late(u)), "2009-12-28");
    expect(files().slice(0, 2)).toEqual(["A2009", "A2009"]);
    expect(store.years().get(2009)).toEqual({ rows: 1, complete: false });
    expect(slept).toBeGreaterThan(0);
    expect(readdirSync(dir)).toEqual([]);
  });

  it("retries a ZIP cut in half", async () => {
    const whole = zip(text([line({ date: "20091228" })]));
    await run((u, n) => (u.includes("_A") ? body(n === 1 ? whole.subarray(0, 90) : whole) : none()), "2009-12-28");
    expect(store.years().get(2009)!.rows).toBe(1);
  });

  it("stops after 3 refusals and keeps finished years", async () => {
    await expect(run((u) => (u.includes("A2009") ? year("2009") : html()), "2011-06-01")).rejects.toThrow(/tente mais tarde/);
    expect(files()).toEqual(["A2009", "A2010", "A2010", "A2010"]);
    expect([...store.years().keys()]).toEqual([2009]);
    expect(existsSync(join(dir, "COTAHIST_A2010.ZIP.parte"))).toBe(false);
  });

  it("does not download finished years again, and asks only for the missing days of the current one", async () => {
    await run(late, "2010-12-28");
    const before = store.sessions();
    const december = Array.from({ length: 28 }, (_, i) => `2010-12-${String(i + 1).padStart(2, "0")}`);
    store.upsertDay(december.map((date) => row({ date })));
    asked = [];
    await run((u) => (u.includes("D30122010") ? day("20101230") : none()), "2010-12-30");
    expect(before).toEqual(["2009-12-28", "2010-12-28"]);
    expect(files()).toEqual(["D29122010", "D30122010"]);
    expect(store.series("BBAS3").map((r) => r.date)).toEqual(["2009-12-28", "2010-12-28", "2010-12-30"]);
  });

  it("downloads the finished year whole once the next one starts", async () => {
    await run(late, "2010-12-28");
    asked = [];
    await run(late, "2011-12-30");
    expect(files().filter((f) => f!.startsWith("A"))).toEqual(["A2010", "A2011"]);
    expect(files().slice(-2)).toEqual(["D29122011", "D30122011"]);
    expect(store.years().get(2010)!.complete).toBe(true);
  });

  it("asks the Central Bank for at most 10 years at a time", async () => {
    await run(late, "2026-12-28");
    const questions = asked.filter((u) => u.includes("bcb"));
    expect(questions.map((u) => /dataInicial=([\d/]+)&dataFinal=([\d/]+)/.exec(u)!.slice(1))).toEqual([["01/01/2009", "31/12/2018"], ["01/01/2019", "28/12/2026"]]);
    expect(store.cdi().get("2019-01-01")).toBeCloseTo(0.00050788, 10);
  });

  describe("day by day", () => {
    beforeEach(async () => {
      await run(late, "2010-12-28");
      asked = [];
    });

    it("retries a refused day, and stops there instead of calling it a holiday", async () => {
      await run((u) => (u.includes("D29") && asked.filter((a) => a.includes("D29")).length === 1 ? html() : u.includes("D29") ? day("20101229") : none()), "2010-12-29");
      expect(store.sessions()).toContain("2010-12-29");
      await expect(run((u) => (u.includes("D30") ? html() : u.includes("D31") ? day("20101231") : none()), "2010-12-31")).rejects.toThrow(/30\/12\/2010.*tente mais tarde/);
      expect(store.sessions()).not.toContain("2010-12-31");
    });

    it("asks again for a day that B3 published late", async () => {
      await run((u) => (u.includes("D30") ? day("20101230") : none()), "2010-12-30");
      expect(store.sessions()).not.toContain("2010-12-29");
      await run((u) => (u.includes("D29") ? day("20101229") : none()), "2010-12-31");
      expect(store.sessions().slice(-3)).toEqual(["2010-12-28", "2010-12-29", "2010-12-30"]);
    });

    it("works in the first days of January, before the new year has a file", async () => {
      await run((u) => (u.includes("A2010") ? year("2010") : u.includes("D30122010") ? day("20101230") : u.includes("D03012011") ? day("20110103") : none()), "2011-01-04");
      expect(store.sessions().slice(-3)).toEqual(["2010-12-28", "2010-12-30", "2011-01-03"]);
      expect(store.years().get(2010)!.complete).toBe(true);
      expect([...store.cdi().keys()].at(-1)).toBe("2011-01-04");
    });
  });

  it("does not end well while the interbank rate is behind the quotes", async () => {
    const refuses = (url: string) => (url.includes("dataInicial=01/01/2009") ? Response.json([{ data: "31/12/2018", valor: "0.02" }]) : html());
    bank = refuses;
    await expect(run(late, "2026-12-28")).rejects.toThrow(/CDI.*tente mais tarde/);
    await expect(run(late, "2026-12-28")).rejects.toThrow(/CDI.*tente mais tarde/);
    bank = cdi;
    await run(late, "2026-12-28");
    expect(store.cdi().has("2026-12-28")).toBe(true);
  });
});
