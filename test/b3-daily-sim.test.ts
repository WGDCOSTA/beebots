import { describe, expect, it } from "vitest";
import { adjust, type Day } from "../src/b3/daily/adjust.js";
import { context, type Ctx } from "../src/b3/daily/context.js";
import type { DailyRow } from "../src/b3/daily/cotahist.js";
import type { CashEvent, SplitEvent } from "../src/b3/daily/events.js";
import { buyAndHold, simulate, type Options } from "../src/b3/daily/sim.js";
import type { Strategy } from "../src/b3/daily/strategies.js";
import { paper, row, weekdays } from "./b3-daily-util.js";

const N = 160;
const dates = weekdays(N);
const T = 140; // well after the first month with a universe
const BIG = 1e9;
const flat = (v = 10) => Array.from({ length: N }, () => v);
const rows = (ticker: string, closes = flat(), o: Partial<DailyRow> = {}) => paper(ticker, dates, closes, { volume: BIG, ...o });
const days = (r: DailyRow[], cash: CashEvent[] = [], splits: SplitEvent[] = []) => adjust(r, cash, splits).days;
const ctxOf = (list: Day[][], rate = 0): Ctx => context(new Map(list.map((d) => [d.at(-1)!.ticker, d])), dates, new Map(dates.map((d) => [d, rate])));
const all: Options = { from: dates[T - 5]!, to: dates[N - 1]!, costX: 1 };

/** Buys and sells at the given sessions. */
const plan = (buys: Record<string, number>, sells: Record<string, number> = {}, maxDays?: number): Strategy => ({
  family: "x", label: "x", params: {}, maxDays,
  prepare: () => ({ score: (t, i) => (buys[t] === i ? 1 : null), exit: (t, i) => sells[t] !== undefined && i >= sells[t]! }),
});

describe("trades", () => {
  it("buys at the next open at the real price, and pays the cost on each side", () => {
    const r = rows("AAAA3");
    r[T + 1] = row({ ...r[T + 1]!, open: 12, close: 13 });
    r[T + 3] = row({ ...r[T + 3]!, open: 15, close: 10 });
    const ctx = ctxOf([days(r)]);
    const run = simulate(plan({ AAAA3: T }, { AAAA3: T + 2 }), ctx, all);
    expect(run.trades).toEqual([{ ticker: "AAAA3", in: dates[T + 1], out: dates[T + 3], pnl: expect.any(Number), ret: expect.any(Number), why: "sinal", missingCash: false }]);
    const shares = Math.floor(10_000 / (12 * 1.0013));
    expect(run.trades[0]!.pnl).toBeCloseTo(shares * (15 * (1 - 0.0013) - 12 * 1.0013), 6);
    expect(run.equity.at(-1)).toBeCloseTo(100_000 + run.trades[0]!.pnl, 6);
    expect(run.trades[0]!.ret).toBeCloseTo((15 * 0.9987) / (12 * 1.0013) - 1, 10);
  });

  it("charges 0.13% per side, 0.23% outside the top 30, and double with costX 2", () => {
    const list = Array.from({ length: 31 }, (_, k) => days(rows(`P${10 + k}X3`, flat(), { volume: BIG - k })));
    const cost = (t: string, costX: 1 | 2) => -simulate(plan({ [t]: T }, { [t]: T + 2 }), ctxOf(list), { ...all, costX }).trades[0]!.ret;
    const round = (c: number) => 1 - (1 - c) / (1 + c);
    expect(cost("P10X3", 1)).toBeCloseTo(round(0.0013), 10);
    expect(cost("P39X3", 1)).toBeCloseTo(round(0.0013), 10);
    expect(cost("P40X3", 1)).toBeCloseTo(round(0.0023), 10);
    expect(cost("P40X3", 2)).toBeCloseTo(round(0.0046), 10);
  });

  it("sells after maxDays without a signal", () => {
    const run = simulate(plan({ AAAA3: T }, {}, 10), ctxOf([days(rows("AAAA3"))]), all);
    expect([run.trades[0]!.in, run.trades[0]!.out]).toEqual([dates[T + 1], dates[T + 11]]);
  });

  it("buys only shares of the month's universe", () => {
    const thin = days(rows("THIN3").filter((_, i) => i % 5 !== 0));
    expect(simulate(plan({ THIN3: T + 1 }), ctxOf([thin, days(rows("AAAA3"))]), all).trades).toEqual([]);
  });

  it("closes what is open at the end", () => {
    expect(simulate(plan({ AAAA3: T }), ctxOf([days(rows("AAAA3"))]), all).trades[0]).toMatchObject({ out: dates[N - 1], why: "fim" });
  });
});

