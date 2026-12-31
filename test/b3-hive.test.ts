import { mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BrainError } from "../src/brains/llm.js";
import { b3Time } from "../src/b3/calendar.js";
import { checkedBy, ideaId, lessonId, type Check } from "../src/b3/hive/checks.js";
import { checksOf, ideaOf, mostOf, questionOf, speechOf, strange, type Told, type Topic } from "../src/b3/hive/council.js";
import { factsOf, type Past } from "../src/b3/hive/facts.js";
import { Hive } from "../src/b3/hive/hive.js";
import { suggestionsOf } from "../src/b3/hive/ideas.js";
import { notesOf } from "../src/b3/hive/notes.js";
import { voiceOf } from "../src/b3/hive/voices.js";
import type { Who } from "../src/b3/opinion/brains.js";
import type { DiaryDay, Entry } from "../src/b3/scalp/diary-store.js";
import type { Climate } from "../src/b3/scalp/change.js";
import type { Asset } from "../src/b3/scalp/download.js";
import { FROZEN } from "../src/b3/scalp/frozen.js";
import type { Kind, Reaction } from "../src/b3/scalp/reactions.js";

const [D0, D1, D2] = ["2026-12-28", "2027-01-04", "2027-01-05"] as const;
const MIN = 60_000;

const entry = (method: string, date: string, time: string, side: 1 | -1, points: number, markers: Entry["markers"] = {}): Entry => {
  const signalAt = b3Time(date, time);
  const reais = points * 0.2 - 0.5;
  return { method, signalAt, reais2x: reais, markers, trade: { date, side, in: signalAt, out: signalAt + MIN, entry: 170_000, exit: 170_000 + side * points, points, reais, why: points > 0 ? "alvo" : "stop" } };
};
const reaction = (kind: Kind, date: string, points: number | null): Reaction => ({ kind, at: b3Time(date, "10:00"), side: 1, price: 1, after: { 1: 0, 5: 0, 15: points, 30: 0 } });
const day = (date: string, entries: Entry[] = [], more: Partial<DiaryDay> = {}): DiaryDay => ({ asset: "WIN", date, state: "ok", example: date < FROZEN.from, joined: true, source: "negocios", skippedCost: 0, reactions: null, entries, ...more });
const past = (days: DiaryDay[], more: Partial<Past> = {}): Past => ({ days, rules: FROZEN.rules, retired: [], ideas: [], events: [], alerts: [], ...more });
const [MOLA, AURORA, FAISCA] = ["recuo-dia-estreito", "engolfo-manha", "varrida-queda"] as const;
const factOf = (p: Past, method: string, until?: string) => factsOf(p, until).bees.find((b) => b.method === method)!;

describe("what the hive remembers", () => {
  it("adds up each bee, and splits its trades by what came with them", () => {
    const p = past([day(D1, [entry(MOLA, D1, "10:00", 1, 200, { saldo5: 0.2, "volume-hora": 0.5 }), entry(MOLA, D1, "15:00", -1, -100, { saldo5: -0.1, "volume-hora": null })])]);
    const b = factOf(p, MOLA);
    expect(b).toMatchObject({ phase: "time", trades: 2, won: 1, points: 100 });
    expect(b.reais).toBeCloseTo(19);
    expect(b.sights.agressores).toMatchObject({ yes: { trades: 1, won: 1 }, no: { trades: 1, won: 0 } });
    expect(b.sights.volume).toMatchObject({ yes: { trades: 0 }, no: { trades: 1 } });
    expect(b.sights.hora).toMatchObject({ yes: { trades: 1, points: 200 }, no: { trades: 1, points: -100 } });
  });

  it("never adds the days before the count to the ones that count", () => {
    const days = [day(D0, [entry(MOLA, D0, "10:00", 1, 500)]), day(D1, [entry(MOLA, D1, "10:00", 1, -50)])];
    expect(factsOf(past(days.slice(0, 1)))).toMatchObject({ rehearsal: true, until: D0, sessions: { WIN: 1, WDO: 0 } });
    expect(factsOf(past(days))).toMatchObject({ rehearsal: false, sessions: { WIN: 1 } });
    expect(factOf(past(days), MOLA)).toMatchObject({ trades: 1, points: -50 });
  });

  it("knows at the end of a day only what had happened until then", () => {
    const p = past([day(D1, [entry(MOLA, D1, "10:00", 1, 100)]), day(D2, [entry(MOLA, D2, "10:00", 1, 100)])]);
    expect(factOf(p, MOLA, D1).trades).toBe(1);
    expect(notesOf(D1, p)).toEqual(notesOf(D1, past(p.days.slice(0, 1))));
  });

  it("leaves out days without data, and patterns whose price later is not known", () => {
    const f = factsOf(past([day(D1, [], { reactions: [reaction("absorcao", D1, 50), reaction("absorcao", D1, -20), reaction("absorcao", D1, null)] }), day(D2, [], { state: "sem dados" })]));
    expect(f.sessions.WIN).toBe(1);
    expect(f.patterns).toMatchObject([{ kind: "absorcao", asset: "WIN", n: 2, won: 1, points: 30 }]);
  });

  it("says who is retired, by the owner or by its losses", () => {
    expect(factOf(past([]), "macd-contra").phase).toBe("aposentada");
    expect(factOf(past([], { retired: [MOLA] }), MOLA).phase).toBe("aposentada");
    expect(factOf(past([]), "macd-topo").phase).toBe("treino");
  });
});

