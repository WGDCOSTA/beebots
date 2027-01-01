import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BrainError } from "../src/brains/llm.js";
import { b3Time } from "../src/b3/calendar.js";
import { NewsKey } from "../src/b3/news/finnhub.js";
import { ANSWER, askBrain, BRAIN, KEY, tryBrain, WHO, type Said, type Who } from "../src/b3/opinion/brains.js";
import { DAILY, NEEDS, Panel, tallyOf, type Question } from "../src/b3/opinion/panel.js";
import { pictureOf } from "../src/b3/opinion/picture.js";
import type { BoardView } from "../src/b3/indicators/board.js";

const MIN = 60_000;
const START = b3Time("2027-01-05", "10:00");
const said = (side: Said["side"], more: Partial<Said> = {}): Said => ({ side, why: "Porque sim.", against: "Pode virar.", flip: null, signals: [], model: "m-1", usd: 0.02, ...more });
const Q: Question = { market: "WIN", minutes: 5, price: 170_000, cost: 17, closesAt: null, picture: { preco: 170_000 } };

function setup(answers: Partial<Record<Who, Said | Error | (() => Promise<Said>)>>, path = ":memory:") {
  const s = {
    now: START,
    price: 170_000 as number | null,
    limits: { risk: 500, day: 2000, contracts: 5 },
    asked: [] as Array<[Who, string, string]>,
    told: [] as string[],
    keys: Object.fromEntries(Object.keys(answers).map((w) => [w, `chave-${w}`])) as Partial<Record<Who, string>>,
    answers,
    panel: null as unknown as Panel,
    open: () =>
      new Panel({
        limits: () => s.limits, path, key: (w) => s.keys[w] ?? null, price: () => s.price, now: () => s.now, log: () => {}, tell: (n) => s.told.push(n.title), check: async () => null,
        ask: async (w, key, prompt) => {
          s.asked.push([w, key, prompt]);
          const a = s.answers[w]!;
          if (a instanceof Error) throw a;
          return typeof a === "function" ? a() : a;
        },
      }),
    async round(q = Q) {
      const r = s.panel.start(q);
      await s.panel.idle();
      return r;
    },
    later(minutes: number, price: number | null) {
      s.now += minutes * MIN;
      s.price = price;
      s.panel.tick();
    },
  };
  s.panel = s.open();
  return s;
}

