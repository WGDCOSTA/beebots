import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readAuth, writeAuth, type B3Auth } from "../src/b3/auth.js";
import { loadB3Config } from "../src/b3/config.js";
import { DailyStore } from "../src/b3/daily/store.js";
import type { Curve, Report } from "../src/b3/daily/lab.js";
import { DiaryStore } from "../src/b3/scalp/diary-store.js";
import type { ScalpReport } from "../src/b3/scalp/lab.js";
import { LiveStore } from "../src/b3/scalp/live-store.js";
import { LiveSignals } from "../src/b3/scalp/live.js";
import { ScalpStore } from "../src/b3/scalp/store.js";
import { ForexAgent } from "../src/b3/forex/agent.js";
import { GoldAgent } from "../src/b3/gold/agent.js";
import { IndexAgent } from "../src/b3/indices/agent.js";
import { Controls } from "../src/b3/controls.js";
import { CryptoBridge } from "../src/b3/crypto-bridge.js";
import { Journal } from "../src/b3/journal.js";
import { Critic } from "../src/b3/news/critic.js";
import { CLAUDE_KEY, JEV_KEY, NewsKey } from "../src/b3/news/finnhub.js";
import { KEY, type Who } from "../src/b3/opinion/brains.js";
import { Panel } from "../src/b3/opinion/panel.js";
import { contractOn } from "../src/b3/scalp/download.js";
import { Newsroom } from "../src/b3/news/room.js";
import { BLANK } from "../src/b3/flex/recipe.js";
import { WorkshopStore } from "../src/b3/flex/workshop-store.js";
import { Workshop } from "../src/b3/flex/workshop.js";
import { World } from "../src/b3/world/markets.js";
import { NightAgent } from "../src/b3/night/agent.js";
import { Ingest } from "../src/b3/ingest.js";
import { B3Market } from "../src/b3/market.js";
import { Agenda } from "../src/b3/scalp/news.js";
import { Team } from "../src/b3/scalp/team.js";
import { Cloud } from "../src/b3/cloud.js";
import { Copier } from "../src/b3/backup.js";
import { Phone } from "../src/b3/phone.js";
import { Board } from "../src/b3/indicators/board.js";
import { Brokers } from "../src/b3/stats/brokers.js";
import { Pressure } from "../src/b3/stats/pressure.js";
import { Readings } from "../src/b3/stats/readings.js";
import { SceneBook } from "../src/b3/stats/scenes.js";
import { Tape } from "../src/b3/stats/tape.js";
import { Duel } from "../src/b3/duel.js";
import { Hive } from "../src/b3/hive/hive.js";
import { SecondVote } from "../src/b3/jev/second.js";
import { OperatorLink } from "../src/b3/operator.js";
import { startB3Server } from "../src/b3/server.js";
import { B3Store } from "../src/b3/store.js";
import { WarningWatch } from "../src/b3/watch.js";

const PW = "senha bem longa ç";
const NOON = Date.parse("2026-12-28T12:00:00-03:00");

interface Reply {
  status: number;
  body: string;
  headers: http.IncomingHttpHeaders;
}