describe("what the bees tell each other", () => {
  it("in points, gross reais and net, with the contracts", () => {
    const [note] = notesOf(D1, past([day(D1, [entry(MOLA, D1, "10:00", 1, 200, { saldo5: 0.2 }), entry(MOLA, D1, "15:00", -1, -50, { saldo5: -0.2 })])]));
    expect(note).toMatchObject({ from: MOLA, to: null });
    expect(note!.text).toBe("Fiz 2 operações no mini índice, com 1 contrato: +150 pontos, +R$ 30,00 brutos e +R$ 29,00 com as taxas. Compra, saída no alvo: +200. Venda, saída no stop: −50. Os agressores estavam a meu favor em 1 de 2. Ainda é pouco para concluir.");
  });

  it("says what the market was like, and what each kind gave so far", () => {
    const at = (date: string, time: string, points: number, climate?: Climate[]) => ({ ...entry(MOLA, date, time, 1, points), ...(climate && { climate }) });
    const p = past([day(D1, [at(D1, "10:00", 100, ["agitado", "tendencia"]), at(D1, "15:00", -50, ["calmo", "tendencia"]), at(D1, "16:00", -50)]), day(D2, [at(D2, "10:00", 100, ["calmo", "lateral"])])]);
    expect(notesOf(D1, p)[0]!.text).toContain("O mercado estava agitado em 1 de 2 e em tendência quando entrei.");
    const text = notesOf(D2, p)[0]!.text;
    expect(text).toContain("O mercado estava calmo e de lado quando entrei.");
    expect(text).not.toContain("Com o mercado");
    const many = past([day(D1, Array.from({ length: 29 }, () => at(D1, "10:00", 100, ["agitado", "tendencia"]))), p.days[1]!]);
    expect(notesOf(D2, many)[0]!.text).toContain("Com o mercado agitado ganhei 29 de 29; calmo, 1 de 1. Com o mercado em tendência ganhei 29 de 29; de lado, 1 de 1.");
    expect(factOf(p, MOLA).sights).toMatchObject({ agitado: { yes: { trades: 1 }, no: { trades: 2 } }, tendencia: { yes: { trades: 2, won: 1 }, no: { trades: 1 } } });
    // The one from before this was written down says nothing about it.
    expect(notesOf(D1, past([day(D1, [at(D1, "10:00", 100)])]))[0]!.text).not.toContain("O mercado estava");
  });

  it("answers the one that went in just before, and only it", () => {
    const talk = (gap: string, side: 1 | -1) => notesOf(D1, past([day(D1, [entry(MOLA, D1, "10:00", 1, 100), entry(AURORA, D1, gap, side, -100)])])).filter((n) => n.to);
    expect(talk("10:12", -1)).toMatchObject([{ from: AURORA, to: MOLA, text: "Entrei 12 minutos depois de você, do lado contrário. Eu fiz −100 pontos e você, +100." }]);
    expect(talk("10:00", 1)[0]!.text).toContain("junto com você, do mesmo lado. Contam quase como uma aposta só");
    expect(talk("10:31", 1)).toEqual([]);
  });

  it("tells who was quiet, what the aggressors did, and the news stops that touch the minis", () => {
    const alert = { at: b3Time(D1, "11:00"), until: 0, topic: "juros", name: "Juros", why: "Reuters e CNBC deram a notícia.", sources: [], after: { WIN: -0.0021 } };
    const p = past([day(D0, [], { reactions: [reaction("absorcao", D0, 5)] }), day(D1, [entry(MOLA, D1, "10:00", 1, 100)], { reactions: [reaction("absorcao", D1, 5), reaction("absorcao", D1, -5)] })], { alerts: [{ ...alert, markets: ["WIN", "XAU"] }, { ...alert, at: alert.at + 1, markets: ["XAU"] }] });
    const all = notesOf(D1, p);
    expect(all.find((n) => n.from === "colmeia")!.text).toBe("Sem sinal no mini índice: do time, Aurora e Faísca; 9 em treino.");
    expect(all.find((n) => n.from === "agressores")!.text).toBe("O que mais apareceu no mini índice foi Absorção: 2 vezes. Quinze minutos depois, o preço foi para o lado esperado em 1.");
    expect(all.filter((n) => n.from === "noticias").map((n) => n.text)).toEqual(["Avisei: Juros. Reuters e CNBC deram a notícia. Ninguém entrou por 15 minutos. Nesse tempo o preço andou: mini índice −0,21%."]);
  });

  it("tells what became of an idea, on the day it happened", () => {
    const idea = { id: `${MOLA}~s2`, parent: MOLA, change: { piece: "stop", times: 2 } as const, asset: "WIN" as Asset, minutes: 5 as const, target: "curto" as const, why: "", week: D1, seen: D1 };
    const p = past([day(D1), day(D2)], { ideas: [idea], events: [{ id: idea.id, what: "triagem", date: D1, passed: false, reasons: ["Perde com o dobro dos custos."] }] });
    expect(notesOf(D1, p).find((n) => n.from === MOLA)!.text).toBe("Minha ideia (stop 2 vezes) foi reprovada nos dados antigos. Perde com o dobro dos custos.");
    expect(notesOf(D2, p).some((n) => n.from === MOLA)).toBe(false);
  });

  it("no two notes of a day share an id", () => {
    const entries = [MOLA, AURORA, FAISCA].map((m, i) => entry(m, D1, `10:0${i}`, 1, 100));
    const ids = notesOf(D1, past([day(D1, entries), day(D1, [], { asset: "WDO" })])).map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

const told = (text: string, more: Partial<Told> = {}): Told => ({ to: null, text, lesson: null, idea: null, bees: [], checks: [], model: "m", usd: 0.02, ...more });
const yes = (id: string, why = "Os dados mostram isso."): Check => ({ id, agree: true, why });
const no = (id: string, why = "A Aurora mostra o contrário."): Check => ({ id, agree: false, why });
function setup(answers: Partial<Record<Who, Told | Error>>, { days = [day(D1, [entry(MOLA, D1, "10:00", 1, 100)]), day(D1, [], { asset: "WDO" })], path = ":memory:", most = 0.1, chosen = () => null, ideas = {} }: { days?: DiaryDay[]; path?: string; most?: number; chosen?: (m: string) => Who | null; ideas?: Partial<Past> } = {}) {
  const s = {
    now: b3Time(D1, "21:30"), days, stamp: "1", answers, asked: [] as Array<[Who, Topic]>, logs: [] as string[],
    open: () => new Hive({
      path, now: () => s.now, stamp: () => s.stamp, past: () => past(s.days, ideas), chosen, key: (w) => (s.answers[w] ? "chave" : null), most: () => most, log: (x) => s.logs.push(x),
      ask: async (w, _key, t) => {
        s.asked.push([w, t]);
        const a = s.answers[w]!;
        if (a instanceof Error) throw a;
        return a;
      },
    }),
    hive: null as unknown as Hive,
    async go(minutes = 2) {
      s.now += minutes * MIN;
      s.hive.tick();
      await s.hive.idle();
      return s.hive.view();
    },
  };
  s.hive = s.open();
  return s;
}

describe("the talk of the AIs", () => {
  it("spends nothing until the owner picks a ceiling", async () => {
    const s = setup({ claude: told("Oi.") });
    expect((await s.go()).ai).toMatchObject({ ceiling: 0, state: "desligada" });
    expect(s.asked).toEqual([]);
    expect(s.hive.setCeiling(3)).toBe(false);
    expect(s.hive.setCeiling(1)).toBe(true);
    await s.hive.idle();
    expect(s.asked).toHaveLength(1);
  });

  it("goes in turns: each hears those before it, and then all answer once", async () => {
    const s = setup({ claude: told("Um."), openai: told("Dois."), kimi: told("Três.") });
    s.hive.setCeiling(2);
    const v = await s.go();
    expect(s.asked.map(([, t]) => [t.round, t.said.length])).toEqual([[1, 0], [1, 1], [1, 2], [2, 3], [2, 4], [2, 5]]);
    expect(new Set(s.asked.slice(0, 3).map(([w]) => w))).toEqual(new Set(["claude", "openai", "kimi"]));
    expect(v.ai).toMatchObject({ state: "pronta", today: { n: 6 } });
    expect(v.talks[0]!.messages.filter((m) => m.kind === "opiniao")).toHaveLength(6);
    await s.go();
    expect(s.asked).toHaveLength(6);
  });

  it("alone it speaks once, for there is nobody to answer", async () => {
    const s = setup({ claude: told("Um.") });
    s.hive.setCeiling(1);
    expect((await s.go()).ai.state).toBe("pronta");
    expect(s.asked).toHaveLength(1);
  });

  it("does not start a question that could pass the ceiling, and goes on the next day", async () => {
    const s = setup({ claude: told("Um.", { usd: 0.1 }), openai: told("Dois.", { usd: 0.1 }) });
    s.hive.setCeiling(0.25);
    expect((await s.go()).ai.state).toBe("teto");
    expect(s.asked).toHaveLength(2);
    expect((await s.go(24 * 60)).ai.state).toBe("pronta");
    expect(s.asked).toHaveLength(4);
  });

  it("counts an answer that got lost as the most it may have cost, and a refused one as nothing", async () => {
    const lost = setup({ claude: new Error("tempo") }, { most: 0.2 });
    lost.hive.setCeiling(0.25);
    expect((await lost.go()).ai).toMatchObject({ state: "pronta", today: { n: 0, usd: 0 }, brains: [{ error: expect.stringContaining("não respondeu") }, {}, {}, {}] });
    lost.hive.retry();
    await lost.hive.idle();
    expect(lost.asked).toHaveLength(1);
    expect(lost.hive.view().ai.state).toBe("teto");

    const refused = setup({ claude: new BrainError("claude", 401, "") }, { most: 0.2 });
    refused.hive.setCeiling(0.25);
    await refused.go();
    refused.answers.claude = told("Um.");
    refused.hive.retry();
    await refused.hive.idle();
    expect(refused.hive.view().ai).toMatchObject({ state: "pronta", today: { n: 1 }, brains: [{ error: null }, {}, {}, {}] });
  });

  it("waits for the other asset, but not forever, and leaves old sessions alone", async () => {
    const s = setup({ claude: told("Um.") }, { days: [day(D1)] });
    s.hive.setCeiling(1);
    expect((await s.go()).ai.state).toBe("esperando");
    expect((await s.go(31)).ai.state).toBe("pronta");
    const old = setup({ claude: told("Um.") });
    old.hive.setCeiling(1);
    expect((await old.go(6 * 24 * 60)).ai.state).toBe("antigo");
    expect(old.asked).toEqual([]);
  });

  it("remembers the lessons and what was said after closing, and gives them to the next session", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "hive-")), "colmeia.sqlite");
    const s = setup({ claude: told("Um.", { lesson: "Vale ver a Mola de manhã." }), openai: told("Dois.", { checks: [yes(lessonId("claude", null))] }) }, { path });
    s.hive.setCeiling(1);
    await s.go();
    s.hive.stop();
    s.hive = s.open();
    s.days = [...s.days, day(D2), day(D2, [], { asset: "WDO" })];
    s.now = b3Time(D2, "21:30");
    const v = await s.go();
    expect(s.asked.find(([, t]) => t.date === D2)![1]).toMatchObject({ lessons: [{ date: D1, brain: "claude", text: "Vale ver a Mola de manhã.", state: "confirmada" }] });
    expect(v.talks.map((t) => t.date)).toEqual([D2, D1]);
    expect(v.talks[1]!.messages).toContainEqual(expect.objectContaining({ from: "claude", kind: "opiniao", text: "Um." }));
  });

  it("marks the numbers that were not in the data", async () => {
    const s = setup({ claude: told("A Mola fez 100 pontos e acerta 73% das vezes.") });
    s.hive.setCeiling(1);
    expect((await s.go()).talks[0]!.messages.at(-1)!.strange).toEqual(["73"]);
    expect(strange("Foram 1.234,5 pontos, R$ 30,00 e 2 vezes.", '{"a":1234.5,"b":"R$ 30,00"}')).toEqual([]);
    expect(strange("Foram 1.234 vezes e 88.", '{"a":1234}')).toEqual(["88"]);
  });

  it("keeps running when a session cannot be read", async () => {
    const s = setup({});
    s.days = null as never;
    await s.go();
    expect(s.logs[0]).toContain("A colmeia falhou");
    s.days = [day(D1)];
    expect((await s.go()).talks).toHaveLength(1);
  });
});

