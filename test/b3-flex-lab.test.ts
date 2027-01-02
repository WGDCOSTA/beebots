import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { KnowledgeGraph, nodeId } from "../src/graph/graph.js";
import { writeAuth } from "../src/b3/auth.js";
import { Copier } from "../src/b3/backup.js";
import { b3Time } from "../src/b3/calendar.js";
import { Cloud } from "../src/b3/cloud.js";
import { Controls } from "../src/b3/controls.js";
import { CryptoBridge } from "../src/b3/crypto-bridge.js";
import { Duel } from "../src/b3/duel.js";
import { b3GraphExport, b3GraphQuery, b3HiveReport, flexLabView } from "../src/b3/flex/lab.js";
import { BLANK } from "../src/b3/flex/recipe.js";
import type { Trial } from "../src/b3/flex/trial.js";
import { WorkshopStore } from "../src/b3/flex/workshop-store.js";
import { Workshop } from "../src/b3/flex/workshop.js";
import { ForexAgent } from "../src/b3/forex/agent.js";
import { GoldAgent } from "../src/b3/gold/agent.js";
import { Hive, type HiveView, type Lesson } from "../src/b3/hive/hive.js";
import { Board } from "../src/b3/indicators/board.js";
import { IndexAgent } from "../src/b3/indices/agent.js";
import { Ingest } from "../src/b3/ingest.js";
import { SecondVote } from "../src/b3/jev/second.js";
import { Journal } from "../src/b3/journal.js";
import { B3Market } from "../src/b3/market.js";
import { Critic } from "../src/b3/news/critic.js";
import { CLAUDE_KEY, JEV_KEY, NewsKey } from "../src/b3/news/finnhub.js";
import { Newsroom } from "../src/b3/news/room.js";
import { NightAgent } from "../src/b3/night/agent.js";
import { OperatorLink } from "../src/b3/operator.js";
import { KEY } from "../src/b3/opinion/brains.js";
import { Panel } from "../src/b3/opinion/panel.js";
import { Phone } from "../src/b3/phone.js";
import { DiaryStore, type DiaryDay, type Entry } from "../src/b3/scalp/diary-store.js";
import { FROZEN } from "../src/b3/scalp/frozen.js";
import { LearnStore } from "../src/b3/scalp/learn-store.js";
import { learnReport } from "../src/b3/scalp/learn.js";
import { LiveStore } from "../src/b3/scalp/live-store.js";
import { LiveSignals } from "../src/b3/scalp/live.js";
import { Agenda } from "../src/b3/scalp/news.js";
import { Team } from "../src/b3/scalp/team.js";
import { startB3Server } from "../src/b3/server.js";
import { Brokers } from "../src/b3/stats/brokers.js";
import { Pressure } from "../src/b3/stats/pressure.js";
import { Readings } from "../src/b3/stats/readings.js";
import { SceneBook } from "../src/b3/stats/scenes.js";
import { Tape } from "../src/b3/stats/tape.js";
import { B3Store } from "../src/b3/store.js";
import { World } from "../src/b3/world/markets.js";

const MOLA = "recuo-dia-estreito";
const FAISCA = "varrida-queda";

function makeEntry(method: string, date: string, time: string, points: number): Entry {
  const signalAt = b3Time(date, time);
  const reais = points * 0.2 - 0.5;
  return {
    method,
    signalAt,
    reais2x: points * 0.2 - 1,
    markers: {},
    trade: {
      date,
      side: 1,
      in: signalAt,
      out: signalAt + 60_000,
      entry: 130_000,
      exit: 130_000 + points,
      points,
      reais,
      why: points >= 0 ? "alvo" : "stop",
    },
  };
}