describe("B3 server", () => {
  let dir: string;
  let store: B3Store;
  let server: http.Server;
  let live: LiveStore;
  let auth: B3Auth;
  let port: number;
  let now: number;
  let posted: Array<Record<string, unknown>>;
  let prompts: Array<[Who, string]>;
  let copies: number;
  let tried: string[];
  let controls: Controls;
  const cryptoUrl = "http://127.0.0.1:9";

  // node:http sends the path and Host exactly as given; fetch would normalise them.
  const call = (method: string, path: string, headers: http.OutgoingHttpHeaders = {}, body?: string): Promise<Reply> =>
    new Promise((resolve, reject) => {
      const req = http.request({ host: "127.0.0.1", port, method, path, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (c) => (text += c));
        res.on("end", () => resolve({ status: res.statusCode!, body: text, headers: res.headers }));
      });
      req.on("error", reject);
      req.end(body);
    });
  const login = (pw = PW, headers: http.OutgoingHttpHeaders = {}) => call("POST", "/b3/login", { "x-owner-password": encodeURIComponent(pw), ...headers });
  const cookieOf = (r: Reply) => r.headers["set-cookie"]![0]!;
  const session = async () => ({ cookie: cookieOf(await login()).split(";")[0]! });
  const bearer = () => ({ authorization: `Bearer ${auth.ingestToken}` });
  const status = (seq = 1) => JSON.stringify({ v: 1, reader: "r", seq, sentAt: now, type: "status", data: { mt5: "ok", clockSkewMs: 0, version: "1" } });

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "b3-"));
    const webDir = join(dir, "web");
    mkdirSync(join(webDir, "assets"), { recursive: true });
    writeFileSync(join(webDir, "index.html"), "<!doctype html>painel");
    writeFileSync(join(webDir, "assets", "a.js"), "1");
    auth = writeAuth(dir, PW);
    store = new B3Store(":memory:");
    now = NOON;
    const clock = () => now;
    [posted, copies] = [[], 0];
    const phone = new Phone({ dir, now: clock, fetch: (async (_url: string, init: RequestInit) => {
      posted.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return new Response("");
    }) as typeof fetch });
    const copier = new Copier({ dest: join(dir, "copias"), apart: false, now: clock, tell: () => {}, run: async () => void copies++ });
    const market = new B3Market(store, clock);
    live = new LiveStore(join(dir, "sinais.sqlite"));
    const signals = new LiveSignals({ dir, store, market, live, now: clock, log: () => {} });
    const [newsKey, claudeKey] = [new NewsKey(dir), new NewsKey(dir, CLAUDE_KEY)];
    const aiKeys = { openai: new NewsKey(dir, KEY.openai), kimi: new NewsKey(dir, KEY.kimi), zai: new NewsKey(dir, KEY.zai) };
    prompts = [];
    const panel = new Panel({ path: ":memory:", key: (w) => (w === "claude" ? claudeKey : aiKeys[w]).get(), price: () => 170_000, now: clock, log: () => {}, tell: () => {}, check: async () => null, ask: async (w, _key, prompt) => {
      prompts.push([w, prompt]);
      return { side: "alta", why: "a", against: "b", flip: 169_500, signals: [{ side: "compra", from: 169_700, to: 169_750, stop: 169_400, target: 170_500, why: "c" }], model: "m", usd: 0.01 };
    } });
    const critic = new Critic({ path: ":memory:", key: claudeKey.get, price: () => null, ask: async () => { throw new Error("sem internet"); }, check: async () => null, now: clock, log: () => {} });
    controls = new Controls(dir, clock);
    tried = [];
    const own = new LiveStore(":memory:");
    const workshop = new Workshop({
      store: new WorkshopStore(":memory:"), now: clock, log: () => {},
      run: (r) => (tried.push(r.name), Promise.reject(new Error("sem pregões guardados"))),
      live: (rules, stopped) => ({ signals: new LiveSignals({ dir, store, market, live: own, rules, now: clock, log: () => {} }), team: new Team({ limits: controls.limits, paused: stopped, live: own, rules, days: () => [], pause: () => null, now: clock, log: () => {} }) }),
    });
    const operator = new OperatorLink({ dir, trades: () => [], bees: () => [], quotes: () => ({}), stopNow: () => null, now: clock, log: () => {} });
    const hive = new Hive({ path: ":memory:", stamp: () => "a", past: () => ({ days: [], rules: [], retired: [], ideas: [], events: [], alerts: [] }), key: () => null, most: () => 0, ask: async () => { throw new Error("sem chave"); }, now: clock, log: () => {} });
    const jevKey = new NewsKey(dir, JEV_KEY);
    const jev = new SecondVote({ path: ":memory:", key: jevKey.get, jev: () => ({ decide: async () => { throw new Error("sem internet"); } }), check: async () => null, signals: () => [], result: () => null, scene: () => ({}), now: clock, log: () => {} });
    server = startB3Server({ hive, jev, jevKey, duel: new Duel({ path: ":memory:", signals: () => [], now: clock }), workshop, cfg: { dir, copies: { dest: "", apart: false }, port: 0, bind: "127.0.0.1", webDir, cryptoUrl: "http://127.0.0.1:9" }, auth, ingest: new Ingest(store, clock), market, signals, operator, team: new Team({ limits: controls.limits, paused: controls.paused, live, days: () => [], pause: () => null, now: clock, log: () => {} }), agenda: new Agenda(dir), gold: new GoldAgent({ path: ":memory:", fetch: async () => new Response("", { status: 503 }), pause: () => null, now: clock, log: () => {} }), forex: new ForexAgent({ path: ":memory:", fetch: async () => new Response("", { status: 503 }), pause: () => null, tell: () => {}, now: clock, log: () => {} }), indices: new IndexAgent({ path: ":memory:", fetch: async () => new Response("", { status: 503 }), pause: () => null, tell: () => {}, now: clock, log: () => {} }), night: new NightAgent({ path: ":memory:", fetch: async () => new Response("", { status: 503 }), dollar: () => signals.dollar(), index: () => signals.index(), bars: () => [], pause: () => null, now: clock, log: () => {} }), newsKey, claudeKey, critic, panel, aiKeys, newsroom: new Newsroom({ path: ":memory:", key: () => newsKey.get(), fetch: async () => new Response("", { status: 503 }), price: () => null, move: () => null, tell: () => {}, grave: () => {}, now: clock, log: () => {} }), world: new World({ fetch: async () => new Response("", { status: 503 }), now: clock }), live, pressure: new Pressure(store, clock), tape: new Tape(clock), readings: new Readings(store, clock), brokers: new Brokers(dir), scenes: new SceneBook(store, clock), phone, copier, cloud: new Cloud({ dir, dest: "", run: async () => {}, tell: () => {}, now: clock }), controls, journal: new Journal(clock), crypto: new CryptoBridge(cryptoUrl), board: new Board({ store, before: (a) => signals.earlier(a), gold: async () => { throw new Error("sem internet"); }, now: clock }), now: clock });
    await new Promise<void>((r) => server.once("listening", r));
    port = (server.address() as AddressInfo).port;
  });
  afterEach(async () => {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("needs the token to ingest", async () => {
    expect((await call("POST", "/b3/ingest", {}, status())).status).toBe(401);
    expect((await call("POST", "/b3/ingest", { authorization: "Bearer nope" }, status())).status).toBe(401);
    expect((await call("GET", "/b3/ingest/state")).status).toBe(401);
    const ok = await call("POST", "/b3/ingest", bearer(), status());
    expect([ok.status, JSON.parse(ok.body)]).toEqual([200, { ok: true, duplicate: false, rejected: 0 }]);
    expect(JSON.parse((await call("GET", "/b3/ingest/state", bearer())).body)).toEqual({ active: {}, lastBar: {}, lastHit: {} });
  });

  it("shows the B3-flex panel, and lets the owner make, test and follow strategies", async () => {
    const posts = ["testar", "salvar", "acompanhar", "arquivar", "pecas"].map((x) => ["POST", `/b3/admin/oficina/${x}`] as const);
    for (const [m, p] of [["GET", "/b3/admin/b3-flex"], ["GET", "/b3/admin/oficina"], ["GET", "/b3/admin/oficina/catalogo"], ["GET", "/b3/admin/oficina/teste?id=minha-1"], ...posts] as const) expect((await call(m, p, {}, m === "POST" ? "{}" : undefined)).status, p).toBe(401);
    const s = await session();
    const panel = async (q: string) => JSON.parse((await call("GET", `/b3/admin/b3-flex?${q}`, s)).body) as { bees: Array<{ id: string; name: string }>; rehearsal: boolean; source: string };
    expect(await panel("periodo=30d")).toMatchObject({ rehearsal: true, group: "equipe", totals: { trades: 0 }, bees: { length: 3 } });
    expect((await panel("grupo=treino")).bees.some((b) => b.id === "noite-sp500")).toBe(true);
    expect(await panel("fonte=diario")).toMatchObject({ source: "diario", rehearsal: false });
    for (const q of ["periodo=9d", "grupo=x", "fonte=x"]) expect((await call("GET", `/b3/admin/b3-flex?${q}`, s)).status, q).toBe(400);

    const pieces = JSON.parse((await call("GET", "/b3/admin/oficina/catalogo", s)).body) as { rules: unknown[]; blocks: Array<{ kind: string }> };
    expect([pieces.rules.length, pieces.blocks.filter((b) => b.kind === "gatilho").length]).toEqual([26, 12]);
    const receita = { ...BLANK, name: "Do dono" };
    expect((await call("POST", "/b3/admin/oficina/salvar", s, JSON.stringify({ receita: { ...receita, most: 0 } }))).status).toBe(400);
    expect((await call("POST", "/b3/admin/oficina/salvar", s, "nada")).status).toBe(400);
    const saved = JSON.parse((await call("POST", "/b3/admin/oficina/salvar", s, JSON.stringify({ receita }))).body) as { saved: string };
    expect(saved.saved).toBe("minha-1");
    const follow = await call("POST", "/b3/admin/oficina/acompanhar", s, '{"id":"minha-1","sim":true}');
    expect(JSON.parse(follow.body)).toMatchObject({ strategies: [{ id: "minha-1", from: expect.any(String), until: null }] });
    expect((await call("POST", "/b3/admin/oficina/arquivar", s, '{"id":"minha-1","sim":true}')).status).toBe(409);
    expect((await call("POST", "/b3/admin/oficina/acompanhar", s, '{"id":"minha-1"}')).status).toBe(409);
    expect((await panel("grupo=minhas")).bees).toMatchObject([{ id: "minha-1", name: "Do dono" }]);
    expect(JSON.parse((await call("POST", "/b3/admin/oficina/pecas", s, JSON.stringify({ receita }))).body)).toEqual({ pieces: [] });
    expect((await call("GET", "/b3/admin/oficina/teste?id=minha-1", s)).status).toBe(404);
    expect((await call("POST", "/b3/admin/oficina/testar", s, JSON.stringify({ receita }))).status).toBe(200);
    await vi.waitFor(async () => expect(JSON.parse((await call("GET", "/b3/admin/oficina", s)).body)).toMatchObject({ running: null, last: { error: "sem pregões guardados" } }));
    expect(tried).toEqual(["Do dono"]);
  });

  it("has the buttons of the pretend operator, for the owner only", async () => {
    for (const m of ["GET", "POST"]) expect((await call(m, "/b3/admin/operador", {}, m === "POST" ? '{"acao":"parar"}' : undefined)).status).toBe(401);
    const s = await session();
    const press = (body: string, more = {}) => call("POST", "/b3/admin/operador", { ...s, ...more }, body);
    expect(JSON.parse((await call("GET", "/b3/admin/operador", s)).body)).toMatchObject({ on: false, pressed: false, state: null });
    for (const bad of ["", "{}", '{"acao":"comprar"}']) expect((await press(bad)).status, bad).toBe(400);
    expect((await press('{"acao":"parar"}', { origin: "http://outro.example" })).status).toBe(403);
    expect(JSON.parse((await press('{"acao":"parar"}')).body)).toMatchObject({ pressed: true });
    expect(JSON.parse((await press('{"acao":"religar"}')).body)).toMatchObject({ pressed: false });
    rmSync(join(dir, "operador-ensaio"), { recursive: true });
    writeFileSync(join(dir, "operador-ensaio"), "");
    const failed = await press('{"acao":"parar"}');
    expect([failed.status, failed.body]).toEqual([500, expect.stringContaining("não funcionou")]);
  });

  it("shows how far each bee is from leaving the school, for the owner only", async () => {
    expect((await call("GET", "/b3/admin/predio")).status).toBe(401);
    const v = JSON.parse((await call("GET", "/b3/admin/predio", await session())).body) as { candidates: Array<{ floor: string; proofs: unknown[] }> };
    expect(v).toMatchObject({ from: "2027-01-04", earliest: "2027-03-02", dates: { counting: [], rehearsal: [] } });
    expect(v.candidates).toHaveLength(26);
    expect(v.candidates.filter((c) => c.floor === "fora")).toHaveLength(2);
    expect(v.candidates.every((c) => c.proofs.length === 6)).toBe(true);
  });

  it("keeps the scoreboard, for the owner only, and says why a trade is not taken", async () => {
    for (const m of ["GET", "POST"]) expect((await call(m, "/b3/placar", {}, m === "POST" ? "{}" : undefined)).status).toBe(401);
    const s = await session();
    expect(JSON.parse((await call("GET", "/b3/placar", s)).body)).toMatchObject({ needs: 50, gone: 0 });
    const no = await call("POST", "/b3/placar", s, "{}");
    expect([no.status, JSON.parse(no.body).error]).toEqual([400, expect.stringContaining("Confira os campos")]);
    expect((await call("POST", "/b3/placar", s, '{"apagar":99}')).status).toBe(400);
  });

  it("shows the hive, and takes a daily ceiling only among those offered, for the owner only", async () => {
    for (const m of ["GET", "POST"]) expect((await call(m, "/b3/colmeia", {}, m === "POST" ? '{"teto":1}' : undefined)).status).toBe(401);
    const s = await session();
    expect(JSON.parse((await call("GET", "/b3/colmeia", s)).body)).toMatchObject({ talks: [], ai: { ceiling: 0, state: "sem-pregao" } });
    for (const body of ['{"teto":50}', '{"teto":"1"}', "{}", "x"]) expect((await call("POST", "/b3/colmeia", s, body)).status, body).toBe(400);
    expect(JSON.parse((await call("POST", "/b3/colmeia", s, '{"teto":0.5}')).body)).toMatchObject({ ai: { ceiling: 0.5 } });
    expect((await call("POST", "/b3/colmeia", s, '{"tentar":true}')).status).toBe(200);
  });

  it("takes Jev's daily ceiling and the voice of a bee, for the owner only", async () => {
    for (const [m, p] of [["GET", "/b3/jev"], ["POST", "/b3/jev"], ["POST", "/b3/admin/voz"]] as const) expect((await call(m, p, {}, m === "POST" ? "{}" : undefined)).status, p).toBe(401);
    const s = await session();
    expect(JSON.parse((await call("GET", "/b3/jev", s)).body)).toMatchObject({ state: "sem-chave", verdict: { WIN: null, WDO: null }, latest: [] });
    for (const body of ['{"teto":50}', "{}", "x"]) expect((await call("POST", "/b3/jev", s, body)).status, body).toBe(400);
    expect(JSON.parse((await call("POST", "/b3/jev", s, '{"teto":0.25}')).body)).toMatchObject({ ceiling: 0.25 });
    const voice = (id: string, voz: unknown) => call("POST", "/b3/admin/voz", s, JSON.stringify({ id, voz }));
    for (const [id, voz] of [["nada", "kimi"], ["engolfo-manha", "jev"], ["engolfo-manha", undefined]] as const) expect((await voice(id, voz)).status).toBe(400);
    const { agents, controls: kept } = JSON.parse((await voice("engolfo-manha", "kimi")).body) as { agents: Array<{ id: string; team: string; voice?: object }>; controls: { changes: Array<{ what: string }> } };
    expect(agents.find((a) => a.id === "engolfo-manha")!.voice).toEqual({ chosen: "kimi", now: null });
    expect(agents.filter((a) => a.team !== "minis").every((a) => !a.voice)).toBe(true);
    expect(kept.changes[0]!.what).toBe("Aurora: a voz agora é Kimi");
    expect((await call("POST", "/b3/admin/voz", s, "{}")).status).toBe(400);
  });

  it("needs a session to read", async () => {
    expect((await call("GET", "/b3/snapshot")).status).toBe(401);
    expect((await call("GET", "/b3/events")).status).toBe(401);
    await call("POST", "/b3/ingest", bearer(), status());
    const r = await call("GET", "/b3/snapshot", await session());
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toMatchObject({ trusted: true });
    expect(JSON.parse(r.body).assets).toHaveLength(7);
    expect(JSON.parse(r.body).turns).toMatchObject({ WIN: { at: expect.any(Number) }, WDO: { at: expect.any(Number) } });
  });

  it("shows the markets of the world and what the bees learned, for the owner only", async () => {
    for (const p of ["/b3/mercados", "/b3/scalp/aprendizado"]) expect((await call("GET", p)).status, p).toBe(401);
    const s = await session();
    const world = JSON.parse((await call("GET", "/b3/mercados", s)).body) as { markets: Array<{ id: string; price: number | null }> };
    expect(world.markets.find((m) => m.id === "ibovespa")).toMatchObject({ price: null, phase: { state: "aberta" } });
    expect(JSON.parse((await call("GET", "/b3/scalp/aprendizado", s)).body)).toMatchObject({ tried: 0, ideas: [], places: { stage: { used: 0, of: 6 }, team: { WIN: { used: 3, of: 3 }, WDO: { used: 0, of: 3 } } } });
    expect(JSON.parse((await call("GET", "/b3/snapshot", s)).body)).toMatchObject({ room: { alert: null, headlines: [] } });
  });

  it.each([["noticias", "news", "abcdefghij0123456789"], ["nota", "note", `sk-ant-api03-${"b".repeat(40)}`], ["jev", "jev", `ts_${"j".repeat(40)}`]])("keeps the key of %s without ever showing it again", async (path, name, key) => {
    expect((await call("POST", `/b3/avisos/${path}`, {}, JSON.stringify({ key }))).status).toBe(401);
    const s = await session();
    expect((await call("POST", `/b3/avisos/${path}`, s, '{"key":"curta"}')).status).toBe(400);
    const r = await call("POST", `/b3/avisos/${path}`, s, JSON.stringify({ key }));
    expect(JSON.parse(r.body)).toMatchObject({ [name]: { on: true } });
    for (const p of ["/b3/avisos", "/b3/snapshot"]) expect((await call("GET", p, s)).body, p).not.toContain(key);
    expect(r.body).not.toContain(key);
    expect(JSON.parse((await call("POST", `/b3/avisos/${path}`, s, '{"key":null}')).body)).toMatchObject({ [name]: { on: false } });
  });

  it("keeps the keys of the other AIs, and asks only those that have one", async () => {
    const [ask, key] = [JSON.stringify({ ativo: "WIN", minutos: 5, fora: "ifr", ajuste: "" }), `sk-${"k".repeat(40)}`];
    for (const [m, p] of [["GET", "/b3/parecer"], ["POST", "/b3/parecer"], ["POST", "/b3/avisos/kimi"]] as const) expect((await call(m, p, {}, "{}")).status, p).toBe(401);
    const s = await session();
    expect((await call("POST", "/b3/parecer", s, ask)).body).toMatch(/chave/);
    expect((await call("POST", "/b3/avisos/kimi", s, '{"key":"curta"}')).status).toBe(400);
    const r = await call("POST", "/b3/avisos/kimi", s, JSON.stringify({ key }));
    expect(JSON.parse(r.body)).toMatchObject({ ais: { openai: { on: false }, kimi: { on: true, error: null }, zai: { on: false } } });
    expect(r.body + (await call("GET", "/b3/parecer", s)).body).not.toContain(key);
    expect((await call("POST", "/b3/parecer", s, '{"ativo":"PETR4","minutos":5,"fora":"","ajuste":""}')).status).toBe(400);
    // Nothing traded yet: nobody is asked, and nothing is spent.
    expect(await call("POST", "/b3/parecer", s, ask)).toMatchObject({ status: 409, body: expect.stringMatching(/sem dados novos/) });
    const minute = now - (now % 60_000);
    store.upsertBars(contractOn("WIN", "2026-12-28"), Array.from({ length: 60 }, (_, i) => ({ ts: minute - (60 - i) * 60_000, o: 170_000, h: 170_010, l: 169_990, c: 170_000 + (i % 3) * 5, vol: 10, trades: 5 })));
    expect((await call("POST", "/b3/parecer", s, ask)).status).toBe(202);
    await vi.waitFor(async () => expect(JSON.parse((await call("GET", "/b3/parecer", s)).body)).toMatchObject({ waiting: [], left: 11, latest: [{ market: "WIN", opinions: [{ brain: "kimi", side: 1, flip: 169_500 }] }] }));
    expect(prompts.map(([w]) => w)).toEqual(["kimi"]);
    const take = (body: string, who = s) => call("POST", "/b3/parecer/sinal", who, body);
    expect((await take('{"id":1,"aceito":true}', {} as typeof s)).status).toBe(401);
    for (const bad of ["{}", '{"id":"1","aceito":true}', '{"id":1,"aceito":1}']) expect((await take(bad)).status, bad).toBe(400);
    expect(await take('{"id":9,"aceito":true}')).toMatchObject({ status: 409, body: expect.stringMatching(/não existe/) });
    expect(JSON.parse((await call("GET", "/b3/snapshot", s)).body)).toMatchObject({ suggested: [] });
    expect(JSON.parse((await take('{"id":1,"aceito":true}')).body)).toMatchObject({ signals: [{ id: 1, brain: "kimi", accepted: now, contracts: 5 }] });
    expect(JSON.parse((await call("GET", "/b3/snapshot", s)).body)).toMatchObject({ suggested: [{ id: 1, low: 169_700 }] });
    expect(JSON.parse(prompts[0]![1])).toMatchObject({ preco: 170_000, minutos_por_candle: 5, custo_ida_e_volta_pontos: expect.any(Number) });
    expect(prompts[0]![1]).not.toContain('"IFR"');
  });

  it("turns the phone on, tests it and copies, for the owner only", async () => {
    for (const [m, p] of [["GET", "/b3/avisos"], ["GET", "/b3/avisos/tabelas"], ["POST", "/b3/avisos/celular"], ["POST", "/b3/avisos/teste"], ["POST", "/b3/avisos/copia"], ["POST", "/b3/avisos/nuvem"]] as const) expect((await call(m, p, {}, "{}")).status).toBe(401);
    const s = await session();
    expect(JSON.parse((await call("GET", "/b3/avisos", s)).body)).toMatchObject({ phone: { topic: null }, copies: { last: null, apart: false } });
    expect((await call("POST", "/b3/avisos/celular", s, '{"on":"sim"}')).status).toBe(400);
    const on = JSON.parse((await call("POST", "/b3/avisos/celular", s, '{"on":true}')).body);
    expect(on.phone.topic).toMatch(/^beebots-/);
    const tested = JSON.parse((await call("POST", "/b3/avisos/teste", s)).body);
    expect(tested.phone.last).toEqual({ at: now, error: null });
    expect(posted).toMatchObject([{ topic: on.phone.topic }]);
    expect((await call("POST", "/b3/avisos/copia", s)).status).toBe(200);
    expect((await call("POST", "/b3/avisos/nuvem", s, JSON.stringify({ url: "https://outro.site", key: "sb_secret_abcdefghijklmnop" }))).status).toBe(400);
    const { body: answer } = await call("POST", "/b3/avisos/nuvem", s, JSON.stringify({ url: "https://abcdefghijklmnopqrst.supabase.co/", key: "sb_secret_abcdefghijklmnop" }));
    expect(JSON.parse(answer)).toMatchObject({ cloud: { on: true, url: "https://abcdefghijklmnopqrst.supabase.co" } });
    expect(answer).not.toContain("sb_secret_");
    expect(JSON.parse((await call("GET", "/b3/avisos/tabelas", s)).body).sql).toContain('create table if not exists public."sinais_live_results"');
    expect(JSON.parse((await call("POST", "/b3/avisos/nuvem", s, '{"apagar":true}')).body)).toMatchObject({ cloud: { on: false } });
    expect(copies).toBe(2); // asked for, and then the first one to be sent
    expect((await call("POST", "/b3/avisos/teste", { ...s, origin: "http://outro.site" })).status).toBe(403);
    expect(JSON.parse((await call("POST", "/b3/avisos/celular", s, '{"on":false}')).body).phone.topic).toBeNull();
  });

  it("sets a strict cookie", async () => {
    const r = await login();
    expect(r.status).toBe(204);
    expect(cookieOf(r)).toMatch(/^b3_session=[\w-]{43}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=43200$/);
  });

  it("expires the session after 12 h", async () => {
    const s = await session();
    now += 12 * 3_600_000;
    expect((await call("GET", "/b3/snapshot", s)).status).toBe(200);
    now += 1;
    expect((await call("GET", "/b3/snapshot", s)).status).toBe(401);
  });

  it("ends the session on logout", async () => {
    const s = await session();
    expect((await call("POST", "/b3/logout", s)).status).toBe(204);
    expect((await call("GET", "/b3/snapshot", s)).status).toBe(401);
  });

  it("locks after 8 wrong passwords", async () => {
    for (let i = 0; i < 8; i++) expect((await login("senha errada")).status).toBe(401);
    expect((await login()).status).toBe(429);
  });

  it("does not mix the reader token and the owner session", async () => {
    expect((await call("GET", "/b3/snapshot", bearer())).status).toBe(401);
    expect((await call("GET", "/b3/snapshot", { cookie: `b3_session=${auth.ingestToken}` })).status).toBe(401);
    expect((await call("POST", "/b3/ingest", await session(), status())).status).toBe(401);
  });

  it("refuses a foreign Host and Origin", async () => {
    expect((await call("GET", "/b3/health", { host: "evil.test" })).status).toBe(403);
    expect((await login(PW, { origin: "http://evil.test" })).status).toBe(403);
    expect((await login(PW, { origin: `http://127.0.0.1:${port}` })).status).toBe(204);
    expect((await call("GET", "/b3/health", { host: `localhost:${port}` })).status).toBe(200);
  });

  it("serves the page, and never a file outside its folder", async () => {
    expect((await call("GET", "/")).body).toContain("painel");
    expect((await call("GET", "/assets/a.js")).headers["content-type"]).toContain("javascript");
    for (const p of ["/..%2fauth.json", "/../auth.json", "/assets/..%2f..%2fauth.json", "/%00", "/%zz", "/assets", "/nope.js"]) expect((await call("GET", p)).status, p).toBe(404);
  });

  it("answers 400, not 500, to a malformed message", async () => {
    expect((await call("POST", "/b3/ingest", bearer(), '{"v":2}')).status).toBe(400);
    expect((await call("POST", "/b3/ingest", bearer(), "not json")).status).toBe(400);
  });

  it("streams snapshots", async () => {
    const s = await session();
    const first = await new Promise<string>((resolve, reject) => {
      http.get({ host: "127.0.0.1", port, path: "/b3/events", headers: { host: `127.0.0.1:${port}`, ...s } }, (res) => {
        expect(res.headers["content-type"]).toBe("text/event-stream");
        let text = "";
        res.on("data", (c) => {
          text += c;
          const line = /^data: (.+)$/m.exec(text);
          if (line) {
            res.destroy();
            resolve(line[1]!);
          }
        });
      }).on("error", reject);
    });
    expect(JSON.parse(first).assets).toHaveLength(7);
  });

  describe("daily lab", () => {
    const curve: Curve = { dates: ["2019-01-31"], strategy: [1], cdi: [1], hold: [1], years: [], falls: [], trades: [] };
    const report = (attempts: number): Report => ({ created: "2026-12-26T00:00:00Z", dataUntil: "2026-12-23", attempts, pending: 0, rows: [] });
    const RULE = "regra:gatilho.rompeMaxima+saida.aposPregoes";
    const daily = () => new DailyStore(join(dir, "diario.sqlite"));

    it("daily needs a session", async () => {
      expect((await call("GET", "/b3/daily")).status).toBe(401);
      expect((await call("GET", "/b3/daily/momento")).status).toBe(401);
      expect((await call("POST", "/b3/daily", await session())).status).toBe(404);
    });

    it("daily answers empty before the first run", async () => {
      const cookie = await session();
      expect(JSON.parse((await call("GET", "/b3/daily", cookie)).body)).toEqual({ empty: true });
      expect((await call("GET", "/b3/daily/momento", cookie)).status).toBe(404);
      daily().close(); // downloaded, but never tested
      expect(JSON.parse((await call("GET", "/b3/daily", cookie)).body)).toEqual({ empty: true });
    });

    it("daily serves the last report while the lab is writing", async () => {
      const cookie = await session();
      const s = daily();
      s.putReport(report(59), new Map([[RULE, { choice: curve, vault: null }]]));
      const lab = s as unknown as { db: { exec(q: string): void } };
      lab.db.exec("BEGIN IMMEDIATE; DELETE FROM report");
      const seen = await call("GET", "/b3/daily", cookie);
      lab.db.exec("ROLLBACK");
      expect(JSON.parse(seen.body)).toEqual(report(59));
      expect(JSON.parse((await call("GET", `/b3/daily/${encodeURIComponent(RULE)}`, cookie)).body)).toEqual({ choice: curve, vault: null });
      s.close();
    });

    it("unknown family is 404", async () => {
      const cookie = await session();
      const s = daily();
      s.putReport(report(1), new Map());
      s.close();
      expect((await call("GET", "/b3/daily/nada", cookie)).status).toBe(404);
      expect((await call("GET", "/b3/daily/%E0%A4%A", cookie)).status).toBe(404);
    });
  });

  describe("scalper's lab", () => {
    const report = (source: "negocios" | "candles"): ScalpReport => ({ source, created: "2026-12-27T00:00:00Z", from: "2026-12-01", until: "2026-12-23", sessions: 17, attempts: 108, rows: [] });
    const scalp = () => new ScalpStore(join(dir, "scalp.sqlite"));
    const ID = "negocios-WIN-9.1-5m-curto";

    it("scalp needs a session", async () => {
      expect((await call("GET", "/b3/scalp")).status).toBe(401);
      expect((await call("GET", `/b3/scalp/${ID}`)).status).toBe(401);
      expect((await call("POST", "/b3/scalp", await session())).status).toBe(404);
    });

    it("scalp answers empty before the first run", async () => {
      const cookie = await session();
      expect(JSON.parse((await call("GET", "/b3/scalp", cookie)).body)).toEqual({ reports: [] });
      expect((await call("GET", `/b3/scalp/${ID}`, cookie)).status).toBe(404);
      scalp().close();
      expect(JSON.parse((await call("GET", "/b3/scalp", cookie)).body)).toEqual({ reports: [] });
    });

    it("serves both reports, also while the lab writes", async () => {
      const cookie = await session();
      const s = scalp();
      s.putReport(report("candles"), new Map());
      s.putReport(report("negocios"), new Map([[ID, { days: [], hours: [], trades: [] }]]));
      const lab = s as unknown as { db: { exec(q: string): void } };
      lab.db.exec("BEGIN IMMEDIATE; DELETE FROM reports");
      const seen = await call("GET", "/b3/scalp", cookie);
      lab.db.exec("ROLLBACK");
      expect(JSON.parse(seen.body)).toEqual({ reports: [report("negocios"), report("candles")] });
      expect(JSON.parse((await call("GET", `/b3/scalp/${ID}`, cookie)).body)).toEqual({ days: [], hours: [], trades: [] });
      s.close();
    });

    it("serves the diary of the signals", async () => {
      expect((await call("GET", "/b3/scalp/diario")).status).toBe(401);
      const cookie = await session();
      expect(JSON.parse((await call("GET", "/b3/scalp/diario", cookie)).body)).toEqual({ empty: true });
      const diary = new DiaryStore(join(dir, "sinais.sqlite"));
      expect(JSON.parse((await call("GET", "/b3/scalp/diario", cookie)).body)).toEqual({ empty: true });
      diary.put({ asset: "WIN", date: "2026-12-22", state: "ok", example: true, joined: true, source: "negocios", skippedCost: 0, entries: [], reactions: [] }, "a");
      const r = await call("GET", "/b3/scalp/diario", cookie);
      expect(JSON.parse(r.body)).toMatchObject({ from: "2027-01-04", until: "2026-12-22", sessions: { new: 0, example: 1 }, nextVerdict: 250 });
      expect(JSON.parse(r.body).rules).toHaveLength(24);
      // Nothing else is taken for it.
      expect((await call("GET", "/b3/scalp/diario2", cookie)).status).toBe(404);
      expect((await call("GET", "/b3/daily/diario", cookie)).status).toBe(404);
      diary.close();
    });

    it("streams the live signals, with nothing to compare before the first day", async () => {
      const s = await session();
      const snap = JSON.parse((await call("GET", "/b3/snapshot", s)).body);
      expect(snap.signals.rules).toHaveLength(24);
      expect(snap.team).toMatchObject({ balance: 0, trades: 0, today: 0, room: 2000, error: null });
      expect(snap.team.bees).toHaveLength(26);
      expect(snap.gold).toMatchObject({ balance: 0, trades: 0, room: 2000, price: null, limits: { risk: 500, day: 2000 } });
      expect(snap.gold.bees).toHaveLength(2);
      expect(snap.forex).toMatchObject({ balance: 0, trades: 0, room: 2000, limits: { risk: 500, day: 2000 } });
      expect(snap.forex.pairs).toHaveLength(10);
      expect(snap.night.markets).toHaveLength(6);
      expect(snap.night.cause).toBeNull();
      expect(snap.night.bee).toMatchObject({ position: null, retired: false, account: { trades: 0 } });
      expect(snap.news).toMatchObject({ now: null, today: [], next: { name: "Emprego dos EUA" } });
      expect(snap.signals.assets.map((a: { asset: string }) => a.asset)).toEqual(["WIN", "WDO"]);
      expect(JSON.parse((await call("GET", "/b3/scalp/conferencia", s)).body)).toEqual({ empty: true });
      expect((await call("GET", "/b3/scalp/conferencia")).status).toBe(401);
    });

    it("unknown combination is 404", async () => {
      const cookie = await session();
      scalp().close();
      expect((await call("GET", "/b3/scalp/nada", cookie)).status).toBe(404);
      expect((await call("GET", "/b3/scalp/%E0%A4%A", cookie)).status).toBe(404);
    });
  });

  it("serves the statistics of each asset to the owner only", async () => {
    expect((await call("GET", "/b3/stats/WIN")).status).toBe(401);
    const cookie = await session();
    const r = JSON.parse((await call("GET", "/b3/stats/WIN", cookie)).body);
    expect(r).toMatchObject({ asset: "WIN", brokers: null, odds: { source: "dezembro" } });
    expect(r.times).toHaveLength(5);
    expect(r.hours.find((h: { hour: number }) => h.hour === 10)).toEqual({ hour: 10, low: 0.0065, middle: 0.00822, high: 0.01022 });
    expect((await call("GET", "/b3/stats/PETR4", cookie)).status).toBe(404);
    expect((await call("GET", "/b3/stats", cookie)).status).toBe(404);
    expect((await call("GET", "/b3/stats/WIN/fluxo")).status).toBe(401);
    expect(await call("GET", "/b3/stats/WIN/fluxo", cookie)).toMatchObject({ status: 200, body: '{"asset":"WIN","flow":null}' });
    expect((await call("GET", "/b3/stats/WIN/cenarios")).status).toBe(401);
    expect(JSON.parse((await call("GET", "/b3/stats/WIN/cenarios", cookie)).body)).toMatchObject({ asset: "WIN", until: null, now: null, episodes: [] });
    expect(r.scenes).toMatchObject({ source: "dezembro", sessions: 19, own: 0 });
    expect((await call("GET", "/b3/stats/WIN/outro", cookie)).status).toBe(404);
  });
  it("keeps what the live book says, and counts it on the page of statistics", async () => {
    let seq = 0;
    const put = async (type: string, data: unknown) => expect(JSON.parse((await call("POST", "/b3/ingest", bearer(), JSON.stringify({ v: 1, reader: "r", seq: ++seq, sentAt: now, type, data }))).body)).toMatchObject({ ok: true, rejected: 0 });
    const ladder = (from: number, step: number, wall: number) => Array.from({ length: 10 }, (_, i) => [from + i * step, i === 6 ? wall : 50, 1]);
    await put("instruments", [{ symbol: "WING27", pointValue: 0.2, tickSize: 5, lot: 1, expiresAt: null, limitLow: 150000, limitHigh: 170000 }]);
    store.setActive("2026-12-28", "WIN", "WING27");
    for (const end = Date.now() + 8000; !store.readings("WIN").length && Date.now() < end; now += 1000) {
      await put("status", { mt5: "ok", clockSkewMs: 0, version: "1" });
      await put("quotes", [{ symbol: "WING27", ts: now, bid: 160000, ask: 160005, last: 160000, volume: 1 }]);
      await put("tape", { symbol: "WING27", ts: now, book: { bids: ladder(160000, -5, 50), asks: ladder(160005, 5, 500) }, orders: [] });
      await new Promise((r) => setTimeout(r, 1000));
    }
    expect(store.readings("WIN")).toMatchObject([{ id: "parede", side: -1, symbol: "WING27", price: 160002.5 }]);
    const r = JSON.parse((await call("GET", "/b3/stats/WIN", await session())).body);
    expect(r.readings).toMatchObject({ sessions: 1, enough: 20, since: "2026-12-28" });
    expect(r.readings.rows.find((x: { kind: string }) => x.kind === "parede")).toMatchObject({ n: 1 });
  }, 15_000);
  it("sends the direction and the aggression with the live data", async () => {
    const live = JSON.parse((await call("GET", "/b3/snapshot", await session())).body);
    expect(live.stats).toMatchObject([
      { asset: "WIN", outlook: null, pressure: { asset: "WIN", five: null } },
      { asset: "WDO", outlook: null, pressure: { asset: "WDO", five: null } },
    ]);
  });

  it("gives the indicators of a market in one size of candle, to who is logged in", async () => {
    expect((await call("GET", "/b3/indicadores/WIN/5")).status).toBe(401);
    const cookie = await session();
    const r = await call("GET", "/b3/indicadores/WDO/15", cookie);
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body)).toMatchObject({ market: "WDO", minutes: 15, have: 0, cost: 1.74 });
    for (const bad of ["", "/WIN", "/PETR4/5", "/WIN/2", "/WIN/5/x"]) expect((await call("GET", `/b3/indicadores${bad}`, cookie)).status, bad).toBe(404);
    // Gold comes from the internet, which may be down.
    expect((await call("GET", "/b3/indicadores/XAU/1", cookie)).status).toBe(503);
  });

  describe("the owner's panel", () => {
    it("is only for who is signed in, and so is what it asks of the crypto engine", async () => {
      for (const [m, p] of [["GET", "/b3/admin"], ["POST", "/b3/admin/limites"], ["POST", "/b3/admin/pausa"], ["POST", "/admin/login"], ["GET", "/bee-image/bee1"]] as const) expect((await call(m, p, {}, m === "POST" ? "{}" : undefined)).status).toBe(401);
      const s = await session();
      expect((await call("POST", "/admin/login", { ...s, origin: "https://outro.exemplo" }, "{}")).status).toBe(403);
      expect((await call("POST", "/admin/login", s, "{}")).status).toBe(502);
      expect((await call("POST", "/setup/start", s, "{}")).status).toBe(405);
    });
    it("shows who works, the limits, the AIs and what is wrong, without a key", async () => {
      const r = await call("GET", "/b3/admin", await session());
      const v = JSON.parse(r.body);
      expect(v).toMatchObject({ controls: { limits: { risk: 500, day: 2000, contracts: 5 } }, crypto: { reachable: false }, analyses: { left: 12, daily: 12 }, signals: { written: 0, accepted: 0 }, note: { on: false, spent: { today: { n: 0, usd: 0 } } } });
      expect(new Set(v.agents.map((a: { id: string }) => a.id)).size).toBe(v.agents.length);
      expect([...new Set(v.agents.map((a: { team: string }) => a.team))]).toEqual(["minis", "fora", "ouro", "forex", "indices"]);
      expect(v.brains.map((b: { id: string }) => b.id)).toEqual(["claude", "openai", "kimi", "zai"]);
      expect(v.health.warnings.length).toBeGreaterThan(0);
    });
    it("pauses one bee and brings it back", async () => {
      const s = await session();
      const seen = async () => (JSON.parse((await call("GET", "/b3/snapshot", s)).body) as { team: { bees: Array<{ method: string; stopped: string | null }> } }).team.bees.find((b) => b.method === "engolfo-manha")!.stopped;
      const r = await call("POST", "/b3/admin/pausa", s, JSON.stringify({ id: "engolfo-manha", pausada: true }));
      expect(JSON.parse(r.body).agents.filter((a: { paused: boolean }) => a.paused).map((a: { id: string }) => a.id)).toEqual(["engolfo-manha"]);
      expect(await seen()).toBe("pausada por você");
      await call("POST", "/b3/admin/pausa", s, JSON.stringify({ id: "engolfo-manha", pausada: false }));
      expect(await seen()).toBeNull();
      for (const bad of [{ id: "ninguem", pausada: true }, { id: "engolfo-manha" }, null]) expect((await call("POST", "/b3/admin/pausa", s, JSON.stringify(bad))).status).toBe(400);
    });
    it("gives the gold and forex panel by period, only to the owner", async () => {
      expect((await call("GET", "/b3/admin/ouro-forex")).status).toBe(401);
      const s = await session();
      const r = await call("GET", "/b3/admin/ouro-forex?periodo=30d", s);
      expect(JSON.parse(r.body)).toMatchObject({ period: "30d", totals: { balance: 0, open: 0 }, bees: [{ team: "ouro" }, { team: "ouro" }, { team: "forex" }, { team: "forex" }], live: { gold: {}, forex: {} } });
      expect((await call("GET", "/b3/admin/ouro-forex?periodo=9d", s)).status).toBe(400);
    });
    it("gives the panel of the American market and the indices, only to the owner", async () => {
      expect((await call("GET", "/b3/admin/indices")).status).toBe(401);
      const s = await session();
      const r = await call("GET", "/b3/admin/indices?periodo=90d", s);
      expect(JSON.parse(r.body)).toMatchObject({ period: "90d", totals: { balance: 0, open: 0 }, bees: [{ team: "indices", id: "ifr2-diario" }], live: { indices: { markets: [{ id: "US500" }, { id: "US100" }, { id: "JP225" }] } } });
      expect((await call("GET", "/b3/admin/indices?periodo=9d", s)).status).toBe(400);
    });
    it("changes the limits inside the owner's range", async () => {
      const s = await session();
      const r = await call("POST", "/b3/admin/limites", s, JSON.stringify({ risk: 700, day: 1400, contracts: 2 }));
      expect(JSON.parse(r.body).controls.limits).toEqual({ risk: 700, day: 1400, contracts: 2 });
      expect(JSON.parse((await call("GET", "/b3/snapshot", s)).body).team.limits).toMatchObject({ risk: 700, day: 1400, contracts: 2 });
      const no = await call("POST", "/b3/admin/limites", s, JSON.stringify({ risk: 700, day: 5000, contracts: 2 }));
      expect([no.status, JSON.parse(no.body).error]).toEqual([400, expect.stringContaining("R$ 2.000")]);
    });
  });
});