describe("the AIs check each other", () => {
  const [CLAUDE, OF_MOLA] = [lessonId("claude", null), lessonId("claude", MOLA)];
  const many = [day(D1, Array.from({ length: 30 }, () => entry(MOLA, D1, "10:00", 1, 100))), day(D1, [], { asset: "WDO" })];
  const chosen = (): Who => "claude";
  const teacher = told("Um.", { lesson: "Ver a manhã.", idea: { id: `${MOLA}~magitado`, why: "Ganhou 30 de 30." }, bees: [{ method: MOLA, text: "Ganhei.", lesson: "Olhar a manhã." }] });

  it("needs more of the others to agree than to disagree", () => {
    const by = (...agree: boolean[]) => checkedBy("x", agree.map((a, i) => ({ brain: (["openai", "kimi", "zai"] as const)[i]!, checks: [a ? yes("x") : no("x")] }))).state;
    expect([by(), by(true), by(false), by(true, false), by(true, true, false), by(true, false, false)]).toEqual(["espera", "confirmada", "contestada", "contestada", "confirmada", "contestada"]);
  });

  it("asks in the second round, about the first, and never about one's own", async () => {
    const s = setup({ claude: teacher, openai: told("Dois.") }, { days: many, chosen });
    s.hive.setCeiling(2);
    await s.go();
    const asked = (w: Who, round: number) => s.asked.find(([x, t]) => x === w && t.round === round)![1];
    expect(s.asked.filter(([, t]) => t.round === 1).every(([, t]) => t.check.length === 0)).toBe(true);
    expect(asked("openai", 2).check.map((c) => c.id).sort()).toEqual([ideaId("claude"), CLAUDE, OF_MOLA].sort());
    expect(asked("claude", 2).check).toEqual([]);
    const { conferir } = JSON.parse(questionOf("openai", asked("openai", 2)).user) as { conferir: Array<{ codigo: string; tipo: string }> };
    expect(conferir.map((c) => c.codigo)).toEqual(["c1", "c2", "c3"]);
    expect(checksOf([{ code: "C2", agree: false, why: "Não." }, { code: "c2", agree: true, why: "Sim." }, { code: "c9", agree: true, why: "?" }], asked("openai", 2))).toEqual([{ id: asked("openai", 2).check[1]!.id, agree: false, why: "Não." }]);
  });

  it("keeps the confirmed for later sessions, and shows the contested without passing it on or testing it", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "hive-")), "colmeia.sqlite");
    const s = setup({ claude: teacher, openai: told("Dois.", { checks: [yes(OF_MOLA), no(CLAUDE), no(ideaId("claude"))] }) }, { days: many, chosen, path });
    s.hive.setCeiling(2);
    const v = await s.go();
    expect(v.lessons.map((l) => [l.text, l.state, l.checks.map((c) => c.brain)])).toEqual(expect.arrayContaining([["Olhar a manhã.", "confirmada", ["openai"]], ["Ver a manhã.", "contestada", ["openai"]]]));
    expect(v.lessons).toHaveLength(2);
    expect(v.talks[0]!.messages.find((m) => m.idea)!.idea).toMatchObject({ state: "contestada", checks: [{ brain: "openai", agree: false }] });
    expect(suggestionsOf(path)).toEqual([]);
    expect(s.hive.graph.out(`bee:${MOLA}`, "learned")).toHaveLength(1);
    expect(s.hive.graph.out("brain:claude", "learned")).toEqual([]);
    s.days = [...s.days, day(D2), day(D2, [], { asset: "WDO" })];
    s.now = b3Time(D2, "21:30");
    s.stamp = "2";
    await s.go();
    const next = s.asked.find(([w, t]) => w === "claude" && t.date === D2)![1];
    expect(next.lessons).toEqual([]);
    expect(next.mine.find((b) => b.method === MOLA)!.lessons).toEqual(["Olhar a manhã."]);
  });

  it("does not count a check with a number that is not in the data", async () => {
    const s = setup({ claude: teacher, openai: told("Dois.", { checks: [yes(CLAUDE, "Acerta 73% das vezes.")] }) }, { days: many, chosen });
    s.hive.setCeiling(2);
    expect((await s.go()).lessons.find((l) => l.bee === null)).toMatchObject({ state: "espera", checks: [] });
  });
});

