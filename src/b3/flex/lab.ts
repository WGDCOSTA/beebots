// The strategy lab and memory of B3-flex: the hive's graph (facts vs opinions vs disagreements), how the AIs' lessons and
// ideas evolved session by session, and one honest table across frozen rules, learned ideas and the owner's workshop.
// Nothing here changes a rule, opens a vault or places an order.
import type { GraphNode, KnowledgeGraph } from "../../graph/graph.js";
import { communities, conflicts, godNodes, subgraph, type Confidence } from "../../graph/memory.js";
import { b3Date } from "../calendar.js";
import type { Deal } from "../fx-metrics.js";
import { beeName } from "../names.js";
import { BRAIN, WHO, type Who } from "../opinion/brains.js";
import { methodOf } from "../scalp/change.js";
import type { DiaryDay } from "../scalp/diary-store.js";
import { largestFall } from "../scalp/diary.js";
import type { Asset } from "../scalp/download.js";
import { FROZEN, type Rule } from "../scalp/frozen.js";
import { beatsAll, MIN_CONTROL } from "../scalp/judge.js";
import { targetName, type ScalpReport } from "../scalp/lab.js";
import type { Session } from "../scalp/learn-store.js";
import type { LearnReport, Phase } from "../scalp/learn.js";
import { COST } from "../scalp/sim.js";
import { targetOf } from "./recipe.js";
import type { Trial } from "./trial.js";
import type { WorkshopView } from "./workshop.js";

const MIN_REGIME_TRADES = 3;
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const sum = (xs: number[]) => Math.round(100 * xs.reduce((a, b) => a + b, 0)) / 100;
const round1 = (x: number) => Math.round(10 * x) / 10;

/** Classifies a B3 graph link so that measured facts, AI conclusions and disagreements never look alike. */
export function b3Confidence(
  edge: { src: string; rel: string; dst: string; weight: number; props?: Record<string, unknown> },
  nodes: ReadonlyMap<string, { type: string; props: Record<string, unknown> }>,
  beeTotals: ReadonlyMap<string, { weight: number; trades: number }>,
): Confidence {
  const [src, dst] = [nodes.get(edge.src), nodes.get(edge.dst)];
  if (edge.rel === "learned") return "INFERRED";
  if (edge.rel === "said" || edge.rel === "to") {
    const msg = edge.rel === "said" ? dst : src;
    const opinion = msg?.props.kind === "opiniao" || src?.type === "brain" || dst?.type === "brain";
    return opinion ? "INFERRED" : "EXTRACTED";
  }
  if (edge.rel === "tested" && dst?.type === "experiment") {
    const failedLater = Boolean(dst.props.last && dst.props.last !== "triagem" && dst.props.passed === false);
    return failedLater ? "AMBIGUOUS" : "EXTRACTED";
  }
  if (edge.rel === "performs_on" && src?.type === "bee") {
    const overall = beeTotals.get(edge.src);
    const trades = Number(edge.props?.trades ?? 0);
    if (overall && overall.trades >= MIN_REGIME_TRADES && trades >= MIN_REGIME_TRADES && overall.weight * edge.weight < 0) return "AMBIGUOUS";
    return "EXTRACTED";
  }
  if (edge.rel === "traded" || edge.rel === "performs_on" || edge.rel === "met" || edge.rel === "tested") return "EXTRACTED";
  return "INFERRED";
}

function graphContext(g: KnowledgeGraph) {
  const nodes = new Map<string, GraphNode>(g.allNodes(20_000).map((n) => [n.id, n]));
  const beeTotals = new Map<string, { weight: number; trades: number }>();
  for (const e of g.allEdges(60_000)) {
    if (e.rel === "traded") beeTotals.set(e.src, { weight: e.weight, trades: Number(e.props.trades ?? 0) });
  }
  return { nodes, beeTotals };
}