describe("the panel of brains", () => {
  it("asks everyone who has a key the same thing, each with its own key, and says who has none", async () => {
    const s = setup({ claude: said("alta"), kimi: said("queda") });
    expect(await s.round()).toBeNull();
    expect(s.asked.map(([w, k]) => [w, k])).toEqual([["claude", "chave-claude"], ["kimi", "chave-kimi"]]);
    expect(s.asked[0]![2]).toBe(s.asked[1]![2]);
    const v = s.panel.view();
    expect(v.brains.map((b) => [b.id, b.on])).toEqual([["claude", true], ["openai", false], ["kimi", true], ["zai", false]]);
    expect(v.latest[0]).toMatchObject({ market: "WIN", minutes: 5, price: 170_000, tally: 0, usd: 0.04, opinions: [{ brain: "claude", side: 1 }, { brain: "kimi", side: -1 }] });
  });

  it("answers at once and fills in as each one arrives", async () => {
    let go!: (x: Said) => void;
    const s = setup({ claude: said("alta"), openai: () => new Promise((ok) => (go = ok)) });
    s.panel.start(Q);
    await vi.waitFor(() => expect(s.panel.view().latest[0]!.opinions).toHaveLength(1));
    expect(s.panel.view().waiting).toEqual(["openai"]);
    expect(s.panel.start(Q)).toMatch(/andamento/);
    s.price = 170_100;
    go(said("alta"));
    await s.panel.idle();
    // Counted from when it was ready: nobody could have used it before.
    expect(s.panel.view()).toMatchObject({ waiting: [], latest: [{ tally: 1, opinions: [{ price: 170_000 }, { price: 170_100 }] }] });
  });

  it("goes on when one fails, and never repeats what the server wrote", async () => {
    const s = setup({ claude: said("alta"), openai: new BrainError("openai", 401, "Incorrect API key provided: sk-segredo"), kimi: new BrainError("kimi", 429, "insufficient balance"), zai: new Error("sk-segredo") });
    await s.round();
    const v = s.panel.view();
    expect(v.latest[0]!.opinions.map((o) => o.error ?? o.side)).toEqual([1, expect.stringMatching(/OpenAI recusou a chave/), expect.stringMatching(/crédito/), expect.stringMatching(/não respondeu/)]);
    expect(JSON.stringify(v)).not.toContain("segredo");
    expect(v.brains.find((b) => b.id === "openai")!.error).toMatch(/recusou/);
  });

  it("asks nobody without a key, and stops at the daily limit, also after a restart", async () => {
    const none = setup({});
    expect(await none.round()).toMatch(/chave/);
    const path = join(mkdtempSync(join(tmpdir(), "panel-")), "pareceres.sqlite");
    const s = setup({ claude: said("sem_vantagem") }, path);
    for (let i = 0; i < DAILY; i++) expect(await s.round()).toBeNull();
    expect(s.panel.view().left).toBe(0);
    expect(await s.round()).toMatch(/limite/i);
    s.panel.stop();
    s.panel = s.open();
    expect(await s.round()).toMatch(/limite/i);
    s.now += 24 * 60 * MIN;
    expect(await s.round()).toBeNull();
    expect(s.asked).toHaveLength(DAILY + 1);
    s.panel.stop();
  });

  it("spends nothing when there is no price to compare with", async () => {
    const s = setup({ claude: said("alta") });
    s.price = null;
    expect(await s.round()).toMatch(/cotação/);
    expect(s.asked).toHaveLength(0);
    expect(s.panel.view().left).toBe(DAILY);
  });

  it("measures the price thirty minutes later, or never if it was not there", async () => {
    const s = setup({ claude: said("alta") });
    await s.round();
    s.later(29, 170_340);
    expect(s.panel.view().latest[0]!.opinions[0]!.after).toBeUndefined();
    s.later(1, 170_340);
    expect(s.panel.view().latest[0]!.opinions[0]!.after).toBeCloseTo(0.002);
    expect(s.panel.view().score.find((x) => x.id === "claude")).toMatchObject({ n: 1, hits: 1, verdict: null, net: expect.closeTo(0.002 - 17 / 170_000, 6) });
    await s.round();
    s.later(40, 171_000);
    expect(s.panel.view().latest[0]!.opinions[0]!.after).toBeNull();
    expect(s.panel.view().score[0]!.n).toBe(1);
  });

  it("counts two within the same half hour as one, and those without a side apart", async () => {
    const s = setup({ claude: said("alta") });
    await s.round();
    s.later(10, 170_000);
    await s.round();
    s.later(20, 170_100);
    s.later(10, 170_200);
    s.answers.claude = said("sem_vantagem");
    await s.round();
    s.later(30, 170_300);
    expect(s.panel.view().score.find((x) => x.id === "claude")).toMatchObject({ n: 1, none: 1 });
  });

  it("gives its verdict only on the first fifty, after the cost", async () => {
    const s = setup({ claude: said("alta") });
    for (let i = 0; i < NEEDS.opinions; i++) {
      s.price = 170_000;
      if (!(i % 10)) s.now += 24 * 60 * MIN;
      await s.round();
      s.later(30, i < NEEDS.hits ? 170_300 : 169_900);
    }
    expect(s.panel.view().score.find((x) => x.id === "claude")).toMatchObject({ n: 50, hits: 34, verdict: "paga" });
  });

  it("calls a majority only when more than half point the same way", () => {
    expect([[1, 1, 0], [1, 1, 0, 0], [-1, -1, -1, 1], [1], [1, -1], []].map((x) => tallyOf(x as Array<1 | 0 | -1>))).toEqual([1, 0, -1, 0, 0, 0]);
  });

  it("drops a price that could not change that mind", async () => {
    const s = setup({ claude: said("alta", { flip: 171_000 }), openai: said("alta", { flip: 169_502 }), kimi: said("queda", { flip: 170_400 }), zai: said("queda", { flip: 5 }) });
    await s.round();
    expect(s.panel.view().latest[0]!.opinions.map((o) => o.flip)).toEqual([null, 169_500, 170_400, null]);
  });
});

