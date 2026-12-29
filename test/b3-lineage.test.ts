import { describe, expect, it } from "vitest";
import { BEES, GENERATIONS, ring, spread, TOOLS, usersOf } from "../dashboard/src/b3Lineage.js";
import { RULES } from "../src/b3/gold/rules.js";
import { RULES as FOREX } from "../src/b3/forex/rules.js";
import { RULE as INDEX } from "../src/b3/indices/rules.js";
import { FROZEN } from "../src/b3/scalp/frozen.js";
import { reasonOf } from "../src/b3/scalp/reasons.js";

const rules = FROZEN.rules.map((r) => BEES.find((b) => b.id === r.method)!);

describe("where each bee came from", () => {
  it("has every rule once, with its market", () => {
    expect(BEES.map((b) => b.id).sort()).toEqual([...FROZEN.rules.map((r) => r.method), ...RULES.map((r) => r.id), "noite-sp500", ...FOREX.map((r) => r.id), INDEX.id].sort());
    for (const r of FROZEN.rules) expect(BEES.find((b) => b.id === r.method)!.market, r.method).toBe(r.asset);
    expect(new Set(BEES.map((b) => b.id)).size).toBe(BEES.length);
  });

  it("the team is the first generation, and the only one of the frozen rules", () => {
    for (const r of FROZEN.rules) expect(BEES.find((b) => b.id === r.method)!.from === "busca", r.method).toBe(!r.watch);
  });

  it("the indicators are those that the reason tells", () => {
    const told = { macd: /MACD/, ifr: /IFR/, di: /\bDI\b/, vwap: /VWAP/, medias: /médias? de/, linhas: /Camarilla/, estocastico: /estocástico/i, volume: /volume/, hora: null } as const;
    for (const b of rules) {
      const { buy, sell, from, until } = reasonOf(b.id);
      for (const [tool, words] of Object.entries(told)) expect(b.uses.includes(tool as never), `${b.id} ${tool}`).toBe(words ? words.test(`${buy} ${sell}`) : (from ?? until) !== undefined);
      // The lines of the Camarilla are made of yesterday: said once.
      if (!b.uses.includes("linhas")) expect(b.uses.includes("ontem"), b.id).toBe(/[Oo]ntem/.test(buy));
    }
  });

  it("the generations are in the order they came", () => {
    expect(GENERATIONS.map((g) => g.date)).toEqual(GENERATIONS.map((g) => g.date).sort());
    expect([...new Set(BEES.map((b) => b.from))]).toEqual(GENERATIONS.map((g) => g.id));
  });

  it("no bee shares its id with an indicator: the screen picks either by id", () => {
    const ids = [...BEES, ...TOOLS].map((x) => x.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });

  it("nothing hangs loose", () => {
    for (const b of BEES) {
      expect(b.uses.length, b.id).toBeGreaterThan(0);
      expect(new Set(b.uses).size, b.id).toBe(b.uses.length);
      for (const p of b.parents) expect(GENERATIONS.findIndex((g) => g.id === BEES.find((x) => x.id === p)!.from), b.id).toBeLessThan(GENERATIONS.findIndex((g) => g.id === b.from));
      expect(b.old === null, b.id).toBe(b.note !== null && !FROZEN.rules.some((r) => r.method === b.id));
    }
    for (const t of TOOLS) expect(usersOf(t.id).length, t.id).toBeGreaterThan(0);
    for (const g of GENERATIONS) expect(BEES.some((b) => b.from === g.id), g.id).toBe(true);
  });
});

describe("the circle", () => {
  it("gives every bee the same room and a wider gap between generations", () => {
    const at = ring(0.5);
    expect(at.size).toBe(BEES.length);
    const a = BEES.map((b) => at.get(b.id)!);
    const step = a[1]! - a[0]!;
    for (let i = 1; i < a.length; i++) expect(a[i]! - a[i - 1]!).toBeCloseTo(BEES[i]!.from === BEES[i - 1]!.from ? step : 1.5 * step);
    expect(a[0]! + 2 * Math.PI - a.at(-1)!).toBeCloseTo(1.5 * step);
  });

  it("leaves out nothing when only some are shown, and puts each indicator near its bees", () => {
    const at = spread(ring(0.5));
    const angles = [...at.values()].sort((x, y) => x - y);
    expect(at.size).toBe(TOOLS.length);
    for (let i = 1; i < angles.length; i++) expect(angles[i]! - angles[i - 1]!).toBeCloseTo((2 * Math.PI) / TOOLS.length);
    const off = (x: number, y: number) => Math.abs(Math.atan2(Math.sin(x - y), Math.cos(x - y)));
    expect(off(at.get("redondo")!, ring(0.5).get("redondo-10")!)).toBeLessThan(1);
  });
});