describe("the memory's graph", () => {
  it("is written again without piling up, and keeps facts apart from what was said", async () => {
    const s = setup({ claude: told("Um.", { lesson: "Lição." }), openai: told("Dois.", { checks: [yes(lessonId("claude", null))] }) });
    s.hive.setCeiling(1);
    await s.go();
    const before = s.hive.graph.stats();
    s.stamp = "2";
    await s.go();
    expect(s.hive.graph.stats()).toEqual(before);
    expect(s.hive.graph.edge(`bee:${MOLA}`, "traded", "coin:WIN")).toMatchObject({ weight: 19.5, props: { trades: 1, wins: 1 } });
    expect(s.hive.graph.out("brain:claude", "learned")).toHaveLength(1);
  });

  it("nothing that trades or learns reads it, and only what was suggested goes out", () => {
    const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
    const readers = files("src").filter((f) => !f.includes(join("b3", "hive")) && /from "[^"]*\/hive\/(?:hive|facts|notes|council)\.js"/.test(readFileSync(f, "utf8")));
    expect(readers.map((f) => f.split(/[\\/]/).at(-1)).sort()).toEqual(["admin.ts", "main.ts", "scene.ts", "server.ts"]); // scene.ts: what Jev is shown, for a vote that nobody follows.
    const door = files("src").filter((f) => !f.includes(join("b3", "hive")) && readFileSync(f, "utf8").includes('/hive/ideas.js"'));
    expect(door.map((f) => f.split(/[\\/]/).at(-1))).toEqual(["b3-scalp.ts"]);
  });
});

