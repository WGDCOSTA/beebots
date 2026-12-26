import { describe, expect, it } from "vitest";
import { adjust } from "../src/b3/daily/adjust.js";
import { context } from "../src/b3/daily/context.js";
import { cdiRun, excess, judgeChoice, judgeVault, luck, stats } from "../src/b3/daily/judge.js";
import { buyAndHold, simulate, type Options, type Run, type Trade } from "../src/b3/daily/sim.js";
import type { Strategy } from "../src/b3/daily/strategies.js";
import { paper, random, weekdays } from "./b3-daily-util.js";

const DATES = ["2019-01-02", "2019-12-30", "2020-01-02", "2020-12-30", "2021-12-30", "2022-12-30"];
const trade = (ticker: string, pnl: number): Trade => ({ ticker, in: DATES[0]!, out: DATES[1]!, pnl, ret: pnl / 10_000, why: "sinal", missingCash: false });
const run = (equity: number[], trades: Trade[] = []): Run => ({ dates: DATES, equity: Float64Array.from(equity), trades, tax: 0 });
/** 100 trades over 5 shares: 20% of the profit each. */
const spread = (total: number, n = 100) => Array.from({ length: n }, (_, i) => trade(`T${i % 5}`, total / n));
const good = () => ({
  run: run([100, 110, 110, 125, 138, 150], spread(50)),
  run2x: run([100, 105, 105, 110, 115, 120]),
  cdi: run([100, 105, 105, 110, 115, 120]),
  hold: run([100, 90, 95, 110, 120, 130]),
  neighbours: [run([100, 100, 100, 100, 100, 101])],
  luck: 0.049,
});
const reasons = (o: Partial<ReturnType<typeof good>>) => judgeChoice({ ...good(), ...o }).reasons;

describe("choice period", () => {
  it("approves what passes everything", () => expect(judgeChoice(good())).toEqual({ passed: true, reasons: [] }));
  it("needs a profit", () => expect(reasons({ run: run([100, 100, 100, 100, 100, 100], spread(0)) })).toContain("não deu lucro depois dos custos"));
  it("needs a profit with double costs", () => expect(reasons({ run2x: run([100, 105, 105, 110, 115, 99]) })).toEqual(["não dá lucro com o dobro dos custos"]));
  it("must beat the CDI", () => expect(reasons({ cdi: run([100, 105, 105, 110, 115, 150]) })).toEqual(["perde do CDI"]));
  it("must beat holding", () => expect(reasons({ hold: run([100, 90, 95, 110, 120, 151]) })).toEqual(["perde de comprar e segurar as mesmas ações"]));
  it("may not fall more than holding", () => {
    expect(reasons({ run: run([100, 110, 99, 125, 138, 150], spread(50)) })).toEqual([]);
    expect(reasons({ run: run([100, 110, 98, 125, 138, 150], spread(50)) })).toEqual(["queda máxima de 10,9%, maior que a de comprar e segurar (10,0%)"]);
  });
  it("needs 100 trades", () => expect(reasons({ run: run([100, 110, 110, 125, 138, 150], spread(50, 99)) })).toEqual(["só 99 operações (mínimo: 100)"]));
  it("may not depend on one share", () => {
    const t = [...spread(37, 100), trade("ONE", 13)];
    expect(reasons({ run: run([100, 110, 110, 125, 138, 150], t) })).toEqual(["26% do lucro vem de uma ação só, ONE (máximo: 25%)"]);
  });
  it("may not depend on one year", () => {
    expect(reasons({ run: run([100, 101, 101, 126, 138, 150], spread(50)) })).toEqual([]);
    expect(reasons({ run: run([100, 101, 101, 128, 138, 150], spread(50)) })).toEqual(["54% do lucro vem de um ano só, 2020 (máximo: 50%)"]);
  });
  it("needs neighbours with a profit", () => expect(reasons({ neighbours: [run([100, 1, 1, 1, 1, 101]), run([100, 1, 1, 1, 1, 100])] })).toEqual(["1 de 2 parâmetros vizinhos não dá lucro"]));
  it("may not look like luck", () => expect(reasons({ luck: 0.05 })).toEqual(["pode ser sorte: chance de 5,0% (máximo: 5%)"]));
});

