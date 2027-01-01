// The pretend operator on the page O Prédio: its state and its buttons above every part, and a part with each order, why the
// others were refused, and how far it was from the simulator. It is all made-up money, at the live prices.
import { useState } from "react";
import type { OperatorView } from "../../src/b3/operator.js";
import { BeeFace, beeName } from "./B3Bee";
import { number } from "./B3Shell";
import { DataTable, HBars, LineChart, Meter, SERIES, type Col } from "./consoleCharts";
import { at, axis, big, Card, gain, Kpi, nameOf, priceOf, tone, whole } from "./Desk";
import { beside, stateOf, statusOf, type Row } from "./operadorModel";

const ticks = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${number(Math.abs(x), 1)}`;

export function OperatorBar({ v, error, reload }: { v: OperatorView | null; error: string; reload(): Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");
  const press = async (acao: "parar" | "religar" | "reabrir") => {
    setBusy(true);
    try {
      const r = await fetch("/b3/admin/operador", { method: "POST", body: JSON.stringify({ acao }) });
      const got = (await r.json().catch(() => ({}))) as { error?: string };
      setFailed(r.ok ? "" : r.status === 401 ? "O botão não funcionou: a sua entrada venceu. Recarregue a página." : (got.error ?? "O botão não funcionou."));
    } catch {
      setFailed("O botão não funcionou: o Beebots B3 não respondeu. Feche a janela do operador.");
    }
    await reload();
    setBusy(false);
  };
  const s = v && statusOf(v);
  return (
    <section className={`op-bar ${s?.tone === "bad" ? "bad" : ""}`} aria-label="Operador simulado">
      <div aria-live="polite">
        <strong>Operador simulado: <span className={s?.tone ?? ""}>{s ? s.text : error ? "sem notícia" : "…"}</span></strong>
        <span className="dim small">{s?.more ?? error}</span>
      </div>
      <div className="op-buttons">
        {s?.month && <button className="pbtn ghost small" disabled={busy} onClick={() => void press("reabrir")}>Reabrir o mês</button>}
        {s?.again && <button className="pbtn ghost small" disabled={busy} onClick={() => void press("religar")}>Religar</button>}
        {/* While the state is unknown the button is there too. */}
        {(!s || s.stoppable) && <button className="pbtn op-stop" disabled={busy} onClick={() => void press("parar")}>■ Parar tudo</button>}
      </div>
      {failed && <p className="banner danger" role="alert">■ {failed}</p>}
    </section>
  );
}

/** How far the entry was from the simulator's. */
const far = (x: number | null) => (x === null ? "" : x === 0 ? "como previsto" : `${ticks(x)} variação`);
const COLS: Array<Col<Row>> = [
  { key: "bee", label: "Abelha", value: (o) => o.bee, render: (o) => (o.bee ? <span className="op-bee"><BeeFace method={o.bee} size={28} /> {beeName(o.bee)}</span> : "–") },
  { key: "at", label: "Pedido", value: (o) => o.at, render: (o) => at(o.at) },
  { key: "side", label: "Ordem", value: (o) => o.side, render: (o) => (o.side ? `${o.side > 0 ? "▲ Compra" : "▼ Venda"} ${o.asset ?? ""}` : "–") },
  { key: "state", label: "Situação", value: (o) => o.state, render: (o) => <span>{o.state === "recusada" ? "○" : o.state === "aberta" ? "●" : o.state === "fechada" ? "✓" : "▲"} {stateOf(o)}{o.why && <small className="dim op-why">{o.why}</small>}</span> },
  { key: "price", label: "Entrada", num: true, value: (o) => o.price, render: (o) => (o.price === null || !o.asset ? "–" : <span>{priceOf(o.asset, o.price)}<small className="dim op-why">{far(o.slip)}</small></span>) },
  { key: "out", label: "Saída", num: true, value: (o) => o.out, render: (o) => (o.out === null || !o.asset ? "–" : priceOf(o.asset, o.out)) },
  { key: "reais", label: "Operador", num: true, value: (o) => o.reais, render: (o) => (o.reais === null ? "–" : <span className={tone(o.reais)}>{gain(o.reais)}</span>) },
  { key: "sim", label: "Simulador", num: true, value: (o) => o.bySim?.reais ?? null, render: (o) => (o.bySim?.reais == null ? "–" : <span className={tone(o.bySim.reais)}>{gain(o.bySim.reais)}</span>) },
];

export function OperatorPart({ v }: { v: OperatorView }) {
  const s = v.state;
  if (!s)
    return (
      <Card title="Ainda não há ordens">
        <p>O operador abre junto com o atalho <strong>Beebots B3</strong>. Depois de atualizar o programa, feche as janelas dele e abra o atalho de novo.</p>
        <p className="dim small">Ele só trabalha com o leitor ligado e o pregão aberto, porque precisa das cotações ao vivo.</p>
      </Card>
    );
  const both = beside(s.orders);
  const open = s.orders.filter((o) => o.state === "aberta");
  return (
    <>
      <div className="ptiles cx-kpis">
        <Kpi label="Resultado de hoje" value={big(s.day)} mood={tone(s.day)}><Meter value={Math.max(0, -s.day)} max={s.limits.day} format={whole} /></Kpi>
        <Kpi label="Resultado do mês" value={big(s.month)} mood={tone(s.month)}><Meter value={Math.max(0, -s.month)} max={s.limits.month} format={whole} /></Kpi>
        <Kpi label="Abertas agora" value={number(open.length)}>No máximo 1 por ativo, com 1 contrato</Kpi>
        <Kpi label="Ordens executadas" value={number(s.stage.ordens)}>em {number(s.stage.pregoes)} {s.stage.pregoes === 1 ? "pregão" : "pregões"}</Kpi>
        <Kpi label="Diferença na entrada" value={s.stage.variacoes === null ? "–" : ticks(s.stage.variacoes)}>Variações piores que o simulador, em média</Kpi>
        <Kpi label="Incidentes" value={number(s.stage.incidentes)} mood={s.stage.incidentes ? "bad" : ""}>Ordem sem resposta, sem stop ou esquecida</Kpi>
      </div>
      <div className="cx-grid">
        {open.length > 0 && (
          <Card title="Abertas agora" wide>
            <div className="op-open">
              {open.map((o) => (
                <article key={o.id}>
                  <span className="op-bee"><BeeFace method={o.bee!} size={40} /><strong>{beeName(o.bee!)}</strong></span>
                  <dl className="fx-facts">
                    {([[o.side! > 0 ? "▲ Compra" : "▼ Venda", nameOf(o.asset!)], ["Entrada", priceOf(o.asset!, o.price!)], ["Stop", priceOf(o.asset!, o.stop!)], ["Alvo", o.target === null ? "sem alvo" : priceOf(o.asset!, o.target)]] as const).map(([k, x]) => <div key={k}><dt>{k}</dt><dd className="num">{x}</dd></div>)}
                  </dl>
                </article>
              ))}
            </div>
          </Card>
        )}
        <Card title="Operador e simulador, lado a lado" sub="Reais somados das operações encerradas que os dois fizeram, com 1 contrato e custos. Quanto mais juntas as linhas, melhor.">
          {both.at.length ? <LineChart x={both.at} bucketMs={60_000} zero format={gain} axis={axis} series={[{ id: "op", label: "Operador", color: SERIES[0]!, values: both.operator }, { id: "sim", label: "Simulador", color: SERIES[1]!, values: both.sim }]} /> : <div className="cx-empty" style={{ height: 160 }}>Nenhuma operação encerrada pelos dois ainda.</div>}
        </Card>
        <Card title="Por que recusou" sub="Pedidos de entrada que não viraram ordem.">
          {s.refusals.length ? <div className="op-reasons"><HBars format={number} rows={s.refusals.slice(0, 8).map((r) => ({ label: r.why[0]!.toUpperCase() + r.why.slice(1), value: r.times }))} /></div> : <div className="cx-empty" style={{ height: 160 }}>Nenhuma recusa ainda.</div>}
        </Card>
        <Card title="Pedidos das abelhas" sub="Os 60 últimos. O simulador aparece com 1 contrato, para comparar." wide><DataTable name="ordens" rows={s.orders} cols={COLS} empty="Nenhum pedido ainda." /></Card>
        <Card title="Diário do operador" wide>
          {s.events.length ? <ol className="op-events">{s.events.map((e, i) => <li key={`${e.at} ${i}`}><time className="dim num">{at(e.at)}</time><span>{e.kind === "incidente" && <strong className="bad">■ Incidente: </strong>}{e.kind === "entrada" || e.kind === "saída" ? e.text.replace(/^\S+/, beeName) : e.text}</span></li>)}</ol> : <p className="dim">Nada ainda.</p>}
        </Card>
      </div>
      <p className="dim small">Ensaio só com a equipe: as abelhas em treino não pedem ordens. Nada aqui conta para o Estágio nem para as 6 provas. A perda máxima de {whole(s.limits.day)} no dia vale também aqui.</p>
    </>
  );
}
