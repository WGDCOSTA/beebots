// #/admin/predio: every bee of the mini index and the mini dollar as a candidate to work with real money, laid out like the
// crypto panel. Nobody goes up a floor here. The only buttons are those of the pretend operator, which has no way to a broker.
import { useState, type ReactNode } from "react";
import type { Candidate, CareersView, Proof } from "../../src/b3/careers.js";
import type { OperatorView } from "../../src/b3/operator.js";
import { BeeFace, beeName } from "./B3Bee";
import { number } from "./B3Shell";
import { HERE } from "./b3Time";
import { DataTable, HBars, LineChart, PnlBars, SERIES, Spark, Words, type Col } from "./consoleCharts";
import { axis, big, Card, count, gain, Kpi, nameOf, plain, SideNav, tone, useDesk, whole, WORDS, type Nav } from "./Desk";
import "./flex.css";
import { Risk } from "./FlexCharts";
import { OperatorBar, OperatorPart } from "./Operador";
import "./predio.css";
import { FLOORS, PROOF, ranked, running, said, share, startOf, STATE, type Source } from "./predioModel";

const DAY = 86_400_000;
const MOST = 4;
const br = (iso: string) => iso.split("-").reverse().join("/");
const reais = (x: number) => (x < 0 ? "−" : "") + whole(Math.abs(Math.round(x)));
const inkOf = (x: number) => (x >= 0 ? "var(--good)" : "var(--critical)");
const hit = (r: Candidate["counting"]) => (r.trades ? `${number((100 * r.wins) / r.trades)}%` : "–");
const waitOf = (c: Candidate) => (c.floor === "fora" ? "aposentada" : c.left === null ? "mais de 1 ano" : c.ready ? br(c.ready) : "já pode");
const Nothing = ({ children }: { children: ReactNode }) => <div className="cx-empty" style={{ height: 160 }}>{children}</div>;
const NO_DAYS = "Nenhum pregão ainda. A contagem começa em 04/01/2027.";

const NAV: Nav = [["Acompanhar", [["painel", "◧", "Painel"], ["predio", "▥", "O Prédio"], ["candidatas", "✿", "Candidatas"], ["operador", "⇄", "Operador"]]], ["Entender", [["regras", "⚖", "Regras"]]]];
const MARKETS = [["todas", "Todas"], ["WIN", "Mini índice"], ["WDO", "Mini dólar"], ["equipe", "Só a equipe"]] as const;
type Which = (typeof MARKETS)[number][0];
interface Look {
  v: CareersView;
  list: Candidate[];
  source: Source;
  onPick(id: string): void;
}

const stamps = (v: CareersView, source: Source) => v.dates[source].map((d) => Date.parse(`${d}T12:00:00Z`));
const Lines = ({ v, list, source, height }: Pick<Look, "v" | "list" | "source"> & { height?: number }) =>
  v.dates[source].length ? <LineChart x={stamps(v, source)} bucketMs={DAY} zero height={height} format={gain} axis={axis} series={list.map((c, i) => ({ id: c.id, label: beeName(c.id), color: SERIES[i]!, values: running(c[source].days) }))} /> : <Nothing>{NO_DAYS}</Nothing>;

/** A ring that fills as the proof advances; a tick or a cross when it is decided. */
const Mark = ({ p }: { p: Proof }) => (
  <svg className={`pr-mark is-${p.state}`} viewBox="0 0 20 20" width={16} height={16} role="img" aria-label={`${PROOF[p.id].name}: ${STATE[p.state]}, ${said(p, reais)}`}>
    <title>{`${PROOF[p.id].name}: ${said(p, reais)}`}</title>
    <circle cx={10} cy={10} r={8} pathLength={1} />
    {p.state === "falta" && <circle className="arc" cx={10} cy={10} r={8} pathLength={1} strokeDasharray={`${share(p)} 1`} transform="rotate(-90 10 10)" />}
    {p.state === "passou" && <path d="M6 10.5l2.8 2.8L14 7.5" />}
    {p.state === "reprovou" && <path d="M7 7l6 6M13 7l-6 6" />}
  </svg>
);
const Dots = ({ c }: { c: Candidate }) => (
  <span className="pr-dots">
    {c.proofs.map((p) => <Mark key={p.id} p={p} />)}
  </span>
);

