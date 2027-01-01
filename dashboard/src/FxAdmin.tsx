// #/admin/forex: the owner's panel of gold and forex, laid out like the crypto one (Desk.tsx). Made-up money: nothing here,
// or behind it, sends an order.
import type { AdminView, FxView } from "../../src/b3/admin.js";
import { beeName } from "./B3Bee";
import { Pairs } from "./B3Forex";
import { number } from "./B3Shell";
import { Sizer } from "./B3Sizer";
import { DataTable } from "./consoleCharts";
import { ago, at, Card, count, DeskAdmin, DeskCard, halfOf, HalfKpi, Kpi, nameOf, type Desk } from "./Desk";

const halvesOf = (m: FxView) => [halfOf("Ouro", m.live.gold), halfOf("Forex", m.live.forex)];
const waitsOf = (m: FxView) => (
  <>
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
  </>
);

const marketOf = (m: FxView) => {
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

const systemOf = (m: FxView) => {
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
  return (
    <>
      <div className="ptiles cx-kpis">
        {halvesOf(m).map((h) => (
          <HalfKpi key={h.label} h={h} />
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

const DESK: Desk<FxView> = {
  path: "ouro-forex",
  title: "Forex e ouro",
  halves: halvesOf,
  accounts: (m) => [{ label: "Ouro", ...m.live.gold }, { label: "Forex", ...m.live.forex }],
  balanceTitle: "Saldo das duas equipes",
  balanceSub: "Ouro e forex somados, em reais, só com o que já fechou.",
  lot: "Lote",
  costs: "Spread e derrapagem, já descontados",
  exits: "Sem alvo: elas saem no stop ou às 16h45 de Nova York.",
  teams: ["ouro", "forex"],
  waits: waitsOf,
  market: marketOf,
  system: systemOf,
  extra: [{ id: "calculadora", icon: "∑", label: "Calculadora", group: "Ajustar", view: (m) => <div className="b3 adm-in"><Sizer start="XAUUSD" live={m.live} /></div> }],
};

export const FxAdmin = (p: { v: AdminView; onView: (v: AdminView) => void; onOut: () => void }) => <DeskAdmin desk={DESK} {...p} />;
/** Its card on the first page of the general panel. */
export const FxCard = () => (
  <DeskCard desk={DESK}>
    <a href="#/admin/forex">Abrir o painel de forex e ouro</a>
  </DeskCard>
);