describe("the signals of the panel", () => {
  const buy = { side: "compra" as const, from: 169_800, to: 169_850, stop: 169_500, target: 170_600, why: "Apoio." };

  it("come with the answer, also of who sees no edge now, and only the accepted ones warn", async () => {
    const s = setup({ claude: said("sem_vantagem", { signals: [buy, { ...buy, stop: 169_900 }] }), kimi: said("alta", { signals: [buy] }) });
    await s.round();
    const v = s.panel.view();
    expect(v.latest[0]!.opinions.map((o) => o.dropped)).toEqual([1, 0]);
    expect(v.signals.map((x) => [x.ask, x.brain, x.accepted])).toEqual([[1, "claude", null], [1, "kimi", null]]);
    expect(s.panel.accept(v.signals[0]!.id, true)).toBeNull();
    s.now += 1000;
    s.price = 169_820;
    s.panel.tick();
    expect(s.told).toEqual(["▲ COMPRA · WIN · sinal do Claude"]);
    expect(s.panel.followed()).toHaveLength(1);
  });
});

describe("the owner's panel", () => {
  it("counts what each brain cost, and the signals by the owner's limits", async () => {
    const s = setup({ claude: said("alta", { signals: [{ side: "compra", from: 169_800, to: 169_850, stop: 169_500, target: 170_600, why: "a" }] }) });
    s.limits = { risk: 500, day: 2000, contracts: 2 };
    await s.round();
    expect(s.panel.spent("claude")).toEqual({ today: { n: 1, usd: 0.02 }, month: { n: 1, usd: 0.02 } });
    expect(s.panel.spent("kimi").month).toEqual({ n: 0, usd: 0 });
    s.now += 24 * 60 * MIN;
    expect(s.panel.spent("claude")).toMatchObject({ today: { n: 0 }, month: { n: 1 } });
    expect(s.panel.signals()).toMatchObject({ written: 1, accepted: 0, running: 1 });
    expect(s.panel.view().signals[0]).toMatchObject({ contracts: 2 });
  });
});

describe("each brain", () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = JSON.stringify({ side: "queda", why: "a", against: "b", flip: 170_500, signals: [{ side: "venda", from: 4, to: 5, stop: 6, target: 3, why: "c" }] });

  it("is asked in the way of its own house, thinking little, and its cost is told", async () => {
    const calls: Array<{ url: string; auth: string; body: Record<string, unknown> }> = [];
    vi.stubGlobal("fetch", async (url: string, init: { headers: Record<string, string>; body: string }) => {
      calls.push({ url, auth: init.headers.authorization!, body: JSON.parse(init.body) as Record<string, unknown> });
      return Response.json(url.endsWith("/responses") ? { output: [{ content: [{ type: "output_text", text: answer }] }], usage: { input_tokens: 1e6, output_tokens: 0 } } : { choices: [{ message: { content: answer } }], usage: { prompt_tokens: 1e6, completion_tokens: 0 } });
    });
    for (const w of ["openai", "kimi", "zai"] as const) expect(await askBrain(w, `k-${w}`, "{}")).toMatchObject({ side: "queda", flip: 170_500, signals: [{ side: "venda", stop: 6 }], usd: BRAIN[w].price[0] });
    expect(calls.map((c) => [new URL(c.url).hostname, c.auth])).toEqual([["api.openai.com", "Bearer k-openai"], ["api.moonshot.ai", "Bearer k-kimi"], ["api.z.ai", "Bearer k-zai"]]);
    expect(calls[0]!.body).toMatchObject({ reasoning: { effort: "low" } });
    for (const c of calls.slice(1)) expect(c.body).toMatchObject({ reasoning_effort: "low", response_format: { type: "json_object" } });
    expect(calls[1]!.body).toHaveProperty("max_completion_tokens");
    expect(calls[1]!.body).not.toHaveProperty("max_tokens");
  });

  it("has its key tried without a real question", async () => {
    vi.stubGlobal("fetch", async (url: string) => new Response("{}", { status: url.includes("openai") ? 200 : 401 }));
    expect(await tryBrain("openai", "k")).toBeNull();
    expect(await tryBrain("kimi", "k")).toMatchObject({ status: 401 });
    expect(await tryBrain("zai", "k")).toMatchObject({ status: 401 });
  });

  it("refuses the key of another house, or one that manages the account", () => {
    const dir = mkdtempSync(join(tmpdir(), "keys-"));
    const set = (w: Exclude<Who, "claude">, k: string) => new NewsKey(dir, KEY[w]).set(k);
    expect(set("openai", `sk-proj-${"a".repeat(40)}`)).toBe(true);
    expect(set("openai", `sk-ant-api03-${"a".repeat(40)}`)).toBe(false);
    expect(set("openai", `sk-admin-${"a".repeat(40)}`)).toBe(false);
    expect(set("kimi", `sk-${"a".repeat(40)}`)).toBe(true);
    expect(set("zai", `${"a".repeat(32)}.${"b".repeat(16)}`)).toBe(true);
    expect(set("zai", `sk-${"a".repeat(40)}`)).toBe(false);
  });

  it("must answer with a side that exists", () => {
    expect(ANSWER.safeParse({ side: "comprar", why: "", against: "", flip: null }).success).toBe(false);
    expect(WHO).toHaveLength(4);
    // One that forgets the signals, or writes a broken one, still has its opinion heard.
    const ok = { side: "alta", why: "a", against: "", flip: null };
    expect(ANSWER.parse(ok).signals).toEqual([]);
    expect(ANSWER.parse({ ...ok, signals: [{ side: "compra" }, { side: "compra", from: 2, to: 3, stop: 1, target: 4, why: "x" }] }).signals).toHaveLength(1);
  });
});