function Board({ list, source, onPick }: Look) {
  const cols: Array<Col<Candidate>> = [
    { key: "name", label: "Abelha", value: (c) => beeName(c.id), render: (c) => <button className="pr-name" onClick={() => onPick(c.id)}><BeeFace method={c.id} size={30} /><span><strong>{beeName(c.id)}</strong><small className="dim">{c.asset} {c.minutes} min{c.titular ? " · equipe" : ""}</small></span></button> },
    { key: "total", label: source === "counting" ? "Resultado" : "Ensaio", num: true, value: (c) => c[source].total, render: (c) => <span className={tone(c[source].total)}>{big(c[source].total)}</span> },
    { key: "curve", label: "Curva", value: () => null, render: (c) => <span className="pr-spark"><Spark values={running(c[source].days)} color={inkOf(c[source].total)} /></span> },
    { key: "passed", label: "Provas", num: true, value: (c) => c.passed, render: (c) => `${c.passed} de 6` },
    ...list[0]!.proofs.map(({ id }, i): Col<Candidate> => ({
      key: id, label: PROOF[id].short, value: (c) => c.proofs[i]!.value ?? c.proofs[i]!.state,
      render: (c) => <span className="pr-cell"><Mark p={c.proofs[i]!} /> {said(c.proofs[i]!, reais)}</span>,
    })),
    { key: "ready", label: "Prova em", value: (c) => c.ready ?? (c.left === 0 ? "0" : "9"), render: waitOf },
  ];
  return <DataTable name="candidatas" rows={list} cols={cols} />;
}

function Panel(look: Look) {
  const { v, list, source } = look;
  const done = v.dates.counting.length;
  const won = list.filter((c) => c[source].total2x > 0).length;
  const best = [...list].sort((a, b) => b[source].total - a[source].total);
  const lines = [...list].sort((a, b) => Math.abs(b[source].total) - Math.abs(a[source].total)).slice(0, SERIES.length);
  const where = source === "counting" ? "nos pregões que contam" : "no ensaio";
  const played = list.some((c) => c[source].trades);
  return (
    <>
      <div className="ptiles cx-kpis">
        <Kpi label="Candidatas" value={number(list.length)}>{count(list.filter((c) => c.titular).length, "na equipe", "na equipe")}, {number(list.filter((c) => !c.titular).length)} em treino</Kpi>
        <Kpi label="Prontas para a entrevista" value={number(list.filter((c) => c.floor === "entrevista").length)}>Precisam passar nas 6 provas</Kpi>
        <div className="ptile cx-kpi">
          <div className="eyebrow">Pregões que contam</div>
          <div className="ptile-value num">{done} de {v.need.sessions}</div>
          <span className="fx-bar" aria-hidden><i style={{ width: `${Math.min(100, (100 * done) / v.need.sessions)}%` }} /></span>
        </div>
        <Kpi label="Primeira data possível" value={v.earliest ? br(v.earliest) : "Já chegou"}>Quando os 40 pregões se completam</Kpi>
        <Kpi label="Com lucro no custo em dobro" value={`${won} de ${list.length}`}>{where}</Kpi>
        <Kpi label="Melhor até agora" value={played ? beeName(best[0]!.id) : "–"}>{played ? `${gain(best[0]![source].total)} ${where}` : "Sem operações"}</Kpi>
      </div>
      <div className="cx-grid">
        <Card title="Resultado acumulado" sub={`Em reais, com 1 contrato e custos.${list.length > SERIES.length ? ` As ${SERIES.length} mais longe do zero.` : ""} Toque em um nome para esconder.`}><Lines v={v} list={lines} source={source} height={260} /></Card>
        <Card title="Ganho contra risco" sub="Cada ponto é uma candidata."><Risk bees={list.map((c) => ({ id: c.id, label: beeName(c.id), balance: c[source].total, fall: c[source].fall }))} /></Card>
        <Card title="Quadro das candidatas" sub="Toque em uma abelha para ver tudo dela, ou em uma coluna para ordenar. O anel enche conforme a prova avança." wide><Board {...look} /></Card>
        <Card title="Quantas passaram em cada prova" sub={`De ${list.length} candidatas, só com os pregões que contam.`}>
          <HBars format={(x) => `${number(x)} de ${list.length}`} rows={list[0]!.proofs.map((p, i) => ({ label: PROOF[p.id].name, value: list.filter((c) => c.proofs[i]!.state === "passou").length, color: list.some((c) => c.proofs[i]!.state === "passou") ? undefined : "transparent" }))} />
        </Card>
        <Card title="Resultado de cada pregão" sub="Todas somadas, em reais.">{v.dates[source].length ? <PnlBars x={stamps(v, source)} bucketMs={DAY} values={v.dates[source].map((_, i) => list.reduce((a, c) => a + c[source].days[i]!, 0))} format={gain} axis={axis} height={220} /> : <Nothing>{NO_DAYS}</Nothing>}</Card>
        {played && <Card title="Resultado de cada candidata" sub={`Em reais, ${where}.`}><HBars format={gain} rows={best.map((c) => ({ label: beeName(c.id), value: c[source].total, color: inkOf(c[source].total), sub: `${count(c[source].trades, "operação", "operações")}, ${hit(c[source])} com lucro` }))} /></Card>}
        <Card title="Quanto falta para a prova" sub="Pregões até completar 40 pregões e 30 operações, no ritmo visto até agora." wide={!played}>
          <HBars format={(x) => (x < 0 ? "mais de 1 ano" : `${number(x)}`)} rows={[...list].filter((c) => c.floor !== "fora").sort((a, b) => (a.left ?? 999) - (b.left ?? 999)).map((c) => ({ label: beeName(c.id), value: c.left ?? -250, sub: c.ready ? `por volta de ${br(c.ready)}` : undefined, color: c.left === null ? "var(--muted-bar)" : undefined }))} />
        </Card>
      </div>
    </>
  );
}

