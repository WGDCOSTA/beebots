// The B3 engine's HTTP door, for this computer only: the reader delivers data with its token, the owner reads with a
// password session, and the dashboard's static files are public (they hold no data).
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createReadStream, existsSync, statSync } from "node:fs";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, sep } from "node:path";
import { ZodError } from "zod";
import { PasswordGate, readJson, send } from "../gate.js";
import { log } from "../log.js";
import { safeError } from "../redact.js";
import { explain as memoryExplain, path as memoryPath } from "../graph/memory.js";
import { adminView, agentsOf, flexView, fxView, GROUPS, indicesView, SOURCES } from "./admin.js";
import { careersView } from "./careers.js";
import { b3GraphExport, b3GraphQuery, b3HiveReport, flexLabView } from "./flex/lab.js";
import { catalog } from "./flex/recipe.js";
import type { Workshop } from "./flex/workshop.js";
import type { B3Auth } from "./auth.js";
import { b3Date, turnAhead } from "./calendar.js";
import type { B3Config } from "./config.js";
import type { Controls } from "./controls.js";
import type { CryptoBridge } from "./crypto-bridge.js";
import { DailyStore } from "./daily/store.js";
import { DiaryStore } from "./scalp/diary-store.js";
import { diaryReport, KIND } from "./scalp/diary.js";
import { LearnStore } from "./scalp/learn-store.js";
import { learnReport } from "./scalp/learn.js";
import type { LiveStore } from "./scalp/live-store.js";
import type { ForexAgent } from "./forex/agent.js";
import { isPeriod } from "./fx-metrics.js";
import type { GoldAgent } from "./gold/agent.js";
import type { IndexAgent } from "./indices/agent.js";
import type { Critic } from "./news/critic.js";
import type { NewsKey } from "./news/finnhub.js";
import type { Newsroom } from "./news/room.js";
import type { NightAgent } from "./night/agent.js";
import type { Agenda } from "./scalp/news.js";
import type { Team } from "./scalp/team.js";
import { checkLive, type LiveSignals } from "./scalp/live.js";
import { ScalpStore } from "./scalp/store.js";
import { ASSETS, type Asset } from "./scalp/download.js";
import { FROZEN } from "./scalp/frozen.js";
import { idsIn, settingsIn, type Board, type BoardView } from "./indicators/board.js";
import { MINUTES } from "./indicators/past.js";
import { why } from "./indicators/why.js";
import { beeName } from "./names.js";
import { WHO, type Who } from "./opinion/brains.js";
import { PRESS, type OperatorLink } from "./operator.js";
import type { Duel } from "./duel.js";
import type { Hive } from "./hive/hive.js";
import type { SecondVote } from "./jev/second.js";
import type { Panel } from "./opinion/panel.js";
import { brasilia, pictureOf, type Seen } from "./opinion/picture.js";
import type { Brokers } from "./stats/brokers.js";
import { outlook } from "./stats/outlook.js";
import type { Pressure } from "./stats/pressure.js";
import type { Readings } from "./stats/readings.js";
import type { SceneBook } from "./stats/scenes.js";
import { statsReport } from "./stats/report.js";
import type { Tape } from "./stats/tape.js";
import type { Copier } from "./backup.js";
import type { AssistantService } from "./assistente/service.js";
import type { VoiceService } from "./assistente/voice.js";
import type { Cloud } from "./cloud.js";
import { tablesSql } from "./cloud-tables.js";
import type { Ingest } from "./ingest.js";
import type { Journal } from "./journal.js";
import type { B3Market } from "./market.js";
import { SignalNotices, type Phone } from "./phone.js";
import type { World } from "./world/markets.js";

const MAX_BODY = 2 * 1024 * 1024;
const SESSION_MS = 12 * 3_600_000;
const COOKIE = "b3_session";
const MAX_STREAMS = 10;
/** Claude's key came first, with the note of impact. */
const AIS = WHO.filter((w): w is Exclude<Who, "claude"> => w !== "claude");
const MAX_BUFFERED = 256 * 1024;

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

const digest = (s: string) => createHash("sha256").update(s).digest();
const sameSecret = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

