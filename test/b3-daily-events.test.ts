import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { factorOf, tradingName, updateEvents, yahooFactor } from "../src/b3/daily/events.js";
import { linkedRows, RENAMES, renameCandidates, segments } from "../src/b3/daily/renames.js";
import { DailyStore } from "../src/b3/daily/store.js";
import { universe } from "../src/b3/daily/universe.js";
import { row } from "./b3-daily-util.js";

describe("names and factors", () => {
  it("normalises names the way B3 does", () => {
    expect(tradingName("KLABIN S/A")).toBe("KLABIN SA");
    expect(tradingName("RUMO  S.A.")).toBe("RUMO SA");
    expect(tradingName("V-AGRO")).toBe("V-AGRO");
  });

  it("turns B3 percentages into factors", () => {
    expect(factorOf("DESDOBRAMENTO", 100)).toBe(2);
    expect(factorOf("BONIFICACAO", 5)).toBeCloseTo(1.05);
    expect(factorOf("GRUPAMENTO", 0.1)).toBe(0.1);
    expect(factorOf("CIS RED CAP", 100)).toBeNull();
  });

  it("turns Yahoo ratios into factors", () => {
    expect(yahooFactor("1:10")).toBe(0.1);
    expect(yahooFactor("21:20")).toBeCloseTo(1.05);
    expect(yahooFactor("0:0")).toBeNull();
  });
});

describe("updateEvents", () => {
  let store: DailyStore;
  let asked: Array<{ method: string; key: string; page?: number }>;
  const item = (i: number, kind = "DIVIDENDO") => ({
    typeStock: "ON", valueCash: "0,10245643978", corporateAction: kind, lastDatePriorEx: "15/04/2024", quotedPerShares: i === 0 ? "1000" : "1", closingPricePriorExDate: "1.056,46",
  });
  const b3 = (method: string, p: { tradingName?: string; issuingCompany?: string; pageNumber?: number }): Response => {
    if (method === "GetListedCashDividends")
      return Response.json({ page: { totalPages: 3 }, results: Array.from({ length: p.pageNumber === 3 ? 76 : 100 }, (_, i) => item(i)) });
    return Response.json([{ stockDividends: [{ label: "DESDOBRAMENTO", factor: "100,00000000000", lastDatePrior: "15/04/2024", isinCode: "BRAAAAACNOR1" }, { label: "CIS RED CAP", factor: "50", lastDatePrior: "01/02/2024", isinCode: "" }] }]);
  };
  const run = (reply = b3, now = "2024-05-01", yahoo: () => Response = () => Response.json({ chart: { result: [{ events: { splits: { a: { date: Date.parse("2024-02-05T13:00:00Z") / 1000, splitRatio: "21:20" } } } }] } })) =>
    updateEvents(store, ["AAAA3", "BBBB3"], {
      today: now, log: () => {}, sleep: async () => {},
      fetch: (async (u: string | URL | Request) => {
        const url = new URL(String(u));
        if (url.hostname.includes("yahoo")) {
          asked.push({ method: "yahoo", key: url.pathname.split("/").pop()! });
          return yahoo();
        }
        const [, method, code] = /CompanyCall\/(\w+)\/(.+)$/.exec(url.href)!;
        const p = JSON.parse(Buffer.from(decodeURIComponent(code!), "base64").toString());
        asked.push({ method: method!, key: p.tradingName ?? p.issuingCompany, page: p.pageNumber });
        return reply(method!, p);
      }) as typeof fetch,
    });

  beforeEach(() => {
    store = new DailyStore(":memory:");
    asked = [];
    store.upsertDay([
      row({ date: "2024-02-02", name: "ACME S/A" }), row({ date: "2024-02-05", name: "ACME S/A", mark: "EB", dist: 101 }),
      row({ date: "2024-04-15", name: "ACME S/A", dist: 101 }), row({ date: "2024-04-16", name: "ACME S/A", mark: "EB", dist: 102 }),
      row({ date: "2020-01-02", ticker: "BBBB3", name: "GONE" }),
    ]);
  });

  it("reads all pages and Brazilian numbers", async () => {
    await run();
    const got = store.cash("ACME S/A");
    expect(got).toHaveLength(276);
    expect(got.at(-1)).toEqual({ cls: "ON", lastDay: "2024-04-15", kind: "DIVIDENDO", value: 0.10245643978, priorClose: 1056.46 });
    expect(got.find((e) => e.value < 0.001)!.value).toBeCloseTo(0.00010245643978, 14);
    expect(asked.filter((a) => a.key === "ACME SA").map((a) => a.page)).toEqual([1, 2, 3]);
    expect(store.splits("AAAA3")).toEqual([
      { day: "2024-04-15", factor: 2, source: "b3" },
      { day: "2024-02-05", factor: 1.05, source: "yahoo" },
    ]);
  });

  it("asks Yahoo only about bonuses B3 does not explain", async () => {
    await run();
    expect(asked.filter((a) => a.method === "yahoo").map((a) => a.key)).toEqual(["AAAA3.SA"]);
  });

  it("resumes where it stopped", async () => {
    let n = 0;
    const flaky: typeof b3 = (m, p) => (++n > 4 ? new Response("<html>", { status: 403 }) : b3(m, p));
    await expect(run(flaky)).rejects.toThrow(/tente mais tarde/);
    asked = [];
    const r = await run();
    expect(r.left).toBe(0);
    // ACME had all its pages; the other company starts over from its first one.
    expect(asked.filter((a) => a.key === "ACME SA")).toEqual([]);
    expect(asked.filter((a) => a.key === "GONE").map((a) => a.page)).toEqual([1, 2, 3]);
  });

  it("takes an empty reply as a company B3 does not know, not as a refusal", async () => {
    await run((m, p) => (p.issuingCompany === "AAAA" ? new Response("") : b3(m, p)));
    expect(asked.filter((a) => a.method === "GetListedSupplementCompany").map((a) => a.key)).toEqual(["AAAA", "BBBB"]);
    expect(store.askedAt("splits", "AAAA")).toBe("2024-05-01");
  });

  it("asks again after a week, but only for companies still trading", async () => {
    await run();
    asked = [];
    await run(b3, "2024-05-05");
    expect(asked).toEqual([]);
    await run(b3, "2024-05-09");
    expect(new Set(asked.filter((a) => a.method === "GetListedCashDividends").map((a) => a.key))).toEqual(new Set(["ACME SA"]));
    expect(store.cash("ACME S/A")).toHaveLength(276);
  });

  it("goes on without Yahoo", async () => {
    await expect(run(b3, "2024-05-01", () => new Response("no", { status: 500 }))).resolves.toMatchObject({ left: 1 });
  });
});