function Building({ v, list, onPick }: Look) {
  const out = list.filter((c) => c.floor === "fora");
  return (
    <div className="pr-tower" role="list" aria-label="Andares do prédio">
      <div className="pr-roof" aria-hidden>CORRETORA</div>
      {FLOORS.map((f) => {
        const here = list.filter((c) => c.floor === f.id);
        const built = f.id === "escola" || f.id === "entrevista";
        return (
          <section key={f.id} role="listitem" className={`pr-floor ${built ? "" : "off"}`} style={{ borderLeftColor: f.tone }}>
            <h3><span className="num" aria-hidden>{f.n}</span> {f.name} <small className="dim">{f.about}</small></h3>
            {here.length > 0 && (
              <div className="pr-people">
                {here.map((c) => (
                  <button key={c.id} className="pr-person" onClick={() => onPick(c.id)}>
                    <BeeFace method={c.id} size={44} />
                    <span><strong>{beeName(c.id)}</strong><Dots c={c} /></span>
                  </button>
                ))}
              </div>
            )}
            {!here.length && <p className="dim small">{built ? (v.earliest ? `Vazio. Ninguém chega aqui antes de ${br(v.earliest)}.` : "Vazio.") : "Em projeto. Nenhuma ordem vai para a corretora hoje."}</p>}
          </section>
        );
      })}
      {out.length > 0 && <p className="dim small">Aposentadas: {out.map((c) => beeName(c.id)).join(", ")}.</p>}
    </div>
  );
}

