import { describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { read } from "../src/b3/indicators/calc.js";
import { fromBars, type C } from "../src/b3/scalp/candles.js";
import { METHODS } from "../src/b3/scalp/setups.js";
import { simulateDay, type Order } from "../src/b3/scalp/sim.js";

const MIN5 = 300_000;
const make = (date: string, closes: number[]): C[] =>
  closes.map((c, i) => ({ ts: b3Time(date, "09:00") + i * MIN5, end: b3Time(date, "09:00") + (i + 1) * MIN5, o: c, h: c + 10, l: c - 10, c, vol: 10, vwap: c }));
const method = () => METHODS.find((m) => m.id === "estocastico-topo")!;
const wave = (n: number, from = 0) => Array.from({ length: n }, (_, i) => 100_000 + 5 * Math.round(200 * Math.sin((i + from) / 7) + 60 * Math.sin((i + from) / 2.3)));
const YESTERDAY = make("2026-12-21", wave(108));
const TODAY = make("2026-12-22", wave(108, 108));

function orders(past: C[], today: C[], tick = 5): Array<Order | null | undefined> {
  const s = method().start(past, tick);
  return today.map((c, i) => s.next(c, i, true));
}

describe("the stochastic that is only watched", () => {
  it("sells on the candle that enters overbought, the same ones that the page of indicators shows, and never buys", () => {
    const { side } = read([...YESTERDAY, ...TODAY], "estocastico");
    const enters = TODAY.map((_, i) => side[108 + i] === -1 && side[107 + i] !== -1);
    expect(enters.filter(Boolean).length).toBeGreaterThan(1);
    const got = orders(YESTERDAY, TODAY);
    expect(got.map((o) => !!o)).toEqual(enters);
    for (const o of got) if (o) expect(o).toMatchObject({ side: -1, level: null });
  });
  it("has a stop of R$ 1.000 a contract and no target", () => {
    const got = orders(YESTERDAY, TODAY);
    const i = got.findIndex(Boolean);
    expect(got[i]).toMatchObject({ stop: TODAY[i]!.c + 5000, target: { short: Infinity, long: Infinity } });
  });
  it("needs seventeen candles to know that it has just entered", () => {
    const up = make("2026-12-22", Array.from({ length: 30 }, (_, i) => 100_000 + 50 * i));
    // Overbought from the first value on: nobody saw it enter.
    expect(orders([], up).some(Boolean)).toBe(false);
  });
  it("leaves six candles after the signal", () => {
    const bars = Array.from({ length: 540 }, (_, i) => {
      const c = 100_000 + 5 * Math.round(200 * Math.sin((i / 5 + 108) / 7));
      return { ts: b3Time("2026-12-22", "09:00") + i * 60_000, o: c, h: c + 10, l: c - 10, c, vol: 10, trades: 1 };
    });
    const { trades } = simulateDay(method(), fromBars("WING27", "2026-12-22", bars, "WIN", 5), YESTERDAY, "longo");
    expect(trades.length).toBeGreaterThan(1);
    for (const t of trades) {
      expect(t.side).toBe(-1);
      expect(["tempo", "fechamento"]).toContain(t.why);
      if (t.why === "tempo") expect(t.out - t.in).toBe(6 * MIN5);
    }
  });
});