describe("corporate events", () => {
  it("a split changes shares, not equity", () => {
    const r = rows("AAAA3", flat().map((v, i) => (i >= T + 5 ? v / 2 : v)));
    r.forEach((x, i) => i >= T + 5 && ((x.dist = 101), (x.open = x.high = 5)));
    r[T + 5]!.mark = "EB";
    const run = simulate(plan({ AAAA3: T }), ctxOf([days(r)]), all);
    const e = (i: number) => run.equity[run.dates.indexOf(dates[i]!)]!;
    expect(e(T + 5)).toBeCloseTo(e(T + 4), 6);
    expect(run.trades[0]!.ret).toBeCloseTo(0.9987 / 1.0013 - 1, 10);
  });

  it("credits a dividend only to who held the day before", () => {
    const r = rows("AAAA3");
    r.forEach((x, i) => i >= T + 5 && ((x.dist = 101), (x.mark = i === T + 5 ? "ED" : "")));
    const paid: CashEvent = { cls: "ON", lastDay: dates[T + 4]!, kind: "DIVIDENDO", value: 1, priorClose: 10 };
    const ctx = ctxOf([days(r, [paid])]);
    const pnl = (t: number) => simulate(plan({ AAAA3: t }), ctx, all).trades[0]!.pnl;
    expect(pnl(T) - pnl(T + 5)).toBeCloseTo(998, 6); // 998 shares × R$ 1.00
    expect(pnl(T + 4)).toBeCloseTo(pnl(T + 5), 6); // bought on the ex-date itself
  });

  it("marks trades that crossed a dividend of unknown value", () => {
    const r = rows("AAAA3");
    r.forEach((x, i) => i >= T + 5 && ((x.dist = 101), (x.mark = i === T + 5 ? "ED" : "")));
    expect(simulate(plan({ AAAA3: T }), ctxOf([days(r)]), all).trades[0]!.missingCash).toBe(true);
  });

  it("a pending break closes at the previous close", () => {
    const r = rows("AAAA3", flat().map((v, i) => (i >= T + 5 ? 3 : v)));
    r.forEach((x, i) => i >= T + 5 && ((x.dist = 101), (x.open = 3)));
    const t = simulate(plan({ AAAA3: T }), ctxOf([days(r)]), all).trades[0]!;
    expect(t).toMatchObject({ why: "pendência", out: dates[T + 5] });
    expect(t.ret).toBeCloseTo(0.9987 / 1.0013 - 1, 10);
  });

  it("a paper that vanishes is sold 20% below the last price; a renamed one is not", () => {
    const gone = rows("GONE3").slice(0, T + 4);
    const kept = [...rows("OLDC3").slice(0, T + 4), ...rows("NEWC3").slice(T + 4)];
    const ctx = ctxOf([days(gone), days(kept)]);
    const run = simulate(plan({ GONE3: T, NEWC3: T }), ctx, all);
    const by = (t: string) => run.trades.find((x) => x.ticker === t)!;
    expect(by("GONE3")).toMatchObject({ why: "saiu da bolsa" });
    expect(by("GONE3").ret).toBeCloseTo((0.8 * 0.9987) / 1.0013 - 1, 10);
    expect(by("NEWC3")).toMatchObject({ why: "fim" });
  });

  it("a day without trades keeps the last price and delays the sale to the next trade", () => {
    const r = rows("AAAA3").filter((_, i) => i < T + 3 || i > T + 5);
    const run = simulate(plan({ AAAA3: T }, { AAAA3: T + 2 }), ctxOf([days(r)]), all);
    expect(run.trades[0]!.out).toBe(dates[T + 6]);
    expect(run.equity[run.dates.indexOf(dates[T + 4]!)]).toBeCloseTo(run.equity[run.dates.indexOf(dates[T + 2]!)]!, 6);
  });
});

describe("money", () => {
  it("idle cash earns the interbank rate", () => {
    const ctx = ctxOf([days(rows("AAAA3"))], 0.0005);
    const run = simulate(plan({}), ctx, all);
    expect(run.equity[0]).toBe(100_000);
    expect(run.equity.at(-1)).toBeCloseTo(100_000 * 1.0005 ** (run.dates.length - 1), 4);
  });

  it("never exceeds 10 positions, 10% each or 1% of the day's volume", () => {
    const list = Array.from({ length: 15 }, (_, k) => days(rows(`P${10 + k}X3`, flat(), { volume: k === 14 ? 300_000 : BIG })));
    const s: Strategy = { family: "x", label: "x", params: {}, prepare: () => ({ score: (t) => Number(t.slice(1, 3)), exit: () => false }) };
    const run = simulate(s, ctxOf(list), all);
    expect(run.trades).toHaveLength(10);
    expect(run.trades.map((t) => t.ticker)).toContain("P24X3"); // the highest score, but little volume
    const spent = (t: string) => -run.trades.find((x) => x.ticker === t)!.pnl / 0.0026;
    expect(spent("P24X3")).toBeLessThan(3_010);
    expect(spent("P20X3")).toBeLessThan(10_010);
    expect(spent("P20X3")).toBeGreaterThan(9_900);
  });

  it("estimates income tax month by month, carrying losses forward", () => {
    const price = flat();
    for (let i = T + 1; i < N; i++) price[i] = 20;
    const r = rows("AAAA3", price);
    r[T + 1]!.open = 10;
    const run = simulate(plan({ AAAA3: T }), ctxOf([days(r)]), all);
    expect(run.trades[0]!.pnl).toBeGreaterThan(0);
    expect(run.tax).toBeCloseTo(0.15 * run.trades[0]!.pnl, 6);
  });
});

it("buy and hold matches the hand calculation", () => {
  // A goes from 10 to 12 in its first month and stays; B stays at 20.
  const months = dates.map((d) => d.slice(0, 7));
  const first = months.findIndex((m, i) => i >= 126 && m !== months[i - 1]);
  const second = months.findIndex((m, i) => i > first && m !== months[first]);
  const a = rows("AAAA3", dates.map((_, i) => (i > first ? 12 : 10)));
  const b = rows("BBBB3", flat(20));
  const run = buyAndHold(ctxOf([days(a), days(b)]), { from: dates[first]!, to: dates[N - 1]!, costX: 1 });
  const c = 0.0013;
  // Half in each at the open of the first day, paying the cost; A closes 20% up from the next day on.
  const start = 100_000 / (1 + c);
  const before = start * (0.5 * 1.2 + 0.5);
  // Back to half and half: a twentieth of the money… moves from A to B, and the cost falls on both sides.
  const moved = start * (0.6 - 0.55);
  expect(run.equity[run.dates.indexOf(dates[second - 1]!)]).toBeCloseTo(before, 2);
  expect(Math.abs(run.equity.at(-1)! - (before - 2 * moved * c))).toBeLessThan(1);
});