it("the vault asks for 30 trades and ignores years", () => {
  const { run2x, cdi, hold } = good();
  const v = (n: number) => judgeVault({ run: run([100, 101, 101, 145, 146, 150], spread(50, n)), run2x, cdi, hold });
  expect(v(30)).toEqual({ passed: true, reasons: [] });
  expect(v(29).reasons).toEqual(["só 29 operações (mínimo: 30)"]);
});

it("computes return, yearly return and worst fall", () => {
  const dates = weekdays(505);
  const equity = Float64Array.from(dates, (_, i) => 100 * 1.21 ** (i / 504));
  equity[10] = equity[9]! * 0.8;
  const s = stats({ dates, equity, trades: [], tax: 0 });
  expect(s.total).toBeCloseTo(0.21);
  expect(s.year).toBeCloseTo(0.1);
  expect(s.drawdown).toBeCloseTo(0.2);
});

describe("luck", () => {
  const noise = (seed: number, drift = 0) => {
    const r = random(seed);
    return Float64Array.from({ length: 1500 }, () => (r() + r() + r() - 1.5) / 50 + drift);
  };
  it("sees a real edge and doubts noise", () => {
    expect(luck([noise(1, 0.0012)], 0)).toBeLessThan(0.01);
    expect(luck([noise(2)], 0)).toBeGreaterThan(0.05);
  });
  it("more attempts make luck more likely", () => {
    const mine = noise(1, 0.0006);
    const alone = luck([mine], 0);
    const crowd = luck([mine, ...Array.from({ length: 199 }, (_, k) => noise(100 + k))], 0);
    expect(alone).toBeLessThan(0.1);
    expect(crowd).toBeGreaterThan(5 * alone);
  });
  it("copies of the same attempt do not count as new evidence", () => {
    const mine = noise(1, 0.0006);
    expect(luck(Array(50).fill(mine), 0)).toBeCloseTo(luck([mine], 0), 2);
  });
  it("a strategy that never trades is not lucky, and breaks nothing", () => {
    expect(luck([new Float64Array(1500), noise(1)], 0)).toBeGreaterThan(0.4);
  });
});

it("random signals fail at least 95% of the time", { timeout: 30_000 }, () => {
  const dates = weekdays(1100);
  const papers = Array.from({ length: 40 }, (_, k) => {
    const r = random(k);
    let p = 20;
    return paper(`P${10 + k}X3`, dates, dates.map(() => (p *= 1 + 0.0004 + (r() + r() - 1) * 0.04)), { volume: 1e9 });
  });
  const ctx = context(new Map(papers.map((p) => [p[0]!.ticker, adjust(p, [], []).days])), dates, new Map(dates.map((d) => [d, 0.0003])));
  const o: Options = { from: dates[130]!, to: dates.at(-1)!, costX: 1 };
  const strategy = (seed: number): Strategy => ({
    family: "acaso", label: "x", params: { seed },
    prepare: () => {
      const r = random(seed);
      return { score: () => (r() < 0.05 ? r() : null), exit: () => r() < 0.05 };
    },
  });
  const [cdi, hold] = [cdiRun(ctx, o), buyAndHold(ctx, o)];
  let passed = 0;
  for (let k = 0; k < 200; k++) {
    const mine = simulate(strategy(1000 + k), ctx, o);
    if (judgeChoice({
      run: mine, cdi, hold, run2x: simulate(strategy(1000 + k), ctx, { ...o, costX: 2 }),
      neighbours: [], luck: luck([excess(mine, cdi)], 0, { samples: 300 }),
    }).passed) passed++;
  }
  expect(passed).toBeLessThanOrEqual(10);
});