/** NetworkX node-link JSON of the B3 hive mind, with B3 confidence tags on every link. */
export function b3GraphExport(g: KnowledgeGraph) {
  const raw = g.export();
  const { nodes, beeTotals } = graphContext(g);
  const links = (raw.links as Array<Record<string, unknown>>).map((l) => {
    const src = String(l.source);
    const dst = String(l.target);
    const rel = String(l.relation);
    const weight = Number(l.weight ?? 0);
    return { ...l, confidence: b3Confidence({ src, rel, dst, weight, props: l }, nodes, beeTotals) };
  });
  return { ...raw, graph: { ...raw.graph, name: "beebots b3 colmeia" }, links };
}

/** Accent-insensitive search over the B3 hive mind: finds matching nodes (and lessons/messages when needed) and walks out. */
export function b3GraphQuery(g: KnowledgeGraph, q: string, o: { hops?: number; maxNodes?: number } = {}) {
  const words = fold(q).split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
  if (!words.length) return { focus: [] as string[], nodes: [], edges: [] };
  const all = g.allNodes(20_000);
  const hit = (n: GraphNode, includeText: boolean) => {
    const hay = fold(`${n.id} ${n.label}${includeText ? ` ${String(n.props.text ?? "")}` : ""}`);
    const tokens = hay.split(/[^a-z0-9]+/).filter(Boolean);
    return words.some((w) => tokens.some((t) => t === w || t.startsWith(w)));
  };
  let focus = all.filter((n) => n.type !== "lesson" && n.type !== "message" && hit(n, false)).slice(0, 8).map((n) => n.id);
  if (!focus.length) focus = all.filter((n) => hit(n, true)).slice(0, 8).map((n) => n.id);
  const slice = subgraph(g, focus, { hops: o.hops ?? 2, maxNodes: o.maxNodes ?? 40 });
  const { nodes, beeTotals } = graphContext(g);
  const edges = slice.edges.map((e) => {
    const full = g.edge(e.src, e.rel, e.dst);
    return { ...e, confidence: b3Confidence({ src: e.src, rel: e.rel, dst: e.dst, weight: e.w, props: full?.props }, nodes, beeTotals) };
  });
  return { focus, nodes: slice.nodes, edges };
}

const TYPE_PT: Record<string, string> = {
  bee: "abelha",
  brain: "cérebro de IA",
  coin: "ativo",
  regime: "clima de mercado",
  pattern: "padrão",
  topic: "tema de notícia",
  experiment: "ideia testada",
  lesson: "lição",
  message: "recado",
  memory: "memória",
};

/** Plain-Portuguese summary of what the B3 hive mind currently holds. */
export function b3HiveReport(g: KnowledgeGraph): string {
  const s = g.stats();
  const gods = godNodes(g, 10);
  const comms = communities(g).list.slice(0, 8);
  const conf = conflicts(g);
  const { nodes, beeTotals } = graphContext(g);
  const regimeDisagreements: string[] = [];
  for (const e of g.allEdges(60_000)) {
    if (e.rel === "performs_on" && b3Confidence(e, nodes, beeTotals) === "AMBIGUOUS") {
      const bee = nodes.get(e.src)?.label ?? e.src;
      const reg = nodes.get(e.dst)?.label ?? e.dst;
      const overall = beeTotals.get(e.src)!;
      regimeDisagreements.push(`${bee} em "${reg}": R$ ${Math.round(e.weight)} (${Number(e.props.trades ?? 0)} op.), contra R$ ${Math.round(overall.weight)} no total`);
    }
  }
  const lessons = g.nodes("lesson", 12);
  const counts = Object.entries(s)
    .filter(([k]) => k !== "edges")
    .map(([k, v]) => `${v} ${TYPE_PT[k] ?? k}`);
  return [
    "# Relatório da memória da colmeia (B3-flex)",
    "",
    counts.length ? `Nós guardados: ${counts.join(", ")}; ${s.edges ?? 0} ligações.` : "A memória ainda não tem nós guardados.",
    "",
    "## Nós mais ligados",
    ...(gods.length ? gods.map((n) => `- **${n.label}** (${TYPE_PT[n.type] ?? n.type}, ${n.degree} ligações)`) : ["- nenhum ainda"]),
    "",
    "## Comunidades",
    ...(comms.length ? comms.map((c) => `- ${c.label}: ${c.size} nós`) : ["- nenhuma ainda"]),
    "",
    "## Números em desacordo",
    ...(conf.length || regimeDisagreements.length
      ? [...conf.slice(0, 6).map((c) => `- ${c.bee}: ${c.text}`), ...regimeDisagreements.slice(0, 8).map((t) => `- ${t}`)]
      : ["- nenhum desacordo medido até agora"]),
    "",
    "## Últimas lições confirmadas na memória",
    ...(lessons.length
      ? lessons.map((l) => `- [${String(l.props.date ?? "–")}] (${BRAIN[l.props.author as Who]?.label ?? String(l.props.author ?? "colmeia")}): ${String(l.props.text ?? l.label)}`)
      : ["- nenhuma lição confirmada ainda"]),
    "",
  ].join("\n");
}

