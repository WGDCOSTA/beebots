import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { DiaryStore, type DiaryDay, type Entry } from "../src/b3/scalp/diary-store.js";
import { codeOf, MENU } from "../src/b3/scalp/change.js";
import { updateDiary } from "../src/b3/scalp/diary.js";
import { FROZEN } from "../src/b3/scalp/frozen.js";
import { LearnStore, type Idea, type Session } from "../src/b3/scalp/learn-store.js";
import { candidates, fallLimit, heard, inTurn, judgeStage, learn, learnReport, luckOf, weekly, type Seen, type Suggestion } from "../src/b3/scalp/learn.js";
import { pack } from "../src/b3/scalp/trades.js";
import { sessions, ticks } from "./b3-scalp-walk.js";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const NEW = sessions(FROZEN.from, 900);
/** Numbers without any order, the same in every run. */
const dice = (seed: number) => { let x = seed * 48271 % 2147483647; for (let i = 0; i < 5; i++) x = x * 48271 % 2147483647; return () => (x = (x * 48271) % 2147483647) / 2147483647; };

const entry = (method: string, date: string, reais: number, cost2 = 3.5): Entry => {
  const at = b3Time(date, "10:00");
  return { method, signalAt: at, reais2x: reais - cost2, markers: {}, trade: { date, side: 1, in: at, out: at + 60_000, entry: 1, exit: 1, points: 0, reais, why: reais > 0 ? "alvo" : "stop" } };
};
const session = (id: string, date: string, reais: number[], chance = 0): Session => ({ date, entries: reais.map((r) => entry(id, date, r)), chance: reais.length ? Array.from({ length: 200 }, (_, i) => chance + (i % 3) - 1) : [] });
const idea = (id: string, o: Partial<Idea> = {}): Idea => ({ id, parent: id.split("~")[0]!, change: { piece: "stop", times: 2 }, asset: "WIN", minutes: 5, target: "curto", why: "Porque sim.", week: "2027-01-04", seen: "2026-12-30", ...o });

describe("an idea judged on new days", () => {
  const days = (n: number, reais: (i: number) => number[], chance = 0) => NEW.slice(0, n).map((d, i) => session("a~s2", d, reais(i), chance));
  it("waits for 60 sessions and 30 trades, and is judged once, on the first day that has both", () => {
    expect(judgeStage(days(59, () => [20]))).toBeNull();
    expect(judgeStage(days(100, (i) => (i % 5 ? [] : [20])))).toBeNull();
    expect(judgeStage(days(60, () => [20]))).toMatchObject({ date: NEW[59], passed: true, reasons: [], numbers: { sessions: 60, trades: 60 } });
    // Good at the 60th; what came later cannot spoil it, nor save it.
    expect(judgeStage(days(120, (i) => [i < 60 ? 20 : -100]))).toMatchObject({ passed: true });
    expect(judgeStage(days(120, (i) => [i < 60 ? -20 : 500]))).toMatchObject({ passed: false });
    expect(judgeStage(days(200, (i) => (i % 3 ? [] : [20])))).toMatchObject({ date: NEW[87], numbers: { sessions: 88, trades: 30 } });
  });
  it("must gain with twice the costs and beat 95% of the random entries", () => {
    expect(judgeStage(days(60, () => [3]))).toMatchObject({ passed: false, reasons: ["não deu lucro com o dobro dos custos"] });
    expect(judgeStage(days(60, () => [20], 25))).toMatchObject({ passed: false, reasons: ["ganhou de só 0% das entradas aleatórias (mínimo: 95%)"] });
  });
  it("leaves its place when it hardly trades", () => {
    expect(judgeStage(days(250, (i) => (i % 25 ? [] : [20])))).toMatchObject({ date: NEW[249], passed: false, reasons: ["só 10 operações em 250 pregões (mínimo: 30)"] });
  });
});