function Detail({ c, v, source, onClose }: { c: Candidate; v: CareersView; source: Source; onClose: () => void }) {
  const r = c[source];
  const facts: Array<[string, ReactNode]> = [["Resultado", <span className={tone(r.total)}>{gain(r.total)}</span>], ["Operações", r.trades], ["Acerto", hit(r)], ["Ganho médio", r.gain === null ? "–" : gain(r.gain)], ["Perda média", r.loss === null ? "–" : gain(r.loss)], ["Maior queda", plain(r.fall)]];
  return (
    <section className="pcard pr-detail" aria-label={`Candidata ${beeName(c.id)}`}>
      <div className="fx-detail-head">
        <BeeFace method={c.id} size={72} />
        <div>
          <h3>{beeName(c.id)}</h3>
          <p className="dim small">{c.name} · {nameOf(c.asset)} em {c.minutes} min · {c.titular ? "na equipe" : "em treino"}</p>
        </div>
        <button className="pbtn ghost small" onClick={onClose}>Fechar</button>
      </div>
      <div className="pr-two">
        <div>
          <h4>As 6 provas <span className="dim">{c.passed} de 6</span></h4>
          <ul className="pr-proofs">
            {c.proofs.map((p) => (
              <li key={p.id}>
                <Mark p={p} />
                <span>{PROOF[p.id].name}<small className="dim">{STATE[p.state]}</small></span>
                <span className="num">{said(p, reais)}</span>
                <span className="fx-bar" aria-hidden><i className={p.state === "reprovou" ? "bad" : ""} style={{ width: `${100 * share(p)}%`, background: p.state === "falta" ? SERIES[0] : p.state === "espera" ? "var(--muted-bar)" : undefined }} /></span>
              </li>
            ))}
          </ul>
          <p className="small dim">{c.floor === "fora" ? "Aposentada: caiu mais que o limite da regra." : c.left === null ? "No ritmo atual levaria mais de um ano para juntar 30 operações." : c.ready ? `No ritmo atual, junta os pregões e as operações por volta de ${br(c.ready)}.` : "Já juntou os pregões e as operações."}</p>
        </div>
        <div>
          <h4>Resultado acumulado <span className="dim">{source === "counting" ? "pregões que contam" : "ensaio"}</span></h4>
          <Lines v={v} list={[c]} source={source} />
          <dl className="fx-facts">{facts.map(([k, x]) => <div key={k}><dt>{k}</dt><dd className="num">{x}</dd></div>)}</dl>
        </div>
      </div>
    </section>
  );
}