const BROKEN = "Salve os limites primeiro: o arquivo das suas escolhas está com defeito.";
export function startB3Server(d: { cfg: B3Config; auth: B3Auth; ingest: Ingest; market: B3Market; signals: LiveSignals; team: Team; operator: OperatorLink; agenda: Agenda; live: LiveStore; gold: GoldAgent; forex: ForexAgent; indices: IndexAgent; night: NightAgent; workshop: Workshop; newsroom: Newsroom; newsKey: NewsKey; critic: Critic; claudeKey: NewsKey; panel: Panel; hive: Hive; jev: SecondVote; jevKey: NewsKey; duel: Duel; aiKeys: Record<Exclude<Who, "claude">, NewsKey>; world: World; pressure: Pressure; tape: Tape; readings: Readings; brokers: Brokers;
  scenes: SceneBook; phone: Phone; copier: Copier; cloud: Cloud; board: Board; controls: Controls; journal: Journal; crypto: CryptoBridge; assistente?: AssistantService; voice?: VoiceService; elevenlabsKey?: NewsKey; now?: () => number }): http.Server {
  const now = d.now ?? Date.now;
  const gate = new PasswordGate("x-owner-password", () => d.auth.passwordHash, "b3 login", now);
  const sessions = new Map<string, number>();
  const streams = new Map<ServerResponse, string>();
  const notices = new SignalNotices((n) => void d.phone.send(n), () => d.controls.limits().contracts);

  const sessionId = (req: IncomingMessage) => new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]{43})(?:;|$)`).exec(req.headers.cookie ?? "")?.[1] ?? "";
  const alive = (id: string) => {
    const until = sessions.get(id);
    if (until === undefined) return false;
    if (now() <= until) return true;
    sessions.delete(id);
    return false;
  };
  const isReader = (req: IncomingMessage) => sameSecret(req.headers.authorization ?? "", `Bearer ${d.auth.ingestToken}`);

  const picture = () => {
    const [signals, night] = [d.signals.view(), d.night.view()];
    const sp500 = night.markets.find((m) => m.id === "sp500")?.change ?? null;
    const stats = ASSETS.map((asset) => {
      const { quote, close } = d.signals.level(asset);
      const { symbol = null, gray = null } = signals.assets.find((a) => a.asset === asset) ?? {};
      return { asset, outlook: outlook(asset, now(), quote && close ? (quote.bid + quote.ask) / 2 / close - 1 : null, sp500), pressure: d.pressure.view(asset, symbol, gray), tape: d.tape.view(asset, symbol, gray) };
    });
    return { ...d.market.snapshot(), turns: { WIN: turnAhead("win", now()), WDO: turnAhead("wdo", now()) }, signals, team: d.team.view(), news: d.agenda.view(now()), room: d.newsroom.view(), critic: d.critic.view(), gold: d.gold.view(), forex: d.forex.view(), indices: d.indices.view(), night, stats, suggested: d.panel.followed() };
  };
  /** The bees act on what the signals have just found. */
  const act = () => {
    const news = d.signals.tick();
    const changed = [d.team.tick(), d.night.tick(), d.workshop.tick(), news].some(Boolean);
    d.operator.tick();
    if (changed) {
      try {
        notices.tick(d.signals.view(), d.team.view());
        notices.tick(d.workshop.signals.view(), d.workshop.team.view());
      } catch (err) {
        log.error("b3 notice failed", { err: safeError(err) });
      }
    }
    return changed;
  };

  /** What the book and the tape say each second is kept, to count later how often the price follows. */
  const keep = () => {
    try {
      for (const { asset, symbol, gray } of d.signals.view().assets) {
        const { quote } = d.signals.level(asset);
        if (symbol) d.readings.tick(asset, symbol, quote && (quote.bid + quote.ask) / 2, d.tape.view(asset, symbol, gray).readings);
      }
    } catch (err) {
      log.error("b3 readings failed", { err: safeError(err) });
    }
  };

  const server = http.createServer((req, res) => {
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("x-frame-options", "DENY");
    handle(req, res).catch((err) => {
      log.error("b3 request failed", { err: safeError(err) });
      if (!res.headersSent) send(res, 500, { error: "internal error" });
      else res.destroy();
    });
  });

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    // A web page elsewhere can point its own domain at 127.0.0.1; only the real local names are served.
    const { port } = server.address() as AddressInfo;
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    if (!hosts.includes(req.headers.host ?? "")) return send(res, 403, { error: "forbidden" });
    const origin = req.headers.origin;
    if (req.method !== "GET" && origin !== undefined && !hosts.some((h) => origin === `http://${h}`)) return send(res, 403, { error: "forbidden" });

    const path = (req.url ?? "/").split("?")[0]!;
    // The panel shows the crypto engine too. Its own password still counts there.
    if ((req.method === "POST" && path.startsWith("/admin/")) || (req.method === "GET" && path.startsWith("/bee-image/"))) return alive(sessionId(req)) ? d.crypto.pass(req.url!, req, res) : send(res, 401, { error: "login needed" });
    if (!path.startsWith("/b3/")) return req.method === "GET" ? serveFile(path, res) : send(res, 405, { error: "method not allowed" });

    const lab = req.method === "GET" ? /^\/b3\/(daily|scalp|stats|indicadores)(?:\/(.*))?$/.exec(path) : null;
    if (!lab) switch (`${req.method} ${path}`) {
      case "GET /b3/health":
        return send(res, 200, { ok: true });
      case "POST /b3/ingest":
        return isReader(req) ? ingest(req, res) : send(res, 401, { error: "unauthorized" });
      case "GET /b3/ingest/state":
        return isReader(req) ? send(res, 200, d.ingest.state(b3Date(now()))) : send(res, 401, { error: "unauthorized" });
      case "POST /b3/login":
        return login(req, res);
      case "POST /b3/logout":
      case "GET /b3/snapshot":
      case "GET /b3/events":
      case "GET /b3/mercados":
      case "GET /b3/avisos":
      case "GET /b3/avisos/tabelas":
      case "POST /b3/avisos/celular":
      case "POST /b3/avisos/teste":
      case "POST /b3/avisos/copia":
      case "POST /b3/avisos/nuvem":
      case "POST /b3/avisos/noticias":
      case "POST /b3/avisos/nota":
      case "POST /b3/avisos/openai":
      case "POST /b3/avisos/kimi":
      case "POST /b3/avisos/zai":
      case "POST /b3/avisos/jev":
      case "POST /b3/avisos/elevenlabs":
      case "GET /b3/admin":
      case "GET /b3/admin/ouro-forex":
      case "GET /b3/admin/indices":
      case "GET /b3/admin/b3-flex":
      case "GET /b3/admin/b3-flex/lab":
      case "GET /b3/admin/predio":
      case "GET /b3/admin/operador":
      case "POST /b3/admin/operador":
      case "GET /b3/admin/oficina":
      case "GET /b3/admin/oficina/teste":
      case "GET /b3/admin/oficina/catalogo":
      case "POST /b3/admin/oficina/testar":
      case "POST /b3/admin/oficina/salvar":
      case "POST /b3/admin/oficina/acompanhar":
      case "POST /b3/admin/oficina/arquivar":
      case "POST /b3/admin/oficina/pecas":
      case "POST /b3/admin/limites":
      case "POST /b3/admin/pausa":
      case "POST /b3/admin/voz":
      case "GET /b3/parecer":
      case "POST /b3/parecer":
      case "POST /b3/parecer/sinal":
      case "GET /b3/colmeia":
      case "POST /b3/colmeia":
      case "GET /b3/hive-mind":
      case "GET /b3/hive-mind/query":
      case "GET /b3/hive-mind/report":
      case "GET /b3/hive-mind/path":
      case "GET /b3/hive-mind/explain":
      case "GET /b3/jev":
      case "POST /b3/jev":
      case "GET /b3/placar":
      case "POST /b3/placar":
      case "GET /b3/assistente/estado":
      case "POST /b3/assistente/chat":
      case "GET /b3/assistente/paineis":
      case "POST /b3/assistente/paineis":
      case "POST /b3/assistente/paineis/acao":
      case "POST /b3/assistente/voz/falar":
      case "POST /b3/assistente/voz/ouvir":
      case "POST /b3/assistente/confirmar":
        break;
      default:
        return send(res, 404, { error: "not found" });
    }

    const id = sessionId(req);
    if (!alive(id)) return send(res, 401, { error: "login needed" });
    if (path === "/b3/snapshot") return send(res, 200, picture());
    if (path === "/b3/events") return stream(id, res);
    if (path === "/b3/mercados") return send(res, 200, await d.world.view(new URLSearchParams((req.url ?? "").split("?")[1]).get("fuso") ?? undefined));
    if (path === "/b3/avisos/tabelas") return send(res, 200, { sql: tablesSql() });
    if (path.startsWith("/b3/avisos")) return care(path, req, res);
    if (path === "/b3/admin/ouro-forex" || path === "/b3/admin/indices") {
      const period = new URLSearchParams((req.url ?? "").split("?")[1]).get("periodo") ?? "7d";
      return isPeriod(period) ? send(res, 200, path.endsWith("indices") ? indicesView(d, period, now()) : fxView(d, period, now())) : send(res, 400, { error: "invalid period" });
    }
    if (path === "/b3/admin/b3-flex") {
      const q = new URLSearchParams((req.url ?? "").split("?")[1]);
      const [period, group, source] = [q.get("periodo") ?? "7d", GROUPS.find((x) => x === (q.get("grupo") ?? "equipe")), SOURCES.find((x) => x === (q.get("fonte") ?? "vivo"))];
      return isPeriod(period) && group && source ? send(res, 200, flexView({ ...d, diary }, { period, group, source }, now())) : send(res, 400, { error: "invalid query" });
    }
    if (path === "/b3/admin/b3-flex/lab") return send(res, 200, flexLab());
    if (path === "/b3/admin/predio") return send(res, 200, careers());
    if (path === "/b3/admin/operador") return req.method === "GET" ? send(res, 200, d.operator.view()) : press(req, res);
    if (path.startsWith("/b3/admin/oficina")) return workshop(path.split("/")[4], req, res);
    if (path.startsWith("/b3/admin")) return owner(path, req, res);
    if (path === "/b3/parecer") return req.method === "GET" ? send(res, 200, d.panel.view()) : analyse(req, res);
    if (path === "/b3/parecer/sinal") return accept(req, res);
    if (path === "/b3/colmeia") return req.method === "GET" ? send(res, 200, d.hive.view()) : talk(req, res);
    if (path === "/b3/hive-mind") return send(res, 200, b3GraphExport(d.hive.graph));
    if (path === "/b3/hive-mind/query") {
      const q = (new URLSearchParams((req.url ?? "").split("?")[1]).get("q") ?? "").slice(0, 200);
      return send(res, 200, b3GraphQuery(d.hive.graph, q));
    }
    if (path === "/b3/hive-mind/report") {
      res.writeHead(200, { "content-type": "text/markdown; charset=utf-8", "cache-control": "no-store" });
      res.end(b3HiveReport(d.hive.graph));
      return;
    }
    if (path === "/b3/hive-mind/path") {
      const q = new URLSearchParams((req.url ?? "").split("?")[1]);
      return send(res, 200, { steps: memoryPath(d.hive.graph, (q.get("from") ?? "").slice(0, 120), (q.get("to") ?? "").slice(0, 120)) });
    }
    if (path === "/b3/hive-mind/explain") {
      const node = (new URLSearchParams((req.url ?? "").split("?")[1]).get("node") ?? "").slice(0, 120);
      const got = memoryExplain(d.hive.graph, node);
      return got ? send(res, 200, got) : send(res, 404, { error: "not found" });
    }
    if (path === "/b3/jev") return req.method === "GET" ? send(res, 200, d.jev.view()) : vote(req, res);
    if (path === "/b3/placar") return req.method === "GET" ? send(res, 200, d.duel.view()) : note(req, res);
    if (path === "/b3/assistente/estado") return d.assistente ? send(res, 200, { ...d.assistente.state(), ...(d.voice ? { voice: d.voice.state() } : {}) }) : send(res, 503, { error: "Assistente indisponível." });
    if (path === "/b3/assistente/chat") return assistenteChat(req, res);
    if (path === "/b3/assistente/paineis") return assistentePaineis(req, res);
    if (path === "/b3/assistente/paineis/acao") return assistentePainelAcao(req, res);
    if (path === "/b3/assistente/voz/falar") return assistenteFalar(req, res);
    if (path === "/b3/assistente/voz/ouvir") return assistenteOuvir(req, res);
    if (path === "/b3/assistente/confirmar") return assistenteConfirmar(req, res);
    if (lab?.[1] === "stats") {
      const [name, part, ...more] = (lab[2] ?? "").split("/");
      const asset = ASSETS.find((a) => a === name);
      if (!asset || more.length || (part !== undefined && part !== "fluxo" && part !== "cenarios")) return send(res, 404, { error: "not found" });
      if (part) {
        const { symbol = null, gray = null } = d.signals.view().assets.find((a) => a.asset === asset) ?? {};
        return send(res, 200, part === "fluxo" ? { asset, flow: d.pressure.flow(asset, symbol) } : { asset, ...d.pressure.forming(asset, symbol, gray), limits: d.controls.limits() });
      }
      return statistics(asset, res);
    }
    if (lab?.[1] === "indicadores") return indicators((lab[2] ?? "").split("/"), new URLSearchParams((req.url ?? "").split("?")[1]), res);
    if (lab) return (lab[1] === "daily" ? dailyLab : scalpLab)(decoded(lab[2]), res);
    sessions.delete(id);
    res.writeHead(204, { "set-cookie": `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0` }).end();
  }

  async function assistenteChat(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!d.assistente) return send(res, 503, { error: "Assistente indisponível." });
    let body: unknown;
    try {
      body = await readJson(req, 16 * 1024);
    } catch {
      return send(res, 400, { error: "Pedido inválido ou muito grande." });
    }
    try {
      return send(res, 200, await d.assistente.chat(body));
    } catch (err) {
      if (err instanceof ZodError) return send(res, 400, { error: err.issues[0]?.message ?? "Entrada inválida." });
      throw err;
    }
  }

  async function assistentePaineis(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!d.assistente) return send(res, 503, { error: "Assistente indisponível." });
    if (req.method === "GET") return send(res, 200, { panels: d.assistente.listPanels() });
    let body: unknown;
    try {
      body = await readJson(req, 32 * 1024);
    } catch {
      return send(res, 400, { error: "Pedido inválido ou muito grande." });
    }
    try {
      return send(res, 200, d.assistente.savePanel(body));
    } catch (err) {
      if (err instanceof ZodError) return send(res, 400, { error: err.issues[0]?.message ?? "Entrada inválida." });
      throw err;
    }
  }

  async function assistentePainelAcao(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!d.assistente) return send(res, 503, { error: "Assistente indisponível." });
    let body: unknown;
    try {
      body = await readJson(req, 8 * 1024);
    } catch {
      return send(res, 400, { error: "Pedido inválido ou muito grande." });
    }
    try {
      return send(res, 200, d.assistente.panelAction(body));
    } catch (err) {
      if (err instanceof ZodError) return send(res, 400, { error: err.issues[0]?.message ?? "Entrada inválida." });
      if (err instanceof Error && err.message === "Painel não encontrado.") return send(res, 404, { error: err.message });
      throw err;
    }
  }

  async function assistenteFalar(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!d.voice) return send(res, 503, { error: "Voz indisponível." });
    let body: unknown;
    try {
      body = await readJson(req, 8 * 1024);
    } catch {
      return send(res, 400, { error: "Pedido inválido ou muito grande." });
    }
    try {
      await d.voice.synthesizeStream(body, res);
    } catch (err) {
      if (err instanceof ZodError) return send(res, 400, { error: err.issues[0]?.message ?? "Entrada inválida." });
      throw err;
    }
  }

  async function assistenteOuvir(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!d.voice) return send(res, 503, { error: "Voz indisponível." });
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const c of req) {
      const buf = Buffer.isBuffer(c) ? c : Buffer.from(c);
      total += buf.length;
      if (total > 4 * 1024 * 1024) return send(res, 413, { error: "Áudio muito grande (máximo 4 MB)." });
      chunks.push(buf);
    }
    try {
      const mime = typeof req.headers["content-type"] === "string" ? req.headers["content-type"].split(";")[0] : "audio/webm";
      return send(res, 200, await d.voice.transcribe(Buffer.concat(chunks), mime));
    } catch (err) {
      return send(res, 502, { error: err instanceof Error ? err.message : "Falha na transcrição." });
    }
  }

  async function assistenteConfirmar(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!d.assistente) return send(res, 503, { error: "Assistente indisponível." });
    let body: unknown;
    try {
      body = await readJson(req, 4096);
    } catch {
      return send(res, 400, { error: "Pedido inválido." });
    }
    try {
      return send(res, 200, d.assistente.confirm(body));
    } catch (err) {
      if (err instanceof ZodError) return send(res, 400, { error: err.issues[0]?.message ?? "Entrada inválida." });
      return send(res, 400, { error: err instanceof Error ? err.message : "Não foi possível confirmar." });
    }
  }

  const diary = () => {
    const file = join(d.cfg.dir, "sinais.sqlite");
    if (!existsSync(file)) return [];
    const store = new DiaryStore(file, { readOnly: true });
    try {
      return store.days();
    } finally {
      store.close();
    }
  };

  /** The owner's own strategies. */
  async function workshop(what: string | undefined, req: IncomingMessage, res: ServerResponse): Promise<void> {
    const w = d.workshop;
    if (what === "teste") {
      const got = w.trial(new URLSearchParams((req.url ?? "").split("?")[1]).get("id") ?? "");
      return got ? send(res, 200, got) : send(res, 404, { error: "Esta versão ainda não foi testada." });
    }
    if (what === "catalogo") return send(res, 200, catalog());
    if (what === undefined) return send(res, 200, w.view());
    const body = (await readJson(req, 8192).catch(() => null)) as { id?: unknown; sim?: unknown } | null;
    if (what === "pecas") {
      const pieces = w.pieces(body, (r) => d.signals.candles(r.asset, r.minutes));
      return typeof pieces === "string" ? send(res, 400, { error: pieces }) : send(res, 200, { pieces });
    }
    if (what === "salvar") {
      const saved = w.save(body);
      return typeof saved === "string" ? send(res, 400, { error: saved }) : send(res, 200, { ...w.view(), saved: saved.id });
    }
    let no: string | null;
    if (what === "testar") no = w.test(body);
    else if (typeof body?.id !== "string" || typeof body.sim !== "boolean") no = "Pedido incompleto.";
    else no = what === "acompanhar" ? w.follow(body.id, body.sim) : w.archive(body.id, body.sim);
    send(res, no ? 409 : 200, no ? { error: no } : w.view());
  }

  /** The buttons of the pretend operator. */
  async function press(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const what = ((await readJson(req, 1024).catch(() => null)) as { acao?: unknown } | null)?.acao;
    const button = PRESS.find((p) => p === what);
    if (!button) return send(res, 400, { error: "invalid body" });
    try {
      d.operator.press(button);
    } catch (err) {
      log.error("b3 operator button failed", { err: safeError(err) });
      return send(res, 500, { error: "O botão não funcionou: não consegui gravar na pasta do operador. Feche a janela do operador." });
    }
    send(res, 200, d.operator.view());
  }

  /** What only the owner changes: the limits, and who rests. */
  async function owner(path: string, req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method === "POST") {
      const body = (await readJson(req, 1024).catch(() => null)) as { id?: unknown; pausada?: unknown; voz?: unknown } | null;
      if (path.endsWith("/limites")) {
        const no = d.controls.setLimits(body);
        if (no) return send(res, 400, { error: no });
      } else {
        const agent = agentsOf(d).find((a) => a.id === body?.id);
        if (path.endsWith("/voz")) {
          const who = body?.voz === null ? null : WHO.find((w) => w === body?.voz);
          if (agent?.team !== "minis" || who === undefined) return send(res, 400, { error: "invalid body" });
          if (!d.controls.setVoice(agent.id, who, beeName(agent.id))) return send(res, 409, { error: BROKEN });
          return send(res, 200, await adminView(d, now()));
        }
        if (!agent || typeof body?.pausada !== "boolean") return send(res, 400, { error: "invalid body" });
        if (!d.controls.pause(agent.id, body.pausada, agent.name)) return send(res, 409, { error: BROKEN });
      }
      broadcast();
    }
    send(res, 200, await adminView(d, now()));
  }

  /** The notices on the phone and the safety copy. */
  async function care(path: string, req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (path.endsWith("/celular")) {
      const on = ((await readJson(req, 1024).catch(() => null)) as { on?: unknown } | null)?.on;
      if (typeof on !== "boolean") return send(res, 400, { error: "invalid body" });
      d.phone.turn(on);
    }
    const ai = AIS.find((w) => path.endsWith(`/${w}`));
    const jev = path.endsWith("/jev");
    const eleven = path.endsWith("/elevenlabs");
    if (ai || jev || eleven || path.endsWith("/noticias") || path.endsWith("/nota")) {
      const [kept, tryIt] = eleven && d.elevenlabsKey && d.voice
        ? [d.elevenlabsKey, () => d.voice!.recheck()]
        : jev
          ? [d.jevKey, () => d.jev.recheck()]
          : ai
            ? [d.aiKeys[ai], () => d.panel.recheck(ai)]
            : path.endsWith("/nota")
              ? [d.claudeKey, () => Promise.all([d.critic.recheck(), d.panel.recheck("claude")])]
              : [d.newsKey, () => d.newsroom.recheck()];
      if (!kept) return send(res, 503, { error: "Indisponível." });
      const key = ((await readJson(req, 1024).catch(() => null)) as { key?: unknown } | null)?.key;
      if (key === null) kept.clear();
      else if (typeof key !== "string" || !kept.set(key)) return send(res, 400, { error: "invalid key" });
      await tryIt();
    }
    if (path.endsWith("/teste")) await d.phone.send({ title: "Beebots B3", message: "Teste: os avisos chegam neste celular." });
    if (path.endsWith("/nuvem")) {
      const body = (await readJson(req, 1024).catch(() => null)) as { apagar?: unknown } | null;
      if (body?.apagar === true) d.cloud.clear();
      else if (!d.cloud.set(body)) return send(res, 400, { error: "invalid key" });
    }
    // The answer does not wait for the sending, which may take long.
    const { on } = d.cloud.view();
    if (path.endsWith("/copia") || (path.endsWith("/nuvem") && on && !d.copier.view().last)) await d.copier.copy();
    if (on && (path.endsWith("/copia") || path.endsWith("/nuvem"))) void d.cloud.send();
    send(res, 200, { phone: d.phone.view(), copies: d.copier.view(), cloud: d.cloud.view(), news: { on: d.newsKey.get() !== null, error: d.newsroom.view().finnhub?.error ?? null }, note: { on: d.claudeKey.get() !== null, error: d.critic.view().error }, jev: { on: d.jevKey.get() !== null, error: d.jev.errorNow() }, ...(d.voice ? { elevenlabs: { on: d.elevenlabsKey?.get() !== null, error: d.voice.state().error } } : {}), ais: Object.fromEntries(AIS.map((w) => [w, { on: d.aiKeys[w].get() !== null, error: d.panel.errorOf(w) }])) });
  }

  /** The owner asked for the opinions. They come later, one by one, in the view of the panel. */
  async function analyse(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = (await readJson(req, 4096).catch(() => null)) as { ativo?: unknown; minutos?: unknown; fora?: unknown; ajuste?: unknown } | null;
    const market = ([...ASSETS, "XAU"] as const).find((m) => m === body?.ativo);
    const minutes = MINUTES.find((m) => m === body?.minutos);
    if (!market || !minutes || typeof body?.fora !== "string" || typeof body.ajuste !== "string") return send(res, 400, { error: "invalid body" });
    const no = d.panel.refusal(market);
    if (no) return send(res, 409, { error: no });
    const view = await d.board.view(market, minutes, { settings: settingsIn(body.ajuste), lines: [] }).catch(() => null);
    if (!view || view.price === null || view.stale) return send(res, 409, { error: "Mercado fechado ou sem dados novos. Nenhuma IA foi consultada." });
    const seen = around(view);
    const refused = d.panel.start({ market, minutes, price: seen.quote ?? view.price, cost: view.cost, closesAt: seen.closesAt, picture: pictureOf(view, idsIn(body.fora), seen) });
    send(res, refused ? 409 : 202, refused ? { error: refused } : d.panel.view());
  }

  /** How much the AIs may spend on their talk, or another try for those that failed. */
  async function talk(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = (await readJson(req, 1024).catch(() => null)) as { teto?: unknown; tentar?: unknown } | null;
    if (body?.tentar === true) d.hive.retry();
    else if (!d.hive.setCeiling(body?.teto)) return send(res, 400, { error: "invalid body" });
    send(res, 200, d.hive.view());
  }

  /** How much Jev may spend on its votes. */
  async function vote(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = (await readJson(req, 1024).catch(() => null)) as { teto?: unknown } | null;
    if (!d.jev.setCeiling(body?.teto)) return send(res, 400, { error: "invalid body" });
    send(res, 200, d.jev.view());
  }

  /** The owner writes a trade down, or takes one out. */
  async function note(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = (await readJson(req, 1024).catch(() => null)) as { apagar?: unknown } | null;
    const no = body?.apagar === undefined ? d.duel.add(body) : d.duel.remove(body.apagar) ? null : "Esta operação não está no placar.";
    send(res, no ? 400 : 200, no ? { error: no } : d.duel.view());
  }

  /** The owner wants to be warned of a signal, or no longer. */
  async function accept(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = (await readJson(req, 1024).catch(() => null)) as { id?: unknown; aceito?: unknown } | null;
    if (typeof body?.id !== "number" || !Number.isSafeInteger(body.id) || typeof body.aceito !== "boolean") return send(res, 400, { error: "invalid body" });
    const no = d.panel.accept(body.id, body.aceito);
    send(res, no ? 409 : 200, no ? { error: no } : d.panel.view());
  }

  function around(view: BoardView): Seen {
    const at = now();
    const [room, news, night] = [d.newsroom.view(), d.agenda.view(at), d.night.view()];
    const asset = ASSETS.find((a) => a === view.market);
    const { symbol = null, gray = null } = d.signals.view().assets.find((a) => a.asset === asset) ?? {};
    const five = asset ? d.pressure.view(asset, symbol, gray).five : null;
    const turn = asset ? turnAhead(asset === "WIN" ? "win" : "wdo", at) : null;
    const event = asset ? (news.now?.name ?? null) : null;
    return {
      now: at,
      closesAt: turn?.open ? turn.at : null,
      quote: d.panel.priceOf(view.market),
      five,
      scenes: asset ? (d.pressure.forming(asset, symbol, gray).now ?? []).filter((s) => s.state !== "longe").map((s) => `${KIND[s.kind][0]}: ${s.state}, aposta de ${s.side > 0 ? "alta" : "queda"}`) : [],
      readings: asset ? d.tape.view(asset, symbol, gray).readings.map((r) => r.text) : [],
      reasons: why({ market: view.market, minutes: view.minutes, candles: view.candles, items: view.items }, { cause: night.cause, alert: room.alert, event, five }, brasilia).reasons.map((r) => r.text),
      alert: room.alert && `${room.alert.name}: ${room.alert.why}`,
      headlines: [...room.headlines, ...room.latest],
      event,
      next: news.next,
      abroad: night.markets,
    };
  }

  /** Null when no item was asked for. A malformed name is one that no lab has. */
  function decoded(name: string | undefined): string | null {
    try {
      return name ? decodeURIComponent(name) : null;
    } catch {
      return "";
    }
  }

  /** The labs run in their own processes; here their last finished results are only read. */
  function dailyLab(family: string | null, res: ServerResponse): void {
    const file = join(d.cfg.dir, "diario.sqlite");
    const store = existsSync(file) ? new DailyStore(file, true) : null;
    try {
      if (family === null) return send(res, 200, store?.report() ?? { empty: true });
      const detail = store?.detail(family);
      return detail ? send(res, 200, detail) : send(res, 404, { error: "not found" });
    } finally {
      store?.close();
    }
  }

  function scalpLab(id: string | null, res: ServerResponse): void {
    const file = join(d.cfg.dir, "scalp.sqlite");
    const store = existsSync(file) ? new ScalpStore(file, true) : null;
    try {
      if (id === "diario") return send(res, 200, signalsDiary(store));
      if (id === "aprendizado") return send(res, 200, learning());
      if (id === "conferencia") return send(res, 200, liveCheck());
      if (id === null) return send(res, 200, { reports: (["negocios", "candles"] as const).flatMap((s) => store?.report(s) ?? []) });
      const detail = store?.detail(id);
      return detail ? send(res, 200, detail) : send(res, 404, { error: "not found" });
    } finally {
      store?.close();
    }
  }

  function signalsDiary(lab: ScalpStore | null): object {
    const file = join(d.cfg.dir, "sinais.sqlite");
    if (!existsSync(file)) return { empty: true };
    const diary = new DiaryStore(file, { readOnly: true });
    try {
      const report = diaryReport(diary, lab?.report("negocios") ?? null);
      return report.until ? report : { empty: true };
    } finally {
      diary.close();
    }
  }

  async function statistics(asset: Asset, res: ServerResponse): Promise<void> {
    const [brokers, scenes] = [await d.brokers.of(asset), await d.scenes.odds(asset)];
    const diary = new DiaryStore(join(d.cfg.dir, "sinais.sqlite"), { readOnly: true });
    try {
      send(res, 200, statsReport(asset, diary.days(), brokers, d.readings.odds(asset), scenes));
    } finally {
      diary.close();
    }
  }

  async function indicators([name, size, ...more]: string[], query: URLSearchParams, res: ServerResponse): Promise<void> {
    const market = ([...ASSETS, "XAU"] as const).find((m) => m === name);
    const minutes = MINUTES.find((m) => String(m) === size);
    if (!market || !minutes || more.length) return send(res, 404, { error: "not found" });
    const view = await d.board.view(market, minutes, { settings: settingsIn(query.get("ajuste") ?? ""), ...(query.has("linhas") && { lines: idsIn(query.get("linhas")!) }) }).catch(() => null);
    send(res, view ? 200 : 503, view ?? { error: "Os preços não chegaram. O programa tenta de novo sozinho." });
  }

  function liveCheck(): object {
    const file = join(d.cfg.dir, "sinais.sqlite");
    const [diary, book] = [new DiaryStore(file, { readOnly: true }), new LearnStore(file, { readOnly: true })];
    try {
      return checkLive(book.joined(diary.days()), d.live) ?? { empty: true };
    } finally {
      book.close();
      diary.close();
    }
  }

  function careers() {
    const [file, tests] = [join(d.cfg.dir, "sinais.sqlite"), join(d.cfg.dir, "scalp.sqlite")];
    const [diary, book, lab] = [new DiaryStore(file, { readOnly: true }), new LearnStore(file, { readOnly: true }), existsSync(tests) ? new ScalpStore(tests, true) : null];
    try {
      const learned = book.team().map(({ rule, after }) => ({ ...rule, after }));
      // A vault that was opened and did not finish has spent its chance.
      const vault = (method: string, asset: Asset) => {
        const v = lab?.vault(method, asset);
        return v ? v.verdict?.passed === true : null;
      };
      const draws = diary.draws();
      // The night keeps those of the learned ones with their sessions.
      for (const { method } of learned) draws.set(method, new Map(book.sessions(method).map((s) => [s.date, s.chance])));
      return careersView({ rules: [...FROZEN.rules, ...learned], days: book.joined(diary.days()), retired: d.live.retired().map((r) => r.method), vault, draws: (method) => draws.get(method) ?? new Map<string, number[]>() }, now());
    } finally {
      lab?.close();
      book.close();
      diary.close();
    }
  }

  function learning(): object {
    const file = join(d.cfg.dir, "sinais.sqlite");
    const [diary, book] = [new DiaryStore(file, { readOnly: true }), new LearnStore(file, { readOnly: true })];
    try {
      return learnReport(book, diary.days(), d.live.retired().map((r) => r.method));
    } finally {
      book.close();
      diary.close();
    }
  }

  function flexLab() {
    const [file, tests] = [join(d.cfg.dir, "sinais.sqlite"), join(d.cfg.dir, "scalp.sqlite")];
    const [diaryStore, book, scalpStore] = [
      existsSync(file) ? new DiaryStore(file, { readOnly: true }) : null,
      existsSync(file) ? new LearnStore(file, { readOnly: true }) : null,
      existsSync(tests) ? new ScalpStore(tests, true) : null,
    ];
    try {
      const days = diaryStore?.days() ?? [];
      const retired = d.live.retired().map((r) => r.method);
      const emptyReport = {
        week: null, tried: 0, reached: 0, needs: { sessions: 60, trades: 30, most: 250 } as const,
        places: { talk: 2, stage: { used: 0, of: 6 }, team: { WIN: { used: 0, of: 3 }, WDO: { used: 0, of: 3 } } },
        ideas: [], verdicts: [],
      };
      const price = (asset: Asset, side: 1 | -1) => {
        const { quote } = d.signals.level(asset);
        return quote && (side > 0 ? quote.bid : quote.ask);
      };
      return flexLabView({
        hive: d.hive,
        diary: days,
        draws: diaryStore?.draws() ?? new Map(),
        learn: {
          report: book ? learnReport(book, days, retired) : emptyReport,
          sessions: (id) => book?.sessions(id) ?? [],
        },
        scalp: scalpStore?.report("negocios") ?? scalpStore?.report("candles") ?? null,
        retired,
        workshop: {
          view: d.workshop.view(),
          trial: (id) => d.workshop.trial(id),
          deals: d.workshop.deals(price),
        },
        now: now(),
      });
    } finally {
      scalpStore?.close();
      book?.close();
      diaryStore?.close();
    }
  }

  async function ingest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    let body: unknown;
    try {
      body = await readJson(req, MAX_BODY);
    } catch {
      return send(res, 400, { error: "invalid or oversized body" });
    }
    try {
      const receivedAt = now();
      const r = d.ingest.accept(body);
      d.market.apply(r, receivedAt);
      if (r.tape) d.tape.apply(r.tape, receivedAt);
      if (act()) broadcast();
      return send(res, 200, { ok: true, duplicate: r.duplicate, rejected: r.rejected });
    } catch (err) {
      if (!(err instanceof ZodError)) throw err;
      const first = err.issues[0];
      return send(res, 400, { error: `invalid message: ${first?.path.join(".")} ${first?.message}` });
    }
  }

  function login(req: IncomingMessage, res: ServerResponse): void {
    const r = gate.check(req);
    if (r === "locked") return send(res, 429, { error: "Muitas tentativas. Aguarde 15 minutos." });
    if (r !== "ok") return send(res, 401, { error: "Senha incorreta." });
    for (const id of [...sessions.keys()]) alive(id);
    const id = randomBytes(32).toString("base64url");
    sessions.set(id, now() + SESSION_MS);
    res.writeHead(204, { "set-cookie": `${COOKIE}=${id}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_MS / 1000}` }).end();
  }

  function stream(id: string, res: ServerResponse): void {
    if (streams.size >= MAX_STREAMS) return send(res, 503, { error: "too many live connections" });
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
    res.write(`retry: 2000\n\ndata: ${JSON.stringify(picture())}\n\n`);
    streams.set(res, id);
    res.on("close", () => streams.delete(res));
  }

  function broadcast(): void {
    if (!streams.size) return;
    try {
      const line = `data: ${JSON.stringify(picture())}\n\n`;
      for (const [res, id] of streams) {
        if (!alive(id) || res.writableLength > MAX_BUFFERED) res.destroy();
        else res.write(line);
      }
    } catch (err) {
      log.error("b3 snapshot failed", { err: safeError(err) });
    }
  }
  const tick = setInterval(() => {
    d.gold.tick();
    d.forex.tick();
    d.indices.tick();
    d.newsroom.tick();
    d.critic.tick();
    d.panel.tick();
    d.hive.tick();
    act();
    d.jev.tick();
    keep();
    broadcast();
  }, 1000);

  function serveFile(path: string, res: ServerResponse): void {
    const missing = () => send(res, 404, { error: "not found" });
    let file: string;
    try {
      file = join(d.cfg.webDir, decodeURIComponent(path === "/" ? "/index.html" : path));
      if (!file.startsWith(d.cfg.webDir + sep) || !statSync(file).isFile()) return missing();
    } catch {
      return missing();
    }
    res.writeHead(200, {
      "content-type": TYPES[extname(file).toLowerCase()] ?? "application/octet-stream",
      "cache-control": path.startsWith("/assets/") ? "private, max-age=31536000, immutable" : "no-cache",
    });
    createReadStream(file).on("error", () => res.destroy()).pipe(res);
  }

  server.on("close", () => clearInterval(tick));
  server.listen(d.cfg.port, d.cfg.bind);
  return server;
}
