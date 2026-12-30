import { describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { fromBars, fromTicks } from "../src/b3/scalp/candles.js";
import { childId, climateAt, climateOf, labelOf, methodOf, parentOf, type Change } from "../src/b3/scalp/change.js";
import { closeBefore } from "../src/b3/scalp/diary.js";
import { reasonOf } from "../src/b3/scalp/reasons.js";
import { Look } from "../src/b3/scalp/look.js";
import { simulate, type Method, type Target } from "../src/b3/scalp/sim.js";
import { sessions, ticks } from "./b3-scalp-walk.js";

const DAYS = sessions("2026-12-01", 11).map((d) => fromTicks(ticks("WIN", d), "WIN", 5));
const run = (id: string, target: Target = "curto") => simulate(methodOf(id), DAYS, target);
const hourOf = (t: { date: string; in: number }) => (closeBefore(t.in, 5) - b3Time(t.date, "00:00")) / 3_600_000;
/** A rule that would trade all day long. */
const BUSY = "9.1";

describe("a rule with one piece changed", () => {
  it("has its whole recipe in its name, so that it is the same one after a restart", () => {
    const all: Change[] = [{ piece: "horario", from: 9, until: 11 }, { piece: "mercado", kind: "agitado" }, { piece: "stop", times: 1.5 }, { piece: "saida", target: "surf" }];
    expect(all.map((c) => childId("engolfo-manha", c))).toEqual(["engolfo-manha~h9-11", "engolfo-manha~magitado", "engolfo-manha~s1.5", "engolfo-manha~tsurf"]);
    for (const c of all) expect(parentOf(childId("engolfo-manha", c))).toEqual({ parent: "engolfo-manha", change: c });
    expect(parentOf("engolfo-manha")).toBeNull();
    expect(all.map(labelOf)).toEqual(["só das 9h às 11h de Brasília", "só com mercado agitado", "stop 1,5 vez", "saída Surf"]);
    expect(methodOf("engolfo-manha~h9-11").name).toBe(`${methodOf("engolfo-manha").name}, só das 9h às 11h de Brasília`);
  });
  it("refuses a recipe that it does not know", () => {
    for (const id of ["nada", "nada~h9-11", "engolfo-manha~", "engolfo-manha~h11-9", "engolfo-manha~x1", "engolfo-manha~s0", "engolfo-manha~tnada", "engolfo-manha~h9-11~s2"]) expect(() => methodOf(id), id).toThrow();
  });

  it("hour: enters only on candles that close inside it", () => {
    const all = run(BUSY).trades.map(hourOf);
    expect(all.some((h) => h < 11) && all.some((h) => h >= 14)).toBe(true);
    const some = run(`${BUSY}~h11-14`).trades.map(hourOf);
    expect(some.length).toBeGreaterThan(3);
    expect(some.every((h) => h >= 11 && h < 14)).toBe(true);
    expect(run(`${BUSY}~h9-18`)).toEqual(run(BUSY));
  });

  it("market: the kinds are opposites, told from closed candles", () => {
    const seen = { agitado: 0, calmo: 0, tendencia: 0, lateral: 0 };
    const look = new Look([], 5);
    for (const c of DAYS.flatMap((d) => d.candles)) {
      look.add(c);
      const kinds = climateOf(look);
      expect(kinds.length).toBe(look.s.length < 100 ? 0 : 2);
      for (const k of kinds) seen[k]++;
    }
    expect(seen.agitado + seen.calmo).toBe(seen.tendencia + seen.lateral);
    expect(Math.min(...Object.values(seen))).toBeGreaterThan(50);
    const parts = (["agitado", "calmo"] as const).map((k) => run(`${BUSY}~m${k}`).trades.length);
    expect(Math.min(...parts)).toBeGreaterThan(2);
    expect(Math.max(...parts)).toBeLessThan(run(BUSY).trades.length);
  });

  it("at a time of a day: what was known at that close, and nothing that came later", () => {
    const [past, day] = [DAYS.slice(0, 3).flatMap((d) => d.candles), DAYS[3]!.candles];
    const look = new Look(past, 5);
    for (const [i, c] of day.entries()) {
      look.add(c);
      expect(climateAt(c.end, day, past, 5)).toEqual(climateOf(look));
      expect(climateAt(c.end, day.slice(0, i + 1), past, 5)).toEqual(climateOf(look));
    }
    expect(climateAt(day[0]!.end, day, [], 5)).toEqual([]);
  });

  it("stop: only its distance changes, not the target", () => {
    const first = (m: Method) => {
      const step = m.start(DAYS.slice(0, 3).flatMap((d) => d.candles), 5);
      return DAYS[3]!.candles.map((c, i) => step.next(c, i, true));
    };
    const [was, now] = [first(methodOf(BUSY)), first(methodOf(`${BUSY}~s2`))];
    let n = 0;
    was.forEach((o, i) => {
      const [x, c] = [now[i], DAYS[3]!.candles[i]!];
      if (!o || !x) return expect(x).toEqual(o);
      const from = o.level ?? c.c;
      expect(Math.abs(from - x.stop)).toBeCloseTo(2 * Math.abs(from - o.stop));
      expect({ ...x, stop: 0 }).toEqual({ ...o, stop: 0 });
      n++;
    });
    expect(n).toBeGreaterThan(0);
  });

  it("exit: the orders are the parent's, and the target is of the rule", () => {
    expect(run(`${BUSY}~tsurf`, "surf")).toEqual(run(BUSY, "surf"));
  });

  it("says why like its parent, and adds its own condition", () => {
    const parent = reasonOf("engolfo-manha");
    expect(reasonOf("engolfo-manha~s1.5")).toMatchObject({ until: 11, buy: `${parent.buy} Versão com stop 1,5 vez.` });
    expect(reasonOf("engolfo-manha~h10-14")).toMatchObject({ from: 10, until: 11 });
    expect(reasonOf("macd-topo~h11-14")).toMatchObject({ from: 11, until: 14 });
  });
  it("works on minutes too", () => {
    const t = ticks("WIN", "2026-12-01");
    const d = fromBars(t.symbol, t.date, DAYS[0]!.candles.map((c) => ({ ...c, trades: 1 })), "WIN", 5, 5);
    expect(() => simulate(methodOf(`${BUSY}~s0.5`), [d], "longo")).not.toThrow();
  });
});