describe("numbers that decide", () => {
  it("the fall that retires a rule leaves by mistake about 5% of the ones as good as it was, in a year", () => {
    const r = dice(3);
    const seen = Array.from({ length: 60 }, () => (r() < 0.5 ? 120 : -90));
    const limit = fallLimit(seen);
    expect(limit % 50).toBe(0);
    const mean = seen.reduce((a, b) => a + b, 0) / 60;
    expect(mean).toBeGreaterThan(0);
    let out = 0;
    for (let k = 0; k < 1000; k++) {
      let [total, top, gone] = [0, 0, false];
      for (let i = 0; i < 252; i++) { total += seen[Math.floor(r() * 60)]!; top = Math.max(top, total); gone ||= top - total > limit; }
      if (gone) out++;
    }
    expect(out / 1000).toBeGreaterThan(0.02);
    expect(out / 1000).toBeLessThan(0.07);
  });
  it("luck: a steady gain is not, a coin is", () => {
    const r = dice(7);
    expect(luckOf(Array.from({ length: 250 }, () => (r() < 0.65 ? 100 : -100)))).toBeLessThan(0.001);
    expect(luckOf(Array.from({ length: 250 }, () => (r() < 0.5 ? 100 : -100)))).toBeGreaterThan(0.02);
    expect(luckOf(Array(250).fill(0) as number[])).toBe(1);
  });
});

describe("where ideas come from", () => {
  const op = (o: Partial<Seen>): Seen => ({ hour: 10, climate: ["calmo", "lateral"], reais: 10, why: "alvo", ...o });
  const rule = FROZEN.rules[8]; // WDO, short target
  const many = (n: number, o: Partial<Seen>) => Array.from({ length: n }, (_, i) => op({ ...o, reais: (o.reais ?? 10) + (i % 5) }));
  it("a part of the day that lost: enter only in the rest, with the numbers in the motive", () => {
    const all = candidates(rule, [...many(60, { reais: 20 }), ...many(40, { hour: 15, reais: -30 })]);
    const best = all.filter((x) => x.change.piece === "horario").sort((a, b) => b.score - a.score)[0]!;
    expect(best.change).toEqual({ piece: "horario", from: 9, until: 11 });
    expect(best.why).toBe("No que já passou, fora desse horário a regra perdeu R$ 28 por operação, em 40; dentro dele, ganhou R$ 22, em 60.");
  });
  it("a kind of market that lost", () => {
    const [x] = candidates(rule, [...many(60, { reais: 20 }), ...many(40, { climate: ["agitado", "lateral"], reais: -30 })]).filter((c) => c.change.piece === "mercado");
    expect(x!.change).toEqual({ piece: "mercado", kind: "calmo" });
  });
  it("many stops ask for a farther one, and few for a closer one", () => {
    const stops = (share: number) => candidates(rule, [...many(100 * share, { why: "stop", reais: -10 }), ...many(100 * (1 - share), {})]).flatMap((c) => (c.change.piece === "stop" ? [c.change.times] : []));
    expect(stops(0.6)).toEqual([1.5, 2]);
    expect(stops(0.2)).toEqual([0.75, 0.5]);
    expect(stops(0.45)).toEqual([]);
  });
  it("targets reached often ask for more, and trades that end by the clock for less", () => {
    const exits = (why: Seen["why"]) => candidates(rule, [...many(50, { why }), ...many(50, { why: "stop" })]).flatMap((c) => (c.change.piece === "saida" ? [c.change.target] : []));
    expect(exits("alvo")).toEqual(["longo", "surf"]);
    expect(exits("fechamento")).toEqual(["lucro50", "lucro30", "lucro20"]);
  });
  it("nothing with a few trades", () => expect(candidates(rule, many(49, { why: "stop", reais: -10 }))).toEqual([]));

  it("each week, at most five, one per rule, of different pieces, and never the same twice", () => {
    const seen = new Map(FROZEN.rules.map((r) => [r.method as string, [...many(60, { reais: 20 }), ...many(60, { hour: 15, climate: ["agitado", "tendencia"], reais: -30, why: "stop" })]]));
    const first = weekly(seen, new Set());
    expect(first).toHaveLength(5);
    expect(new Set(first.map((x) => x.rule.method)).size).toBe(5);
    expect(new Set(first.slice(0, 3).map((x) => x.change.piece)).size).toBe(3);
    const second = weekly(seen, new Set(first.map((x) => x.id)));
    expect(second.some((x) => first.some((y) => y.id === x.id))).toBe(false);
  });
});

