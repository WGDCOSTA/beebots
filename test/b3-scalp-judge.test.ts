import { describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { fromTicks, type Day } from "../src/b3/scalp/candles.js";
import { approve, approveVault, beatsControl, screen, stats } from "../src/b3/scalp/judge.js";
import { simulate, type Method, type Run, type Trade } from "../src/b3/scalp/sim.js";

const trade = (reais: number, date = "2026-12-01"): Trade => ({ date, side: 1, in: 0, out: 1, entry: 1, exit: 1, points: 0, reais, why: "stop" });
const run = (trades: Trade[]): Run => ({ trades, orders: [], skippedCost: 0, hold: 20 });
const DATES = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-14"];
/** 200 trades, 60% of +10 and 40% of -10, spread over the dates. */
const good = Array.from({ length: 200 }, (_, i) => trade(i % 5 < 3 ? 10 : -10, DATES[Math.floor(i / 20)]));

function random(seed: number): () => number {
  let x = seed * 7919 + 1;
  return () => (x = (x * 48271) % 2147483647) / 2147483647;
}
function days(n: number, price: (i: number, day: number) => number): Day[] {
  return Array.from({ length: n }, (_, d) => {
    const date = DATES[d]!;
    const start = b3Time(date, "09:00");
    const ts = Float64Array.from({ length: 6000 }, (_, i) => start + i * 5000);
    return fromTicks({ symbol: "WING27", date, ts, price: Float64Array.from(ts, (_, i) => price(i, d)), vol: new Float64Array(ts.length).fill(1) }, "WIN", 1);
  });
}

describe("scalp statistics", () => {
  it("says how often a method needs to be right", () => {
    const s = stats(run([trade(10), trade(10), trade(-20)]), 5);
    expect(s).toMatchObject({ trades: 3, total: 0, perTrade: 0, factor: 1, days: 5 });
    expect(s.hit).toBeCloseTo(2 / 3);
    expect(s.breakEven).toBeCloseTo(2 / 3);
  });

  it("has numbers for a run without trades, losses or gains", () => {
    expect(stats(run([]), 5)).toEqual({ trades: 0, hit: 0, breakEven: 0, perTrade: 0, total: 0, factor: 0, days: 5 });
    for (const t of [trade(1), trade(-1)]) expect(Object.values(stats(run([t]), 1)).every(Number.isFinite)).toBe(true);
  });
});

describe("control", () => {
  it("random entries do not beat it", () => {
    let over = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const r = random(seed);
      let p = 170000;
      const d = days(3, () => (p += Math.round((r() - 0.5) * 4) * 5));
      const m: Method = {
        id: "r", name: "r", warmup: 0,
        start: () => ({
          next: (c) => {
            if (r() > 0.05) return null;
            const side = r() < 0.5 ? 1 : -1;
            return { side, level: null, stop: c.c - side * 100, target: { short: 100, long: 200 }, breakeven: 100, candles: 1 };
          },
        }),
      };
      if (beatsControl(simulate(m, d, "curto"), d, "curto", seed) >= 0.95) over++;
    }
    expect(over).toBeLessThanOrEqual(5);
  });

  it("a real edge beats it", () => {
    // Up and down 400 points every 20 minutes: buying at the bottom works, at any other time it is even.
    const d = days(3, (i) => 170000 + Math.round((200 * Math.sin((i * 5000 * 2 * Math.PI) / 1_200_000)) / 5) * 5);
    const m: Method = { id: "e", name: "e", warmup: 0, start: () => ({ next: (c) => (c.c < 169815 ? { side: 1, level: null, stop: c.c - 200, target: { short: 200, long: 400 }, breakeven: 200, candles: 1 } : null) }) };
    const r = simulate(m, d, "curto");
    expect(r.trades.length).toBeGreaterThan(20);
    expect(beatsControl(r, d, "curto", 1)).toBeGreaterThan(0.95);
  });

  it("beats nothing without trades", () => expect(beatsControl(run([]), days(1, () => 1), "curto", 1)).toBe(0));
});

describe("screening", () => {
  const s = { trades: 30, hit: 0.5, breakEven: 0.4, perTrade: 1, total: 30, factor: 1.2, days: 20 };
  it("only rejects, or promises", () => {
    expect(screen(s, 0.96)).toEqual({ status: "Promissor", reasons: [] });
    expect(screen({ ...s, trades: 29 }, 0.96).status).toBe("Poucos dados");
    expect(screen({ ...s, days: 14 }, 0.96).status).toBe("Poucos dados");
    expect(screen({ ...s, total: -1, perTrade: -0.03 }, 0.96)).toMatchObject({ status: "Reprovado", reasons: [expect.stringMatching(/prejuízo/)] });
    expect(screen(s, 0.94)).toMatchObject({ status: "Reprovado", reasons: [expect.stringMatching(/aleatória/)] });
  });
});

describe("approval", () => {
  const x = { run: run(good), run2x: run(good), control: 0.99, luck: 0.01, dates: DATES };
  it("passes a method that passes everything", () => expect(approve(x)).toEqual({ passed: true, reasons: [] }));

  it("gives each reason to reject", () => {
    const why = (y: Partial<typeof x>) => approve({ ...x, ...y }).reasons.join("; ");
    expect(why({ run: run(good.slice(1)) })).toMatch(/199 operações \(mínimo: 200\)/);
    expect(why({ run: run(good.map((t) => ({ ...t, reais: -t.reais }))) })).toMatch(/não deu lucro depois dos custos/);
    expect(why({ run2x: run([trade(-1)]) })).toMatch(/dobro dos custos/);
    expect(why({ control: 0.94 })).toMatch(/aleatória/);
    expect(why({ luck: 0.05 })).toMatch(/sorte/);
    expect(why({ run: run(good.map((t) => ({ ...t, reais: t.reais > 0 ? 7 : -10 }))) })).toMatch(/fator de lucro/);
    // All the profit in the first half, then all of it on one day.
    expect(why({ run: run(good.map((t) => (t.date > "2026-12-07" ? { ...t, reais: -0.1 } : t))) })).toMatch(/metade/);
    expect(why({ run: run([...good, trade(200)]) })).toMatch(/um dia só, 01\/12\/2026/);
  });

  it("the vault asks for a profit, also with twice the costs", () => {
    expect(approveVault(run(good), run(good)).passed).toBe(true);
    expect(approveVault(run([trade(-1)]), run(good)).passed).toBe(false);
    expect(approveVault(run(good), run([trade(-1)])).passed).toBe(false);
    expect(approveVault(run([]), run([])).passed).toBe(false);
  });
});
