// The B3-flex strategy lab & hive memory tab, modelled after crypto's #/lab:
//   1) Unified strategy ranking (frozen rules, learned ideas, and the owner's Workshop) separating unseen forward sessions from days already looked at;
//   2) Evolution of the AIs' lessons across sessions and the AI vs weekly-search idea scoreboard;
//   3) Interactive hive-mind graph (/b3/hive-mind) and Portuguese graph recall (/b3/hive-mind/query & /b3/hive-mind/report).
// Read-only: nothing here changes a rule, opens a vault or places an order.
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import type { BrainScoreRow, FlexLabView, LessonRow, RankedStrategy, StrategyNumbers } from "../../src/b3/flex/lab.js";
import { BeeFace } from "./B3Bee";
import { number } from "./B3Shell";
import { DataTable, LineChart, SERIES, StackedBars, type Col } from "./consoleCharts";
import { big, Card, count, gain, Kpi, nameOf, plain, tone, whole } from "./Desk";
import { HiveGraph, type HiveGraphWords } from "./HiveGraph";
import type { GraphJson } from "./panelTypes";

const DAY_MS = 86_400_000;
const REFRESH_MS = 30_000;

const brDate = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const pct = (x: number, d = 0) => `${number(100 * x, d)}%`;
const pts = (x: number | null) => (x === null ? "–" : `${x > 0 ? "+" : x < 0 ? "−" : ""}${number(Math.abs(x), 1)} pts`);
const hitText = (n: StrategyNumbers) => (n.trades ? `${n.wins} de ${n.trades} (${pct(n.wins / n.trades)})` : "0 de 0");

const AI_STATE: Record<FlexLabView["knowledge"]["aiState"], string> = {
  "sem-pregao": "Sem pregão no diário ainda",
  "sem-chave": "Sem chave de IA (só fatos medidos)",
  desligada: "Teto US$ 0 (conversa desligada)",
  antigo: "Esperando próximo pregão",
  esperando: "Esperando o outro ativo",
  falando: "Conversando agora…",
  teto: "Teto de hoje atingido",
  pronta: "Conversa em dia",
};

const ORIGIN_LABEL: Record<RankedStrategy["origin"], string> = {
  congelada: "Congelada",
  aprendida: "Aprendida",
  oficina: "Oficina",
};

const LESSON_BADGE: Record<LessonRow["state"], { label: string; cls: string }> = {
  confirmada: { label: "● Confirmada na memória", cls: "good" },
  contestada: { label: "■ Contestada", cls: "bad" },
  espera: { label: "○ Sem conferência", cls: "dim" },
};

const REL_PT: Record<string, string> = {
  traded: "operou",
  performs_on: "desempenho em",
  met: "encontrou",
  tested: "testou",
  said: "disse",
  to: "para",
  learned: "aprendeu",
  about: "sobre",
  remembers: "lembra",
  folded_into: "resumida em",
};

const CONF_PT: Record<string, string> = {
  EXTRACTED: "FATO MEDIDO",
  INFERRED: "CONCLUSÃO DE IA",
  AMBIGUOUS: "EM DESACORDO",
};

