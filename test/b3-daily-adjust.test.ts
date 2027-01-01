import { describe, expect, it } from "vitest";
import { adjust, checklist, linked, parseManual, type Day } from "../src/b3/daily/adjust.js";
import type { DailyRow } from "../src/b3/daily/cotahist.js";
import type { CashEvent, SplitEvent } from "../src/b3/daily/events.js";
import { DailyStore } from "../src/b3/daily/store.js";
import { row } from "./b3-daily-util.js";

/** Two sessions: the day before the event and the day of it. */
const pair = (before: number, after: number, o: Partial<DailyRow> = {}, dates = ["2024-04-15", "2024-04-16"]) => [
  row({ date: dates[0]!, open: before, close: before, dist: 100 }),
  row({ date: dates[1]!, open: after, close: after, dist: 101, ...o }),
];
const cash = (value: number, o: Partial<CashEvent> = {}): CashEvent => ({ cls: "ON", lastDay: "2024-04-15", kind: "DIVIDENDO", value, priorClose: null, ...o });
const b3 = (factor: number): SplitEvent => ({ day: "2024-04-15", factor, source: "b3" });
const change = (d: Day[]) => (d[1]!.close * d[1]!.adj) / (d[0]!.close * d[0]!.adj) - 1;

describe("splits", () => {
  it("BBAS3 does not fall on 2024-04-16", () => {
    const { days, pending } = adjust(pair(56.46, 27.91, { mark: "EB" }), [], [b3(2)]);
    expect(change(days)).toBeCloseTo(-0.0113, 3);
    expect(days[1]!.split).toBe(2);
    expect(pending).toEqual([]);
  });

  it("keeps a real crash", () => {
    const { days, pending } = adjust(pair(30, 19.8, { dist: 100 }), [], []);
    expect(change(days)).toBeCloseTo(-0.34);
    expect(days[1]!.brk).toBe(false);
    expect(pending).toEqual([]);
  });

  it("accepts a marked split of a delisted company", () => {
    expect(adjust(pair(100, 33.6, { mark: "EB" }), [], []).days[1]!.split).toBe(3);
    expect(adjust(pair(1, 10.2, { mark: "EG" }), [], []).days[1]!.split).toBeCloseTo(0.1);
  });

  it("sends an unknown bonus to pending", () => {
    const { days, pending } = adjust(pair(100, 83.1, { mark: "EB" }), [], []);
    expect(days[1]).toMatchObject({ brk: true, split: 1 });
    expect(pending).toEqual([{ ticker: "AAAA3", date: "2024-04-16", mark: "EB", jump: 0.831, why: expect.stringContaining("fator") }]);
  });

  it("sends an unmarked jump with a new event number to pending", () => {
    expect(adjust(pair(100, 60), [], []).days[1]!.brk).toBe(true);
    expect(adjust(pair(100, 90), [], []).days[1]!.brk).toBe(false);
  });

  it("refuses a factor the price contradicts", () => {
    const { days, pending } = adjust(pair(100, 83, { mark: "EB" }), [], [b3(2)]);
    expect(days[1]!.brk).toBe(true);
    expect(pending).toHaveLength(1);
  });

  it("uses Yahoo up to 3 days away, once", () => {
    const rows = [...pair(100, 95, { mark: "EB" }), row({ date: "2024-04-18", open: 95, close: 95, dist: 102, mark: "EJB" })];
    const { days, pending } = adjust(rows, [], [{ day: "2024-04-17", factor: 1.05, source: "yahoo" }]);
    expect(days.map((d) => d.split)).toEqual([1, 1.05, 1]);
    expect(pending).toEqual([]);
  });

  it("ignores a leftover mark but credits the dividend", () => {
    const { days, pending } = adjust(pair(100, 100.6, { mark: "EJB" }), [cash(1)], []);
    expect(days[1]).toMatchObject({ split: 1, cash: 1, brk: false });
    expect(pending).toEqual([]);
  });

  it("finds the split even when the paper had not traded for days", () => {
    const rows = pair(100, 50, {}, ["2024-04-10", "2024-04-16"]);
    expect(adjust(rows, [], [b3(2)]).days[1]!.split).toBe(2);
  });

  it("obeys a manual factor", () => {
    const manual = parseManual("codigo;data;fator\nAAAA3;16/04/2024;1,2\n");
    const { days, pending } = adjust(pair(100, 83.1, { mark: "EB" }), [], manual.get("AAAA3")!);
    expect(days[1]!.split).toBe(1.2);
    expect(pending).toEqual([]);
    expect(() => parseManual("codigo;data;fator\nAAAA3;2024;x")).toThrow(/linha 2/);
  });
});

