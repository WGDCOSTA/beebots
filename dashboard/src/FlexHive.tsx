// The bees of B3-flex one by one: what each is doing, questions that it answers with its own numbers, and up to four side by
// side. Nothing here sends an order.
import { useState } from "react";
import type { FlexView } from "../../src/b3/admin.js";
import { BeeFace } from "./B3Bee";
import { number } from "./B3Shell";
import { LineChart, SERIES } from "./consoleCharts";
import { at, axis, big, count, gain, plain, priceOf, rate, TEAM, tone, whoIn, type Tools } from "./Desk";
import { answer, beesOf, QUESTIONS, STATE, type BeeNow, type Question } from "./flexModel";

const SAY = { money: gain, time: at, price: priceOf };
const MOST = 4;
const ORDER: Record<BeeNow["state"], number> = { operando: 0, sinal: 1, esperando: 2, fechado: 3, parada: 4 };
const SHOW: Array<[string, string, (b: BeeNow) => boolean]> = [["todas", "Todas", () => true], ["WIN", "Mini índice", (b) => b.asset === "WIN"], ["WDO", "Mini dólar", (b) => b.asset === "WDO"], ["agora", "Operando ou com sinal", (b) => b.state === "operando" || b.state === "sinal"], ["paradas", "Paradas", (b) => b.state === "parada"]];