describe("ideas from the talk", () => {
  const say = (id: string, by = "Claude", date = "2027-01-05"): Suggestion => ({ id, by, date, why: "Ganhou mais assim." });
  const ids = (all: Suggestion[], tried: string[] = []) => heard(all, new Set(tried), "2027-01-11").map((x) => x.id);

  it("two at the most, one per rule: what more AIs suggested first, then what was said first", () => {
    const all = [say("engolfo-manha~s2"), say("macd-manha~h9-11"), say("engolfo-manha~magitado"), say("varrida-queda~mcalmo"), say("varrida-queda~mcalmo", "GLM")];
    expect(ids(all)).toEqual(["varrida-queda~mcalmo", "engolfo-manha~s2"]);
    expect(heard(all, new Set(), "2027-01-11")[0]).toMatchObject({ why: "Claude, na conversa do pregão de 05/01/2027: “Ganhou mais assim.”", from: { by: ["Claude", "GLM"], date: "2027-01-05" } });
  });
  it("only what the search could try: known rules, listed pieces, another exit, never twice, and not for long", () => {
    expect(ids([say("nada~s2"), say("engolfo-manha~s9"), say("engolfo-manha"), say("engolfo-manha~s2~s2"), say(`engolfo-manha~t${FROZEN.rules.find((r) => r.method === "engolfo-manha")!.target}`), say("macd-manha~s2", "Claude", "2026-12-20")])).toEqual([]);
    expect(ids([say("engolfo-manha~s2")], ["engolfo-manha~s2"])).toEqual([]);
  });
  it("inside the five of the week, and the measured ones go first", () => {
    const seen = new Map(FROZEN.rules.map((r) => [r.method as string, [...Array.from({ length: 60 }, (): Seen => ({ hour: 10, climate: [], reais: 20, why: "alvo" })), ...Array.from({ length: 60 }, (): Seen => ({ hour: 15, climate: [], reais: -30, why: "stop" }))]]));
    const talked = heard([say("engolfo-manha~mcalmo"), say("macd-manha~mcalmo")], new Set(), "2027-01-11");
    const found = weekly(seen, new Set(), talked);
    expect(found).toHaveLength(3);
    expect(found.some((x) => talked.some((y) => y.rule === x.rule))).toBe(false);
    expect(inTurn(found, talked)).toEqual([found[0], talked[0], found[1], talked[1], found[2]]);
  });
  it("the search never makes a change that is not on the list", () => {
    const codes = new Set(MENU.map(codeOf));
    for (const why of ["stop", "alvo", "tempo"] as const) for (const r of FROZEN.rules)
      for (const x of candidates(r, Array.from({ length: 120 }, (_, i): Seen => ({ hour: i % 2 ? 10 : 15, climate: i % 2 ? ["calmo", "lateral"] : ["agitado", "tendencia"], reais: i % 2 ? 20 : -30, why })))) expect(codes).toContain(codeOf(x.change));
  });
});

/** Nights with made-up results: the diary and the ideas' own days are written by hand. */
class Scene {
  store: LearnStore;
  constructor(readonly path = ":memory:") { this.store = new LearnStore(path); }
  diary: DiaryDay[] = [];
  retired: string[] = [];
  days(n: number, reais: (method: string, i: number) => number[] = () => []) {
    this.diary = NEW.slice(0, n).flatMap((date, i) => (["WIN", "WDO"] as const).map((asset): DiaryDay => ({ asset, date, state: "ok", example: false, joined: true, source: "negocios", skippedCost: 0, reactions: null, entries: FROZEN.rules.filter((r) => r.asset === asset).flatMap((r) => reais(r.method, i).map((x) => entry(r.method, date, x))) })));
  }
  stage(id: string, n: number, reais: (i: number) => number[], o: Partial<Idea> = {}) {
    if (this.store.add(idea(id, o), "x")) this.store.note({ id, what: "triagem", date: "2026-12-30", passed: true, reasons: [] }, "x");
    NEW.slice(0, n).forEach((d, i) => this.store.play(id, session(id, d, reais(i)), "x"));
  }
  /** Without files, nothing is played and no idea is born. */
  night = () => learn({ dir: "/nonexistent", diary: this.diary, store: this.store, candles: null, retired: this.retired, hidden: null, now: Date.now(), log: () => {} });
  what = (id: string) => this.store.events().filter((e) => e.id === id).map((e) => e.what);
}
const steady = (i: number) => [i % 4 ? 30 : -40];