describe("what the AIs suggest testing", () => {
  const many = Array.from({ length: 30 }, () => entry(MOLA, D1, "10:00", 1, 100));
  const days = [day(D1, [...many, entry(AURORA, D1, "11:00", 1, 100)]), day(D1, [], { asset: "WDO" })];
  const file = () => join(mkdtempSync(join(tmpdir(), "hive-")), "colmeia.sqlite");

  it("may be about a bee with enough trades, a piece of the list, and nothing tried before", async () => {
    const s = setup({ claude: told("Um.") }, { days });
    s.hive.setCeiling(1);
    await s.go();
    const t = s.asked[0]![1];
    expect(t.open.bees.map((b) => b.method)).toEqual([MOLA]);
    const { ideias_possiveis } = JSON.parse(questionOf("claude", t).user) as { ideias_possiveis: { abelhas: Array<{ nome: string }>; pecas: Record<string, string> } };
    expect(ideias_possiveis.abelhas.map((b) => b.nome)).toEqual(["Mola"]);
    expect(ideias_possiveis.pecas).toMatchObject({ magitado: "só com mercado agitado", "h9-11": "só das 9h às 11h de Brasília" });
    const say = (bee: string, change: string, tried: string[] = []) => ideaOf({ bee, change, why: "Porque sim." }, { ...t, open: { ...t.open, tried } });
    expect(say("mola", "magitado")).toEqual({ id: `${MOLA}~magitado`, why: "Porque sim." });
    expect(say("Aurora", "magitado")).toBeNull();
    expect(say("Mola", "s9")).toBeNull();
    expect(say("Mola", `t${t.open.bees[0]!.exit}`)).toBeNull();
    expect(say("Mola", "magitado", [`${MOLA}~magitado`])).toBeNull();
    expect(ideaOf(null, t)).toBeNull();
  });

  it("a wrong suggestion does not spoil an answer that was paid", () => {
    const { validate } = questionOf("claude", { date: D1, facts: factsOf(past([])), notes: [], lessons: [], said: [], mine: [], check: [], round: 1, open: { bees: [], tried: [] } });
    expect(validate.parse({ to: "todos", comment: "Oi.", lesson: null, idea: { bee: 3 } })).toMatchObject({ comment: "Oi.", idea: null });
    expect(validate.parse({ to: "todos", comment: "Oi.", lesson: null })).toMatchObject({ idea: null });
  });

  it("is shown, heard by the next one, and goes out only without made-up numbers", async () => {
    const path = file();
    expect(suggestionsOf(path)).toEqual([]);
    const s = setup({ claude: told("Um.", { idea: { id: `${MOLA}~magitado`, why: "Ganhou 30 de 30." } }), openai: told("Dois.", { idea: { id: `${MOLA}~s2`, why: "Acerta 73% assim." } }) }, { days, path });
    s.hive.setCeiling(2);
    const v = await s.go();
    const ideas = v.talks[0]!.messages.filter((m) => m.kind === "opiniao").map((m) => m.idea);
    expect(ideas).toContainEqual({ label: "Mola, só com mercado agitado", why: "Ganhou 30 de 30.", state: "espera", checks: [] });
    expect(ideas).toContainEqual({ label: "Mola, stop 2 vezes", why: "Acerta 73% assim.", state: "recusada", checks: [] });
    expect(s.asked.at(-1)![1].said.some((x) => x.idea === `${MOLA}~magitado`)).toBe(true);
    s.hive.stop();
    const out = suggestionsOf(path);
    expect(new Set(out.map((x) => x.id))).toEqual(new Set([`${MOLA}~magitado`]));
    expect(out[0]).toEqual({ id: `${MOLA}~magitado`, why: "Ganhou 30 de 30.", by: "Claude", date: D1 });
  });
});

