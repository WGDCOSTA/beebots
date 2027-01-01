import { describe, expect, it } from "vitest";
import { fromBars } from "../src/b3/scalp/candles.js";
import { contractsFor, Follow, leaveOf, plan } from "../src/b3/scalp/follow.js";
import { FROZEN } from "../src/b3/scalp/frozen.js";
import { METHODS } from "../src/b3/scalp/setups.js";
import { simulate } from "../src/b3/scalp/sim.js";
import { BEFORE, minutes, ticks } from "./b3-scalp-walk.js";

const bar = (o: number, h: number, l: number, c: number, ts = 0) => ({ ts, o, h, l, c, vol: 1, trades: 1 });
const long = (x: Partial<ConstructorParameters<typeof Follow>[0]> = {}) => new Follow({ asset: "WIN", side: 1, entry: 1000, stop: 900, target: 1200, breakeven: null, leave: { at: 1e6, why: "fechamento" }, ...x });

describe("following a signal", () => {
  it("sells at the bid, buys back at the ask", () => {
    expect(long().quote(905, 910, 0)).toBeNull();
    expect(long().quote(895, 900, 7)).toEqual({ at: 7, price: 895, why: "stop", reais: -105 * 0.2 - 0.5 });
    expect(long().quote(1210, 1215, 7)).toMatchObject({ price: 1200, why: "alvo", reais: 39.5 });
    const short = () => long({ side: -1, stop: 1100, target: 800 });
    expect(short().quote(1095, 1100, 7)).toMatchObject({ price: 1100, why: "stop" });
    expect(short().quote(795, 800, 7)).toMatchObject({ price: 800, why: "alvo" });
  });
  it("leaves when the session is ending, target or not", () => {
    expect(long({ target: null }).quote(5000, 5005, 999_999)).toBeNull();
    expect(long().quote(1050, 1055, 1e6)).toMatchObject({ price: 1050, why: "fechamento" });
    expect(long().bar(bar(1050, 1060, 1040, 1045, 1e6))).toMatchObject({ price: 1045, why: "fechamento" });
  });
  it("leaves after the candles that its method waits, or at the end of the session, what comes first", () => {
    const M = 60_000;
    expect(leaveOf(100 * M, 20, 1, 200 * M)).toEqual({ at: 120 * M, why: "tempo" });
    expect(leaveOf(100 * M, 20, 2, 200 * M)).toEqual({ at: 140 * M, why: "tempo" });
    expect(leaveOf(170 * M, 20, 1, 200 * M)).toEqual({ at: 185 * M, why: "fechamento" });
    expect(leaveOf(100 * M, Infinity, 5, 200 * M)).toEqual({ at: 185 * M, why: "fechamento" });
    expect(long({ leave: { at: 1e6, why: "tempo" } }).quote(1050, 1055, 1e6)).toMatchObject({ price: 1050, why: "tempo" });
  });
  it("in a candle that touched both, the stop came first; past the stop, the worse price", () => {
    expect(long().bar(bar(1000, 1300, 890, 1200))).toMatchObject({ price: 895, why: "stop" });
    expect(long().bar(bar(850, 1000, 840, 1000))).toMatchObject({ price: 845, why: "stop" });
    expect(long().bar(bar(1000, 1200, 1000, 1200))).toBeNull(); // touched is not traded through
  });
  it("the stop goes to the entry, from the next price on", () => {
    const f = long({ target: 1500, breakeven: 1200 });
    expect(f.quote(1200, 1205, 1)).toBeNull();
    expect(f.stop).toBe(1000);
    expect(f.quote(995, 1000, 2)).toMatchObject({ price: 995, why: "zero a zero" });
    expect(long({ target: 1500, breakeven: 1200 }).bar(bar(1000, 1200, 950, 1100))).toBeNull();
  });
  it("with minutes, ends as the simulator does", () => {
    let n = 0;
    for (const r of FROZEN.rules) {
      const days = BEFORE.map((d) => { const t = ticks(r.asset, d); return fromBars(t.symbol, d, minutes(t), r.asset, r.minutes); });
      const { trades, orders, hold } = simulate(METHODS.find((m) => m.id === r.method)!, days, r.target);
      trades.forEach((t, i) => {
        const day = days.find((d) => d.date === t.date)!;
        const f = new Follow({ asset: r.asset, side: t.side, entry: t.entry, leave: leaveOf(t.in, hold, r.minutes, day.closeMs), ...plan(orders[i]!.order, r.target, r.asset, t.entry) });
        const end = day.bars!.filter((b) => b.ts >= t.in).reduce<ReturnType<Follow["bar"]>>((e, b) => e ?? f.bar(b), null) ?? f.last(day.bars!.at(-1)!);
        expect(end.reais, `${r.method} ${t.date}`).toBeCloseTo(t.reais, 6);
        n++;
      });
    }
    expect(n).toBeGreaterThan(20);
  });
  it("in surf, the stop follows the closed candles as in the simulator", () => {
    const ends = new Set<string>();
    let n = 0;
    for (const r of FROZEN.rules.filter((x) => x.minutes === 5)) {
      const days = BEFORE.map((d) => { const t = ticks(r.asset, d); return fromBars(t.symbol, d, minutes(t), r.asset, 5); });
      const { trades, orders } = simulate(METHODS.find((m) => m.id === r.method)!, days, "surf");
      trades.forEach((t, i) => {
        const day = days.find((d) => d.date === t.date)!;
        const signalAt = Math.floor(t.in / 300_000) * 300_000;
        // One that waits for its price may go in at any minute; the live screen goes in at the close.
        if (t.in !== signalAt || orders[i]!.order.level !== null) return;
        const f = new Follow({ asset: r.asset, side: t.side, entry: t.entry, leave: leaveOf(t.in, Infinity, 5, day.closeMs), ...plan(orders[i]!.order, "surf", r.asset, t.entry), trail: { minutes: 5, before: day.bars!.filter((b) => b.ts < signalAt && b.ts >= signalAt - 300_000) } });
        const end = day.bars!.filter((b) => b.ts >= t.in).reduce<ReturnType<Follow["bar"]>>((e, b) => e ?? f.bar(b), null) ?? f.last(day.bars!.at(-1)!);
        expect([end.why, end.reais.toFixed(4)], `${r.method} ${t.date}`).toEqual([t.why, t.reais.toFixed(4)]);
        ends.add(end.why);
        n++;
      });
    }
    expect(n).toBeGreaterThan(20);
    expect(ends).toContain("stop móvel");
  });
  it("in surf, the quotes follow the stop that the minutes moved", () => {
    const make = () => new Follow({ asset: "WIN", side: 1, entry: 1000, stop: 900, target: null, breakeven: null, leave: { at: 1e9, why: "fechamento" }, trail: { minutes: 5, before: [] } });
    const [m, q] = [make(), make()];
    for (let i = 0; i < 5; i++) expect(m.bar({ ts: i * 60_000, o: 1000 + 40 * i, l: 1000 + 40 * i, h: 1050 + 40 * i, c: 1040 + 40 * i, vol: 1, trades: 1 })).toBeNull();
    q.learn(m);
    expect(q.stop).toBe(995);
    expect(q.quote(990, 995, 400_000)).toMatchObject({ price: 990, why: "stop móvel" });
  });
});

describe("size of a position", () => {
  it("is the loss accepted over the loss at the stop, always rounded down", () => {
    expect(contractsFor("WIN", 755, 500)).toBe(3); // R$ 151 each
    expect(contractsFor("WIN", 250, 500)).toBe(10); // R$ 50 each, exactly
    expect(contractsFor("WIN", 5000, 500)).toBe(0);
    expect(contractsFor("WDO", 28.5, 500)).toBe(1); // R$ 285 each
  });
});
