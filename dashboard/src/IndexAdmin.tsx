// #/admin/indices: the owner's panel of the American market and the indices abroad, laid out like the crypto one (Desk.tsx).
// One bee with made-up money; the other markets are only to look at. Nothing here, or behind it, sends an order.
import { useEffect, useState } from "react";
import type { AdminView, IndicesView } from "../../src/b3/admin.js";
import { nightsBetween } from "../../src/b3/indices/rules.js";
import { beeName } from "./B3Bee";
import { move, STATES, whenOf, type Market, type World } from "./B3Markets";
import { number, useAnswer } from "./B3Shell";
import { HERE } from "./b3Time";
import { DataTable, HBars, type Col } from "./consoleCharts";
import { ago, at, Card, DeskAdmin, DeskCard, halfOf, HalfKpi, Kpi, nameOf, priceOf, tone, type Desk } from "./Desk";

type Row = IndicesView["live"]["indices"]["markets"][number];
const halvesOf = (m: IndicesView) => [halfOf("Índices", m.live.indices)];
const dayText = (date: string) => `${date.slice(8)}/${date.slice(5, 7)}`;
const moodOf = (x: number | null) => (x === null ? "" : tone(100 * x));

/** What the last close says of an index, in words. */
function saysOf(r: Row): string {
  if (!r.reading) return "Ainda sem os dias antigos";
  if (r.next) return r.next > 0 ? "▲ Pede compra na próxima abertura" : "▼ Pede venda na próxima abertura";
  const force = number(r.reading.force);
  return r.above ? `Espera uma queda forte: força em ${force}, compra abaixo de 20` : `Espera uma alta forte: força em ${force}, vende acima de 80`;
}

const Tiles = ({ m }: { m: IndicesView }) => (
  <div className="ptiles cx-kpis">
    {m.live.indices.markets.map((r) => (
      <Kpi key={r.id} label={r.name} value={r.price === null ? "–" : priceOf(r.id, r.price)} spark={r.closes}>
        <span className={moodOf(r.change)}>{move(r.change)}</span> · {saysOf(r)}
      </Kpi>
    ))}
  </div>
);

const GROUPS: Array<[string, string, (x: Market) => boolean]> = [
  ["Estados Unidos", "As quatro bolsas que mais mexem com as outras, e o VIX, que sobe com o medo.", (x) => x.code === "US" || x.id === "vix"],
  ["Europa", "", (x) => x.region === "europa"],
  ["Ásia e Oceania", "", (x) => x.region === "asia"],
  ["Outras bolsas", "", (x) => (x.region === "americas" && x.code !== "US") || x.region === "oriente"],
  ["Dólar, petróleo e metais", "", (x) => x.region === "outros" && x.id !== "vix"],
];
/** The best known of each place, for the first chart. */
const FAMOUS = ["sp500", "nasdaq", "dow", "russell", "dax", "ftse", "cac", "stoxx50", "nikkei", "hangseng", "xangai", "asx", "ibovespa"];

function Abroad() {
  const [answer, again] = useAnswer<World>(`/b3/mercados?fuso=${encodeURIComponent(HERE)}`);
  const [w, setW] = useState<World | null>(null);
  useEffect(() => {
    if (answer.kind === "ok") setW(answer.data);
  }, [answer]);
  useEffect(() => {
    const t = setInterval(() => !document.hidden && again(), 60_000);
    return () => clearInterval(t);
  }, [again]);
  if (!w) return <p className="dim">{answer.kind === "loading" ? "Buscando as bolsas do mundo…" : "■ As bolsas do mundo não responderam. A página tenta de novo sozinha."}</p>;
  const change = (key: "day" | "week" | "month" | "year", label: string): Col<Market> => ({ key, label, num: true, value: (x) => x[key], render: (x) => <span className={moodOf(x[key])}>{move(x[key])}</span> });
  const cols: Array<Col<Market>> = [
    { key: "name", label: "Mercado", value: (x) => x.name },
    { key: "price", label: "Preço", num: true, value: (x) => x.price, render: (x) => (x.price === null ? "–" : number(x.price, x.digits)) },
    change("day", "Dia"),
    change("week", "Semana"),
    change("month", "Mês"),
    change("year", "Ano"),
    { key: "phase", label: "Agora", value: (x) => (x.phase ? STATES[x.phase.state] : x.id === "vix" ? "–" : "Quase 24 horas") },
    { key: "until", label: "Muda", value: (x) => x.phase?.until ?? null, render: (x) => (x.phase?.until ? `${x.phase.state === "aberta" ? "fecha" : "abre"} ${whenOf(x.phase.until, w.now)}` : "–") },
  ];
  const famous = FAMOUS.flatMap((id) => w.markets.filter((x) => x.id === id && x.day !== null)).sort((a, b) => b.day! - a.day!);
  return (
    <>
      <Card title="Quem subiu e quem caiu" sub="Na última sessão de cada bolsa. Só para consulta: até 20 minutos de atraso." wide>
        <HBars format={(x) => move(x / 100)} rows={famous.map((x) => ({ label: x.name, value: 100 * x.day!, sub: x.phase ? STATES[x.phase.state] : undefined, color: x.day! >= 0 ? "var(--good)" : "var(--critical)" }))} />
      </Card>
      {GROUPS.map(([title, sub, mine]) => (
        <Card key={title} title={title} sub={sub || undefined} wide>
          <DataTable name={`mercados-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`} rows={w.markets.filter(mine)} cols={cols} empty="Sem dados." />
        </Card>
      ))}
      <p className="dim small">
        Os feriados, o mapa e os relógios estão em <a href="#/b3/mercados">Mercados do mundo</a>.
      </p>
    </>
  );
}