describe("B3 config and password file", () => {
  it("refuses to listen beyond this computer", () => {
    expect(() => loadB3Config({ B3_BIND: "0.0.0.0" })).toThrow(/127\.0\.0\.1/);
    expect(loadB3Config({})).toMatchObject({ port: 8095, bind: "127.0.0.1" });
    expect(() => loadB3Config({ B3_PORT: "abc" })).toThrow(/B3_PORT/);
  });

  it("keeps the token when the password changes", () => {
    const dir = mkdtempSync(join(tmpdir(), "b3-"));
    try {
      expect(readAuth(dir)).toBeNull();
      const a = writeAuth(dir, "primeira senha");
      const b = writeAuth(dir, "segunda senha");
      expect(b.ingestToken).toBe(a.ingestToken);
      expect(b.passwordHash).not.toBe(a.passwordHash);
      expect(readAuth(dir)).toEqual(b);
      expect(() => writeAuth(dir, "curta")).toThrow(/8/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("WarningWatch", () => {
  it("alerts once, after two checks in a row, only during a session", () => {
    const w = new WarningWatch();
    expect(w.check(["a"], true)).toEqual([]);
    expect(w.check(["a", "b"], true)).toEqual(["a"]);
    expect(w.check(["a"], true)).toEqual([]);
    expect(w.check([], true)).toEqual([]);
    expect(w.check(["a"], true)).toEqual([]);
    expect(w.check(["a"], true)).toEqual(["a"]);
    expect(new WarningWatch().check(["a"], false)).toEqual([]);
    const night = new WarningWatch();
    night.check(["a"], false);
    expect(night.check(["a"], false)).toEqual([]);
  });
});
