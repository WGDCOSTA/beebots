import { describe, expect, it } from "vitest";
import { fxMetrics, isPeriod, type Bee, type Deal } from "../src/b3/fx-metrics.js";

const NOW = Date.parse("2027-02-10T12:30:00Z");
const H = 3_600_000;
const bees: Bee[] = [{ id: "g", team: "ouro", name: "Ouro", since: NOW - 40 * 24 * H }, { id: "f", team: "forex", name: "Forex", since: NOW - 3 * H }];
const deal = (x: Partial<Deal> & { ago?: number; reais?: number; why?: string; counts?: boolean }): Deal => {
  const { ago = 1, reais, why = "stop", counts = true, ...d } = x;
  return { bee: "g", market: "XAUUSD", signalAt: NOW - ago * H - H / 2, side: 1, entry: 1, stop: 0.9, lots: 0.1, cost: 10, atStop: -500, skipped: null, now: null, result: reais === undefined ? null : { at: NOW - ago * H, price: 1, why, reais, counts }, ...d };
};

describe("the numbers of the gold and forex panel", () => {
  it("adds up the period, and keeps what came before in the balance", () => {
    const m = fxMetrics([deal({ ago: 30, reais: 1000, why: "fim do dia" }), deal({ ago: 5, reais: 300, why: "fim do dia" }), deal({ ago: 4, reais: -500 }), deal({ ago: 1, reais: 100, bee: "f", market: "EURUSD" })], bees, "24h", NOW);
    expect(m.totals).toMatchObject({ balance: 900, ever: 4, net: -100, cost: 30, trades: 3, wins: 2, gain: 200, loss: -500, factor: 0.8, fall: 500 });
    expect(m.markets).toEqual([{ key: "EURUSD", net: 100, trades: 1, wins: 1 }, { key: "XAUUSD", net: -200, trades: 2, wins: 1 }]);
    expect(m.exits.map((e) => e.key)).toEqual(["fim do dia", "stop"]);
    expect(m.bees[0]).toMatchObject({ balance: 800, net: -200, trades: 2, fall: 500 });
    expect(m.closed.map((d) => d.result.reais)).toEqual([100, -500, 300]);
  });
  it("draws each balance only since its agent was opened, up to now", () => {
    const m = fxMetrics([deal({ ago: 30, reais: 1000 }), deal({ ago: 1, reais: 100, bee: "f" })], bees, "24h", NOW);
    expect(m.buckets).toHaveLength(24);
    expect(m.buckets.at(-1)).toBe(Date.parse("2027-02-10T12:00:00Z"));
    expect(m.series.byBee.g).toEqual(new Array(24).fill(1000));
    expect(m.series.byBee.f!.slice(-5)).toEqual([null, 0, 0, 100, 100]);
    expect(m.series.total.at(-1)).toBe(1100);
    expect(m.series.net.at(-2)).toBe(100);
    expect(fxMetrics([], [{ ...bees[0]!, since: null }], "7d", NOW).series.total.every((x) => x === null)).toBe(true);
  });
  it("counts a deal on the edge of the last bucket once", () => {
    const now = Date.parse("2027-02-10T12:00:00Z");
    const m = fxMetrics([{ ...deal({ reais: 50 }), signalAt: now, result: { at: now, price: 1, why: "stop", reais: 50, counts: true } }], bees, "24h", now);
    expect([m.series.net.at(-1), m.series.went.at(-1), m.totals.net]).toEqual([50, 1, 50]);
  });
  it("tells why they stayed out, one line for each kind of reason", () => {
    const m = fxMetrics([deal({ skipped: "notícia: Fed" }), deal({ skipped: "notícia: Emprego" }), deal({ skipped: "atrasado" }), deal({})], bees, "24h", NOW);
    expect(m.reasons).toEqual([{ key: "notícia", n: 2 }, { key: "atrasado", n: 1 }]);
    expect(m.totals).toMatchObject({ went: 1, out: 3 });
    expect(m.series.out.reduce((a, b) => a + b)).toBe(3);
  });
  it("shows what is open, and gives no sum while a price is missing", () => {
    const m = fxMetrics([deal({ now: 40 }), deal({ now: -10, bee: "f" })], bees, "24h", NOW);
    expect(m.totals).toMatchObject({ open: 2, floating: 30, atStop: -1000, trades: 0, factor: null, gain: null });
    expect(fxMetrics([deal({ now: 40 }), deal({ bee: "f" })], bees, "24h", NOW).totals.floating).toBeNull();
  });
  it("leaves out a trade whose end is not known, and says so", () => {
    const m = fxMetrics([deal({ reais: 0, counts: false, why: "sem dados" })], bees, "24h", NOW);
    expect(m.totals).toMatchObject({ trades: 0, ever: 0, open: 0, lost: 1 });
  });
  it("knows its periods", () => expect([isPeriod("30d"), isPeriod("1y"), isPeriod("toString"), isPeriod(null)]).toEqual([true, false, false, false]));
});