/** One bee in full, with what can be asked and done. */
export function BeeDetail({ b, m, tools, onEdit, onClose }: { b: BeeNow; m: FlexView; tools: Tools; onEdit: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState<Question>("espera");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const agent = tools.v.agents.find((a) => a.id === b.id);
  const pause = async () => {
    setBusy(true);
    setError(await tools.act("pausa", { id: b.id, pausada: !agent!.paused }));
    setBusy(false);
  };
  const name = whoIn(m, b.id);
  const open = m.open.find((d) => d.bee === b.id);
  return (
    <section className="pcard fx-detail" aria-label={`Conversa com ${name}`}>
      <div className="fx-detail-head">
        <BeeFace method={b.id} size={72} />
        <div>
          <h3>{name}</h3>
          <p className="dim small">{b.row.name === name ? TEAM[b.team] : `${b.row.name} · ${TEAM[b.team]}`}{b.minutes && ` · ${b.asset} em ${b.minutes} min`}</p>
        </div>
        <button className="pbtn ghost small" onClick={onClose}>Fechar</button>
      </div>
      <div className="fx-bubble" role="status">{answer(b, q, m, SAY)}</div>
      <div className="chips" role="group" aria-label="Perguntar">
        {QUESTIONS.map(([id, label]) => (
          <button key={id} className={`chip ${q === id ? "on" : ""}`} aria-pressed={q === id} onClick={() => setQ(id)}>{label}</button>
        ))}
      </div>
      {open && (
        <dl className="fx-facts">
          <div><dt>Operação</dt><dd>{open.side > 0 ? "▲ Compra" : "▼ Venda"}, {count(open.lots, "contrato", "contratos")}</dd></div>
          <div><dt>Entrada</dt><dd className="num">{open.entry === null ? "–" : priceOf(open.market, open.entry)}</dd></div>
          <div><dt>Stop</dt><dd className="num">{priceOf(open.market, open.stop)} · {gain(open.atStop)}</dd></div>
          <div><dt>Agora</dt><dd className={`num ${tone(open.now)}`}>{open.now === null ? "sem preço" : gain(open.now)}</dd></div>
        </dl>
      )}
      {error && <p className="b3-error" role="alert">■ {error}</p>}
      <div className="fx-actions">
        {b.team !== "fora" && <button className="pbtn small" onClick={() => onEdit(b.id)}>{b.team === "minhas" ? "Abrir na Oficina" : "Editar uma cópia"}</button>}
        {agent && !agent.id.startsWith("minha-") && <button className="pbtn ghost small" disabled={busy} onClick={() => void pause()}>{agent.paused ? "▶ Voltar a trabalhar" : "❚❚ Pausar"}</button>}
      </div>
      <p className="dim small">As respostas saem dos números dela, não de uma IA. {agent && "Pausar impede entradas novas; o que estiver aberto segue até o fim."}</p>
    </section>
  );
}

function Compare({ ids, m, onClear }: { ids: string[]; m: FlexView; onClear: () => void }) {
  const rows = ids.flatMap((id) => m.bees.filter((b) => b.id === id));
  const line = (label: string, of: (b: (typeof rows)[number]) => string) => (
    <tr key={label}>
      <th scope="row">{label}</th>
      {rows.map((b) => <td key={b.id} className="num">{of(b)}</td>)}
    </tr>
  );
  return (
    <section className="pcard cx-card">
      <div className="fx-detail-head">
        <h3>Lado a lado</h3>
        <button className="pbtn ghost small" onClick={onClear}>Limpar</button>
      </div>
      <LineChart x={m.buckets} bucketMs={m.bucketMs} series={rows.map((b, i) => ({ id: b.id, label: whoIn(m, b.id), color: SERIES[i]!, values: m.series.byBee[b.id]! }))} format={gain} axis={axis} />
      <div className="fx-scroll">
        <table className="fx-heat fx-compare">
          <thead><tr><td />{rows.map((b) => <th key={b.id} scope="col">{whoIn(m, b.id)}</th>)}</tr></thead>
          <tbody>
            {line("Saldo", (b) => gain(b.balance))}
            {line("Resultado do período", (b) => gain(b.net))}
            {line("Acerto", (b) => (b.trades ? `${rate(b)} de ${b.trades}` : "–"))}
            {line("Ganho médio", (b) => (b.gain === null ? "–" : gain(b.gain)))}
            {line("Perda média", (b) => (b.loss === null ? "–" : gain(b.loss)))}
            {line("Fator de lucro", (b) => (b.factor === null ? "–" : number(b.factor, 2)))}
            {line("Maior queda", (b) => plain(b.fall))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function Hive({ m, tools, onEdit }: { m: FlexView; tools: Tools; onEdit: (id: string) => void }) {
  const [show, setShow] = useState("todas");
  const [find, setFind] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [beside, setBeside] = useState<string[]>([]);
  const all = beesOf(m);
  const has = find.trim().toLowerCase();
  const bees = all.filter((b) => SHOW.find(([id]) => id === show)![2](b) && `${whoIn(m, b.id)} ${b.row.name}`.toLowerCase().includes(has)).sort((a, b) => ORDER[a.state] - ORDER[b.state]);
  const one = all.find((b) => b.id === chosen);
  const together = beside.filter((id) => all.some((b) => b.id === id));
  return (
    <>
      {m.source === "diario" && <p className="b3-warning">▲ Os números são do diário (pregões já passados). O estado de cada abelha é o de agora.</p>}
      <div className="fx-tools">
        <div className="chips" role="group" aria-label="Quais abelhas">
          {SHOW.map(([id, label, ok]) => (
            <button key={id} className={`chip ${show === id ? "on" : ""}`} aria-pressed={show === id} onClick={() => setShow(id)}>{label} <span className="dim num">{all.filter(ok).length}</span></button>
          ))}
        </div>
        <input className="pinput" type="search" placeholder="Procurar abelha" aria-label="Procurar abelha" value={find} onChange={(e) => setFind(e.target.value)} />
      </div>
      {one && <BeeDetail key={one.id} b={one} m={m} tools={tools} onEdit={onEdit} onClose={() => setChosen(null)} />}
      {together.length > 1 && <Compare ids={together} m={m} onClear={() => setBeside([])} />}
      {together.length === 1 && <p className="small dim">Marque mais uma abelha para comparar, até {MOST}.</p>}
      <div className="fx-bees">
        {bees.map((b) => (
          <article key={b.id} className={`fx-bee is-${b.state} ${chosen === b.id ? "on" : ""}`}>
            <button className="fx-bee-main" onClick={() => setChosen(chosen === b.id ? null : b.id)} aria-expanded={chosen === b.id}>
              <span className="fx-bee-top">
                <BeeFace method={b.id} size={48} />
                <span>
                  <strong>{whoIn(m, b.id)}</strong>
                  <span className="dim small">{b.asset}{b.minutes && ` · ${b.minutes} min`} · {TEAM[b.team]}</span>
                </span>
              </span>
              <span className="fx-state">{STATE[b.state]}</span>
              <span className="small dim fx-bee-text">{b.state === "operando" && b.position ? `${b.position.side > 0 ? "▲ comprada" : "▼ vendida"} em ${priceOf(b.asset, b.position.entry)}, ${count(b.position.contracts, "contrato", "contratos")}` : b.state === "fechado" ? "Espera a abertura" : b.text}</span>
              <span className="fx-bee-nums">
                <span><small className="dim">Hoje</small><b className={`num ${tone(b.today.reais)}`}>{b.today.trades ? big(b.today.reais) : "–"}</b></span>
                <span><small className="dim">Saldo</small><b className={`num ${tone(b.row.balance)}`}>{big(b.row.balance)}</b></span>
                <span><small className="dim">Acerto</small><b className="num">{rate(b.row)}</b></span>
              </span>
            </button>
            <label className="small fx-beside">
              <input type="checkbox" checked={together.includes(b.id)} disabled={!together.includes(b.id) && together.length >= MOST} onChange={(e) => setBeside(e.target.checked ? [...together, b.id] : together.filter((x) => x !== b.id))} /> Comparar
            </label>
          </article>
        ))}
      </div>
      {!bees.length && <div className="cx-empty">{all.length ? "Nenhuma abelha com esse filtro." : m.group === "minhas" ? "Você ainda não acompanha nenhuma estratégia sua. Crie uma na Oficina." : "Nenhuma abelha neste grupo."}</div>}
    </>
  );
}