describe("what they are shown", () => {
  const past = { n: 900, share: 0.512, chance: 0.5, luck: 0.03, shares: [0.5, 0.52], points: [1, 2], verdict: "acaso" };
  const item = (id: string, side: 1 | 0 | -1, value: number | null) => ({ id, side, value, last: [value], lines: [], age: 3, turns: [], soon: null, params: [], own: false, past: { rise: [null, past, null], fall: [null, null, null] }, size: null, periods: ["a", "b"] });
  const board = {
    market: "WIN", minutes: 5, at: START, price: 170_000, stale: false, have: 300, cost: 17, open: [],
    candles: Array.from({ length: 60 }, (_, i) => ({ at: START - (59 - i) * 5 * MIN, o: 1, h: 2, l: 0, c: 170_000 + i, vol: 9 })),
    items: [item("ifr", 1, 28.5), item("medias", -1, 169_900), item("vwap", 0, null)],
    score: { side: 0, past: { rise: [null, null, null], fall: [null, null, null] }, periods: ["a", "b"] },
  } as unknown as BoardView;
  const around = { now: START, closesAt: START + 100 * MIN, quote: 170_005, five: { buy: 600, sell: 400 }, scenes: [], readings: ["Fita acelerada"], reasons: ["Notícia"], alert: null, headlines: [{ title: "Copom", outlet: "G1", at: START - 5 * MIN }], event: null, next: null, abroad: [{ id: "sp500", change: 0.004 }] };

  it("holds the chosen indicators with how often each came true, and leaves the silent ones out", () => {
    const p = pictureOf(board, ["medias"], around);
    expect(p.indicadores).toEqual([expect.objectContaining({ nome: "IFR", leitura: "Sobrevendido", livros_esperam: "alta", acerto_medido: { casos: 900, acertou: "51,2%", acaso_daria: "50,0%", resultado: "igual ao acaso" } })]);
    expect(p).toMatchObject({ preco: 170_005, minutos_ate_fechar: 100, custo_ida_e_volta_pontos: 17, agressores_5min: { compra: 600, venda: 400 } });
    expect((p.candles as unknown[]).length).toBe(40);
    expect((p.candles as unknown[][])[0]).toHaveLength(6);
    expect((pictureOf({ ...board, candles: board.candles.map((c) => ({ ...c, vol: 0 })) }, [], around).candles as unknown[][])[0]).toHaveLength(5);
    expect(JSON.stringify(p).length).toBeLessThan(6000);
  });
});