// ---- Unified Lab View (knowledge evolution + AI scoreboard + unified strategy ranking) ----

export interface LessonTimelinePoint {
  date: string;
  confirmed: number;
  contested: number;
  waiting: number;
  cumulativeConfirmed: number;
  ideasBorn: number;
  ideasPassed: number;
}

export interface BrainScoreRow {
  id: Who | "busca";
  label: string;
  kind: "ia" | "medido";
  on: boolean;
  lessonsTotal: number;
  lessonsConfirmed: number;
  lessonsContested: number;
  lessonsWaiting: number;
  ideasSuggested: number;
  ideasRefused: number;
  ideasTested: number;
  ideasPast: number;
  ideasStage: number;
  ideasTeam: number;
}

export type LessonState = "confirmada" | "contestada" | "espera";
export type HiveAiState = "sem-pregao" | "sem-chave" | "desligada" | "antigo" | "esperando" | "falando" | "teto" | "pronta";

export interface HiveLessonInput {
  date: string;
  brain: Who;
  bee: string | null;
  text: string;
  state: LessonState;
  checks: Array<{ brain: Who; agree: boolean; why: string }>;
}

export interface HiveViewInput {
  facts: { until: string | null };
  talks: Array<{ date: string }>;
  ideas: Array<{ brain: Who; suggested: number; refused: number; tested: number; past: number; stage: number; team: number }>;
  ai: {
    ceiling: number;
    speaking: Who | null;
    state: HiveAiState;
    brains: Array<{ id: Who; on: boolean }>;
  };
}

export interface LessonRow {
  id: string;
  date: string;
  brain: Who;
  brainLabel: string;
  bee: string | null;
  beeLabel: string | null;
  text: string;
  state: LessonState;
  checks: Array<{ brain: Who; brainLabel: string; verdict: "confere" | "contesta"; why: string }>;
}

export interface StrategyNumbers {
  sessions: number;
  trades: number;
  wins: number;
  points: number | null;
  gross: number | null;
  net: number;
  net2x: number | null;
  fall: number | null;
  fallLimit: number | null;
  /** Share (0..1) of random-entry versions beaten on the same sessions. */
  beats: number | null;
}

export interface RankedStrategy {
  id: string;
  name: string;
  beeLabel: string;
  origin: "congelada" | "aprendida" | "oficina";
  standing: string;
  tone: "good" | "bad" | "";
  asset: Asset;
  minutes: number;
  target: string;
  why: string | null;
  /** Days the strategy never saw when it was chosen or saved. Only these count as forward evidence. */
  unseen: StrategyNumbers & { from: string | null };
  /** Days already looked at while choosing, screening or building the strategy (rehearsal / screening / workshop test). */
  seen: (StrategyNumbers & { label: string }) | null;
  /** Old historical years (2014–2018), when measured. */
  old: { trades: number; net: number } | null;
}

export interface FlexLabView {
  at: number;
  from: string;
  rehearsal: boolean;
  memory: {
    nodes: number;
    edges: number;
    extracted: number;
    inferred: number;
    ambiguous: number;
    until: string | null;
  };
  knowledge: {
    aiState: HiveAiState;
    speaking: Who | null;
    ceiling: number;
    sessionsTalked: number;
    totals: {
      lessons: number;
      confirmed: number;
      contested: number;
      waiting: number;
      ideasTried: number;
      ideasInStage: number;
      ideasInTeam: number;
      workshopAttempts: number;
    };
    timeline: LessonTimelinePoint[];
    brains: BrainScoreRow[];
    lessons: LessonRow[];
  };
  ranking: {
    minControl: number;
    countingSessions: number;
    rows: RankedStrategy[];
  };
}

