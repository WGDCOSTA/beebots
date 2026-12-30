import { describe, expect, it } from "vitest";
import { careersView, NEED } from "../src/b3/careers.js";
import { childId } from "../src/b3/scalp/change.js";
import { nextSession } from "../src/b3/scalp/download.js";
import type { DiaryDay, Entry } from "../src/b3/scalp/diary-store.js";
import { FROZEN } from "../src/b3/scalp/frozen.js";

const RULE = FROZEN.rules[0];
const NOW = Date.parse("2026-12-30T12:00:00Z");
const entry = (date: string, reais: number, method: string = RULE.method): Entry => ({ method, signalAt: Date.parse(`${date}T14:00:00Z`), trade: { reais } as Entry["trade"], reais2x: reais - 2, markers: {} });
const day = (date: string, entries: Entry[], over: Partial<DiaryDay> = {}): DiaryDay => ({ asset: RULE.asset, date, state: "ok", example: date < FROZEN.from, joined: true, source: null, skippedCost: 0, entries, reactions: null, ...over });
/** `n` sessions that count, one trade in each. */
function counting(n: number, reais: (i: number) => number): DiaryDay[] {
  const out: DiaryDay[] = [];
  for (let i = 0, d: string = FROZEN.from; i < n; i++, d = nextSession(d)) out.push(day(d, [entry(d, reais(i))]));
  return out;
}
const see = (days: DiaryDay[], over: Partial<Parameters<typeof careersView>[0]> = {}) => careersView({ rules: FROZEN.rules, days, retired: [], vault: () => null, draws: () => new Map(), ...over }, NOW);
const first = (days: DiaryDay[], over = {}) => see(days, over).candidates.find((c) => c.id === RULE.method)!;
const states = (c: ReturnType<typeof first>) => Object.fromEntries(c.proofs.map((p) => [p.id, p.state]));

describe("the careers of the bees", () => {
  it("never lets a session before the first that counts prove anything", () => {
    const c = first([day("2026-12-28", [entry("2026-12-28", 500)]), day("2026-12-29", [entry("2026-12-29", -80)])]);
    expect(c.rehearsal).toMatchObject({ sessions: 2, trades: 2, wins: 1, total: 420, fall: 80 });
    expect(c.counting).toMatchObject({ sessions: 0, trades: 0, total: 0 });
    expect([c.passed, c.floor]).toEqual([0, "escola"]);
    expect(states(c)).toEqual({ pregoes: "falta", operacoes: "falta", custo: "espera", sorteio: "espera", queda: "espera", cofre: "espera" });
  });

  it("judges the money only with enough sessions and trades, and says when that can be", () => {
    const c = first(counting(10, () => 20));
    expect(states(c)).toMatchObject({ pregoes: "falta", operacoes: "falta", custo: "espera", queda: "espera" });
    expect(c.proofs.find((p) => p.id === "custo")).toMatchObject({ value: 180 });
    expect(c.left).toBe(NEED.sessions - 10);
    expect(first(counting(NEED.sessions, () => 20)).left).toBe(0);
    expect(see([]).earliest).toBe("2027-03-02");
  });

  it("compares with the random entries, and only when every day with trades has them", () => {
    const days = counting(NEED.sessions, () => 20);
    // Of 100 versions, `n` made less in each day.
    const draws = (n: number, dates = days.map((d) => d.date)) => ({ draws: () => new Map(dates.map((d) => [d, Array.from({ length: 100 }, (_, i) => (i < n ? 5 : 25))])), vault: () => true });
    const proof = (over: object) => first(days, over).proofs.find((p) => p.id === "sorteio");
    expect(proof(draws(97))).toMatchObject({ state: "passou", value: 0.97 });
    expect(proof(draws(90))).toMatchObject({ state: "reprovou", value: 0.9 });
    expect(proof(draws(97, days.slice(1).map((d) => d.date)))).toMatchObject({ state: "espera", value: null });
    expect(first(days.slice(0, 5), draws(97)).proofs.find((p) => p.id === "sorteio")).toMatchObject({ state: "espera", value: 0.97 });
    expect(first(days, draws(97))).toMatchObject({ passed: 6, floor: "entrevista" });
  });

  it("passes or fails each proof by its own numbers", () => {
    const good = first(counting(NEED.sessions, () => 20), { vault: () => true });
    expect(states(good)).toEqual({ pregoes: "passou", operacoes: "passou", custo: "passou", sorteio: "espera", queda: "passou", cofre: "passou" });
    // One proof was not measured: nobody leaves the school without it.
    expect([good.passed, good.floor]).toEqual([5, "escola"]);
    expect(states(first(counting(NEED.sessions, () => 1), { vault: () => false }))).toMatchObject({ custo: "reprovou", cofre: "reprovou" });
    // Too deep a fall does not wait for the other proofs.
    expect(states(first(counting(2, () => -RULE.fall)))).toMatchObject({ queda: "reprovou" });
  });

  it("shows the retired apart, days without data as no session, and the curves by day", () => {
    const [a, b] = counting(2, (i) => (i ? -50 : 30));
    const v = see([a!, b!, day("2027-01-06", [], { state: "sem dados" })], { retired: [RULE.method] });
    const c = v.candidates.find((x) => x.id === RULE.method)!;
    expect([c.floor, c.counting.sessions, c.left]).toEqual(["fora", 2, null]);
    expect(v.dates.counting).toEqual(["2027-01-04", "2027-01-05"]);
    expect(c.counting.days).toEqual([30, -50]);
    expect(v.candidates).toHaveLength(FROZEN.rules.length);
  });

  it("counts a learned bee only from the session after it joined", () => {
    const id = childId(RULE.method, { piece: "stop", times: 1.5 });
    const days = counting(4, () => 5).map((d) => ({ ...d, entries: [entry(d.date, 7, id)] }));
    const c = see(days, { rules: [{ ...RULE, method: id, after: days[1]!.date }] }).candidates[0]!;
    expect(c.counting).toMatchObject({ sessions: 2, trades: 2, total: 14 });
  });
});