describe("up and down", () => {
  it("a good one waits for a vacancy, and only a retirement opens one", () => {
    const s = new Scene();
    s.days(70);
    s.stage("engolfo-manha~s2", 70, steady);
    expect(s.night()).toEqual(["Engolfo de manhã, stop 2 vezes: passou no estágio e espera uma vaga no mini índice."].map(() => expect.stringContaining("passou no estágio e espera uma vaga no mini índice")));
    expect(s.what("engolfo-manha~s2")).toEqual(["triagem", "estagio"]);
    expect(s.night()).toEqual([]);
    s.retired = ["recuo-dia-estreito"];
    expect(s.night()).toEqual([expect.stringContaining("entrou no time do mini índice")]);
    expect(s.store.team()).toEqual([{ after: NEW[69], rule: { method: "engolfo-manha~s2", asset: "WIN", minutes: 5, target: "curto", watch: false, fall: expect.any(Number) as number } }]);
  });
  it("a vacancy of one asset is not for the other: the mini dollar has three, the mini index none", () => {
    const s = new Scene();
    s.days(70);
    for (const id of ["engolfo-manha~s2", "varrida-queda~s2"]) s.stage(id, 70, steady);
    for (const id of ["macd-topo~s2", "di-contra~s2", "macd-manha~s2", "ifr2-topo~s2"]) s.stage(id, 70, steady, { asset: "WDO" });
    s.night();
    expect(s.store.team().map((t) => t.rule.method)).toEqual(["macd-topo~s2", "di-contra~s2", "macd-manha~s2"]);
  });
  it("a rule that fell over its limit in the diary leaves a vacancy even if the live screen never ran", () => {
    const s = new Scene();
    s.days(70, (m, i) => (m === "recuo-dia-estreito" && i < 20 ? [-100] : []));
    s.stage("engolfo-manha~s2", 70, steady);
    s.night();
    expect(s.store.team()).toHaveLength(1);
  });
  it("one that fails on new days leaves, with the reason", () => {
    const s = new Scene();
    s.days(70);
    s.stage("engolfo-manha~s2", 70, () => [-10]);
    expect(s.night()).toEqual([expect.stringContaining("saiu do estágio: não deu lucro com o dobro dos custos")]);
    expect(learnReport(s.store, s.diary, s.retired).ideas[0]).toMatchObject({ phase: "reprovada", trades: 70, path: [{ what: "triagem", passed: true }, { what: "estagio", passed: false, reasons: ["não deu lucro com o dobro dos custos", "ganhou de só 0% das entradas aleatórias (mínimo: 95%)"], numbers: { trades: 60 } }] });
  });
  it("in the team, only what it does after going in counts: for its fall and for its verdicts", () => {
    const s = new Scene();
    s.retired = ["recuo-dia-estreito"];
    s.days(70);
    s.stage("engolfo-manha~s2", 70, steady);
    s.night();
    const { fall } = s.store.team()[0]!.rule;
    const after = Math.ceil(fall / 200) + 1;
    s.days(70 + after);
    s.stage("engolfo-manha~s2", 70 + after, (i) => [i < 70 ? 0 : -200]);
    expect(s.night()).toEqual([expect.stringContaining("saiu do time")]);
    expect(s.what("engolfo-manha~s2")).toEqual(["triagem", "estagio", "titular", "saida"]);
    // Its place is free again.
    s.stage("varrida-queda~s2", 70, steady);
    s.night();
    expect(s.store.team()).toHaveLength(2);
    expect(learnReport(s.store, s.diary, s.retired).places.team.WIN).toEqual({ used: 3, of: 3 });
  });
  it("verdicts come only at 250, 500 and 750 sessions in the team, once each", () => {
    const s = new Scene();
    s.retired = ["recuo-dia-estreito"];
    s.days(70);
    s.stage("engolfo-manha~s2", 70, steady);
    s.night();
    s.stage("engolfo-manha~s2", 70 + 249, steady);
    s.days(70 + 249);
    s.night();
    expect(s.what("engolfo-manha~s2")).toEqual(["triagem", "estagio", "titular"]);
    s.stage("engolfo-manha~s2", 70 + 260, steady);
    s.days(70 + 260);
    s.night();
    s.night();
    expect(s.what("engolfo-manha~s2")).toEqual(["triagem", "estagio", "titular", "veredito250"]);
    const r = learnReport(s.store, s.diary, s.retired);
    expect(r.ideas[0]).toMatchObject({ phase: "comprovada", inTeam: 260 });
  });
  it("those that came first are judged by group, and a market without any is not judged", () => {
    const s = new Scene();
    s.days(255, (m, i) => (m === "engolfo-manha" ? steady(i) : m === "macd-manha" ? [i % 2 ? 50 : -50] : m === "macd-topo" ? [500] : []));
    const said = s.night();
    expect(said).toEqual([expect.stringContaining("comprovado")]);
    expect(s.store.events().map((e) => [e.id, e.what, e.passed])).toEqual([["WIN", "veredito250", true]]);
  });
  it("cannot be rewritten, not even by hand", () => {
    const s = new Scene(join(mkdtempSync(join(tmpdir(), "learn-")), "sinais.sqlite"));
    s.stage("engolfo-manha~s2", 1, steady);
    const db = new DatabaseSync(s.path);
    for (const t of ["learn_ideas", "learn_events", "learn_days"]) for (const sql of [`DELETE FROM ${t}`, `UPDATE ${t} SET body = '{}'`]) expect(() => db.exec(sql), sql).toThrow(/não apaga/);
    db.close();
  });
  it("tells the team what its own did since it went in, beside the diary", () => {
    const s = new Scene();
    s.retired = ["recuo-dia-estreito"];
    s.days(70);
    s.stage("engolfo-manha~s2", 70, steady);
    s.night();
    s.stage("engolfo-manha~s2", 72, steady);
    s.days(72, (m) => (m === "macd-manha" ? [1] : []));
    const all = s.store.joined(s.diary).flatMap((d) => d.entries.filter((e) => e.method === "engolfo-manha~s2").map((e) => [d.asset, e.trade.date]));
    expect(all).toEqual([["WIN", NEW[70]], ["WIN", NEW[71]]]);
  });
});