export interface FlexLabDeps {
  hive: { view(): HiveViewInput; allLessons(): HiveLessonInput[]; graph: KnowledgeGraph };
  diary: DiaryDay[];
  draws: ReadonlyMap<string, ReadonlyMap<string, number[]>>;
  learn: {
    report: LearnReport;
    sessions(id: string): Session[];
  };
  scalp: ScalpReport | null;
  retired: string[];
  workshop: {
    view: WorkshopView;
    trial(id: string): { at: number; trial: Trial } | null;
    deals: Deal[];
  };
  now: number;
}

const PHASE_LABEL: Record<Phase, [label: string, tone: "good" | "bad" | ""]> = {
  triagem: ["Em triagem", ""],
  estagio: ["Em estágio", ""],
  fila: ["Esperando vaga", "good"],
  time: ["No time", "good"],
  comprovada: ["Comprovada", "good"],
  reprovada: ["Reprovada", "bad"],
  aposentada: ["Aposentada", "bad"],
};

const WORKSHOP_STATE: Record<WorkshopView["strategies"][number]["state"], [label: string, tone: "good" | "bad" | ""]> = {
  acompanhada: ["Acompanhada ao vivo", "good"],
  "começa": ["Começa no próximo pregão", ""],
  guardada: ["Guardada na Oficina", ""],
  parada: ["Parada", ""],
};

function workshopExitLabel(r: WorkshopView["strategies"][number]["recipe"]): string {
  if (r.exit.kind === "vezes") return `${String(r.exit.n).replace(".", ",")}x o risco`;
  if (r.exit.kind === "lucro") return `lucro de R$ ${r.exit.n}`;
  if (r.exit.kind === "surf") return "surf";
  return targetName(targetOf(r));
}

function entriesNumbers(
  asset: Asset,
  sessions: number,
  entries: Array<{ date: string; points: number; reais: number; reais2x: number }>,
  fallLimit: number | null,
  drawsByDate: ReadonlyMap<string, number[]> | null,
): StrategyNumbers {
  const fee = 2 * COST[asset].fee;
  const reais = entries.map((e) => e.reais);
  const net = sum(reais);
  const gross = sum(entries.map((e) => e.reais + fee));
  const net2x = sum(entries.map((e) => e.reais2x));
  const points = round1(entries.reduce((a, e) => a + e.points, 0));
  const wins = reais.filter((x) => x > 0).length;
  const tradedDates = [...new Set(entries.map((e) => e.date))];
  const lists = drawsByDate ? tradedDates.map((dt) => drawsByDate.get(dt) ?? []) : [];
  const beats = drawsByDate && lists.length > 0 && lists.every((x) => x.length > 0) ? beatsAll(net, lists) : null;
  return { sessions, trades: entries.length, wins, points, gross, net, net2x, fall: largestFall(reais), fallLimit, beats };
}

