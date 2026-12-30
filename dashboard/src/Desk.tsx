// What the owner's panels of made-up trades share, gold and forex's and the indices': the shell with its menu, the period, the
// numbers every 15 s while live, the tables and the cards. The numbers come from the B3 engine (src/b3/fx-metrics.ts).
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { AdminView, AgentRow } from "../../src/b3/admin.js";
import type { Bee, Deal, FxMetrics, Period } from "../../src/b3/fx-metrics.js";
import { indexOf, INDICES, type IndexId } from "../../src/b3/indices/markets.js";
import { actOf, Agents, Limits } from "./B3Admin";
import { BeeFace, beeName } from "./B3Bee";
import { money, number } from "./B3Shell";
import { HERE } from "./b3Time";
import { DataTable, HBars, LineChart, Meter, PnlBars, SERIES, Spark, StackedBars, Words, type Col } from "./consoleCharts";

const PERIOD: Array<[Period, string]> = [["24h", "24 horas"], ["7d", "7 dias"], ["30d", "30 dias"], ["90d", "90 dias"]];
const when = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const hourOf = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, day: "2-digit", month: "2-digit", hour: "2-digit" });
/** The daily columns turn when the day of New York has just ended, so a day there is one column here. */
const dayOf = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", day: "2-digit", month: "2-digit" });
const DAY_MS = 86_400_000;
export const WORDS = {
  time: (ts: number, bucketMs: number) => (bucketMs >= DAY_MS ? dayOf.format(ts) : `${hourOf.format(ts).replace(",", "")}h`),
  noData: "Ainda não há dados neste período.",
  nothing: "Nada neste período ainda.",
  noPnl: "Nenhuma operação encerrada neste período.",
  pnl: "Resultado por período",
  of: "de",
  nearCap: "no limite ou perto dele",
};
export const at = (ts: number) => when.format(ts).replace(",", "");
export const plain = (x: number) => money(x).replace("+", "");
export const gain = (x: number) => (Math.abs(x) < 0.005 ? plain(0) : money(x));
export const whole = (x: number) => `${x < 0 ? "−" : ""}R$\u00a0${number(Math.abs(x))}`;
/** For the big numbers: the cents do not fit on a phone. */
export const big = (x: number) => `${Math.round(x) > 0 ? "+" : ""}${whole(Math.round(x) || 0)}`;
export const axis = (x: number) => `${x < 0 ? "−" : ""}${Math.abs(x) >= 10_000 ? `${number(Math.abs(x) / 1000)} mil` : number(Math.abs(x))}`;
export const count = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`;
export const tone = (x: number | null) => (x === null || Math.abs(x) < 0.005 ? "" : x > 0 ? "good" : "bad");
export const rate = (x: { wins: number; trades: number }) => (x.trades ? `${number((100 * x.wins) / x.trades)}%` : "–");
const isIndex = (market: string): market is IndexId => INDICES.some((x) => x.id === market);
const MINI: Record<string, string> = { WIN: "Mini índice", WDO: "Mini dólar" };
export const nameOf = (market: string) => (isIndex(market) ? indexOf(market).name : market in MINI ? MINI[market]! : market === "XAUUSD" ? "Ouro (XAUUSD)" : `${market.slice(0, 3)}/${market.slice(3)}`);
export const priceOf = (market: string, x: number) => number(x, isIndex(market) ? indexOf(market).digits : market === "WIN" ? 0 : market === "WDO" ? 1 : market === "XAUUSD" ? 2 : market.endsWith("JPY") ? 3 : 5);
export const TEAM: Record<Bee["team"], string> = { ouro: "Ouro", forex: "Forex", indices: "EUA e índices", equipe: "Equipe", treino: "Em treino", minhas: "Minhas versões", fora: "Em treino" };
const EXIT: Record<string, string> = { stop: "Stop", "fim do dia": "Fim do dia", "média": "Volta à média", prazo: "Depois de 10 dias", alvo: "Alvo", "stop móvel": "Stop móvel", "zero a zero": "Zero a zero", tempo: "Tempo esgotado", regra: "A regra mandou sair", fechamento: "Fim do pregão" };
/** The owner's strategies have the names that he gave. */
export const whoIn = (m: { bees: Array<{ id: string; name: string }> }, id: string) => (id.startsWith("minha-") ? m.bees.find((b) => b.id === id)?.name ?? id : beeName(id));
export const ago = (from: number, now: number) => {
  const s = Math.max(0, Math.round((now - from) / 1000));
  return s < 90 ? `há ${s} s` : s < 5400 ? `há ${Math.round(s / 60)} min` : s < 172_800 ? `há ${Math.round(s / 3600)} h` : `há ${Math.round(s / 86_400)} dias`;
};
const inkOf = (m: FxMetrics, id: string) => SERIES[Math.max(0, m.bees.findIndex((b) => b.id === id))]!;

export function useDesk<V>(path: string, period: Period, live: boolean, onOut?: () => void, { query = "", every = 15 }: { query?: string; every?: number } = {}) {
  const [m, setM] = useState<V | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const asked = useRef(0);
  const out = useRef(onOut);
  out.current = onOut;
  const load = useCallback(async () => {
    const mine = ++asked.current;
    setLoading(true);
    try {
      const r = await fetch(`/b3/admin/${path}?periodo=${period}${query}`, { cache: "no-store" });
      if (r.status === 401) out.current?.();
      if (!r.ok) throw new Error(r.status === 401 ? "A sua entrada venceu." : "O Beebots B3 não mandou os números. Se você acabou de atualizar, feche e abra o programa.");
      const got = (await r.json()) as V;
      // The answer to an older period may come last.
      if (mine === asked.current) [setM(got), setError("")];
    } catch (e) {
      if (mine === asked.current) setError(e instanceof TypeError || e instanceof SyntaxError ? "O Beebots B3 não respondeu." : (e as Error).message);
    } finally {
      if (mine === asked.current) setLoading(false);
    }
  }, [path, period, query]);
  useEffect(() => {
    void load();
    if (!live) return;
    const t = setInterval(() => void load(), every * 1000);
    return () => clearInterval(t);
  }, [load, live, every]);
  return { m, error, loading, load };
}

/** One source of prices and its market: what stopped it, or null; and whether the market is open. */
export interface Half {
  label: string;
  error: string | null;
  gray: string | null;
  shut: boolean;
}
export const halfOf = (label: string, x: { error: string | null; gray: string | null }): Half => ({ label, error: x.error, gray: x.gray, shut: x.gray !== null && /fechado/.test(x.gray) });
const failing = (h: Half) => Boolean(h.error || (h.gray && !h.shut));
const stateOf = (halves: Half[]) => {
  const bad = halves.filter(failing);
  return { bad, text: bad.length ? "■ Sem preço" : halves.every((h) => h.shut) ? "○ Fechado" : "● No ar" };
};
/** Of each source, for the part Sistema. */
export const HalfKpi = ({ h }: { h: Half }) => (
  <Kpi label={h.label} value={failing(h) ? "■ Sem preço" : h.shut ? "○ Fechado" : "● Ao vivo"} mood={failing(h) ? "bad" : ""}>
    {h.error ?? h.gray ?? "Preços chegando"}
  </Kpi>
);

/** What changes from one panel to the other. */
export interface Desk<V extends FxMetrics> {
  /** The end of its address, and of the files it saves. */
  path: string;
  title: string;
  halves(m: V): Half[];
  /** The accounts that have a limit for the day. */
  accounts(m: V): Array<{ label: string; room: number; limits: { day: number } }>;
  balanceTitle: string;
  balanceSub: string;
  lot: string;
  costs: string;
  exits: string;
  teams: AgentRow["team"][];
  /** Above the first numbers. */
  top?(m: V): ReactNode;
  /** What each bee waits for, as items of a list. */
  waits(m: V): ReactNode;
  market(m: V): ReactNode;
  system(m: V): ReactNode;
  /** More items of the menu. */
  extra?: Array<{ id: string; icon: string; label: string; group: "Acompanhar" | "Criar" | "Ajustar"; /** Shows the period and the button to update. */ bar?: boolean; view(m: V, tools: Tools): ReactNode }>;
  /** More of what is asked for, beside the period. */
  query?: string;
  /** Beside the period. */
  bar?: ReactNode;
  /** Seconds between updates, and the period to start with. */
  every?: number;
  start?: Period;
  /** More cards of the first part, and how the owner arranged them all. */
  cards?(m: V): CardOf[];
  layout?: Layout;
  /** Under the numbers. */
  note?: string;
}
export interface Tools {
  act: ReturnType<typeof actOf>;
  open(part: string): void;
  reload(): void;
  /** Of the engine's own panel: who is paused, the limits. */
  v: AdminView;
}
export interface CardOf {
  id: string;
  title: string;
  sub?: string;
  wide?: boolean;
  node: ReactNode;
}
export interface Layout {
  /** Ids of cards; those not named come after, as they are. */
  order: string[];
  hidden: string[];
  /** Side by side on a wide screen. */
  columns: 1 | 2 | 3;
}
export const arranged = <T extends { id: string }>(cards: T[], { order, hidden }: Pick<Layout, "order" | "hidden">): T[] => {
  const place = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length + cards.findIndex((c) => c.id === id));
  return cards.filter((c) => !hidden.includes(c.id)).sort((a, b) => place(a.id) - place(b.id));
};
type Part = <V extends FxMetrics>(p: { m: V; desk: Desk<V>; span: string }) => ReactNode;

export function Kpi({ label, value, mood = "", spark, color, children }: { label: string; value: string; mood?: string; spark?: Array<number | null>; color?: string; children?: ReactNode }) {
  return (
    <div className="ptile cx-kpi">
      <div className="eyebrow">{label}</div>
      <div className={`ptile-value num ${mood}`}>{value}</div>
      {spark && <Spark values={spark} color={color} />}
      {children && <div className="dim ptile-sub">{children}</div>}
    </div>
  );
}
export function Card({ title, sub, wide, children }: { title: string; sub?: string; wide?: boolean; children: ReactNode }) {
  return (
    <section className={`pcard cx-card ${wide ? "wide" : ""}`}>
      <h3>{title}</h3>
      {sub && <p className="dim small cx-sub">{sub}</p>}
      {children}
    </section>
  );
}

const used = (x: { room: number; limits: { day: number } }) => Math.max(0, x.limits.day - x.room);
const openText = (t: FxMetrics["totals"]) => (!t.open ? "Nenhuma" : t.floating === null ? "Sem preço" : big(t.floating));

const NONE = (
  <div className="cx-empty" style={{ height: 220 }}>
    A linha começa na primeira operação encerrada.
  </div>
);
/** Lines in one chart. With more bees than colours, those whose balance is further from zero. */
const MOST_LINES = SERIES.length;
/** `ink`: by the place among all the bees, so that a bee keeps its colour when the others change. */
function linesOf(m: FxMetrics) {
  const few = m.bees.length <= MOST_LINES;
  const shown = few ? m.bees : [...m.bees].filter((b) => b.trades || b.balance).sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance)).slice(0, MOST_LINES);
  return shown.map((b, i) => ({ id: b.id, label: whoIn(m, b.id), color: few ? inkOf(m, b.id) : SERIES[i]!, values: m.series.byBee[b.id]! }));
}
function mainCards<V extends FxMetrics>(m: V, desk: Desk<V>, span: string): CardOf[] {
  const { totals: t, series: s } = m;
  return [
    { id: "saldo", title: desk.balanceTitle, sub: desk.balanceSub, node: t.ever ? <LineChart x={m.buckets} bucketMs={m.bucketMs} series={[{ id: "total", label: "Saldo", color: SERIES[0]!, values: s.total }]} format={gain} axis={axis} /> : NONE },
    ...(m.bees.length > 1 ? [{ id: "cada", title: "Saldo de cada abelha", sub: m.bees.length > MOST_LINES ? `Em reais. As ${MOST_LINES} mais longe do zero; as outras estão na tabela.` : "Em reais. Toque em um nome para esconder ou mostrar.", node: t.ever ? <LineChart x={m.buckets} bucketMs={m.bucketMs} series={linesOf(m)} format={gain} axis={axis} /> : NONE }] : []),
    { id: "periodo", title: "Resultado por período", sub: "O que fechou em cada coluna, com custos, em reais.", node: <PnlBars x={m.buckets} bucketMs={m.bucketMs} values={s.net} format={gain} axis={axis} /> },
    { id: "sinais", title: "Sinais por período", sub: "O que as abelhas fizeram com cada sinal da regra.", wide: m.bees.length === 1 && !desk.layout, node: <StackedBars x={m.buckets} bucketMs={m.bucketMs} format={(x) => number(x)} series={[{ id: "went", label: "Seguidos", color: SERIES[0]!, values: s.went }, { id: "out", label: "Deixados de fora", color: SERIES[1]!, values: s.out }]} /> },
    { id: "abelhas", title: "Abelhas", sub: `Resultado de ${span}; saldo e maior queda desde o começo.`, wide: true, node: <BeeTable m={m} desk={desk} /> },
    { id: "ultimas", title: "Últimas operações encerradas", wide: true, node: <Closed m={m} desk={desk} limit={10} /> },
  ];
}
const Main: Part = ({ m, desk, span }) => {
  const { totals: t, series: s } = m;
  const halves = desk.halves(m);
  const well = stateOf(halves);
  return (
    <>
      {desk.top?.(m)}
      <div className="ptiles cx-kpis">
        <Kpi label="Saldo" value={big(t.balance)} mood={tone(t.balance)} spark={s.total} color={SERIES[0]}>
          {t.ever ? `${count(t.ever, "operação", "operações")} desde o começo, com custos` : "Começa em zero, na primeira operação"}
        </Kpi>
        <Kpi label={`Resultado · ${span}`} value={big(t.net)} mood={tone(t.net)}>
          {t.trades ? `${count(t.trades, "operação", "operações")}, ${rate(t)} com lucro` : "Nenhuma operação encerrada"}
        </Kpi>
        <Kpi label="Abertas agora" value={openText(t)} mood={tone(t.floating)}>
          {t.open ? `${count(t.open, "operação", "operações")} · ${gain(t.atStop)} se todas baterem no stop` : "Esperando sinal"}
        </Kpi>
        <Kpi label={`Sinais · ${span}`} value={number(t.went + t.out)} spark={s.went.map((x, i) => x + s.out[i]!)} color={SERIES[2]}>
          {count(t.went, "seguido", "seguidos")} · {count(t.out, "deixado de fora", "deixados de fora")}
        </Kpi>
        <div className="ptile cx-kpi">
          <div className="eyebrow">Limite do dia usado</div>
          {desk.accounts(m).map((x) => (
            <div key={x.label}>
              <div className="small">{x.label}</div>
              <Meter value={used(x)} max={x.limits.day} format={whole} />
            </div>
          ))}
        </div>
        <Kpi label="Programa" value={well.text} mood={well.bad.length ? "bad" : ""}>
          {well.bad.length ? well.bad.map((h) => `${h.label}: ${h.error ?? h.gray}`).join(" ") : halves.map((h) => `${h.label}: ${h.shut ? "fechado" : "ao vivo"}`).join(" · ")}
        </Kpi>
      </div>
      <div className="cx-grid" style={{ "--cols": desk.layout?.columns } as CSSProperties}>
        {arranged([...mainCards(m, desk, span), ...(desk.cards?.(m) ?? [])], desk.layout ?? { order: [], hidden: [] }).map(({ id, node, ...c }) => (
          <Card key={id} {...c}>
            {node}
          </Card>
        ))}
      </div>
    </>
  );
};

function BeeTable<V extends FxMetrics>({ m, desk }: { m: V; desk: Desk<V> }) {
  type Row = FxMetrics["bees"][number];
  const cols: Array<Col<Row>> = [
    { key: "name", label: "Abelha", value: (b) => whoIn(m, b.id), render: (b) => <span className="cx-face"><BeeFace method={b.id} size={28} />{whoIn(m, b.id)}</span> },
    { key: "team", label: "Equipe", value: (b) => TEAM[b.team] },
    { key: "balance", label: "Saldo", num: true, value: (b) => b.balance, render: (b) => <span className={tone(b.balance)}>{gain(b.balance)}</span> },
    { key: "net", label: "Resultado", num: true, value: (b) => b.net, render: (b) => <span className={tone(b.net)}>{gain(b.net)}</span> },
    { key: "win", label: "Acerto", num: true, value: (b) => (b.trades ? b.wins / b.trades : null), render: (b) => (b.trades ? `${rate(b)} de ${b.trades}` : "–") },
    { key: "fall", label: "Maior queda", num: true, value: (b) => b.fall, render: (b) => plain(b.fall) },
    { key: "went", label: "Seguidos", num: true, value: (b) => b.went },
    { key: "out", label: "De fora", num: true, value: (b) => b.out },
    { key: "open", label: "Abertas", num: true, value: (b) => b.open, render: (b) => (b.open ? `${b.open}${b.floating === null ? "" : ` · ${gain(b.floating)}`}` : "–") },
  ];
  return <DataTable name={`abelhas-${desk.path}-${m.period}`} rows={m.bees} cols={cols} />;
}

const dealOf = (m: FxMetrics): Array<Col<Deal>> => [
  { key: "bee", label: "Abelha", value: (d) => whoIn(m, d.bee) },
  { key: "market", label: "Ativo", value: (d) => nameOf(d.market) },
  { key: "side", label: "Lado", value: (d) => (d.side > 0 ? "▲ Compra" : "▼ Venda") },
];
const lotsOf = (label: string): Col<Deal> => ({ key: "lots", label, num: true, value: (d) => d.lots, render: (d) => number(d.lots, d.market === "WIN" || d.market === "WDO" ? 0 : 2) });
const ENTRY: Col<Deal> = { key: "entry", label: "Entrada", num: true, value: (d) => d.entry, render: (d) => (d.entry === null ? "–" : priceOf(d.market, d.entry)) };

function Closed<V extends FxMetrics>({ m, desk, limit = 200 }: { m: V; desk: Desk<V>; limit?: number }) {
  type Row = FxMetrics["closed"][number];
  const cols: Array<Col<Row>> = [
    { key: "at", label: "Saída", value: (d) => d.result.at, render: (d) => at(d.result.at) },
    ...dealOf(m),
    lotsOf(desk.lot),
    ENTRY,
    { key: "exit", label: "Preço de saída", num: true, value: (d) => d.result.price, render: (d) => priceOf(d.market, d.result.price) },
    { key: "why", label: "Motivo", value: (d) => EXIT[d.result.why] ?? d.result.why },
    { key: "cost", label: "Custo", num: true, value: (d) => d.cost, render: (d) => plain(d.cost) },
    { key: "net", label: "Resultado", num: true, value: (d) => d.result.reais, render: (d) => <span className={tone(d.result.reais)}>{gain(d.result.reais)}</span> },
  ];
  return <DataTable name={`operacoes-${desk.path}-${m.period}`} rows={m.closed.slice(0, limit)} cols={cols} empty="Nenhuma operação encerrada neste período." />;
}

const Trades: Part = ({ m, desk, span }) => {
  const t = m.totals;
  const open: Array<Col<Deal>> = [
    { key: "at", label: "Entrada em", value: (d) => d.signalAt, render: (d) => at(d.signalAt) },
    ...dealOf(m),
    lotsOf(desk.lot),
    ENTRY,
    { key: "stop", label: "Stop", num: true, value: (d) => d.stop, render: (d) => priceOf(d.market, d.stop) },
    { key: "atStop", label: "Se bater no stop", num: true, value: (d) => d.atStop, render: (d) => gain(d.atStop) },
    { key: "now", label: "Agora", num: true, value: (d) => d.now, render: (d) => (d.now === null ? "sem preço" : <span className={tone(d.now)}>{gain(d.now)}</span>) },
  ];
  return (
    <>
      <div className="ptiles cx-kpis">
        <Kpi label="Resultado" value={big(t.net)} mood={tone(t.net)}>{`Em ${span}, com custos`}</Kpi>
        <Kpi label="Acerto" value={rate(t)}>{t.trades ? `${t.wins} de ${count(t.trades, "operação", "operações")}` : "Nenhuma encerrada"}</Kpi>
        <Kpi label="Ganho médio" value={t.gain === null ? "–" : big(t.gain)}>{`Perda média: ${t.loss === null ? "–" : gain(t.loss)}`}</Kpi>
        <Kpi label="Fator de lucro" value={t.factor === null ? "–" : number(t.factor, 2)}>Reais ganhos para cada real perdido. Acima de 1, lucro.</Kpi>
        <Kpi label="Custos" value={whole(t.cost)}>{desk.costs}</Kpi>
        <Kpi label="Maior queda" value={whole(t.fall)}>Do saldo, desde o começo</Kpi>
      </div>
      <div className="cx-grid">
        <Card title="Abertas agora" wide>
          <DataTable name={`abertas-${desk.path}`} rows={m.open} cols={open} empty="Nenhuma operação aberta." />
        </Card>
        <Card title="Resultado por ativo" sub={`Em ${span}, em reais.`}>
          <Rank rows={m.markets.map((g) => ({ ...g, label: nameOf(g.key) }))} />
        </Card>
        <Card title="Resultado por tipo de saída" sub={desk.exits}>
          <Rank rows={m.exits.map((g) => ({ ...g, label: EXIT[g.key] ?? g.key }))} />
        </Card>
        <Card title="Operações encerradas" sub={`Em ${span}. Até as 200 mais recentes.`} wide>
          <Closed m={m} desk={desk} />
          {t.lost > 0 && <p className="cx-fall small">{count(t.lost, "operação ficou", "operações ficaram")} sem dados do fim, porque o programa estava desligado. Não {t.lost === 1 ? "conta" : "contam"} em nenhum número.</p>}
        </Card>
      </div>
    </>
  );
};
const Rank = ({ rows }: { rows: Array<{ label: string; net: number; trades: number; wins: number }> }) =>
  rows.length ? <HBars format={gain} rows={rows.map((r) => ({ label: r.label, value: r.net, sub: `${count(r.trades, "operação", "operações")}, ${rate(r)} com lucro`, color: r.net >= 0 ? "var(--good)" : "var(--critical)" }))} /> : <div className="cx-empty">{WORDS.noPnl}</div>;

const Signals: Part = ({ m, desk, span }) => {
  const cols: Array<Col<Deal>> = [
    { key: "at", label: "Sinal", value: (d) => d.signalAt, render: (d) => at(d.signalAt) },
    ...dealOf(m),
    ENTRY,
    { key: "did", label: "O que a abelha fez", value: (d) => (d.skipped ? `ficou de fora: ${d.skipped}` : "seguiu") },
    { key: "end", label: "Resultado", num: true, value: (d) => (d.result?.counts ? d.result.reais : null), render: (d) => (d.skipped ? "–" : !d.result ? "aberta" : !d.result.counts ? "sem dados do fim" : <span className={tone(d.result.reais)}>{gain(d.result.reais)}</span>) },
  ];
  return (
    <div className="cx-grid">
      <Card title="Por que ficaram de fora" sub={`Em ${span}, em número de sinais.`}>
        {m.reasons.length ? <HBars format={(x) => number(x)} color={SERIES[1]} rows={m.reasons.map((r) => ({ label: r.key, value: r.n }))} /> : <div className="cx-empty">Nenhum sinal deixado de fora.</div>}
      </Card>
      <Card title="O que cada abelha espera" sub="Agora.">
        <ul className="cx-list">
          {desk.waits(m)}
        </ul>
      </Card>
      <Card title="Todos os sinais" sub={`Em ${span}. Até os 200 mais recentes.`} wide>
        <DataTable name={`sinais-${desk.path}-${m.period}`} rows={m.decisions} cols={cols} empty="Nenhum sinal neste período." />
      </Card>
    </div>
  );
};

const PARTS = { painel: Main, operacoes: Trades, sinais: Signals } as const;
const MENU: Array<[string, string, string]> = [["painel", "◧", "Painel"], ["operacoes", "↗", "Operações"], ["sinais", "✦", "Sinais"], ["mercado", "▤", "Mercado agora"], ["sistema", "⚙", "Sistema"]];
const TUNE: Array<[string, string, string]> = [["abelhas", "✿", "Abelhas"], ["limites", "⚖", "Limites"]];

/** The menu beside a panel, by groups: id, icon and label of each part. */
export type Nav = Array<[group: string, items: Array<[id: string, icon: string, label: string]>]>;
export const SideNav = ({ title, nav, part, onPart }: { title: string; nav: Nav; part: string; onPart: (id: string) => void }) => (
  <nav className="cx-nav" aria-label={`Partes do painel ${title}`}>
    {nav.map(([group, items]) => (
      <div key={group} className="cx-nav-group">
        <div className="eyebrow cx-nav-title">{group}</div>
        {items.map(([id, icon, label]) => (
          <button key={id} className={`cx-nav-item ${part === id ? "on" : ""}`} aria-current={part === id ? "page" : undefined} onClick={() => onPart(id)}>
            <span className="cx-nav-icon" aria-hidden>
              {icon}
            </span>
            {label}
          </button>
        ))}
      </div>
    ))}
  </nav>
);

export function DeskAdmin<V extends FxMetrics>({ desk, v, onView, onOut }: { desk: Desk<V>; v: AdminView; onView: (v: AdminView) => void; onOut: () => void }) {
  const [part, setPart] = useState("painel");
  const [period, setPeriod] = useState<Period>(desk.start ?? "7d");
  const [live, setLive] = useState(true);
  const { m, error, loading, load } = useDesk<V>(desk.path, period, live, onOut, desk);
  const act = actOf((x) => {
    onView(x);
    void load();
  });
  const View = part in PARTS ? PARTS[part as keyof typeof PARTS] : null;
  const extra = desk.extra ?? [];
  const own = extra.find((x) => x.id === part);
  const more = (group: string) => extra.filter((x) => x.group === group).map((x): [string, string, string] => [x.id, x.icon, x.label]);
  const [first, ...others] = MENU;
  const nav = ([["Acompanhar", [first!, ...more("Acompanhar"), ...others]], ["Criar", more("Criar")], ["Ajustar", [...TUNE, ...more("Ajustar")]]] as Nav).filter(([, items]) => items.length);
  return (
    <Words.Provider value={WORDS}>
      <div className="page adm-crypto">
        <div className="page-inner cx-wide">
          <div className="admin-head">
            <div className="cx-title">
              <h1>{desk.title}</h1>
              <span className="cx-mode">Dinheiro fictício</span>
            </div>
          </div>
          <div className="cx-shell">
            <SideNav title={desk.title} nav={nav} part={part} onPart={setPart} />
            <div className="cx-main">
              {(MENU.some(([id]) => id === part) || own?.bar) && (
                <div className="cx-bar">
                  {(View || own?.bar) && (
                    <div className="chips" role="group" aria-label="Período">
                      {PERIOD.map(([id, label]) => (
                        <button key={id} className={`chip ${period === id ? "on" : ""}`} aria-pressed={period === id} onClick={() => setPeriod(id)}>
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                  {(View || own?.bar) && desk.bar}
                  <label className="cx-live">
                    <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} /> Ao vivo
                    <span className={`cx-dot ${live ? "on" : ""}`} aria-hidden />
                  </label>
                  <span className="dim small cx-updated">{loading ? "Atualizando…" : m ? `Atualizado às ${new Date(m.at).toLocaleTimeString("pt-BR", { timeZone: HERE })}` : ""}</span>
                  <button className="pbtn ghost small" onClick={() => void load()} disabled={loading}>
                    ⟳ Atualizar
                  </button>
                </div>
              )}
              {error && (
                <div className="banner danger" role="alert">
                  ■ {error} {m && `Estes são os números de ${at(m.at)}.`}
                </div>
              )}
              {!m && !error && <p className="dim">Carregando…</p>}
              {View && m && <View m={m} desk={desk} span={PERIOD.find(([id]) => id === m.period)![1]} />}
              {part === "mercado" && m && desk.market(m)}
              {part === "sistema" && m && desk.system(m)}
              {View && m && desk.note && <p className="dim small">{desk.note}</p>}
              {part === "abelhas" && (
                <div className="b3 adm-in">
                  <Agents v={v} act={act} teams={desk.teams} />
                </div>
              )}
              {part === "limites" && (
                <div className="b3 adm-in">
                  <Limits v={v} act={act} />
                </div>
              )}
              {own && m && own.view(m, { act, v, open: setPart, reload: () => void load() })}
            </div>
          </div>
        </div>
      </div>
    </Words.Provider>
  );
}

/** Its card on the first page of the general panel. */
export function DeskCard<V extends FxMetrics>({ desk, children }: { desk: Desk<V>; children: ReactNode }) {
  const { m, error } = useDesk<V>(desk.path, "24h", true);
  if (!m) return <p>{error ? `■ ${error}` : "Carregando…"}</p>;
  const well = stateOf(desk.halves(m));
  const { totals: t } = m;
  return (
    <>
      <p className={error || well.bad.length ? "b3-error" : "b3-good"}>
        <strong>{error ? "■ Parou de responder" : well.text}</strong>
      </p>
      {well.bad.length > 0 && (
        <ul className="b3-reasons">
          {well.bad.map((h) => (
            <li key={h.label}>{h.error ?? h.gray}</li>
          ))}
        </ul>
      )}
      <dl className="b3-facts">
        <div>
          <dt>Saldo</dt>
          <dd>{gain(t.balance)}</dd>
        </div>
        <div>
          <dt>Resultado em 24 h</dt>
          <dd>{gain(t.net)}</dd>
        </div>
        <div>
          <dt>Abertas agora</dt>
          <dd>{t.open ? `${t.open}${t.floating === null ? "" : ` · ${gain(t.floating)}`}` : "0"}</dd>
        </div>
      </dl>
      <p>
        Dinheiro fictício. {children}
      </p>
    </>
  );
}
