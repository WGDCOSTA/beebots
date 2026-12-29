// #/admin/forex: the owner's panel of gold and forex, laid out like the crypto one. The numbers come from the B3 engine
// (src/b3/fx-metrics.ts), every 15 s while live. Made-up money: nothing here, or behind it, sends an order.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { AdminView, FxView } from "../../src/b3/admin.js";
import type { Deal, Period } from "../../src/b3/fx-metrics.js";
import { actOf, Agents, Limits } from "./B3Admin";
import { BeeFace, beeName } from "./B3Bee";
import { Pairs } from "./B3Forex";
import { money, number } from "./B3Shell";
import { Sizer } from "./B3Sizer";
import { HERE } from "./b3Time";
import { DataTable, HBars, LineChart, Meter, PnlBars, SERIES, Spark, StackedBars, Words, type Col } from "./consoleCharts";

const PERIOD: Array<[Period, string]> = [["24h", "24 horas"], ["7d", "7 dias"], ["30d", "30 dias"], ["90d", "90 dias"]];
const when = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const hourOf = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, day: "2-digit", month: "2-digit", hour: "2-digit" });
/** The daily columns turn when the day of New York has just ended, so a day there is one column here. */
const dayOf = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", day: "2-digit", month: "2-digit" });
const DAY_MS = 86_400_000;
const WORDS = {
  time: (ts: number, bucketMs: number) => (bucketMs >= DAY_MS ? dayOf.format(ts) : `${hourOf.format(ts).replace(",", "")}h`),
  noData: "Ainda não há dados neste período.",
  nothing: "Nada neste período ainda.",
  noPnl: "Nenhuma operação encerrada neste período.",
  pnl: "Resultado por período",
  of: "de",
  nearCap: "no limite ou perto dele",
};
const at = (ts: number) => when.format(ts).replace(",", "");
const plain = (x: number) => money(x).replace("+", "");
const gain = (x: number) => (Math.abs(x) < 0.005 ? plain(0) : money(x));
const whole = (x: number) => `${x < 0 ? "−" : ""}R$\u00a0${number(Math.abs(x))}`;
/** For the big numbers: the cents do not fit on a phone. */
const big = (x: number) => `${Math.round(x) > 0 ? "+" : ""}${whole(Math.round(x) || 0)}`;
const axis = (x: number) => `${x < 0 ? "−" : ""}${Math.abs(x) >= 10_000 ? `${number(Math.abs(x) / 1000)} mil` : number(Math.abs(x))}`;
const count = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`;
const tone = (x: number | null) => (x === null || Math.abs(x) < 0.005 ? "" : x > 0 ? "good" : "bad");
const rate = (x: { wins: number; trades: number }) => (x.trades ? `${number((100 * x.wins) / x.trades)}%` : "–");
const nameOf = (market: string) => (market === "XAUUSD" ? "Ouro (XAUUSD)" : `${market.slice(0, 3)}/${market.slice(3)}`);
const priceOf = (market: string, x: number) => number(x, market === "XAUUSD" ? 2 : market.endsWith("JPY") ? 3 : 5);
const ago = (from: number, now: number) => {
  const s = Math.max(0, Math.round((now - from) / 1000));
  return s < 90 ? `há ${s} s` : s < 5400 ? `há ${Math.round(s / 60)} min` : s < 172_800 ? `há ${Math.round(s / 3600)} h` : `há ${Math.round(s / 86_400)} dias`;
};
const inkOf = (m: FxView, id: string) => SERIES[Math.max(0, m.bees.findIndex((b) => b.id === id))]!;

function useFx(period: Period, live: boolean, onOut?: () => void) {
  const [m, setM] = useState<FxView | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const asked = useRef(0);
  const out = useRef(onOut);
  out.current = onOut;
  const load = useCallback(async () => {
    const mine = ++asked.current;
    setLoading(true);
    try {
      const r = await fetch(`/b3/admin/ouro-forex?periodo=${period}`, { cache: "no-store" });
      if (r.status === 401) out.current?.();
      if (!r.ok) throw new Error(r.status === 401 ? "A sua entrada venceu." : "O Beebots B3 não mandou os números. Se você acabou de atualizar, feche e abra o programa.");
      const got = (await r.json()) as FxView;
      // The answer to an older period may come last.
      if (mine === asked.current) [setM(got), setError("")];
    } catch (e) {
      if (mine === asked.current) setError(e instanceof TypeError || e instanceof SyntaxError ? "O Beebots B3 não respondeu." : (e as Error).message);
    } finally {
      if (mine === asked.current) setLoading(false);
    }
  }, [period]);
  useEffect(() => {
    void load();
    if (!live) return;
    const t = setInterval(() => void load(), 15_000);
    return () => clearInterval(t);
  }, [load, live]);
  return { m, error, loading, load };
}

/** Whether each half works: what stopped it, or null; and whether its market is open. */
function stateOf(m: FxView) {
  const half = (label: string, x: { error: string | null; gray: string | null }) => ({ label, error: x.error, gray: x.gray, shut: x.gray !== null && /fechado/.test(x.gray) });
  const halves = [half("Ouro", m.live.gold), half("Forex", m.live.forex)];
  const bad = halves.filter((h) => h.error || (h.gray && !h.shut));
  return { halves, bad, text: bad.length ? "■ Sem preço" : halves.every((h) => h.shut) ? "○ Fechado" : "● No ar" };
}

function Kpi({ label, value, mood = "", spark, color, children }: { label: string; value: string; mood?: string; spark?: Array<number | null>; color?: string; children?: ReactNode }) {
  return (
    <div className="ptile cx-kpi">
      <div className="eyebrow">{label}</div>
      <div className={`ptile-value num ${mood}`}>{value}</div>
      {spark && <Spark values={spark} color={color} />}
      {children && <div className="dim ptile-sub">{children}</div>}
    </div>
  );
}
function Card({ title, sub, wide, children }: { title: string; sub?: string; wide?: boolean; children: ReactNode }) {
  return (
    <section className={`pcard cx-card ${wide ? "wide" : ""}`}>
      <h3>{title}</h3>
      {sub && <p className="dim small cx-sub">{sub}</p>}
      {children}
    </section>
  );
}

// ---------- the parts ----------
type Part = (p: { m: FxView; span: string }) => ReactNode;

const used = (x: { room: number; limits: { day: number } }) => Math.max(0, x.limits.day - x.room);
const openText = (t: FxView["totals"]) => (!t.open ? "Nenhuma" : t.floating === null ? "Sem preço" : big(t.floating));

const Main: Part = ({ m, span }) => {
  const { totals: t, series: s, live } = m;
  const well = stateOf(m);
  return (
    <>
      <div className="ptiles cx-kpis">
        <Kpi label="Saldo" value={big(t.balance)} mood={tone(t.balance)} spark={s.total} color={SERIES[0]}>
          {t.ever ? `${count(t.ever, "operação", "operações")} desde o começo, com custos` : "Começa em zero, na primeira operação"}
        </Kpi>
        <Kpi label={`Resultado · ${span}`} value={big(t.net)} mood={tone(t.net)}>
          {t.trades ? `${count(t.trades, "operação", "operações")}, ${rate(t)} com lucro` : "Nenhuma operação encerrada"}
        </Kpi>
        <Kpi label="Abertas agora" value={openText(t)} mood={tone(t.floating)}>
          {t.open ? `${count(t.open, "operação", "operações")} · ${gain(t.atStop)} se todas baterem no stop` : "As abelhas esperam o sinal"}
        </Kpi>
        <Kpi label={`Sinais · ${span}`} value={number(t.went + t.out)} spark={s.went.map((x, i) => x + s.out[i]!)} color={SERIES[2]}>
          {count(t.went, "seguido", "seguidos")} · {count(t.out, "deixado de fora", "deixados de fora")}
        </Kpi>
        <div className="ptile cx-kpi">
          <div className="eyebrow">Limite do dia usado</div>
          <div className="small">Ouro</div>
          <Meter value={used(live.gold)} max={live.gold.limits.day} format={whole} />
          <div className="small">Forex</div>
          <Meter value={used(live.forex)} max={live.forex.limits.day} format={whole} />
        </div>
        <Kpi label="Programa" value={well.text} mood={well.bad.length ? "bad" : ""}>
          {well.bad.length ? well.bad.map((h) => `${h.label}: ${h.error ?? h.gray}`).join(" ") : well.halves.map((h) => `${h.label} ${h.shut ? "fechado" : "ao vivo"}`).join(" · ")}
        </Kpi>
      </div>
      <div className="cx-grid">
        <Card title="Saldo das duas equipes" sub="Ouro e forex somados, em reais, só com o que já fechou.">
          <LineChart x={m.buckets} bucketMs={m.bucketMs} series={[{ id: "total", label: "Saldo", color: SERIES[0]!, values: s.total }]} format={gain} axis={axis} />
        </Card>
        <Card title="Saldo de cada abelha" sub="Em reais. Toque em um nome para esconder ou mostrar.">
          <LineChart x={m.buckets} bucketMs={m.bucketMs} series={m.bees.map((b) => ({ id: b.id, label: beeName(b.id), color: inkOf(m, b.id), values: s.byBee[b.id]! }))} format={gain} axis={axis} />
        </Card>
        <Card title="Resultado por período" sub="O que fechou em cada coluna, com custos, em reais.">
          <PnlBars x={m.buckets} bucketMs={m.bucketMs} values={s.net} format={gain} axis={axis} />
        </Card>
        <Card title="Sinais por período" sub="O que as abelhas fizeram com cada sinal da regra.">
          <StackedBars x={m.buckets} bucketMs={m.bucketMs} format={(x) => number(x)} series={[{ id: "went", label: "Seguidos", color: SERIES[0]!, values: s.went }, { id: "out", label: "Deixados de fora", color: SERIES[1]!, values: s.out }]} />
        </Card>
        <Card title="Abelhas" sub={`Resultado de ${span}; saldo e maior queda desde o começo.`} wide>
          <BeeTable m={m} />
        </Card>
        <Card title="Últimas operações encerradas" wide>
          <Closed m={m} limit={10} />
        </Card>
      </div>
    </>
  );
};

function BeeTable({ m }: { m: FxView }) {
  type Row = FxView["bees"][number];
  const cols: Array<Col<Row>> = [
    { key: "name", label: "Abelha", value: (b) => beeName(b.id), render: (b) => <span className="cx-face"><BeeFace method={b.id} size={28} />{beeName(b.id)}</span> },
    { key: "team", label: "Equipe", value: (b) => (b.team === "ouro" ? "Ouro" : "Forex") },
    { key: "balance", label: "Saldo", num: true, value: (b) => b.balance, render: (b) => <span className={tone(b.balance)}>{gain(b.balance)}</span> },
    { key: "net", label: "Resultado", num: true, value: (b) => b.net, render: (b) => <span className={tone(b.net)}>{gain(b.net)}</span> },
    { key: "win", label: "Acerto", num: true, value: (b) => (b.trades ? b.wins / b.trades : null), render: (b) => (b.trades ? `${rate(b)} de ${b.trades}` : "–") },
    { key: "fall", label: "Maior queda", num: true, value: (b) => b.fall, render: (b) => plain(b.fall) },
    { key: "went", label: "Seguidos", num: true, value: (b) => b.went },
    { key: "out", label: "De fora", num: true, value: (b) => b.out },
    { key: "open", label: "Abertas", num: true, value: (b) => b.open, render: (b) => (b.open ? `${b.open}${b.floating === null ? "" : ` · ${gain(b.floating)}`}` : "–") },
  ];
  return <DataTable name={`abelhas-ouro-forex-${m.period}`} rows={m.bees} cols={cols} />;
}

const DEAL: Array<Col<Deal>> = [
  { key: "bee", label: "Abelha", value: (d) => beeName(d.bee) },
  { key: "market", label: "Ativo", value: (d) => nameOf(d.market) },
  { key: "side", label: "Lado", value: (d) => (d.side > 0 ? "▲ Compra" : "▼ Venda") },
];
const LOTS: Col<Deal> = { key: "lots", label: "Lote", num: true, value: (d) => d.lots, render: (d) => number(d.lots, 2) };
const ENTRY: Col<Deal> = { key: "entry", label: "Entrada", num: true, value: (d) => d.entry, render: (d) => priceOf(d.market, d.entry) };

function Closed({ m, limit = 200 }: { m: FxView; limit?: number }) {
  type Row = FxView["closed"][number];
  const cols: Array<Col<Row>> = [
    { key: "at", label: "Saída", value: (d) => d.result.at, render: (d) => at(d.result.at) },
    ...DEAL,
    LOTS,
    ENTRY,
    { key: "exit", label: "Preço de saída", num: true, value: (d) => d.result.price, render: (d) => priceOf(d.market, d.result.price) },
    { key: "why", label: "Motivo", value: (d) => d.result.why },
    { key: "cost", label: "Custo", num: true, value: (d) => d.cost, render: (d) => plain(d.cost) },
    { key: "net", label: "Resultado", num: true, value: (d) => d.result.reais, render: (d) => <span className={tone(d.result.reais)}>{gain(d.result.reais)}</span> },
  ];
  return <DataTable name={`operacoes-ouro-forex-${m.period}`} rows={m.closed.slice(0, limit)} cols={cols} empty="Nenhuma operação encerrada neste período." />;
}

const Trades: Part = ({ m, span }) => {
  const t = m.totals;
  const open: Array<Col<Deal>> = [
    { key: "at", label: "Entrada em", value: (d) => d.signalAt, render: (d) => at(d.signalAt) },
    ...DEAL,
    LOTS,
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
        <Kpi label="Custos" value={whole(t.cost)}>Spread e derrapagem, já descontados</Kpi>
        <Kpi label="Maior queda" value={whole(t.fall)}>Do saldo, desde o começo</Kpi>
      </div>
      <div className="cx-grid">
        <Card title="Abertas agora" wide>
          <DataTable name="abertas-ouro-forex" rows={m.open} cols={open} empty="Nenhuma operação aberta." />
        </Card>
        <Card title="Resultado por ativo" sub={`Em ${span}, em reais.`}>
          <Rank rows={m.markets.map((g) => ({ ...g, label: nameOf(g.key) }))} />
        </Card>
        <Card title="Resultado por tipo de saída" sub="Sem alvo: elas saem no stop ou às 16h45 de Nova York.">
          <Rank rows={m.exits.map((g) => ({ ...g, label: g.key === "stop" ? "Stop" : "Fim do dia" }))} />
        </Card>
        <Card title="Operações encerradas" sub={`Em ${span}. Até as 200 mais recentes.`} wide>
          <Closed m={m} />
          {t.lost > 0 && <p className="cx-fall small">{count(t.lost, "operação ficou", "operações ficaram")} sem dados do fim, porque o programa estava desligado. Não {t.lost === 1 ? "conta" : "contam"} em nenhum número.</p>}
        </Card>
      </div>
    </>
  );
};
const Rank = ({ rows }: { rows: Array<{ label: string; net: number; trades: number; wins: number }> }) =>
  rows.length ? <HBars format={gain} rows={rows.map((r) => ({ label: r.label, value: r.net, sub: `${count(r.trades, "operação", "operações")}, ${rate(r)} com lucro`, color: r.net >= 0 ? "var(--good)" : "var(--critical)" }))} /> : <div className="cx-empty">{WORDS.noPnl}</div>;

const Signals: Part = ({ m, span }) => {
  const cols: Array<Col<Deal>> = [
    { key: "at", label: "Sinal", value: (d) => d.signalAt, render: (d) => at(d.signalAt) },
    ...DEAL,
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
          {m.live.gold.bees.map((b) => (
            <li key={b.rule}>
              <strong>{beeName(b.rule)}:</strong> {b.position ? "em operação" : b.retired ? "aposentada" : b.waiting ? `de fora: ${b.waiting}` : m.live.gold.gray ? "mercado fechado ou sem preço" : "o ouro passar de um número redondo"}
            </li>
          ))}
          {m.live.forex.bees.map((b) => (
            <li key={b.rule}>
              <strong>{beeName(b.rule)}:</strong> {b.positions.length ? count(b.positions.length, "operação aberta", "operações abertas") : b.retired ? "aposentada" : b.paused ? "pausada por você" : m.live.forex.window.on ? "um par esticar demais" : `o horário de entrada, ${at(m.live.forex.window.at)}`}
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Todos os sinais" sub={`Em ${span}. Até os 200 mais recentes.`} wide>
        <DataTable name={`sinais-ouro-forex-${m.period}`} rows={m.decisions} cols={cols} empty="Nenhum sinal neste período." />
      </Card>
    </div>
  );
};

const Markets: Part = ({ m }) => {
  const { gold: g, forex: f } = m.live;
  return (
    <>
      <div className="ptiles cx-kpis">
        <Kpi label="Ouro" value={g.price === null ? "–" : `US$ ${number(g.price, 2)}`}>{g.gray ?? "Ao vivo, preço da OKX"}</Kpi>
        <Kpi label="Prata" value={g.silver === null ? "–" : `US$ ${number(g.silver, 2)}`}>Só para a calculadora</Kpi>
        <Kpi label="Dólar" value={f.rates.USD || g.rate ? `R$ ${number(f.rates.USD ?? g.rate!, 3)}` : "–"}>Passa os resultados para reais</Kpi>
        <Kpi label="Dia do ouro" value={g.day ? (g.day.calm ? "Calmo" : "Agitado") : "–"}>{g.day ? (g.day.calm ? "Ontem foi calmo: as regras podem entrar" : "Ontem foi agitado: as regras não entram") : "Sem dados do dia"}</Kpi>
        <Kpi label="Entradas no forex" value={f.window.on ? "Abertas" : "Fora do horário"}>{`${f.window.on ? "Até" : "Abrem em"} ${at(f.window.at)}`}</Kpi>
      </div>
      <div className="b3 adm-in">
        <Pairs f={f} />
      </div>
    </>
  );
};

const System: Part = ({ m }) => {
  const { gold: g, forex: f } = m.feeds;
  type Row = { what: string; from: string; at: number | null; bars: number | null; barAt: number | null };
  const rows: Row[] = [
    { what: "Ouro", from: "OKX", at: g.priceAt, bars: g.bars, barAt: g.barAt },
    { what: "Dólar do ouro", from: "OKX", at: g.rateAt, bars: null, barAt: null },
    { what: "Dólar do forex", from: "Yahoo", at: f.rateAt, bars: null, barAt: null },
    ...f.pairs.map((p) => ({ what: nameOf(p.id), from: "Yahoo", at: p.priceAt, bars: p.bars, barAt: p.barAt })),
    { what: "Spread do forex", from: "Swissquote", at: Math.max(...f.pairs.map((p) => p.spreadAt ?? 0)) || null, bars: null, barAt: null },
  ];
  const old = (x: number | null) => (x === null ? "ainda não chegou" : ago(x, m.at));
  const since = (x: number | null) => (x === null ? "–" : at(x));
  const well = stateOf(m);
  return (
    <>
      <div className="ptiles cx-kpis">
        {well.halves.map((h) => (
          <Kpi key={h.label} label={h.label} value={h.error || (h.gray && !h.shut) ? "■ Sem preço" : h.shut ? "○ Fechado" : "● Ao vivo"} mood={h.error || (h.gray && !h.shut) ? "bad" : ""}>
            {h.error ?? h.gray ?? "Preços chegando"}
          </Kpi>
        ))}
        <Kpi label="Pausa por notícia" value={g.news ?? f.news ? "▲ Agora" : "Nenhuma"}>{g.news ?? f.news ?? "As abelhas podem entrar"}</Kpi>
        <Kpi label="Contas desde" value={since(m.live.gold.since)}>{`Forex: ${since(m.live.forex.since)}`}</Kpi>
      </div>
      <Card title="De onde vêm os preços" sub="Com o mercado fechado, é normal estarem velhos.">
        <DataTable
          name="fontes-ouro-forex"
          rows={rows}
          cols={[
            { key: "what", label: "O quê", value: (r) => r.what },
            { key: "from", label: "Fonte", value: (r) => r.from },
            { key: "at", label: "Último preço", value: (r) => r.at, render: (r) => old(r.at) },
            { key: "bars", label: "Candles guardados", num: true, value: (r) => r.bars, render: (r) => (r.bars === null ? "–" : number(r.bars)) },
            { key: "barAt", label: "Último candle", value: (r) => r.barAt, render: (r) => (r.bars === null ? "–" : old(r.barAt)) },
          ]}
        />
      </Card>
    </>
  );
};

const PARTS = { painel: Main, operacoes: Trades, sinais: Signals, mercado: Markets, sistema: System } as const;
type PartId = keyof typeof PARTS | "abelhas" | "limites" | "calculadora";
const NAV: Array<[string, Array<[PartId, string, string]>]> = [
  ["Acompanhar", [["painel", "◧", "Painel"], ["operacoes", "↗", "Operações"], ["sinais", "✦", "Sinais"], ["mercado", "▤", "Mercado agora"], ["sistema", "⚙", "Sistema"]]],
  ["Ajustar", [["abelhas", "✿", "Abelhas"], ["limites", "⚖", "Limites"], ["calculadora", "∑", "Calculadora"]]],
];

export function FxAdmin({ v, onView, onOut }: { v: AdminView; onView: (v: AdminView) => void; onOut: () => void }) {
  const [part, setPart] = useState<PartId>("painel");
  const [period, setPeriod] = useState<Period>("7d");
  const [live, setLive] = useState(true);
  const { m, error, loading, load } = useFx(period, live, onOut);
  const act = actOf((x) => {
    onView(x);
    void load();
  });
  const View = part in PARTS ? PARTS[part as keyof typeof PARTS] : null;
  return (
    <Words.Provider value={WORDS}>
      <div className="page adm-crypto">
        <div className="page-inner cx-wide">
          <div className="admin-head">
            <div className="cx-title">
              <h1>Forex e ouro</h1>
              <span className="cx-mode">Dinheiro fictício</span>
            </div>
          </div>
          <div className="cx-shell">
            <nav className="cx-nav" aria-label="Partes do painel de forex e ouro">
              {NAV.map(([group, items]) => (
                <div key={group} className="cx-nav-group">
                  <div className="eyebrow cx-nav-title">{group}</div>
                  {items.map(([id, icon, label]) => (
                    <button key={id} className={`cx-nav-item ${part === id ? "on" : ""}`} aria-current={part === id ? "page" : undefined} onClick={() => setPart(id)}>
                      <span className="cx-nav-icon" aria-hidden>
                        {icon}
                      </span>
                      {label}
                    </button>
                  ))}
                </div>
              ))}
            </nav>
            <div className="cx-main">
              {View && (
                <div className="cx-bar">
                  {part !== "mercado" && part !== "sistema" && (
                    <div className="chips" role="group" aria-label="Período">
                      {PERIOD.map(([id, label]) => (
                        <button key={id} className={`chip ${period === id ? "on" : ""}`} aria-pressed={period === id} onClick={() => setPeriod(id)}>
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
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
              {View && m && <View m={m} span={PERIOD.find(([id]) => id === m.period)![1]} />}
              {part === "abelhas" && (
                <div className="b3 adm-in">
                  <Agents v={v} act={act} teams={["ouro", "forex"]} />
                </div>
              )}
              {part === "limites" && (
                <div className="b3 adm-in">
                  <Limits v={v} act={act} />
                </div>
              )}
              {part === "calculadora" && m && (
                <div className="b3 adm-in">
                  <Sizer start="XAUUSD" live={m.live} />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </Words.Provider>
  );
}

/** Its card on the first page of the general panel. */
export function FxCard() {
  const { m, error } = useFx("24h", true);
  if (!m) return <p>{error ? `■ ${error}` : "Carregando…"}</p>;
  const well = stateOf(m);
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
        Dinheiro fictício. <a href="#/admin/forex">Abrir o painel de forex e ouro</a>
      </p>
    </>
  );
}