const PT_HIVE_WORDS: Partial<HiveGraphWords> = {
  empty: "A memória da colmeia ainda está vazia. Ela é preenchida quando o diário roda à noite (pnpm b3:scalp diario).",
  kinds: {
    bee: "Abelhas",
    brain: "Cérebros de IA",
    skill: "Padrões",
    coin: "Ativos",
    style: "Climas e temas",
    experiment: "Ideias testadas",
    note: "Lições e recados",
    memory: "Memórias",
    family: "Famílias",
  },
  confidences: {
    EXTRACTED: { label: "fato medido", title: "Medido nos pregões: operações, climas, testes e recados de números" },
    INFERRED: { label: "conclusão de IA", title: "Dito ou aprendido por uma IA na conversa pós-pregão" },
    AMBIGUOUS: { label: "em desacordo", title: "Fatos que destoam entre si (ex.: ganha no geral e perde naquele clima, ou passou na triagem e reprovou no estágio)" },
  },
  searchPlaceholder: "Buscar nós (ex.: Mola, índice, agitado)…",
  searchAria: "Buscar na memória da colmeia",
  live: "Ao vivo",
  paused: "Pausado",
  liveTitle: "Seguir atualização a cada 30 s ou congelar o desenho",
  dynamics: "Física ativa",
  still: "Parado",
  dynamicsTitle: "Animar forças do grafo",
  relations: "Relações",
  relationsTitle: "Mostrar o nome das ligações",
  reflow: "Reorganizar",
  reflowTitle: "Recalcular posição dos nós",
  refresh: "Atualizar",
  graphView: "Ver grafo",
  tableView: "Ver tabela",
  neighbourhoodOf: "Vizinhança de",
  hop: (h) => `${h} ${h === 1 ? "salto" : "saltos"}`,
  showAll: "Mostrar tudo",
  hint: "Passe o mouse para ver · clique para fixar · duplo clique para isolar a vizinhança",
  tableCols: ["Tipo", "Nó", "Ligações", "Atualizado"],
  centre: "Centralizar",
  isolate: "Isolar",
  close: "Fechar",
  linksLabel: "Ligações",
  weightLabel: "peso",
  observations: "registros",
  rel: (r) => REL_PT[r] ?? r.replaceAll("_", " "),
};

/** Diverging bar around zero, like crypto's #/lab. */
function ScoreBar({ v, max }: { v: number; max: number }) {
  const w = Math.min(50, (Math.abs(v) / Math.max(max, 1)) * 50);
  return (
    <span className="sbar" aria-hidden>
      <span className="sbar-mid" />
      <span className={`sbar-fill ${v >= 0 ? "pos" : "neg"}`} style={v >= 0 ? { left: "50%", width: `${w}%` } : { right: "50%", width: `${w}%` }} />
    </span>
  );
}

type RankSort = "padrao" | "liquido" | "bruto" | "pontos" | "operacoes" | "queda" | "sorteio" | "visto";