describe("without any edge", () => {
  it("the whole way, from the stage to the verdicts, almost never says that something is proven", () => {
    const r = dice(11);
    let [stage, team, proven] = [0, 0, 0];
    // Two years, sixty times: six ideas at once, with nothing but the costs against them.
    for (let world = 0; world < 60; world++) {
      const s = new Scene();
      s.retired = ["recuo-dia-estreito", "engolfo-manha", "varrida-queda"];
      s.days(520);
      for (const p of ["engolfo-manha", "varrida-queda", "vwap-contra", "di-meio-dia", "repique-21", "ifr3-topo"]) {
        const all = NEW.slice(0, 520).map((d) => ({ date: d, x: r() < 0.6 ? [(r() < 0.5 ? 100 : -100) - 3.5] : [] }));
        s.store.add(idea(`${p}~s2`), "x");
        s.store.note({ id: `${p}~s2`, what: "triagem", date: "2026-12-30", passed: true, reasons: [] }, "x");
        // Judged long before the 130th session: later ones need no random versions.
        for (const [i, { date, x }] of all.entries()) s.store.play(`${p}~s2`, { date, entries: x.map((v) => entry(p, date, v)), chance: x.length && i < 130 ? Array.from({ length: 200 }, () => (r() < 0.5 ? 100 : -100) - 3.5) : [] }, "x");
        stage++;
      }
      s.night();
      team += s.store.team().length;
      if (s.store.events().some((e) => e.what.startsWith("veredito") && e.passed && e.id.includes("~"))) proven++;
    }
    expect(stage).toBe(360);
    expect(team / stage).toBeLessThan(0.09);
    expect(proven / 60).toBeLessThan(0.05);
  });
});

