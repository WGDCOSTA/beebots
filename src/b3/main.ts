// The B3 engine: its own process and database, separate from the crypto engine. It receives market data and shows it.
// It also shows the signals of the frozen rules, and a team of agents that follow them with made-up money. A gold agent, a forex team, one of the indices and one of the night read public prices abroad, and one more reads the news. It cannot trade: there is no order code here or in the reader.
import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Alerts } from "../alerts.js";
import { letGoOfAborted } from "../late-abort.js";
import { log } from "../log.js";
import { redactString } from "../redact.js";
import { readAuth } from "./auth.js";
import { Copier } from "./backup.js";
import { Cloud } from "./cloud.js";
import { b3Date, phaseAt, sessionOn } from "./calendar.js";
import { loadB3Config } from "./config.js";
import { NIGHT } from "./admin.js";
import { Controls } from "./controls.js";
import { CryptoBridge } from "./crypto-bridge.js";
import { comment, mostOf } from "./hive/council.js";
import { Hive } from "./hive/hive.js";
import { Jev } from "../jev.js";
import { sceneOf } from "./jev/scene.js";
import { MODEL, PRICE, SecondVote, TIMEOUT_MS, tryJev } from "./jev/second.js";
import { Duel } from "./duel.js";
import { Journal } from "./journal.js";
import { Workshop } from "./flex/workshop.js";
import { WorkshopStore } from "./flex/workshop-store.js";
import type { Recipe } from "./flex/recipe.js";
import type { Trial } from "./flex/trial.js";
import { ForexAgent } from "./forex/agent.js";
import { GoldAgent } from "./gold/agent.js";
import { IndexAgent } from "./indices/agent.js";
import { Board } from "./indicators/board.js";
import { Ingest } from "./ingest.js";
import { B3Market } from "./market.js";
import { askClaude, Critic, tryClaude } from "./news/critic.js";
import { CLAUDE_KEY, JEV_KEY, NewsKey } from "./news/finnhub.js";
import { Newsroom } from "./news/room.js";
import type { Market } from "./news/topics.js";
import { NightAgent } from "./night/agent.js";
import { askBrain, KEY, tryBrain } from "./opinion/brains.js";
import { AssistantService } from "./assistente/service.js";
import { AssistantStore } from "./assistente/store.js";
import { ELEVENLABS_KEY, VoiceService } from "./assistente/voice.js";
import { Panel } from "./opinion/panel.js";
import { Phone } from "./phone.js";
import { DiaryStore } from "./scalp/diary-store.js";
import { LearnStore } from "./scalp/learn-store.js";
import { FROZEN } from "./scalp/frozen.js";
import { LiveStore } from "./scalp/live-store.js";
import { LiveSignals } from "./scalp/live.js";
import { Agenda } from "./scalp/news.js";
import { Team } from "./scalp/team.js";
import { startB3Server } from "./server.js";
import { Brokers } from "./stats/brokers.js";
import { Pressure } from "./stats/pressure.js";
import { Readings } from "./stats/readings.js";
import { SceneBook } from "./stats/scenes.js";
import { Tape } from "./stats/tape.js";
import { B3Store } from "./store.js";
import { OperatorLink } from "./operator.js";
import { ASSETS } from "./types.js";
import { WarningWatch } from "./watch.js";
import { World } from "./world/markets.js";

const CHECK_MS = 5000;
const DAY_MS = 86_400_000;
const MOVE_MS = 10 * 60_000;
const COPY_CHECK_MS = 60_000;
const COPY_TIMEOUT_MS = 10 * 60_000;
/** The first one takes everything, on the connection of a home. */
const CLOUD_TIMEOUT_MS = 2 * 3_600_000;
const toolAt = (name: string) => fileURLToPath(new URL(`../tools/${name}${import.meta.url.endsWith(".ts") ? ".ts" : ".js"}`, import.meta.url));
const CLI = toolAt("b3");
const TRIAL_TIMEOUT_MS = 3 * 60_000;