describe("the question", () => {
  const p = past([day(D1, [entry(MOLA, D1, "10:00", 1, 100)])]);
  const topic: Topic = { date: D1, facts: factsOf(p), notes: notesOf(D1, p), lessons: [], said: [], mine: [], check: [], round: 1, open: { bees: [], tried: [] } };

  it("calls the bees by name and carries only what was measured", () => {
    const q = JSON.parse(questionOf("claude", topic).user) as { memoria: { abelhas: Array<{ nome: string }> }; recados_de_hoje: Array<{ de: string }> };
    expect(q.memoria.abelhas).toMatchObject([{ nome: "Mola", operacoes: 1, pontos: 100 }]);
    expect(q.recados_de_hoje[0]!.de).toBe("Mola");
  });

  it("fits under the smallest ceiling, for each AI", () => {
    for (const w of ["claude", "openai", "kimi", "zai"] as const) expect(mostOf(w, topic), w).toBeLessThan(0.25);
  });
});

describe("the voice of each bee", () => {
  const rules = FROZEN.rules.map((r) => r.method);
  it("is shared in turns among the AIs with a key, unless the owner chose", () => {
    const none = () => null;
    const count = (w: Who) => rules.filter((m) => voiceOf(m, none, ["claude", "kimi"]) === w).length;
    expect(Math.abs(count("claude") - count("kimi"))).toBeLessThanOrEqual(1);
    expect(count("openai")).toBe(0);
    expect(voiceOf(MOLA, none, [])).toBeNull();
    expect(voiceOf(MOLA, () => "zai", ["claude", "zai"])).toBe("zai");
    // Chosen, but without a key: nobody takes its place.
    expect(voiceOf(MOLA, () => "zai", ["claude"])).toBeNull();
    expect(voiceOf(`${MOLA}~s2`, (m) => (m === MOLA ? "kimi" : null), ["claude", "kimi"])).toBe("kimi");
  });

  const chosen = (m: string): Who => (m === MOLA ? "claude" : "openai");
  const days = [day(D1, [...Array.from({ length: 30 }, () => entry(MOLA, D1, "10:00", 1, 100)), entry(AURORA, D1, "11:00", 1, 100)]), day(D1, [], { asset: "WDO" })];

  it("speaks once for those that traded, and suggests only for its own", async () => {
    const s = setup({ claude: told("Um.", { bees: [{ method: MOLA, text: "Fiz 100 pontos.", lesson: "Olhar a manhã." }] }), openai: told("Dois.", { bees: [{ method: AURORA, text: "Acerto 73%.", lesson: "Acerto 73%." }] }) }, { days, chosen });
    s.hive.setCeiling(2);
    const v = await s.go();
    const [c1, c2] = s.asked.filter(([w]) => w === "claude").map(([, t]) => t);
    expect(c1!.mine.find((b) => b.method === MOLA)).toMatchObject({ speaks: true });
    expect(c1!.mine.some((b) => b.method === AURORA)).toBe(false);
    expect(c1!.open.bees.map((b) => b.method)).toEqual([MOLA]);
    expect(s.asked.find(([w]) => w === "openai")![1].open.bees).toEqual([]);
    expect(c2!.mine.some((b) => b.speaks)).toBe(false);
    expect(v.talks[0]!.messages.filter((m) => m.by).map((m) => [m.from, m.by, m.strange])).toEqual(expect.arrayContaining([[MOLA, "claude", []], [AURORA, "openai", ["73"]]]));
    expect(v.lessons).toContainEqual({ date: D1, brain: "claude", text: "Olhar a manhã.", bee: MOLA, state: "espera", checks: [] });
    // A lesson with a made-up number is not kept.
    expect(v.lessons.some((l) => l.bee === AURORA)).toBe(false);
    expect(c2!.lessons).toEqual([]);
    // Nor given to anyone before another AI confirms it.
    expect(c2!.mine.find((b) => b.method === MOLA)!.lessons).toEqual([]);
  });

  it("ignores a line for a bee of another AI, and a broken one", () => {
    const mine = [{ method: MOLA, speaks: true, lessons: [] }, { method: FAISCA, speaks: false, lessons: [] }];
    const t = { mine } as unknown as Topic;
    const line = (bee: string) => ({ bee, text: "Oi.", lesson: "" });
    expect(speechOf([line("mola"), line("Aurora"), line("Faísca")], t)).toEqual([{ method: MOLA, text: "Oi.", lesson: null }]);
    const { validate } = questionOf("claude", { date: D1, facts: factsOf(past([])), notes: [], lessons: [], said: [], mine: [], check: [], round: 1, open: { bees: [], tried: [] } });
    expect(validate.parse({ to: "todos", comment: "Oi.", lesson: null, idea: null, bees: [{ bee: "Mola", text: "Oi." }, { bee: 1 }, null] })).toMatchObject({ bees: [{ bee: "Mola", text: "Oi.", lesson: null }] });
  });

  it("counts how far the suggestions of each AI went", async () => {
    const idea = { id: `${MOLA}~magitado`, parent: MOLA, change: { piece: "mercado", kind: "agitado" } as const, asset: "WIN" as Asset, minutes: 5 as const, target: "curto" as const, why: "", week: D1, seen: D1, from: { by: ["Claude"], date: D1 } };
    const s = setup({ claude: told("Um.", { idea: { id: idea.id, why: "Ganhou 30 de 30." } }) }, { days, chosen, ideas: { ideas: [idea], events: [{ id: idea.id, what: "triagem", date: D1, passed: true, reasons: [] }, { id: idea.id, what: "estagio", date: D2, passed: false, reasons: [] }] } });
    s.hive.setCeiling(1);
    expect((await s.go()).ideas).toEqual([{ brain: "claude", suggested: 1, refused: 0, tested: 1, past: 1, stage: 0, team: 0 }]);
  });
});