const marketOf = (m: IndicesView) => (
  <>
    <Tiles m={m} />
    <div className="cx-grid">
      <Card title="Os três que a abelha segue" sub="Pelo último dia fechado em Nova York." wide>
        <DataTable<Row>
          name="leitura-indices"
          rows={m.live.indices.markets}
          cols={[
            { key: "name", label: "Índice", value: (r) => r.name },
            { key: "force", label: "Força de 2 dias (0 a 100)", num: true, value: (r) => r.reading?.force ?? null, render: (r) => (r.reading ? number(r.reading.force) : "–") },
            { key: "above", label: "Média de 200 dias", value: (r) => (r.above === null ? "–" : r.above ? "▲ Acima: só compra" : "▼ Abaixo: só vende") },
            { key: "mean", label: "Média de 5 dias", num: true, value: (r) => r.reading?.mean5 ?? null, render: (r) => (r.reading ? priceOf(r.id, r.reading.mean5) : "–") },
            { key: "usual", label: "Anda num dia comum", num: true, value: (r) => r.reading?.usual ?? null, render: (r) => (r.reading ? `${number(r.reading.usual)} pontos` : "–") },
            { key: "says", label: "O que a regra espera", value: (r) => (!r.reading || r.next ? saysOf(r) : r.above ? "Queda forte: força abaixo de 20" : "Alta forte: força acima de 80") },
          ]}
        />
      </Card>
      <Abroad />
    </div>
  </>
);

const systemOf = (m: IndicesView) => {
  const f = m.feeds.indices;
  const old = (x: number | null) => (x === null ? "ainda não chegou" : ago(x, m.at));
  return (
    <>
      <div className="ptiles cx-kpis">
        {halvesOf(m).map((h) => (
          <HalfKpi key={h.label} h={h} />
        ))}
        <Kpi label="Pausa por notícia" value={f.news ? "▲ Agora" : "Nenhuma"}>{f.news ?? "A abelha pode entrar"}</Kpi>
        <Kpi label="Conta desde" value={m.live.indices.since === null ? "–" : at(m.live.indices.since)}>Quando o programa abriu com ela pela primeira vez</Kpi>
      </div>
      <Card title="De onde vêm os preços" sub="Yahoo, com cerca de 10 minutos de atraso. Com o mercado fechado, é normal estarem velhos.">
        <DataTable
          name="fontes-indices"
          rows={[...f.markets.map((x) => ({ what: `${nameOf(x.id)} (futuro)`, at: x.priceAt, days: x.days as number | null, day: x.day })), { what: "Dólar em reais", at: f.rateAt, days: null, day: null }]}
          cols={[
            { key: "what", label: "O quê", value: (r) => r.what },
            { key: "at", label: "Último preço", value: (r) => r.at, render: (r) => old(r.at) },
            { key: "days", label: "Dias guardados", num: true, value: (r) => r.days, render: (r) => (r.days === null ? "–" : number(r.days)) },
            { key: "day", label: "Último dia fechado", value: (r) => r.day, render: (r) => (r.day ? dayText(r.day) : "–") },
          ]}
        />
      </Card>
    </>
  );
};

const waitsOf = (m: IndicesView) => {
  const x = m.live.indices;
  const [bee] = x.bees;
  const today = new Date(m.at).toISOString().slice(0, 10);
  return x.markets.map((r) => {
    const held = bee!.positions.find((p) => p.market === r.id);
    return (
      <li key={r.id}>
        <strong>
          {beeName(bee!.rule)}, {r.name}:
        </strong>{" "}
        {held ? `${held.side > 0 ? "comprada" : "vendida"} há ${Math.max(1, nightsBetween(held.date, today))} dia(s), sai na volta à média de 5 dias` : bee!.retired ? "aposentada" : bee!.paused ? "pausada por você" : saysOf(r)}
      </li>
    );
  });
};

const DESK: Desk<IndicesView> = {
  path: "indices",
  title: "EUA e índices",
  halves: halvesOf,
  accounts: (m) => [{ label: "S&P 500, Nasdaq e Nikkei", ...m.live.indices }],
  balanceTitle: "Saldo",
  balanceSub: "Em reais, só com o que já fechou.",
  lot: "Contratos",
  costs: "Spread, derrapagem e juros das noites, já descontados",
  exits: "Sem alvo: sai na volta à média de 5 dias, no stop ou depois de 10 dias.",
  teams: ["indices"],
  top: (m) => <Tiles m={m} />,
  waits: waitsOf,
  market: marketOf,
  system: systemOf,
  note: "Um contrato vale 1 dólar por ponto no S&P 500 e no Nasdaq, e 1 iene por ponto no Nikkei. Confira o tamanho do lote da sua corretora antes de comparar.",
};

export const IndexAdmin = (p: { v: AdminView; onView: (v: AdminView) => void; onOut: () => void }) => <DeskAdmin desk={DESK} {...p} />;
/** Its card on the first page of the general panel. */
export const IndexCard = () => (
  <DeskCard desk={DESK}>
    <a href="#/admin/indices">Abrir o painel dos EUA e dos índices</a>
  </DeskCard>
);