/** Tests a strategy in a process of its own, so that the prices keep arriving here. */
function runTrial(dir: string, recipe: Recipe): Promise<Trial> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [...process.execArgv, toolAt("b3-flex")], { env: { ...process.env, B3_DIR: dir }, timeout: TRIAL_TIMEOUT_MS, windowsHide: true });
    let [out, said] = ["", ""];
    child.stdout.setEncoding("utf8").on("data", (x: string) => (out += x));
    child.stderr.setEncoding("utf8").on("data", (x: string) => (said = (said + x).slice(-4000)));
    child.on("error", reject);
    child.on("close", (code) => {
      try {
        if (code !== 0) throw new Error(code === null ? "O teste demorou demais e foi interrompido." : redactString(said.trim().split("\n").at(-1) || "O teste não terminou."));
        resolve(JSON.parse(out) as Trial);
      } catch (err) {
        reject(err as Error);
      }
    });
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify(recipe));
  });
}

const errorText = (err: unknown) => redactString(err instanceof Error ? err.message : String(err));

function fail(msg: string): never {
  process.stderr.write(`${msg}\n`);
  process.exit(1);
}

function main(): void {
  const cfg = loadB3Config(process.env);
  const journal = new Journal();
  const auth = readAuth(cfg.dir) ?? fail("Crie a senha: pnpm b3:cli senha");
  const store = new B3Store(join(cfg.dir, "b3.sqlite"));
  const market = new B3Market(store);
  const alerts = new Alerts(cfg.alertWebhookUrl);
  const watch = new WarningWatch();
  const controls = new Controls(cfg.dir);
  const { limits, paused } = controls;
  const phone = new Phone({ dir: cfg.dir, fetch });
  const tell = (text: string) => {
    alerts.send(`B3: ${text}`);
    void phone.send({ title: "Beebots B3: atenção", message: text });
  };
  const outside = (command: string, timeout: number) => async () => {
    try {
      await promisify(execFile)(process.execPath, [...process.execArgv, CLI, command], { timeout, windowsHide: true });
    } catch (err) {
      const said = String((err as { stderr?: string }).stderr ?? "").trim().split("\n").at(-1);
      throw new Error(redactString(said || "a cópia não terminou"));
    }
  };
  const copier = new Copier({ ...cfg.copies, tell, run: outside("copia", COPY_TIMEOUT_MS) });
  const cloud = new Cloud({ dir: cfg.dir, dest: cfg.copies.dest, tell, run: outside("nuvem", CLOUD_TIMEOUT_MS) });
  const copy = () => void copier.tick().then(() => cloud.tick());
  store.prune(Date.now());

  const file = join(cfg.dir, "sinais.sqlite");
  const live = new LiveStore(file);
  const learned = <T>(read: (x: LearnStore) => T): T => {
    const book = new LearnStore(file, { readOnly: true });
    try {
      return read(book);
    } finally {
      book.close();
    }
  };
  /** Read when the day starts: who the night put into the team works from the next session on. */
  const born = (date: string) => learned((x) => x.team().filter((t) => t.after < date).map((t) => t.rule));
  const signals = new LiveSignals({ limits, dir: cfg.dir, store, market, live, born, log: (s) => log.warn(redactString(s)) });
  const nights = () => {
    const diary = new DiaryStore(file, { readOnly: true });
    try {
      return learned((x) => x.joined(diary.days()));
    } finally {
      diary.close();
    }
  };
  const agenda = new Agenda(cfg.dir);
  const priceOf = (m: Market): number | null => {
    if (m === "XAU") return gold.view().price;
    const { quote } = signals.level(m);
    return quote && (quote.bid + quote.ask) / 2;
  };
  const newsKey = new NewsKey(cfg.dir);
  const claudeKey = new NewsKey(cfg.dir, CLAUDE_KEY);
  const critic = new Critic({ path: join(cfg.dir, "alertas.sqlite"), key: claudeKey.get, price: priceOf, ask: askClaude, check: tryClaude, log: (s) => log.warn(redactString(s)) });
  const aiKeys = { openai: new NewsKey(cfg.dir, KEY.openai), kimi: new NewsKey(cfg.dir, KEY.kimi), zai: new NewsKey(cfg.dir, KEY.zai) };
  const panel = new Panel({ limits, path: join(cfg.dir, "pareceres.sqlite"), key: (w) => (w === "claude" ? claudeKey : aiKeys[w]).get(), price: priceOf, ask: askBrain, check: tryBrain, tell: (n) => void phone.send(n), log: (s) => log.warn(redactString(s)) });
  const newsroom: Newsroom = new Newsroom({
    path: join(cfg.dir, "alertas.sqlite"), fetch, key: newsKey.get, price: priceOf, tell: (n) => void phone.send(n), grave: (h) => void critic.consider(h), log: (s) => log.warn(redactString(s)),
    move: (m) => {
      if (m === "XAU") return null;
      const [now, symbol] = [priceOf(m), signals.symbol(m)];
      if (now === null || !symbol) return null;
      const at = Date.now();
      const [first] = store.bars(symbol, at - MOVE_MS, at);
      return first ? now / first.o - 1 : null;
    },
  });
  // It reads what the nights wrote; nothing here reads it back.
  const hive = new Hive({
    path: join(cfg.dir, "colmeia.sqlite"), key: (w) => (w === "claude" ? claudeKey : aiKeys[w]).get(), chosen: controls.voice, most: mostOf, ask: comment, log: (s) => log.warn(redactString(s)),
    stamp: () => {
      const diary = new DiaryStore(file, { readOnly: true });
      try {
        return [diary.stamp(), learned((x) => x.stamp()), live.retired().length, newsroom.past().filter((a) => a.after).length].join(" ");
      } finally {
        diary.close();
      }
    },
    past: () => ({
      ...learned((x) => ({ rules: [...FROZEN.rules, ...x.team().map((t) => t.rule)], ideas: x.ideas(), events: x.events() })),
      days: nights(), retired: live.retired().map((r) => r.method), alerts: newsroom.past(),
    }),
  });
  // It votes on each signal of the bees and is only written down: nothing that trades is given it.
  const jevKey = new NewsKey(cfg.dir, JEV_KEY);
  const pressure = new Pressure(store);
  const jev = new SecondVote({
    path: join(cfg.dir, "jev.sqlite"), key: jevKey.get, jev: (apiKey) => new Jev({ apiKey, model: MODEL, timeoutMs: TIMEOUT_MS, dailyUsdCap: Infinity, usdPerMTok: PRICE }), check: tryJev,
    signals: (date) => live.signals(date), result: (s) => live.result(s), log: (s) => log.warn(redactString(s)),
    scene: (s) => {
      const session = sessionOn(s.asset === "WIN" ? "win" : "wdo", b3Date(s.signalAt));
      const minutes = signals.view().rules.find((r) => r.method === s.method)?.minutes;
      return sceneOf(s, { candles: minutes ? signals.candles(s.asset, minutes) : null, five: pressure.view(s.asset, s.symbol, null).five, bee: hive.bee(s.method), closesAt: session.status === "open" ? session.closeMs : null });
    },
  });
  const duel = new Duel({ path: join(cfg.dir, "placar.sqlite"), signals: () => panel.ran("claude").flatMap((s) => (s.market === "XAU" ? [] : [{ asset: s.market, at: s.at, side: s.side, entry: s.entry, exit: s.exit }])) });
  const team = new Team({ limits, paused, live, born, days: nights, pause: (at, asset) => agenda.pause(at) ?? newsroom.pause(at, asset), log: (s) => log.warn(redactString(s)) });
  const operator = new OperatorLink({
    dir: cfg.dir, trades: team.trades, bees: () => team.working(), stopNow: signals.stopNow, log: (s) => log.warn(redactString(s)),
    quotes: () => Object.fromEntries((["WIN", "WDO"] as const).flatMap((a) => {
      const [symbol, { quote }] = [signals.symbol(a), signals.level(a)];
      return symbol && quote ? [[symbol, quote]] : [];
    })),
  });
  // Gold moves with the American numbers; Brazil's do not matter to it.
  const abroad = (at: number) => {
    const news = agenda.pause(at);
    return news?.name.includes("EUA") ? news : null;
  };
  const gold = new GoldAgent({ limits, paused, path: join(cfg.dir, "ouro.sqlite"), fetch, pause: (at) => abroad(at) ?? newsroom.pause(at, "XAU"), log: (s) => log.warn(redactString(s)) });
  // The news that move gold are the dollar's, and so all the pairs'.
  const forex = new ForexAgent({ limits, paused, path: join(cfg.dir, "forex.sqlite"), fetch, pause: (at) => abroad(at) ?? newsroom.pause(at, "XAU"), tell: (n) => void phone.send(n), log: (s) => log.warn(redactString(s)) });
  // What moves the dollar moves the American indices too.
  const indices = new IndexAgent({ limits, paused, path: join(cfg.dir, "indices.sqlite"), fetch, pause: (at) => abroad(at) ?? newsroom.pause(at, "XAU"), tell: (n) => void phone.send(n), log: (s) => log.warn(redactString(s)) });
  const night = new NightAgent({
    limits, paused: () => paused(NIGHT),
    path: join(cfg.dir, "fora.sqlite"), fetch, dollar: () => signals.dollar(), index: () => signals.index(), bars: (symbol, from, to) => store.bars(symbol, from, to),
    pause: (at) => agenda.pause(at) ?? newsroom.pause(at, "WDO"), log: (s) => log.warn(redactString(s)),
  });
  // The owner's own strategies: signals, account and file apart from the bees'.
  const mine = join(cfg.dir, "oficina.sqlite");
  const mineLive = new LiveStore(mine);
  const workshop = new Workshop({
    store: new WorkshopStore(mine), run: (recipe) => runTrial(cfg.dir, recipe), log: (s) => log.warn(redactString(s)),
    live: (rules, stopped) => ({
      signals: new LiveSignals({ limits, dir: cfg.dir, store, market, live: mineLive, rules, log: (s) => log.warn(redactString(s)) }),
      team: new Team({ limits, paused: (id) => paused(id) || stopped(id), live: mineLive, rules, days: () => [], pause: (at, asset) => agenda.pause(at) ?? newsroom.pause(at, asset), log: (s) => log.warn(redactString(s)) }),
    }),
  });
  const assistantStore = new AssistantStore(join(cfg.dir, "assistente.sqlite"));
  const elevenlabsKey = new NewsKey(cfg.dir, ELEVENLABS_KEY);
  const voice = new VoiceService({ key: elevenlabsKey, store: assistantStore, now: Date.now });
  const assistente = new AssistantService({
    store: assistantStore,
    market,
    signals,
    team,
    diary: () => {
      const file = join(cfg.dir, "sinais.sqlite");
      if (!existsSync(file)) return [];
      const ds = new DiaryStore(file, { readOnly: true });
      try {
        return ds.days();
      } finally {
        ds.close();
      }
    },
    newsroom,
    gold,
    forex,
    indices,
    claudeKey,
    aiKeys,
    controls,
    phone,
    operator,
    now: Date.now,
  });
  const server = startB3Server({ workshop, cfg, auth, ingest: new Ingest(store), market, signals, team, operator, agenda, live, gold, forex, indices, night, newsroom, newsKey, critic, claudeKey, panel, hive, jev, jevKey, duel, aiKeys, world: new World({ fetch }), pressure, tape: new Tape(), readings: new Readings(store), brokers: new Brokers(cfg.dir), scenes: new SceneBook(store), phone, copier, cloud, controls, journal, crypto: new CryptoBridge(cfg.cryptoUrl), assistente, voice, elevenlabsKey, board: new Board({ store, before: (asset) => signals.earlier(asset), gold: (minutes) => gold.candles(minutes) }) });
  server.on("listening", () => {
    log.info("b3 engine listening", { port: cfg.port });
    copy();
  });
  server.on("error", (err: NodeJS.ErrnoException) => {
    store.close();
    fail(err.code === "EADDRINUSE" ? `A porta ${cfg.port} já está em uso. O Beebots B3 já está aberto?` : errorText(err));
  });

  const check = setInterval(() => {
    const now = Date.now();
    const open = ASSETS.some((a) => phaseAt(a.kind, now) === "open");
    for (const w of watch.check(market.snapshot().warnings, open)) tell(w);
  }, CHECK_MS);
  const copies = setInterval(copy, COPY_CHECK_MS);
  const prune = setInterval(() => store.prune(Date.now()), DAY_MS);

  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    clearInterval(check);
    clearInterval(prune);
    clearInterval(copies);
    server.close(() => {
      store.close();
      assistantStore.close();
      live.stop();
      workshop.stop();
      mineLive.stop();
      gold.stop();
      forex.stop();
      indices.stop();
      night.stop();
      newsroom.stop();
      critic.stop();
      panel.stop();
      hive.stop();
      jev.stop();
      duel.stop();
      process.exit(0);
    });
    server.closeAllConnections();
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

process.on("unhandledRejection", letGoOfAborted);
try {
  main();
} catch (err) {
  fail(errorText(err));
}