function People({ v, list, source, onPick, picked }: Look & { picked: string | null }) {
  const [find, setFind] = useState("");
  const [beside, setBeside] = useState<string[]>([]);
  const has = find.trim().toLowerCase();
  const shown = list.filter((c) => `${beeName(c.id)} ${c.name}`.toLowerCase().includes(has));
  const together = list.filter((c) => beside.includes(c.id));
  const row = (label: string, of: (c: Candidate) => ReactNode) => <tr key={label}><th scope="row">{label}</th>{together.map((c) => <td key={c.id} className="num">{of(c)}</td>)}</tr>;
  return (
    <>
      <div className="fx-tools">
        <span className="dim small">{together.length === 1 ? "Marque mais uma para comparar." : `Marque até ${MOST} para comparar.`}</span>
        <input className="pinput" type="search" placeholder="Procurar abelha" aria-label="Procurar abelha" value={find} onChange={(e) => setFind(e.target.value)} />
      </div>
      {together.length > 1 && (
        <Card title="Lado a lado">
          <Lines v={v} list={together} source={source} />
          <div className="fx-scroll">
            <table className="fx-heat fx-compare">
              <thead><tr><td />{together.map((c) => <th key={c.id} scope="col">{beeName(c.id)}</th>)}</tr></thead>
              <tbody>
                {row("Provas", (c) => `${c.passed} de 6`)}
                {row("Resultado", (c) => gain(c[source].total))}
                {row("Com custo em dobro", (c) => gain(c[source].total2x))}
                {row("Operações", (c) => c[source].trades)}
                {row("Acerto", (c) => hit(c[source]))}
                {row("Maior queda", (c) => plain(c[source].fall))}
                {row("Pode fazer a prova", waitOf)}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <div className="fx-bees">
        {shown.map((c) => (
          <article key={c.id} className={`fx-bee ${picked === c.id ? "on" : ""}`}>
            <button className="fx-bee-main" onClick={() => onPick(c.id)} aria-expanded={picked === c.id}>
              <span className="fx-bee-top"><BeeFace method={c.id} size={48} /><span><strong>{beeName(c.id)}</strong><span className="dim small">{c.asset} · {c.minutes} min · {c.titular ? "Equipe" : "Em treino"}</span></span></span>
              <Dots c={c} />
              <Spark values={running(c[source].days)} color={inkOf(c[source].total)} />
              <span className="fx-bee-nums">
                <span><small className="dim">Resultado</small><b className={`num ${tone(c[source].total)}`}>{big(c[source].total)}</b></span>
                <span><small className="dim">Acerto</small><b className="num">{hit(c[source])}</b></span>
                <span><small className="dim">Queda</small><b className="num">{reais(c[source].fall)}</b></span>
              </span>
              <span className="small dim">Pode fazer a prova: {waitOf(c)}</span>
            </button>
            <label className="small fx-beside"><input type="checkbox" checked={beside.includes(c.id)} disabled={!beside.includes(c.id) && together.length >= MOST} onChange={(e) => setBeside(e.target.checked ? [...together.map((x) => x.id), c.id] : beside.filter((x) => x !== c.id))} /> Comparar</label>
          </article>
        ))}
      </div>
      {!shown.length && <p className="dim">Nenhuma abelha com esse nome.</p>}
    </>
  );
}

const Rules = ({ v }: { v: CareersView }) => (
  <div className="cx-grid">
    <Card title="As 6 provas" sub="Aprovadas por você em 30/12/2026.">
      <ol className="pr-rules">{v.candidates[0]!.proofs.map((p) => <li key={p.id}><strong>{PROOF[p.id].name}{p.id === "pregoes" || p.id === "operacoes" ? `: ${p.goal}` : ""}</strong><span className="dim">{PROOF[p.id].why}</span></li>)}</ol>
    </Card>
    <Card title="Limites da casa com dinheiro real" sub="Aprovados por você em 30/12/2026. O operador simulado já obedece aos dois primeiros e usa 1 contrato.">
      <ul className="pr-rules">
        <li><strong>Perda máxima do dia: R$ 500</strong><span className="dim">Para todas juntas. Se bater, tudo para.</span></li>
        <li><strong>Perda máxima do mês: R$ 2.000</strong><span className="dim">Se bater, a casa fecha até você reabrir.</span></li>
        <li><strong>1 contrato por abelha no começo</strong><span className="dim">Só você aumenta, um de cada vez, até 5.</span></li>
        <li><strong>Subir precisa de você, descer é automático</strong><span className="dim">Quem cai demais ou executa mal volta para a Escola.</span></li>
      </ul>
    </Card>
    <Card title="O que os números dizem, e o que não dizem" wide>
      <ul className="cx-list">
        <li>Os números vêm do diário: o que cada regra teria feito nos negócios reais da B3, calculado à noite, com 1 contrato e custos.</li>
        <li>O ensaio não vale para as provas: as regras foram escolhidas olhando para esses dias.</li>
        <li>Com {v.candidates.length} candidatas tentando, uma pode passar por sorte. Por isso existem o estágio e a experiência antes do contrato.</li>
        <li>Ficam fora daqui a abelha da noite e as suas versões da Oficina, que têm contas próprias.</li>
      </ul>
    </Card>
  </div>
);

export function PredioAdmin({ onOut }: { onOut: () => void }) {
  const [part, setPart] = useState("painel");
  const [chosen, setSource] = useState<Source | null>(null);
  const [which, setWhich] = useState<Which>("todas");
  const [picked, setPicked] = useState<string | null>(null);
  const { m: v, error, loading, load } = useDesk<CareersView>("predio", "30d", true, onOut, { every: 60 });
  const op = useDesk<OperatorView>("operador", "30d", true, onOut, { every: 3 });
  // The proofs and their sessions; the operator and the rules have none.
  const proofs = part !== "regras" && part !== "operador";
  const source = chosen ?? (v ? startOf(v) : "rehearsal");
  const list = v ? ranked(v.candidates.filter((c) => which === "todas" || c.asset === which || (which === "equipe" && c.titular)), source) : [];
  const one = v?.candidates.find((c) => c.id === picked);
  const look = v && { v, list, source, onPick: (id: string) => {
    setPicked(id);
    // The detail opens above, and the table may be far down the page.
    requestAnimationFrame(() => document.querySelector(".pr-detail")?.scrollIntoView({ block: "center" }));
  } };
  return (
    <Words.Provider value={WORDS}>
      <div className="page adm-crypto">
        <div className="page-inner cx-wide">
          <div className="admin-head"><div className="cx-title"><h1>O Prédio</h1><span className="cx-mode">Dinheiro fictício</span></div></div>
          <div className="cx-shell">
            <SideNav title="O Prédio" nav={NAV} part={part} onPart={setPart} />
            <div className="cx-main">
              <OperatorBar v={op.m} error={op.error} reload={op.load} />
              {proofs && (
                <div className="cx-bar">
                  <div className="chips" role="group" aria-label="Quais candidatas">{MARKETS.map(([id, label]) => <button key={id} className={`chip ${which === id ? "on" : ""}`} aria-pressed={which === id} onClick={() => setWhich(id)}>{label}</button>)}</div>
                  <div className="chips" role="group" aria-label="De quais pregões">{([["counting", "Que contam"], ["rehearsal", "Ensaio"]] as const).map(([id, label]) => <button key={id} className={`chip ${source === id ? "on" : ""}`} aria-pressed={source === id} onClick={() => setSource(id)}>{label}</button>)}</div>
                  <span className="dim small cx-updated">{loading ? "Atualizando…" : v ? `Atualizado às ${new Date(v.at).toLocaleTimeString("pt-BR", { timeZone: HERE })}` : ""}</span>
                  <button className="pbtn ghost small" onClick={() => void load()} disabled={loading}>⟳ Atualizar</button>
                </div>
              )}
              {error && <div className="banner danger" role="alert">■ {error}</div>}
              {!v && !error && <p className="dim">Carregando…</p>}
              {look && proofs && source === "rehearsal" && <p className="b3-warning">▲ Ensaio: {look.v.dates.rehearsal.length ? `pregões de ${br(look.v.dates.rehearsal[0]!)} a ${br(look.v.dates.rehearsal.at(-1)!)}, já vistos quando as regras foram escolhidas. Não valem` : "nenhum pregão guardado. Não vale"} para as provas, que começam em {br(look.v.from)}.</p>}
              {look && one && proofs && <Detail c={one} v={look.v} source={source} onClose={() => setPicked(null)} />}
              {look && part === "painel" && <Panel {...look} />}
              {look && part === "predio" && <Building {...look} />}
              {look && part === "candidatas" && <People {...look} picked={picked} />}
              {part === "operador" && (op.m ? <OperatorPart v={op.m} /> : <p className="dim">{op.error || "Carregando…"}</p>)}
              {look && part === "regras" && <Rules v={look.v} />}
              <p className="dim small">Tudo aqui é dinheiro fictício. Nenhuma ordem chega a uma corretora.</p>
            </div>
          </div>
        </div>
      </div>
    </Words.Provider>
  );
}

/** Its card on the first page of the general panel. */
export function PredioCard() {
  const { m: v, error } = useDesk<CareersView>("predio", "30d", false);
  if (!v) return <p>{error ? `■ ${error}` : "Carregando…"}</p>;
  return (
    <>
      <p className="b3-good"><strong>● {count(v.candidates.length, "candidata", "candidatas")}</strong></p>
      <dl className="b3-facts">
        <div><dt>Prontas</dt><dd>{v.candidates.filter((c) => c.floor === "entrevista").length}</dd></div>
        <div><dt>Pregões que contam</dt><dd>{v.dates.counting.length} de {v.need.sessions}</dd></div>
        <div><dt>Primeira data</dt><dd>{v.earliest ? br(v.earliest) : "Já chegou"}</dd></div>
      </dl>
      <p>Dinheiro fictício. <a href="#/admin/predio">Abrir o Prédio</a></p>
    </>
  );
}