describe("renames", () => {
  it("every rename is continuous in the sample", () => {
    const sample = JSON.parse(readFileSync(new URL("./fixtures/b3-daily/renames.json", import.meta.url), "utf8")) as Array<{ from: string; to: string; last: string; next: string; close: number; open: number }>;
    expect(sample.map((s) => [s.from, s.to, s.last])).toEqual(RENAMES.map((r) => [...r]));
    for (const s of sample) {
      expect((Date.parse(s.next) - Date.parse(s.last)) / 86_400_000, s.from).toBeLessThanOrEqual(5);
      expect(Math.abs(s.open / s.close - 1), s.from).toBeLessThan(0.1);
    }
  });

  it("follows chains and a code that was used twice", () => {
    const s = segments(["NATU3", "NTCO3", "ECOD3", "VAGR3", "TESA3", "PETR4"]);
    expect([...s.keys()].sort()).toEqual(["NATU3", "PETR4", "TESA3"]);
    expect(s.get("NATU3")).toEqual([
      { ticker: "NATU3", after: "", until: "2019-12-17" },
      { ticker: "NTCO3", after: "2019-12-17", until: "2025-07-01" },
      { ticker: "NATU3", after: "2025-07-01", until: "9999" },
    ]);
    expect(s.get("TESA3")!.map((x) => x.ticker)).toEqual(["ECOD3", "VAGR3", "TESA3"]);
  });

  it("joins KROT3 and COGN3 into one series and reports other coincidences only as candidates", () => {
    const store = new DailyStore(":memory:");
    store.upsertDay([
      row({ ticker: "KROT3", date: "2019-10-10" }), row({ ticker: "COGN3", date: "2019-10-11", close: 10.1 }), row({ ticker: "COGN3", date: "2019-10-14" }),
      row({ ticker: "CYRE3", date: "2019-10-10" }), row({ ticker: "DMFN3", date: "2019-10-11", close: 9 }), row({ ticker: "DMFN3", date: "2019-10-14" }),
    ]);
    expect(linkedRows(store).get("COGN3")!.map((r) => r.ticker)).toEqual(["KROT3", "COGN3", "COGN3"]);
    expect(renameCandidates(store)).toEqual([{ from: "CYRE3", to: "DMFN3", last: "2019-10-10", ratio: 0.9 }]);
  });
});

describe("universe", () => {
  const sessions = Array.from({ length: 300 }, (_, i) => new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10));
  const flat = (v: number, f: (i: number) => boolean = () => true) => Float64Array.from(sessions, (_, i) => (f(i) ? v : 0));

  it("picks the universe with past data only, most liquid first", () => {
    const u = universe(new Map([["A", flat(5)], ["B", flat(9)], ["LATE", Float64Array.from(sessions, (d) => (d < "2020-06-01" ? 1 : 100))]]), sessions, 2);
    expect(u.has("2020-05")).toBe(false); // not enough past yet
    expect(u.get("2020-06")).toEqual(["B", "A"]);
    expect(u.get("2020-10")![0]).toBe("LATE");
  });

  it("drops papers traded on less than 95% of the days", () => {
    const u = universe(new Map([["A", flat(5)], ["GAPS", flat(50, (i) => i % 10 !== 0)]]), sessions, 2);
    expect(u.get("2020-08")).toEqual(["A"]);
  });
});