describe("a night with B3's trades", () => {
  const dir = mkdtempSync(join(tmpdir(), "learn-real-"));
  const DAYS = sessions("2026-12-17", 16); // until 11/01, inside one contract of each… but the mini dollar's
  let diary: DiaryDay[];
  beforeAll(() => {
    mkdirSync(join(dir, "negocios"));
    for (const date of DAYS) for (const a of ["WIN", "WDO"] as const) { const t = ticks(a, date); writeFileSync(join(dir, "negocios", `${t.symbol}_${date}.gz`), pack(t)); }
    const book = new DiaryStore(":memory:");
    updateDiary({ dir, store: book, candles: null, now: b3Time(DAYS.at(-1)!, "22:00") + 30 * 86_400_000, log: () => {} });
    diary = book.days().filter((d) => d.state === "ok");
    book.close();
  });
  const night = (store: LearnStore, days = diary) => learn({ dir, diary: days, store, candles: null, retired: [], hidden: null, now: b3Time(DAYS.at(-1)!, "22:00"), log: () => {} });

  it("plays the ideas in stage on the new sessions as the diary plays the rules", () => {
    const store = new LearnStore(":memory:");
    const rule = FROZEN.rules[0]; // all of its trades are inside these hours
    const id = `${rule.method}~h9-18`;
    store.add(idea(id, { seen: "2026-12-28", change: { piece: "horario", from: 9, until: 18 } }), "x");
    store.note({ id, what: "triagem", date: "2026-12-28", passed: true, reasons: [] }, "x");
    night(store);
    const mine = store.sessions(id);
    const counted = diary.filter((d) => d.asset === "WIN" && !d.example);
    expect(mine.map((s) => s.date)).toEqual(counted.map((d) => d.date));
    expect(mine.length).toBeGreaterThan(3);
    expect(mine.map((s) => s.entries.map((e) => [e.signalAt, e.trade]))).toEqual(counted.map((d) => d.entries.filter((e) => e.method === rule.method).map((e) => [e.signalAt, e.trade])));
    for (const s of mine) expect(s.chance).toHaveLength(s.entries.length ? 200 : 0);
  });
  it("tests what the talk suggested as any other idea: on the past first, and later only on sessions that came after", () => {
    const store = new LearnStore(":memory:");
    const id = "engolfo-manha~h9-14";
    learn({ dir, diary, store, candles: null, retired: [], hidden: null, now: b3Time(DAYS.at(-1)!, "22:00"), log: () => {}, suggested: [{ id, by: "Claude", date: DAYS.at(-2)!, why: "Porque sim." }] });
    expect(store.ideas().find((x) => x.id === id)).toMatchObject({ from: { by: ["Claude"], date: DAYS.at(-2) }, seen: diary.at(-1)!.date, why: expect.stringContaining("Porque sim.") as string });
    expect(store.events().filter((e) => e.id === id)).toMatchObject([{ what: "triagem" }]);
    expect(store.sessions(id)).toEqual([]);
    expect(store.ideas().length).toBeLessThanOrEqual(5);
    expect(learnReport(store, diary, []).ideas.find((x) => x.id === id)!.from).toEqual({ by: ["Claude"], date: DAYS.at(-2) });
  });
  it("looks for ideas once a week, writes the motive before the test, and keeps every attempt", () => {
    const store = new LearnStore(":memory:");
    const ideas = () => store.ideas();
    night(store);
    expect(store.lastWeek()).toBe("2027-01-11");
    const n = ideas().length;
    expect(n).toBeLessThanOrEqual(5);
    for (const x of ideas()) expect(store.events().filter((e) => e.id === x.id)).toMatchObject([{ what: "triagem" }]);
    night(store);
    expect(ideas()).toHaveLength(n);
  });
});