export function flexLabView(d: FlexLabDeps): FlexLabView {
  const hv = d.hive.view();
  const allLessons = d.hive.allLessons();
  const exported = b3GraphExport(d.hive.graph);
  const links = exported.links as Array<{ confidence: Confidence }>;
  const countConf = (c: Confidence) => links.filter((l) => l.confidence === c).length;

  // 1. Lessons & Knowledge Timeline
  const lessons: LessonRow[] = allLessons.map((l, i) => ({
    id: `${l.date}-${l.brain}-${l.bee ?? "colmeia"}-${i}`,
    date: l.date,
    brain: l.brain,
    brainLabel: BRAIN[l.brain].label,
    bee: l.bee,
    beeLabel: l.bee ? beeName(l.bee) : null,
    text: l.text,
    state: l.state,
    checks: l.checks.map((c) => ({ brain: c.brain, brainLabel: BRAIN[c.brain].label, verdict: c.agree ? "confere" : "contesta", why: c.why })),
  }));

  const lr = d.learn.report;
  const allDates = new Set<string>([
    ...hv.talks.map((t) => t.date),
    ...allLessons.map((l) => l.date),
    ...lr.ideas.flatMap((x) => x.path.map((p) => p.date)),
  ]);
  const sortedDates = [...allDates].filter(Boolean).sort();
  let cumConfirmed = 0;
  const timeline: LessonTimelinePoint[] = sortedDates.map((date) => {
    const onDay = allLessons.filter((l) => l.date === date);
    const confirmed = onDay.filter((l) => l.state === "confirmada").length;
    const contested = onDay.filter((l) => l.state === "contestada").length;
    const waiting = onDay.filter((l) => l.state === "espera").length;
    cumConfirmed += confirmed;
    const ideasBorn = lr.ideas.filter((x) => (x.from?.date ?? x.path[0]?.date) === date).length;
    const ideasPassed = lr.ideas.filter((x) => x.path.some((p) => p.date === date && p.passed)).length;
    return { date, confirmed, contested, waiting, cumulativeConfirmed: cumConfirmed, ideasBorn, ideasPassed };
  });

  // 2. AI & Weekly-Search Scoreboard
  const scoreByBrain = new Map(hv.ideas.map((s) => [s.brain, s]));
  const brainRows: BrainScoreRow[] = WHO.map((id) => {
    const mine = allLessons.filter((l) => l.brain === id);
    const sc = scoreByBrain.get(id);
    const on = hv.ai.brains.find((b) => b.id === id)?.on ?? false;
    return {
      id,
      label: BRAIN[id].label,
      kind: "ia",
      on,
      lessonsTotal: mine.length,
      lessonsConfirmed: mine.filter((l) => l.state === "confirmada").length,
      lessonsContested: mine.filter((l) => l.state === "contestada").length,
      lessonsWaiting: mine.filter((l) => l.state === "espera").length,
      ideasSuggested: sc?.suggested ?? 0,
      ideasRefused: sc?.refused ?? 0,
      ideasTested: sc?.tested ?? 0,
      ideasPast: sc?.past ?? 0,
      ideasStage: sc?.stage ?? 0,
      ideasTeam: sc?.team ?? 0,
    };
  });
  const autoIdeas = lr.ideas.filter((x) => !x.from);
  const autoPassed = (what: string) => autoIdeas.filter((x) => x.path.some((p) => p.what === what && p.passed)).length;
  const searchRow: BrainScoreRow = {
    id: "busca",
    label: "Busca da semana (sem IA)",
    kind: "medido",
    on: true,
    lessonsTotal: 0,
    lessonsConfirmed: 0,
    lessonsContested: 0,
    lessonsWaiting: 0,
    ideasSuggested: autoIdeas.length,
    ideasRefused: 0,
    ideasTested: autoIdeas.length,
    ideasPast: autoPassed("triagem"),
    ideasStage: autoPassed("estagio"),
    ideasTeam: autoPassed("titular"),
  };

  // 3. Unified Strategy Ranking (Frozen + Learned + Workshop)
  const okDays = d.diary.filter((x) => x.state === "ok");
  const countedDays = okDays.filter((x) => !x.example);
  const rehearsalDays = okDays.filter((x) => x.example);
  const countingSessions = new Set(countedDays.map((x) => x.date)).size;

  const frozenRows: RankedStrategy[] = FROZEN.rules.map((r: Rule) => {
    const isOut = Boolean(r.out) || d.retired.includes(r.method);
    const standing = isOut ? "Aposentada" : r.watch ? "Em treino" : "No time";
    const tone: "good" | "bad" | "" = isOut ? "bad" : r.watch ? "" : "good";
    const assetCounted = countedDays.filter((x) => x.asset === r.asset);
    const assetSeen = rehearsalDays.filter((x) => x.asset === r.asset);
    const unseenEntries = assetCounted.flatMap((day) =>
      day.entries.filter((e) => e.method === r.method).map((e) => ({ date: day.date, points: e.trade.points, reais: e.trade.reais, reais2x: e.reais2x })),
    );
    const seenEntries = assetSeen.flatMap((day) =>
      day.entries.filter((e) => e.method === r.method).map((e) => ({ date: day.date, points: e.trade.points, reais: e.trade.reais, reais2x: e.reais2x })),
    );
    const unseen = entriesNumbers(r.asset, assetCounted.length, unseenEntries, r.fall, d.draws.get(r.method) ?? null);
    const seen = assetSeen.length
      ? { ...entriesNumbers(r.asset, assetSeen.length, seenEntries, r.fall, null), label: "Ensaio (antes de 04/01/2027)" }
      : null;
    const oldRow = d.scalp?.rows.find((x) => x.method === r.method && x.asset === r.asset && x.minutes === r.minutes && x.target === r.target)?.old ?? null;
    return {
      id: r.method,
      name: methodOf(r.method).name,
      beeLabel: beeName(r.method),
      origin: "congelada",
      standing,
      tone,
      asset: r.asset,
      minutes: r.minutes,
      target: targetName(r.target),
      why: null,
      unseen: { ...unseen, from: FROZEN.from },
      seen,
      old: oldRow ? { trades: oldRow.trades, net: Math.round(100 * oldRow.total) / 100 } : null,
    };
  });

  const parentRules = new Map(FROZEN.rules.map((r) => [r.method, r]));
  const learnedRows: RankedStrategy[] = lr.ideas.map((idea) => {
    const [standing, tone] = PHASE_LABEL[idea.phase];
    const parent = parentRules.get(idea.parent);
    const sessions = d.learn.sessions(idea.id);
    const entries = sessions.flatMap((s) => s.entries.map((e) => ({ date: s.date, points: e.trade.points, reais: e.trade.reais, reais2x: e.reais2x })));
    const drawsMap = new Map(sessions.filter((s) => s.chance.length > 0).map((s) => [s.date, s.chance]));
    const limit = idea.fall?.limit ?? parent?.fall ?? null;
    const unseen = entriesNumbers(idea.asset, sessions.length, entries, limit, drawsMap);
    const triagem = idea.path.find((p) => p.what === "triagem");
    const triagemTrades = triagem?.numbers?.["trades"];
    const triagemReais = triagem?.numbers?.["reais"];
    const seen =
      triagemTrades !== undefined && triagemReais !== undefined
        ? {
            label: "Triagem (60 pregões vistos)",
            sessions: 60,
            trades: triagemTrades,
            wins: 0,
            points: null,
            gross: Math.round(100 * (triagemReais + triagemTrades * 2 * COST[idea.asset].fee)) / 100,
            net: Math.round(100 * triagemReais) / 100,
            net2x: null,
            fall: null,
            fallLimit: limit,
            beats: null,
          }
        : null;
    const oldTrades = triagem?.numbers?.["oldTrades"];
    const oldReais = triagem?.numbers?.["oldReais"];
    return {
      id: idea.id,
      name: `${idea.name} (${idea.label})`,
      beeLabel: `${beeName(idea.parent)} · ${idea.label}`,
      origin: "aprendida",
      standing,
      tone,
      asset: idea.asset,
      minutes: parent?.minutes ?? 5,
      target: parent ? targetName(parent.target) : "alvo da regra",
      why: idea.why,
      unseen: { ...unseen, from: sessions[0]?.date ?? null },
      seen,
      old: oldTrades !== undefined && oldReais !== undefined ? { trades: oldTrades, net: Math.round(100 * oldReais) / 100 } : null,
    };
  });

  const workshopRows: RankedStrategy[] = d.workshop.view.strategies.map((s) => {
    const [baseStanding, baseTone] = WORKSHOP_STATE[s.state];
    const standing = s.archived ? `${baseStanding} · arquivada` : baseStanding;
    const closed = d.workshop.deals
      .filter((x): x is Deal & { result: NonNullable<Deal["result"]> } => x.bee === s.id && x.result !== null && x.result.counts)
      .sort((a, b) => a.result.at - b.result.at);
    const liveReais = closed.map((x) => x.result.reais);
    const liveNet = sum(liveReais);
    const liveCost = sum(closed.map((x) => x.cost));
    const livePoints = closed.every((x) => x.entry !== null)
      ? round1(closed.reduce((a, x) => a + (x.result.price - x.entry!) * x.side * x.lots, 0))
      : null;
    const liveSessions = new Set(closed.map((x) => b3Date(x.result.at))).size;
    const cached = d.workshop.trial(s.id)?.trial ?? null;
    const fee = 2 * COST[s.recipe.asset].fee;
    const seen = cached
      ? {
          label: `Teste na Oficina (${cached.recent.sessions} pregões vistos)`,
          sessions: cached.recent.sessions,
          trades: cached.recent.stats.trades,
          wins: Math.round(cached.recent.stats.hit * cached.recent.stats.trades),
          points: round1(cached.recent.trades.reduce((a, t) => a + t.points, 0)),
          gross: sum([cached.recent.stats.total, cached.recent.stats.trades * fee]),
          net: Math.round(100 * cached.recent.stats.total) / 100,
          net2x: Math.round(100 * cached.recent.costly) / 100,
          fall: Math.round(100 * cached.recent.fall) / 100,
          fallLimit: s.recipe.fall,
          beats: cached.recent.control,
        }
      : null;
    return {
      id: s.id,
      name: `${s.recipe.name} (v${s.version})`,
      beeLabel: s.recipe.name,
      origin: "oficina",
      standing,
      tone: s.archived ? "" : baseTone,
      asset: s.recipe.asset,
      minutes: s.recipe.minutes,
      target: workshopExitLabel(s.recipe),
      why: cached ? cached.verdict.reasons.join(" ") : null,
      unseen: {
        from: s.from,
        sessions: liveSessions,
        trades: closed.length,
        wins: liveReais.filter((x) => x > 0).length,
        points: closed.length ? livePoints : 0,
        gross: sum([liveNet, liveCost]),
        net: liveNet,
        net2x: null,
        fall: largestFall(liveReais),
        fallLimit: s.recipe.fall,
        beats: null,
      },
      seen,
      old: cached?.old ? { trades: cached.old.stats.trades, net: Math.round(100 * cached.old.stats.total) / 100 } : null,
    };
  });

  const rankWeight = (r: RankedStrategy) => {
    if (r.tone === "bad") return -2;
    if (r.unseen.trades > 0) {
      const positive = r.unseen.net > 0 && (r.unseen.net2x === null || r.unseen.net2x > 0);
      return positive ? 2 : 1;
    }
    return 0;
  };
  const rows = [...frozenRows, ...learnedRows, ...workshopRows].sort(
    (a, b) => rankWeight(b) - rankWeight(a) || b.unseen.net - a.unseen.net || (b.seen?.net ?? -Infinity) - (a.seen?.net ?? -Infinity),
  );

  return {
    at: d.now,
    from: FROZEN.from,
    rehearsal: b3Date(d.now) < FROZEN.from,
    memory: {
      nodes: exported.nodes.length,
      edges: links.length,
      extracted: countConf("EXTRACTED"),
      inferred: countConf("INFERRED"),
      ambiguous: countConf("AMBIGUOUS"),
      until: hv.facts.until,
    },
    knowledge: {
      aiState: hv.ai.state,
      speaking: hv.ai.speaking,
      ceiling: hv.ai.ceiling,
      sessionsTalked: hv.talks.length,
      totals: {
        lessons: lessons.length,
        confirmed: lessons.filter((l) => l.state === "confirmada").length,
        contested: lessons.filter((l) => l.state === "contestada").length,
        waiting: lessons.filter((l) => l.state === "espera").length,
        ideasTried: lr.tried,
        ideasInStage: lr.places.stage.used,
        ideasInTeam: lr.ideas.filter((x) => x.phase === "time" || x.phase === "comprovada").length,
        workshopAttempts: d.workshop.view.attempts,
      },
      timeline,
      brains: [...brainRows, searchRow],
      lessons,
    },
    ranking: {
      minControl: MIN_CONTROL,
      countingSessions,
      rows,
    },
  };
}