function RankingSection({ ranking, from, onEdit }: { ranking: FlexLabView["ranking"]; from: string; onEdit: (id: string) => void }) {
  const [origin, setOrigin] = useState<"todas" | RankedStrategy["origin"]>("todas");
  const [asset, setAsset] = useState<"todos" | "WIN" | "WDO">("todos");
  const [sort, setSort] = useState<RankSort>("padrao");
  const [open, setOpen] = useState<string | null>(null);

  const rows = useMemo(() => {
    const filtered = ranking.rows.filter(
      (r) => (origin === "todas" || r.origin === origin) && (asset === "todos" || r.asset === asset),
    );
    if (sort === "padrao") return filtered;
    const by: Record<Exclude<RankSort, "padrao">, (r: RankedStrategy) => number> = {
      liquido: (r) => r.unseen.net,
      bruto: (r) => r.unseen.gross ?? -Infinity,
      pontos: (r) => r.unseen.points ?? -Infinity,
      operacoes: (r) => r.unseen.trades,
      queda: (r) => -(r.unseen.fall ?? Infinity),
      sorteio: (r) => r.unseen.beats ?? -1,
      visto: (r) => r.seen?.net ?? -Infinity,
    };
    return [...filtered].sort((a, b) => by[sort](b) - by[sort](a));
  }, [ranking.rows, origin, asset, sort]);

  const maxNet = useMemo(
    () => Math.max(1, ...rows.map((r) => Math.abs(r.unseen.trades ? r.unseen.net : (r.seen?.net ?? 0)))),
    [rows],
  );

  const th = (k: RankSort, label: string, cls = "r") => (
    <th className={`${cls} sortable ${sort === k ? "on" : ""}`} onClick={() => setSort(k)} aria-sort={sort === k ? "descending" : "none"}>
      {label}
      {sort === k ? " ▾" : ""}
    </th>
  );

  return (
    <Card
      title="Ranking unificado das estratégias"
      sub={`Congeladas, aprendidas e Oficina lado a lado. A ordem padrão prioriza pregões novos (que a regra não tinha visto ao nascer), com custos descontados e comparação contra sorteio (meta ≥ ${pct(ranking.minControl)}). Clique em uma linha para abrir todos os números.`}
      wide
    >
      <div className="fx-lab-filters">
        <div className="chips" role="group" aria-label="Filtrar por origem">
          {([
            ["todas", `Todas (${ranking.rows.length})`],
            ["congelada", `Congeladas (${ranking.rows.filter((r) => r.origin === "congelada").length})`],
            ["aprendida", `Aprendidas (${ranking.rows.filter((r) => r.origin === "aprendida").length})`],
            ["oficina", `Oficina (${ranking.rows.filter((r) => r.origin === "oficina").length})`],
          ] as const).map(([id, label]) => (
            <button key={id} className={`chip ${origin === id ? "on" : ""}`} aria-pressed={origin === id} onClick={() => setOrigin(id)}>
              {label}
            </button>
          ))}
        </div>
        <div className="chips" role="group" aria-label="Filtrar por mercado">
          {([
            ["todos", "Todos os mercados"],
            ["WIN", "Mini índice"],
            ["WDO", "Mini dólar"],
          ] as const).map(([id, label]) => (
            <button key={id} className={`chip ${asset === id ? "on" : ""}`} aria-pressed={asset === id} onClick={() => setAsset(id)}>
              {label}
            </button>
          ))}
        </div>
        {sort !== "padrao" && (
          <button className="pbtn ghost small" onClick={() => setSort("padrao")}>
            Voltar à ordem padrão
          </button>
        )}
      </div>

      <div className="ptable-wrap">
        <table className="ptable fx-lab-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Estratégia</th>
              <th>Origem e situação</th>
              <th>Mercado</th>
              <th className="r">Pregões novos</th>
              {th("operacoes", "Operações / ganhas")}
              {th("pontos", "Pontos")}
              {th("bruto", "Bruto")}
              {th("liquido", "Líquido (dias novos)")}
              <th aria-label="barra de resultado" />
              {th("queda", "Risco (queda)")}
              {th("sorteio", "Contra sorteio")}
              {th("visto", "Já visto (ensaio/teste)")}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => {
              const isOpen = open === r.id;
              const u = r.unseen;
              const beatsTone = u.beats === null ? "dim" : u.beats >= ranking.minControl ? "good" : "bad";
              const canEdit = r.origin === "congelada" || r.origin === "oficina";
              return (
                <Fragment key={r.id}>
                  <tr
                    className={`clickable ${isOpen ? "open" : ""}`}
                    onClick={() => setOpen(isOpen ? null : r.id)}
                    tabIndex={0}
                    onKeyDown={(e) => e.key === "Enter" && setOpen(isOpen ? null : r.id)}
                  >
                    <td className="num dim">{idx + 1}</td>
                    <td>
                      <div className="cx-face">
                        <BeeFace method={r.id} size={26} />
                        <div>
                          <div className="skill-name">{r.beeLabel}</div>
                          <div className="dim small">{r.name} · {r.minutes} min · {r.target}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="fx-origin">{ORIGIN_LABEL[r.origin]}</span>
                      <div className={`small ${r.tone}`}>{r.standing}</div>
                    </td>
                    <td>{nameOf(r.asset)}</td>
                    <td className="r num">{number(u.sessions)}</td>
                    <td className="r num">{hitText(u)}</td>
                    <td className="r num">{u.trades ? pts(u.points) : "–"}</td>
                    <td className="r num dim">{u.trades && u.gross !== null ? gain(u.gross) : "–"}</td>
                    <td className={`r num strong ${u.trades ? tone(u.net) : "dim"}`}>{u.trades ? gain(u.net) : "–"}</td>
                    <td className="bar-cell">
                      <ScoreBar v={u.trades ? u.net : 0} max={maxNet} />
                    </td>
                    <td className="r num">
                      {u.fall !== null && u.trades ? plain(u.fall) : "–"}
                      {u.fallLimit !== null && <span className="dim small"> / {whole(u.fallLimit)}</span>}
                    </td>
                    <td className={`r num ${beatsTone}`}>
                      {u.beats === null ? "–" : pct(u.beats)}
                    </td>
                    <td className={`r num ${r.seen ? tone(r.seen.net) : "dim"}`}>
                      {r.seen ? `${gain(r.seen.net)} (${r.seen.trades})` : "–"}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="fold-detail">
                      <td colSpan={13}>
                        <div className="fx-lab-expand">
                          <div className="fx-lab-cols">
                            <div>
                              <div className="eyebrow">Dias novos (que contam){u.from ? ` · desde ${brDate(u.from)}` : ""}</div>
                              {u.trades ? (
                                <ul className="fx-lab-facts">
                                  <li><strong>Pregões e operações:</strong> {count(u.sessions, "pregão", "pregões")}, {hitText(u)} ganhas</li>
                                  <li><strong>Pontos:</strong> {pts(u.points)}</li>
                                  <li><strong>Bruto e líquido:</strong> {u.gross === null ? "–" : gain(u.gross)} bruto · <span className={tone(u.net)}>{gain(u.net)} líquido</span>{u.net2x !== null && ` · ${gain(u.net2x)} com custo em dobro`}</li>
                                  <li><strong>Risco:</strong> maior queda de {u.fall === null ? "–" : plain(u.fall)}{u.fallLimit !== null ? ` (limite ${whole(u.fallLimit)})` : ""}</li>
                                  <li><strong>Comparação com sorteio:</strong> {u.beats === null ? "ainda sem sorteio calculado para todas as sessões" : `vence ${pct(u.beats, 1)} das entradas ao acaso`}</li>
                                </ul>
                              ) : (
                                <p className="dim small">
                                  Ainda não há operações em pregões novos{r.origin === "congelada" ? ` (a contagem oficial começa em ${brDate(from)})` : r.origin === "oficina" ? " (acompanhe a versão ao vivo na Oficina para começar a contar)" : ""}.
                                </p>
                              )}
                            </div>
                            <div>
                              <div className="eyebrow">{r.seen ? `${r.seen.label} — não prova ganho futuro` : "Dias já vistos"}</div>
                              {r.seen ? (
                                <ul className="fx-lab-facts">
                                  <li><strong>Operações:</strong> {r.seen.wins ? hitText(r.seen) : `${number(r.seen.trades)} operações`} em {count(r.seen.sessions, "pregão", "pregões")}</li>
                                  {r.seen.points !== null && <li><strong>Pontos:</strong> {pts(r.seen.points)}</li>}
                                  <li><strong>Bruto e líquido:</strong> {r.seen.gross === null ? "–" : `${gain(r.seen.gross)} bruto · `}<span className={tone(r.seen.net)}>{gain(r.seen.net)} líquido</span>{r.seen.net2x !== null && ` · ${gain(r.seen.net2x)} com custo 2x`}</li>
                                  {r.seen.fall !== null && <li><strong>Maior queda no teste:</strong> {plain(r.seen.fall)}</li>}
                                  {r.seen.beats !== null && <li><strong>Contra sorteio no teste:</strong> vence {pct(r.seen.beats, 1)} das entradas ao acaso</li>}
                                </ul>
                              ) : (
                                <p className="dim small">Sem teste guardado em dias anteriores.</p>
                              )}
                              {r.old && (
                                <p className="small dim">
                                  <strong>Anos antigos (2014–2018):</strong> <span className={tone(r.old.net)}>{gain(r.old.net)}</span> em {count(r.old.trades, "operação", "operações")}.
                                </p>
                              )}
                            </div>
                          </div>
                          {r.why && <p className="small"><strong>Motivo / diagnóstico:</strong> {r.why}</p>}
                          {canEdit && (
                            <div className="fx-actions">
                              <button className="pbtn small" onClick={() => onEdit(r.id)}>
                                {r.origin === "oficina" ? "Abrir na Oficina" : "Editar uma cópia na Oficina"}
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function KnowledgeSection({ knowledge }: { knowledge: FlexLabView["knowledge"] }) {
  const [stateFilter, setStateFilter] = useState<"todas" | LessonRow["state"]>("todas");
  const [brainFilter, setBrainFilter] = useState<string>("todas");
  const [search, setSearch] = useState("");

  const dates = useMemo(() => knowledge.timeline.map((t) => Date.parse(`${t.date}T12:00:00Z`)), [knowledge.timeline]);

  const brainCols: Array<Col<BrainScoreRow>> = [
    {
      key: "label",
      label: "Cérebro / Fonte",
      value: (b) => b.label,
      render: (b) => (
        <span>
          <strong>{b.label}</strong>{" "}
          <span className="dim small">{b.kind === "medido" ? "· automática" : b.on ? "· chave ativa" : "· sem chave"}</span>
        </span>
      ),
    },
    {
      key: "lessonsConfirmed",
      label: "Lições confirmadas",
      num: true,
      value: (b) => b.lessonsConfirmed,
      render: (b) => (b.kind === "medido" ? "–" : `${b.lessonsConfirmed} de ${b.lessonsTotal}`),
    },
    {
      key: "lessonsContested",
      label: "Lições contestadas",
      num: true,
      value: (b) => b.lessonsContested,
      render: (b) => (b.kind === "medido" ? "–" : b.lessonsContested ? <span className="bad">{b.lessonsContested}</span> : "0"),
    },
    {
      key: "ideasSuggested",
      label: "Ideias válidas",
      num: true,
      value: (b) => b.ideasSuggested,
    },
    {
      key: "ideasRefused",
      label: "Recusadas (nº inventado)",
      num: true,
      value: (b) => b.ideasRefused,
      render: (b) => (b.kind === "medido" ? "–" : b.ideasRefused ? <span className="bad">{b.ideasRefused}</span> : "0"),
    },
    { key: "ideasTested", label: "Foram a teste", num: true, value: (b) => b.ideasTested },
    { key: "ideasPast", label: "Passaram na triagem", num: true, value: (b) => b.ideasPast },
    { key: "ideasStage", label: "Passaram no estágio", num: true, value: (b) => b.ideasStage },
    {
      key: "ideasTeam",
      label: "Chegaram ao time",
      num: true,
      value: (b) => b.ideasTeam,
      render: (b) => (b.ideasTeam ? <strong className="good">{b.ideasTeam}</strong> : "0"),
    },
  ];

  const shownLessons = useMemo(() => {
    const q = search.trim().toLowerCase();
    return knowledge.lessons.filter((l) => {
      if (stateFilter !== "todas" && l.state !== stateFilter) return false;
      if (brainFilter !== "todas" && l.brain !== brainFilter) return false;
      if (!q) return true;
      return (
        l.text.toLowerCase().includes(q) ||
        l.brainLabel.toLowerCase().includes(q) ||
        (l.beeLabel?.toLowerCase().includes(q) ?? false) ||
        l.date.includes(q)
      );
    });
  }, [knowledge.lessons, stateFilter, brainFilter, search]);

  return (
    <>
      <div className="cx-grid">
        <Card title="Crescimento da memória confirmada" sub="Total acumulado de lições que resistiram à conferência das outras IAs.">
          {dates.length ? (
            <LineChart
              x={dates}
              bucketMs={DAY_MS}
              format={(v) => number(v)}
              series={[
                { id: "confirmadas", label: "Lições na memória", color: SERIES[2]!, values: knowledge.timeline.map((t) => t.cumulativeConfirmed) },
                { id: "ideias", label: "Ideias nascidas no dia", color: SERIES[0]!, values: knowledge.timeline.map((t) => t.ideasBorn) },
              ]}
            />
          ) : (
            <div className="cx-empty" style={{ height: 220 }}>
              A linha começa quando o primeiro pregão é conversado na colmeia.
            </div>
          )}
        </Card>
        <Card title="Lições por pregão: confirmadas vs. contestadas" sub="Só o que outra IA conferiu nos números entra na memória dos pregões seguintes.">
          {dates.length ? (
            <StackedBars
              x={dates}
              bucketMs={DAY_MS}
              format={(v) => number(v)}
              series={[
                { id: "conf", label: "Confirmadas", color: SERIES[2]!, values: knowledge.timeline.map((t) => t.confirmed) },
                { id: "cont", label: "Contestadas", color: SERIES[1]!, values: knowledge.timeline.map((t) => t.contested) },
                { id: "esp", label: "Sem conferência", color: SERIES[6]!, values: knowledge.timeline.map((t) => t.waiting) },
              ]}
            />
          ) : (
            <div className="cx-empty" style={{ height: 180 }}>
              Nenhuma lição registrada ainda.
            </div>
          )}
        </Card>
      </div>

      <Card
        title="Placar das ideias e lições por IA"
        sub="Cada IA é comparada com as outras e com a busca automática da semana (que olha apenas os números medidos, sem IA). Ideias cujo motivo cita número inexistente são recusadas na hora."
        wide
      >
        <DataTable name="placar-ias-b3-flex" rows={knowledge.brains} cols={brainCols} />
      </Card>

      <Card
        title="Evolução das lições dos agentes"
        sub="Todas as lições propostas pós-pregão e o parecer das outras IAs na segunda rodada."
        wide
      >
        <div className="fx-lab-filters">
          <div className="chips" role="group" aria-label="Filtrar lições por situação">
            {([
              ["todas", `Todas (${knowledge.lessons.length})`],
              ["confirmada", `Confirmadas (${knowledge.totals.confirmed})`],
              ["contestada", `Contestadas (${knowledge.totals.contested})`],
              ["espera", `Sem conferência (${knowledge.totals.waiting})`],
            ] as const).map(([id, label]) => (
              <button key={id} className={`chip ${stateFilter === id ? "on" : ""}`} aria-pressed={stateFilter === id} onClick={() => setStateFilter(id)}>
                {label}
              </button>
            ))}
          </div>
          <div className="chips" role="group" aria-label="Filtrar lições por IA">
            <button className={`chip ${brainFilter === "todas" ? "on" : ""}`} aria-pressed={brainFilter === "todas"} onClick={() => setBrainFilter("todas")}>
              Todas as IAs
            </button>
            {knowledge.brains
              .filter((b) => b.kind === "ia")
              .map((b) => (
                <button key={b.id} className={`chip ${brainFilter === b.id ? "on" : ""}`} aria-pressed={brainFilter === b.id} onClick={() => setBrainFilter(b.id)}>
                  {b.label}
                </button>
              ))}
          </div>
          <input
            className="pinput"
            type="search"
            placeholder="Filtrar texto ou abelha…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Filtrar lições por texto"
          />
        </div>

        {shownLessons.length === 0 ? (
          <p className="dim small">
            {knowledge.lessons.length === 0
              ? "Nenhuma lição ainda. Elas nascem quando o diário roda à noite e há um teto diário ligado em Colmeia."
              : "Nenhuma lição corresponde a esse filtro."}
          </p>
        ) : (
          <ul className="fx-lessons">
            {shownLessons.slice(0, 60).map((l) => {
              const badge = LESSON_BADGE[l.state];
              return (
                <li key={l.id} className={`fx-lesson is-${l.state}`}>
                  <div className="fx-lesson-head">
                    <span className="num dim">{brDate(l.date)}</span>
                    <strong>{l.brainLabel}</strong>
                    {l.bee && l.beeLabel ? (
                      <span className="cx-face small">
                        <BeeFace method={l.bee} size={20} /> sobre {l.beeLabel}
                      </span>
                    ) : (
                      <span className="dim small">sobre a colmeia toda</span>
                    )}
                    <span className={`fx-lesson-state ${badge.cls}`}>{badge.label}</span>
                  </div>
                  <p className="fx-lesson-text">{l.text}</p>
                  {l.checks.length > 0 && (
                    <div className="fx-lesson-checks small">
                      {l.checks.map((c, i) => (
                        <span key={i} className={c.verdict === "confere" ? "good" : "bad"}>
                          {c.verdict === "confere" ? "✓" : "✗"} <strong>{c.brainLabel}:</strong> {c.why}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}

interface QueryReply {
  focus: string[];
  nodes: Array<{ id: string; type: string; label: string }>;
  edges: Array<{ src: string; rel: string; dst: string; w: number; confidence: string }>;
}

const SUGGESTIONS = ["Mini índice", "Mini dólar", "Mola", "Aurora", "Faísca", "agitado", "tendência"];

function B3HiveQuery({ reloadKey }: { reloadKey: number }) {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<QueryReply | null>(null);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void fetch("/b3/hive-mind/report", { cache: "no-store" })
      .then((r) => (r.ok ? r.text() : null))
      .then((t) => alive && setReport(t))
      .catch(() => alive && setReport(null));
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  const runQuery = async (words: string) => {
    const trimmed = words.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      const r = await fetch(`/b3/hive-mind/query?q=${encodeURIComponent(trimmed)}`, { cache: "no-store" });
      if (r.ok) setRes((await r.json()) as QueryReply);
    } finally {
      setBusy(false);
    }
  };

  const labelOf = (id: string) => res?.nodes.find((n) => n.id === id)?.label ?? id;

  return (
    <div className="hive-query">
      <div className="row-actions">
        <input
          className="pinput"
          placeholder="Ex.: Mola, Mini índice, agitado, abertura, Claude…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void runQuery(q)}
          aria-label="Perguntar à memória da colmeia"
        />
        <button className="pbtn" disabled={!q.trim() || busy} onClick={() => void runQuery(q)}>
          {busy ? "Buscando…" : "Buscar na memória"}
        </button>
      </div>
      <div className="chips" role="group" aria-label="Sugestões rápidas">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            className="chip"
            onClick={() => {
              setQ(s);
              void runQuery(s);
            }}
          >
            {s}
          </button>
        ))}
      </div>
      {res && (
        <div className="hq-result mono small">
          {res.focus.length === 0 ? (
            <p className="dim">Nenhum nó na memória da colmeia combina com essas palavras.</p>
          ) : (
            res.edges.map((e, i) => (
              <div key={i} className={`hq-edge conf-${e.confidence.toLowerCase()}`}>
                <span>{labelOf(e.src)}</span> <em>— {REL_PT[e.rel] ?? e.rel} →</em> <span>{labelOf(e.dst)}</span>{" "}
                <span className="dim">peso {number(e.w, 2)}</span> <b>{CONF_PT[e.confidence] ?? e.confidence}</b>
              </div>
            ))
          )}
        </div>
      )}
      {report && (
        <details className="hq-report">
          <summary>Relatório completo da memória da colmeia</summary>
          <pre className="mono small">{report}</pre>
        </details>
      )}
    </div>
  );
}

export function FlexLab({ onEdit, onOut }: { onEdit: (id: string) => void; onOut: () => void }) {
  const [lab, setLab] = useState<FlexLabView | null>(null);
  const [graph, setGraph] = useState<GraphJson | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rLab, rGraph] = await Promise.all([
        fetch("/b3/admin/b3-flex/lab", { cache: "no-store" }),
        fetch("/b3/hive-mind", { cache: "no-store" }),
      ]);
      if (rLab.status === 401 || rGraph.status === 401) {
        onOut();
        return;
      }
      if (!rLab.ok || !rGraph.ok) throw new Error("O motor B3 não enviou os dados do laboratório.");
      const [gotLab, gotGraph] = (await Promise.all([rLab.json(), rGraph.json()])) as [FlexLabView, GraphJson];
      setLab(gotLab);
      setGraph(gotGraph);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível carregar o laboratório agora.");
    } finally {
      setLoading(false);
    }
  }, [onOut]);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(t);
  }, [load, tick]);

  if (!lab && !error) return <p className="dim">Carregando laboratório e memória da colmeia…</p>;

  return (
    <div className="fx-lab">
      {error && (
        <div className="banner danger" role="alert">
          ■ {error}
        </div>
      )}
      {lab && (
        <>
          <div className="fx-lab-top">
            <p className="b3-warning">
              ▲ {lab.rehearsal || lab.ranking.countingSessions === 0
                ? `A contagem oficial das regras congeladas começa em ${brDate(lab.from)}. Números de ensaio, triagem ou testes na Oficina foram vistos para escolher as regras e não provam ganho futuro.`
                : `Contando desde ${brDate(lab.from)} (${count(lab.ranking.countingSessions, "pregão novo", "pregões novos")}). Uma estratégia só mostra vantagem em dias que não tinha visto, com custos descontados e vencendo pelo menos ${pct(lab.ranking.minControl)} dos sorteios.`}
            </p>
            <button className="pbtn ghost small" disabled={loading} onClick={() => setTick((n) => n + 1)}>
              {loading ? "Atualizando…" : "⟳ Atualizar laboratório"}
            </button>
          </div>

          <div className="ptiles cx-kpis">
            <Kpi label="Memória em grafo" value={`${number(lab.memory.nodes)} nós`}>
              {number(lab.memory.edges)} ligações · {lab.memory.extracted} fatos · {lab.memory.inferred} IA · {lab.memory.ambiguous} desacordos
            </Kpi>
            <Kpi label="Lições na memória" value={number(lab.knowledge.totals.confirmed)} mood={lab.knowledge.totals.confirmed ? "good" : ""}>
              de {number(lab.knowledge.totals.lessons)} propostas · {lab.knowledge.totals.contested} contestadas
            </Kpi>
            <Kpi label="Ideias das abelhas" value={number(lab.knowledge.totals.ideasTried)}>
              {lab.knowledge.totals.ideasInStage} em estágio · {lab.knowledge.totals.ideasInTeam} chegaram ao time
            </Kpi>
            <Kpi label="Pregões que contam" value={number(lab.ranking.countingSessions)}>
              Desde {brDate(lab.from)} · {number(lab.knowledge.totals.workshopAttempts)} testes na Oficina
            </Kpi>
            <Kpi label="Conselho das IAs" value={lab.knowledge.speaking ? `● ${lab.knowledge.speaking}` : lab.knowledge.ceiling ? `US$ ${number(lab.knowledge.ceiling, 2)}/dia` : "Desligado"}>
              {AI_STATE[lab.knowledge.aiState]} · {count(lab.knowledge.sessionsTalked, "pregão conversado", "pregões conversados")}
            </Kpi>
          </div>

          <RankingSection ranking={lab.ranking} from={lab.from} onEdit={onEdit} />

          <KnowledgeSection knowledge={lab.knowledge} />

          <Card
            title="Grafo da memória da colmeia"
            sub="Fatos medidos têm linha cheia; conclusões e lições das IAs têm linha tracejada; desacordos nos números têm linha pontilhada."
            wide
          >
            {graph ? <HiveGraph graph={graph} words={PT_HIVE_WORDS} onRefresh={() => setTick((n) => n + 1)} /> : <p className="dim">Carregando grafo…</p>}
          </Card>

          <Card
            title="Perguntar à memória da colmeia"
            sub="Recorte em grafo (estilo graphify) em torno das palavras buscadas, separando fatos medidos, conclusões de IA e desacordos."
            wide
          >
            <B3HiveQuery reloadKey={tick} />
          </Card>
        </>
      )}
    </div>
  );
}