describe("dividends", () => {
  it("taxes interest on capital by date", () => {
    const net = (dates: string[]) => adjust(pair(100, 99, { mark: "EJ" }, dates), [cash(1, { kind: "JCP", lastDay: dates[0]! })], []).days[1]!.cash;
    expect(net(["2025-12-01", "2025-12-02"])).toBeCloseTo(0.85);
    expect(net(["2026-02-02", "2026-02-03"])).toBeCloseTo(0.825);
  });

  it("adds instalments, for its own class only, and removes the drop from the adjusted series", () => {
    const { days } = adjust(pair(100, 98, { mark: "ED" }), [cash(1), cash(1), cash(7, { cls: "PN" })], []);
    expect(days[1]!.cash).toBe(2);
    expect(change(days)).toBeCloseTo(0);
  });

  it("flags a dividend without a value", () => {
    expect(adjust(pair(100, 99, { mark: "ED" }), [], []).days[1]).toMatchObject({ missingCash: true, cash: 0, brk: false });
  });

  it("does not trust a value whose reference price is of another share", () => {
    expect(adjust(pair(100, 99, { mark: "ED" }), [cash(3, { priorClose: 12 })], []).days[1]).toMatchObject({ missingCash: true, cash: 0 });
  });
});

describe("linked", () => {
  it("joins KROT3 and COGN3 into one series, with dividends under either name", () => {
    const s = new DailyStore(":memory:");
    s.upsertDay([
      row({ ticker: "KROT3", name: "KROTON", date: "2019-10-09", open: 10, close: 10 }),
      row({ ticker: "KROT3", name: "KROTON", date: "2019-10-10", open: 10, close: 10, dist: 101, mark: "ED" }),
      row({ ticker: "COGN3", name: "COGNA ON", date: "2019-10-11", open: 10, close: 10.1, dist: 100, isin: "BRCOGNACNOR2" }),
    ]);
    const e = cash(0.1, { lastDay: "2019-10-09" });
    s.putCash("KROTON", [e], "2024-01-01");
    s.putCash("COGNA ON", [e], "2024-01-01");
    const { series, pending } = linked(s);
    expect([...series.keys()]).toEqual(["COGN3"]);
    expect(series.get("COGN3")!.map((d) => d.cash)).toEqual([0, 0.1, 0]);
    expect(pending).toEqual([]);
  });
});

it("writes 5 dates for each of the most traded shares, with Brazilian numbers", () => {
  const dates = Array.from({ length: 30 }, (_, i) => `2024-01-${String(i + 1).padStart(2, "0")}`);
  const paper = (ticker: string, volume: number) => [ticker, adjust(dates.map((date) => row({ ticker, date, volume, close: 1234.5 })), [], []).days] as const;
  const lines = checklist(new Map([paper("AAAA3", 1), paper("BBBB3", 2), paper("CCCC3", 3)]), 2).trim().split("\n");
  expect(lines).toHaveLength(1 + 2 * 5);
  expect(lines[0]).toBe("codigo;data;fechamento;ajustado;profit");
  expect(lines[1]).toMatch(/^CCCC3;\d\d\/01\/2024;1234,50;1234,50;$/);
  expect(lines.join()).not.toContain("AAAA3");
});