describe("B3-flex strategy lab & hive memory", () => {
  const cleanup: Array<() => Promise<void> | void> = [];
  afterEach(async () => {
    while (cleanup.length) await cleanup.pop()!();
  });

  it("separates measured facts, AI conclusions and disagreements in the graph, and searches accent-insensitively", () => {
    const g = new KnowledgeGraph(":memory:", () => 1_700_000_000_000);
    cleanup.push(() => g.close());

    const win = g.upsert("coin", "WIN", "Mini índice");
    const faisca = g.upsert("bee", FAISCA, "Faísca", { asset: "WIN", phase: "time" });
    const mola = g.upsert("bee", MOLA, "Mola", { asset: "WIN", phase: "time" });
    const agitado = g.upsert("regime", "agitado-yes", "Mercado agitado");
    const claude = g.upsert("brain", "claude", "Claude", { model: "claude-opus" });
    const exp = g.upsert("experiment", `${MOLA}~s2`, "stop 2 vezes", { last: "estagio", passed: false });
    const note = g.upsert("message", "n1", "Fiz +300 pontos.", { kind: "medido" });
    const opinion = g.upsert("message", "o1", "Cuidado na abertura.", { kind: "opiniao" });
    const lesson = g.upsert("lesson", "l1", "Evitar primeiros 15 minutos agitados.", { author: "claude", date: "2027-01-05", text: "Evitar primeiros 15 minutos agitados." });

    g.link(faisca, "traded", win, 240, { trades: 4, wins: 3, points: 1210 });
    g.link(faisca, "performs_on", agitado, -90, { trades: 3, wins: 0, points: -440 });
    g.link(faisca, "met", mola, 2, { same: 1, opposite: 1 });
    g.link(mola, "tested", exp, 1);
    g.link(faisca, "said", note, 1);
    g.link(claude, "said", opinion, 1);
    g.link(claude, "learned", lesson, 1);

    const exported = b3GraphExport(g);
    const confOf = (src: string, rel: string, dst: string) =>
      (exported.links as Array<{ source: string; relation: string; target: string; confidence: string }>).find(
        (l) => l.source === src && l.relation === rel && l.target === dst,
      )?.confidence;

    expect(confOf(faisca, "traded", win)).toBe("EXTRACTED");
    expect(confOf(faisca, "met", mola)).toBe("EXTRACTED");
    expect(confOf(faisca, "said", note)).toBe("EXTRACTED");
    expect(confOf(claude, "said", opinion)).toBe("INFERRED");
    expect(confOf(claude, "learned", lesson)).toBe("INFERRED");
    // Profits overall (>=3 trades) but loses on restless sessions (>=3 trades): marked AMBIGUOUS.
    expect(confOf(faisca, "performs_on", agitado)).toBe("AMBIGUOUS");
    // Experiment failed in stage after screening: marked AMBIGUOUS.
    expect(confOf(mola, "tested", exp)).toBe("AMBIGUOUS");

    // Accent-insensitive query ("faisca" matches "Faísca"; "indice" matches "Mini índice").
    const q1 = b3GraphQuery(g, "faisca indice");
    expect(q1.focus).toEqual(expect.arrayContaining([nodeId("bee", FAISCA), nodeId("coin", "WIN")]));
    expect(q1.edges.some((e) => e.confidence === "AMBIGUOUS")).toBe(true);

    // Text fallback finds lesson nodes when no entity name matches.
    const q2 = b3GraphQuery(g, "primeiros minutos");
    expect(q2.focus).toContain(lesson);

    const report = b3HiveReport(g);
    expect(report).toContain("# Relatório da memória da colmeia (B3-flex)");
    expect(report).toContain("Faísca");
    expect(report).toContain("Evitar primeiros 15 minutos agitados.");
  });

  it("builds the lesson timeline, AI vs weekly-search scoreboard, and unified ranking separating unseen from seen days", () => {
    const g = new KnowledgeGraph(":memory:", () => Date.parse("2027-01-06T18:00:00-03:00"));
    const dir = mkdtempSync(join(tmpdir(), "b3-lab-"));
    cleanup.push(() => {
      g.close();
      rmSync(dir, { recursive: true, force: true });
    });

    const file = join(dir, "sinais.sqlite");
    const diary = new DiaryStore(file);
    const book = new LearnStore(file);
    const workshopStore = new WorkshopStore(":memory:");
    cleanup.push(() => {
      workshopStore.close();
      book.close();
      diary.close();
    });

    // Rehearsal day (seen before 2027-01-04) vs counting day (unseen, >= 2027-01-04).
    const rehearsalDay: DiaryDay = {
      asset: "WIN",
      date: "2026-12-29",
      state: "ok",
      example: true,
      joined: true,
      source: "negocios",
      skippedCost: 0,
      entries: [makeEntry(MOLA, "2026-12-29", "10:15", 300)],
      reactions: null,
    };
    const countingDay: DiaryDay = {
      asset: "WIN",
      date: "2027-01-05",
      state: "ok",
      example: false,
      joined: true,
      source: "negocios",
      skippedCost: 0,
      entries: [makeEntry(MOLA, "2027-01-05", "10:15", 200)],
      reactions: null,
    };
    diary.put(rehearsalDay, "2026-12-29T21:00:00Z");
    diary.put(countingDay, "2027-01-05T21:00:00Z");
    diary.putDraws("WIN", "2027-01-05", { [MOLA]: Array.from({ length: 20 }, (_, i) => (i < 19 ? 10 : 80)) });

    // One AI-suggested idea and one automatic weekly-search idea.
    const aiIdeaId = `${MOLA}~magitado`;
    const autoIdeaId = `${FAISCA}~s1.5`;
    book.add(
      {
        id: aiIdeaId,
        parent: MOLA,
        change: { piece: "mercado", kind: "agitado" },
        asset: "WIN",
        minutes: 5,
        target: "curto",
        why: "Claude sugeriu filtrar mercado agitado.",
        week: "2027-01-04",
        from: { by: ["Claude"], date: "2027-01-04" },
        seen: "2027-01-04",
      },
      "2027-01-04T22:00:00Z",
    );
    book.note({ id: aiIdeaId, what: "triagem", date: "2027-01-04", passed: true, reasons: [], numbers: { trades: 35, reais: 420 } }, "2027-01-04T22:05:00Z");
    book.play(
      aiIdeaId,
      { date: "2027-01-05", entries: [makeEntry(aiIdeaId, "2027-01-05", "11:00", 150)], chance: Array.from({ length: 20 }, () => -5) },
      "2027-01-05T22:00:00Z",
    );

    book.add(
      {
        id: autoIdeaId,
        parent: FAISCA,
        change: { piece: "stop", times: 1.5 },
        asset: "WIN",
        minutes: 5,
        target: "curto",
        why: "Busca automática da semana.",
        week: "2027-01-04",
        seen: "2027-01-04",
      },
      "2027-01-04T22:00:00Z",
    );
    book.note({ id: autoIdeaId, what: "triagem", date: "2027-01-04", passed: true, reasons: [], numbers: { trades: 40, reais: 310 } }, "2027-01-04T22:05:00Z");

    // One saved Workshop strategy with a cached trial.
    const recipe = { ...BLANK, name: "Estratégia do dono" };
    const saved = workshopStore.add(recipe, null, 1_700_000_000_000);
    const fakeTrial: Trial = {
      recent: {
        from: "2026-10-01",
        until: "2026-12-29",
        sessions: 60,
        stats: { trades: 40, hit: 0.55, breakEven: 0.45, perTrade: 12, total: 480, factor: 1.35, days: 60 },
        fall: 190,
        control: 0.96,
        costly: 320,
        skipped: 0,
        days: [],
        hours: [],
        exits: [],
        trades: [makeEntry(saved.id, "2026-12-29", "10:00", 250).trade],
        drawn: [],
      },
      old: null,
      original: null,
      near: [],
      verdict: { kind: "acompanhar", reasons: ["Vale acompanhar sem dinheiro."] },
    };
    workshopStore.keep(recipe, saved.root, fakeTrial, 1_700_000_005_000);

    const lessons: Lesson[] = [
      {
        date: "2027-01-04",
        brain: "claude",
        bee: MOLA,
        text: "Mola foi melhor pela manhã.",
        state: "confirmada",
        checks: [{ brain: "openai", agree: true, why: "Os números batem." }],
      },
      {
        date: "2027-01-05",
        brain: "openai",
        bee: null,
        text: "Dólar virou à tarde.",
        state: "contestada",
        checks: [{ brain: "claude", agree: false, why: "Não houve operação no dólar." }],
      },
    ];

    const fakeHiveView: HiveView = {
      facts: { rehearsal: false, until: "2027-01-05", sessions: { WIN: 1, WDO: 0 }, bees: [], patterns: [], pairs: [] },
      enough: 30,
      talks: [
        { date: "2027-01-05", messages: [] },
        { date: "2027-01-04", messages: [] },
      ],
      lessons,
      ideas: [{ brain: "claude", suggested: 1, refused: 1, tested: 1, past: 1, stage: 0, team: 0 }],
      ai: {
        ceiling: 0.5,
        ceilings: [0, 0.25, 0.5, 1, 2],
        today: { n: 2, usd: 0.04 },
        month: { n: 4, usd: 0.08 },
        brains: [
          { id: "claude", label: "Claude", on: true, error: null },
          { id: "openai", label: "ChatGPT", on: true, error: null },
          { id: "kimi", label: "Kimi", on: false, error: null },
          { id: "zai", label: "GLM", on: false, error: null },
        ],
        speaking: null,
        state: "pronta",
      },
    };

    const days = diary.days();
    const lr = learnReport(book, days, []);
    const view = flexLabView({
      hive: { view: () => fakeHiveView, allLessons: () => lessons, graph: g },
      diary: days,
      draws: diary.draws(),
      learn: { report: lr, sessions: (id) => book.sessions(id) },
      scalp: null,
      retired: [],
      workshop: {
        view: {
          strategies: [{ ...saved, state: "guardada", verdict: "acompanhar" }],
          attempts: workshopStore.attempts(),
          running: null,
          last: null,
          most: 8,
        },
        trial: () => workshopStore.trial(recipe),
        deals: [],
      },
      now: Date.parse("2027-01-06T12:00:00-03:00"),
    });

    expect(view.rehearsal).toBe(false);
    expect(view.ranking.countingSessions).toBe(1);
    expect(view.knowledge.totals).toMatchObject({ lessons: 2, confirmed: 1, contested: 1, waiting: 0, ideasTried: 2, workshopAttempts: 1 });
    expect(view.knowledge.timeline).toEqual([
      { date: "2027-01-04", confirmed: 1, contested: 0, waiting: 0, cumulativeConfirmed: 1, ideasBorn: 2, ideasPassed: 2 },
      { date: "2027-01-05", confirmed: 0, contested: 1, waiting: 0, cumulativeConfirmed: 1, ideasBorn: 0, ideasPassed: 0 },
    ]);

    const claudeScore = view.knowledge.brains.find((b) => b.id === "claude")!;
    expect(claudeScore).toMatchObject({ lessonsConfirmed: 1, ideasSuggested: 1, ideasRefused: 1, ideasTested: 1, ideasPast: 1 });
    const autoScore = view.knowledge.brains.find((b) => b.id === "busca")!;
    expect(autoScore).toMatchObject({ kind: "medido", ideasSuggested: 1, ideasPast: 1 });

    // Frozen rule separates unseen counting session (200 pts -> +R$ 40 gross, +R$ 39.50 net, beats 19/20 = 0.95) from rehearsal (300 pts).
    const molaRow = view.ranking.rows.find((r) => r.id === MOLA)!;
    expect(molaRow.origin).toBe("congelada");
    expect(molaRow.unseen).toMatchObject({ sessions: 1, trades: 1, wins: 1, points: 200, gross: 40, net: 39.5, beats: 0.95 });
    expect(molaRow.seen).toMatchObject({ sessions: 1, trades: 1, net: 59.5 });

    // Learned idea carries unseen session after birth + screening in seen.
    const learnedRow = view.ranking.rows.find((r) => r.id === aiIdeaId)!;
    expect(learnedRow.origin).toBe("aprendida");
    expect(learnedRow.unseen).toMatchObject({ sessions: 1, trades: 1, wins: 1, points: 150, gross: 30, net: 29.5, beats: 1 });
    expect(learnedRow.seen).toMatchObject({ trades: 35, net: 420 });

    // Workshop strategy shows 0 unseen live trades and its cached test under seen.
    const ownRow = view.ranking.rows.find((r) => r.id === saved.id)!;
    expect(ownRow.origin).toBe("oficina");
    expect(ownRow.unseen.trades).toBe(0);
    expect(ownRow.seen).toMatchObject({ sessions: 60, trades: 40, net: 480, net2x: 320, beats: 0.96 });
  });

  it("serves /b3/admin/b3-flex/lab and /b3/hive-mind* to the authenticated owner only", async () => {
    const dir = mkdtempSync(join(tmpdir(), "b3-srv-lab-"));
    const webDir = join(dir, "web");
    mkdirSync(webDir, { recursive: true });
    writeFileSync(join(webDir, "index.html"), "<!doctype html>ok");
    const pw = "senha longa do dono";
    const auth = writeAuth(dir, pw);
    const store = new B3Store(":memory:");
    const now = () => Date.parse("2027-01-02T12:00:00-03:00");
    const market = new B3Market(store, now);
    const live = new LiveStore(join(dir, "sinais.sqlite"));
    const signals = new LiveSignals({ dir, store, market, live, now, log: () => {} });
    const controls = new Controls(dir, now);
    const [newsKey, claudeKey, jevKey] = [new NewsKey(dir), new NewsKey(dir, CLAUDE_KEY), new NewsKey(dir, JEV_KEY)];
    const aiKeys = { openai: new NewsKey(dir, KEY.openai), kimi: new NewsKey(dir, KEY.kimi), zai: new NewsKey(dir, KEY.zai) };
    const own = new LiveStore(":memory:");
    const workshop = new Workshop({
      store: new WorkshopStore(":memory:"),
      now,
      log: () => {},
      run: () => Promise.reject(new Error("sem dados")),
      live: (rules, stopped) => ({
        signals: new LiveSignals({ dir, store, market, live: own, rules, now, log: () => {} }),
        team: new Team({ limits: controls.limits, paused: stopped, live: own, rules, days: () => [], pause: () => null, now, log: () => {} }),
      }),
    });
    const hive = new Hive({
      path: ":memory:",
      stamp: () => "s1",
      past: () => ({
        days: [
          {
            asset: "WIN",
            date: "2026-12-29",
            state: "ok",
            example: true,
            joined: true,
            source: "negocios",
            skippedCost: 0,
            entries: [makeEntry(MOLA, "2026-12-29", "10:00", 100)],
            reactions: null,
          },
        ],
        rules: FROZEN.rules,
        retired: [],
        ideas: [],
        events: [],
        alerts: [],
      }),
      key: () => null,
      most: () => 0,
      ask: async () => {
        throw new Error("sem chave");
      },
      now,
      log: () => {},
    });
    hive.tick();

    const server = startB3Server({
      cfg: { dir, copies: { dest: "", apart: false }, port: 0, bind: "127.0.0.1", webDir, cryptoUrl: "http://127.0.0.1:9" },
      auth,
      ingest: new Ingest(store, now),
      market,
      signals,
      operator: new OperatorLink({ dir, trades: () => [], bees: () => [], quotes: () => ({}), stopNow: () => null, now, log: () => {} }),
      team: new Team({ limits: controls.limits, paused: controls.paused, live, days: () => [], pause: () => null, now, log: () => {} }),
      agenda: new Agenda(dir),
      live,
      gold: new GoldAgent({ path: ":memory:", fetch: async () => new Response("", { status: 503 }), pause: () => null, now, log: () => {} }),
      forex: new ForexAgent({ path: ":memory:", fetch: async () => new Response("", { status: 503 }), pause: () => null, tell: () => {}, now, log: () => {} }),
      indices: new IndexAgent({ path: ":memory:", fetch: async () => new Response("", { status: 503 }), pause: () => null, tell: () => {}, now, log: () => {} }),
      night: new NightAgent({ path: ":memory:", fetch: async () => new Response("", { status: 503 }), dollar: () => signals.dollar(), index: () => signals.index(), bars: () => [], pause: () => null, now, log: () => {} }),
      workshop,
      newsroom: new Newsroom({ path: ":memory:", key: () => null, fetch: async () => new Response("", { status: 503 }), price: () => null, move: () => null, tell: () => {}, grave: () => {}, now, log: () => {} }),
      newsKey,
      critic: new Critic({ path: ":memory:", key: () => null, price: () => null, ask: async () => { throw new Error("off"); }, check: async () => null, now, log: () => {} }),
      claudeKey,
      panel: new Panel({ path: ":memory:", key: () => null, price: () => null, now, log: () => {}, tell: () => {}, check: async () => null, ask: async () => { throw new Error("off"); } }),
      hive,
      jev: new SecondVote({ path: ":memory:", key: () => null, jev: () => ({ decide: async () => { throw new Error("off"); } }), check: async () => null, signals: () => [], result: () => null, scene: () => ({}), now, log: () => {} }),
      jevKey,
      duel: new Duel({ path: ":memory:", signals: () => [], now }),
      aiKeys,
      world: new World({ fetch: async () => new Response("", { status: 503 }), now }),
      pressure: new Pressure(store, now),
      tape: new Tape(now),
      readings: new Readings(store, now),
      brokers: new Brokers(dir),
      scenes: new SceneBook(store, now),
      phone: new Phone({ dir, now, fetch: async () => new Response("") }),
      copier: new Copier({ dest: join(dir, "c"), apart: false, now, tell: () => {}, run: async () => {} }),
      cloud: new Cloud({ dir, dest: "", run: async () => {}, tell: () => {}, now }),
      board: new Board({ store, before: () => [], gold: async () => { throw new Error("off"); }, now }),
      controls,
      journal: new Journal(now),
      crypto: new CryptoBridge("http://127.0.0.1:9"),
      now,
    });
    await new Promise<void>((r) => server.once("listening", r));
    const port = (server.address() as AddressInfo).port;
    cleanup.push(async () => {
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
      hive.stop();
      workshop.stop();
      own.stop();
      live.stop();
      store.close();
      rmSync(dir, { recursive: true, force: true });
    });

    const call = (method: string, path: string, headers: http.OutgoingHttpHeaders = {}): Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }> =>
      new Promise((resolve, reject) => {
        const req = http.request({ host: "127.0.0.1", port, method, path, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
          let body = "";
          res.setEncoding("utf8");
          res.on("data", (c) => (body += c));
          res.on("end", () => resolve({ status: res.statusCode!, body, headers: res.headers }));
        });
        req.on("error", reject);
        req.end();
      });

    const protectedPaths = [
      "/b3/admin/b3-flex/lab",
      "/b3/hive-mind",
      "/b3/hive-mind/query?q=mola",
      "/b3/hive-mind/report",
      "/b3/hive-mind/path?from=bee:recuo-dia-estreito&to=coin:WIN",
      "/b3/hive-mind/explain?node=bee:recuo-dia-estreito",
    ];
    for (const p of protectedPaths) expect((await call("GET", p)).status, p).toBe(401);

    const login = await call("POST", "/b3/login", { "x-owner-password": encodeURIComponent(pw) });
    const cookie = { cookie: login.headers["set-cookie"]![0]!.split(";")[0]! };

    const labRes = await call("GET", "/b3/admin/b3-flex/lab", cookie);
    expect(labRes.status).toBe(200);
    const labJson = JSON.parse(labRes.body) as { rehearsal: boolean; ranking: { rows: unknown[] }; memory: { nodes: number } };
    expect(labJson.rehearsal).toBe(true);
    expect(labJson.ranking.rows.length).toBe(FROZEN.rules.length);
    expect(labJson.memory.nodes).toBeGreaterThan(0);

    const graphRes = await call("GET", "/b3/hive-mind", cookie);
    expect(graphRes.status).toBe(200);
    expect(JSON.parse(graphRes.body)).toMatchObject({ graph: { name: "beebots b3 colmeia" } });

    const queryRes = await call("GET", "/b3/hive-mind/query?q=mola", cookie);
    expect(queryRes.status).toBe(200);
    expect((JSON.parse(queryRes.body) as { focus: string[] }).focus).toContain("bee:recuo-dia-estreito");

    const reportRes = await call("GET", "/b3/hive-mind/report", cookie);
    expect(reportRes.status).toBe(200);
    expect(reportRes.headers["content-type"]).toContain("text/markdown");
    expect(reportRes.body).toContain("# Relatório da memória da colmeia");

    const pathRes = await call("GET", "/b3/hive-mind/path?from=bee:recuo-dia-estreito&to=coin:WIN", cookie);
    expect(pathRes.status).toBe(200);
    expect((JSON.parse(pathRes.body) as { steps: string[] }).steps).toEqual(["Mola -traded-> Mini índice"]);

    expect((await call("GET", "/b3/hive-mind/explain?node=bee:recuo-dia-estreito", cookie)).status).toBe(200);
    expect((await call("GET", "/b3/hive-mind/explain?node=inexistente", cookie)).status).toBe(404);
  });
});
