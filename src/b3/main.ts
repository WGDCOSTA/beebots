// The B3 engine: its own process and database, separate from the crypto engine. It receives market data and shows it.
// It also shows the signals of the frozen rules, and a team of agents that follow them with made-up money. A gold agent and an agent of the night read public prices abroad. It cannot trade: there is no order code here or in the reader.
import { join } from "node:path";
import { Alerts } from "../alerts.js";
import { log } from "../log.js";
import { redactString } from "../redact.js";
import { readAuth } from "./auth.js";
import { phaseAt } from "./calendar.js";
import { loadB3Config } from "./config.js";
import { GoldAgent } from "./gold/agent.js";
import { Ingest } from "./ingest.js";
import { B3Market } from "./market.js";
import { NightAgent } from "./night/agent.js";
import { DiaryStore } from "./scalp/diary-store.js";
import { LiveStore } from "./scalp/live-store.js";
import { LiveSignals } from "./scalp/live.js";
import { Agenda } from "./scalp/news.js";
import { Team } from "./scalp/team.js";
import { startB3Server } from "./server.js";
import { Brokers } from "./stats/brokers.js";
import { Pressure } from "./stats/pressure.js";
import { Readings } from "./stats/readings.js";
import { Tape } from "./stats/tape.js";
import { B3Store } from "./store.js";
import { ASSETS } from "./types.js";
import { WarningWatch } from "./watch.js";

const CHECK_MS = 5000;
const DAY_MS = 86_400_000;

const errorText = (err: unknown) => redactString(err instanceof Error ? err.message : String(err));

function fail(msg: string): never {
  process.stderr.write(`${msg}\n`);
  process.exit(1);
}

function main(): void {
  const cfg = loadB3Config(process.env);
  const auth = readAuth(cfg.dir) ?? fail("Crie a senha: pnpm b3:cli senha");
  const store = new B3Store(join(cfg.dir, "b3.sqlite"));
  const market = new B3Market(store);
  const alerts = new Alerts(cfg.alertWebhookUrl);
  const watch = new WarningWatch();
  store.prune(Date.now());

  const file = join(cfg.dir, "sinais.sqlite");
  const live = new LiveStore(file);
  const signals = new LiveSignals({ dir: cfg.dir, store, market, live, log: (s) => log.warn(redactString(s)) });
  const nights = () => {
    const diary = new DiaryStore(file, { readOnly: true });
    try {
      return diary.days();
    } finally {
      diary.close();
    }
  };
  const agenda = new Agenda(cfg.dir);
  const team = new Team({ live, days: nights, pause: (at) => agenda.pause(at), log: (s) => log.warn(redactString(s)) });
  // Gold moves with the American numbers; Brazil's do not matter to it.
  const abroad = (at: number) => {
    const news = agenda.pause(at);
    return news?.name.includes("EUA") ? news : null;
  };
  const gold = new GoldAgent({ path: join(cfg.dir, "ouro.sqlite"), fetch, pause: abroad, log: (s) => log.warn(redactString(s)) });
  const night = new NightAgent({
    path: join(cfg.dir, "fora.sqlite"), fetch, dollar: () => signals.dollar(), index: () => signals.index(), bars: (symbol, from, to) => store.bars(symbol, from, to),
    pause: (at) => agenda.pause(at), log: (s) => log.warn(redactString(s)),
  });
  const server = startB3Server({ cfg, auth, ingest: new Ingest(store), market, signals, team, agenda, live, gold, night, pressure: new Pressure(store), tape: new Tape(), readings: new Readings(store), brokers: new Brokers(cfg.dir) });
  server.on("listening", () => log.info("b3 engine listening", { port: cfg.port }));
  server.on("error", (err: NodeJS.ErrnoException) => {
    store.close();
    fail(err.code === "EADDRINUSE" ? `A porta ${cfg.port} já está em uso. O Beebots B3 já está aberto?` : errorText(err));
  });

  const check = setInterval(() => {
    const now = Date.now();
    const open = ASSETS.some((a) => phaseAt(a.kind, now) === "open");
    for (const w of watch.check(market.snapshot().warnings, open)) alerts.send(`B3: ${w}`);
  }, CHECK_MS);
  const prune = setInterval(() => store.prune(Date.now()), DAY_MS);

  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    clearInterval(check);
    clearInterval(prune);
    server.close(() => {
      store.close();
      live.stop();
      gold.stop();
      night.stop();
      process.exit(0);
    });
    server.closeAllConnections();
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

try {
  main();
} catch (err) {
  fail(errorText(err));
}
