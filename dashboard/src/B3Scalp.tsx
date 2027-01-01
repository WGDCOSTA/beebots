// #/b3/scalper: how the short-term methods did, after costs. The lab runs on the command line; this shows its results.
import { useEffect, useState } from "react";
import { B3Diary } from "./B3Diary";
import { B3Live } from "./B3Live";
import { Choice, date, Head, Login, money, NAME, Num, number, pct, Table, useAnswer, type Asset } from "./B3Shell";
import { HERE } from "./b3Time";

type Way = "metodo" | "lucro" | "zero" | "surf";
type Source = "negocios" | "candles";

interface Row {
  id: string;
  method: string;
  name: string;
  asset: Asset;
  minutes: number;
  /** "curto", "longo", "lucro10" (reais), "zero", "zerocedo" or "surf". */
  target: string;
  stats: { trades: number; hit: number; breakEven: number; perTrade: number; total: number; factor: number; days: number };
  withoutBest: number;
  total2x: number;
  fromBars: number | null;
  /** Absent in results from before the old years existed. */
  old?: { from: string; until: string; sessions: number; trades: number; perTrade: number; total: number; hidden: number; seen: boolean } | null;
  control: number | null;
  skippedCost: number;
  status: "Reprovado" | "Poucos dados" | "Promissor" | "Pronto para o cofre" | "Aprovado";
  reasons: string[];
}

interface Report {
  source: Source;
  from: string;
  until: string;
  sessions: number;
  attempts: number;
  rows: Row[];
}

interface Trade {
  date: string;
  side: 1 | -1;
  in: number;
  out: number;
  entry: number;
  exit: number;
  points: number;
  reais: number;
  why: string;
}
interface Details {
  days: Array<{ date: string; reais: number }>;
  hours: Array<{ hour: number; trades: number; reais: number }>;
  trades: Trade[];
}

const STATUS: Record<Row["status"], { icon: string; tone: string }> = {
  Aprovado: { icon: "●", tone: "good" },
  "Pronto para o cofre": { icon: "◆", tone: "ready" },
  Promissor: { icon: "◆", tone: "ready" },
  "Poucos dados": { icon: "·", tone: "few" },
  Reprovado: { icon: "○", tone: "bad" },
};
const SOURCE: Record<Source, string> = { negocios: "Triagem, negócios da B3", candles: "Aprovação, 12 meses" };
const FIRST = 30;
const WAYS: Array<[Way, string]> = [["metodo", "Alvo do método"], ["lucro", "Lucro curto"], ["zero", "Zero a zero"], ["surf", "Surf"]];
const WAYS_WDO = WAYS.filter(([w]) => w === "metodo" || w === "zero");
const WHEN: Array<[string, string]> = [["zero", "Ao ganhar o valor do risco"], ["zerocedo", "Assim que fica positivo"]];
const PROFITS = ["5", "10", "20", "30", "50"].map((x): [string, string] => [`lucro${x}`, `R$ ${x}`]);
const ABOUT: Record<Way, string> = {
  metodo: "Sai no alvo que o próprio método define.",
  lucro: "Sai assim que ganha o valor escolhido, já descontadas as taxas. O stop do método fica parado.",
  zero: "Busca o alvo longo. No momento escolhido, o stop vai para o zero a zero, com as taxas pagas. O acerto sobe porque empatar conta como acerto: olhe o Total.",
  surf: "Sem alvo: quando o ganho iguala o risco inicial, o stop passa a seguir os 2 últimos candles e só anda a favor.",
};
const wayOf = (target: string): Way => (target === "surf" ? "surf" : target.startsWith("lucro") ? "lucro" : target.startsWith("zero") ? "zero" : "metodo");
const exitName = (target: string) => (target === "surf" ? "surf" : target === "zero" ? "zero a zero ao ganhar o risco" : target === "zerocedo" ? "zero a zero assim que positivo" : wayOf(target) === "lucro" ? `lucro de R$ ${target.slice(5)}` : `alvo ${target}`);

const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, hour: "2-digit", minute: "2-digit", second: "2-digit" });

function Status({ row }: { row: Row }) {
  const s = STATUS[row.status];
  return (
    <span className={`b3-verdict b3-${s.tone}`}>
      <span aria-hidden>{s.icon}</span> {row.status}
    </span>
  );
}

export function B3Scalp({ id }: { id: string | null }) {
  const [answer, again] = useAnswer<{ reports: Report[] }>("/b3/scalp");
  const [asset, setAsset] = useState<Asset>("WIN");
  const [way, setWay] = useState<Way>("metodo");
  const [profit, setProfit] = useState("lucro10");
  const [when, setWhen] = useState("zero");
  const [source, setSource] = useState<Source | null>(null);
  useEffect(() => {
    document.title = "Beebots B3 · Scalper";
  }, []);

  if (answer.kind === "login")
    return (
      <main className="b3">
        <Login onDone={again} />
      </main>
    );
  const shown = asset === "WDO" && way !== "zero" ? "metodo" : way;
  const reports = answer.kind === "ok" ? answer.data.reports : [];
  const row = reports.flatMap((r) => r.rows).find((r) => r.id === id);
  const report = id === null ? (reports.find((r) => r.source === source) ?? reports[reports.length - 1]) : reports.find((r) => r.rows.includes(row!));
  return (
    <main className="b3">
      <Head tab="scalper" onLeft={answer.kind === "ok" ? again : undefined}>
        {report && (
          <p>
            {report.source === "negocios" ? "negócios" : "candles"} de {date(report.from)} a {date(report.until)} · {number(report.sessions)} pregões · {number(report.attempts)} testes feitos
          </p>
        )}
      </Head>
      {answer.kind === "offline" && (
        <p className="b3-warning" role="alert">
          ■ Sem conexão com o Beebots B3. Abra o atalho Beebots B3. <button onClick={again}>Tentar de novo</button>
        </p>
      )}
      {answer.kind === "ok" && id === null && (
        <>
          <B3Live />
          <B3Diary />
        </>
      )}
      {answer.kind === "ok" && !reports.length && (
        <section className="b3-empty">
          <h2>Ainda não há testes</h2>
          <p>Na pasta do projeto, rode estes dois comandos, um de cada vez. O primeiro pode levar meia hora ou mais, porque a B3 recusa pedidos rápidos:</p>
          <pre>pnpm b3:scalp baixar{"\n"}pnpm b3:scalp testar</pre>
          <button onClick={again}>Já rodei</button>
        </section>
      )}
      {report && id === null && (
        <>
          <h2>Laboratório</h2>
          <div className="b3-choices">
            <Choice label="Ativo" options={[["WIN", NAME.WIN], ["WDO", NAME.WDO]]} value={asset} onChange={setAsset} />
            {reports.length > 1 && <Choice label="Prova" options={reports.map((r) => [r.source, SOURCE[r.source]])} value={report.source} onChange={setSource} />}
          </div>
          <div className="b3-choices">
            <Choice label="Saída" options={asset === "WIN" ? WAYS : WAYS_WDO} value={shown} onChange={setWay} />
            {shown === "lucro" && <Choice label="Lucro por operação" options={PROFITS} value={profit} onChange={setProfit} />}
            {shown === "zero" && <Choice label="Quando mover o stop" options={WHEN} value={when} onChange={setWhen} />}
          </div>
          <p className="b3-muted">
            {ABOUT[shown]}
            {asset === "WDO" && " Lucro curto e Surf são testados só no mini índice: no mini dólar, o custo de cada operação passa da maioria desses ganhos."}
          </p>
          <Ranking rows={report.rows.filter((r) => r.asset === asset && (shown === "lucro" ? r.target === profit : shown === "zero" ? r.target === when : wayOf(r.target) === shown))} source={report.source} asset={asset} surf={shown === "surf"} />
        </>
      )}
      {answer.kind === "ok" && reports.length > 0 && id !== null && (row ? <Detail key={id} row={row} /> : <Missing />)}
      <footer className="b3-muted">Simulação com dados passados. Não é recomendação de compra ou venda.</footer>
    </main>
  );
}

const Back = () => (
  <a className="b3-back" href="#/b3/scalper">
    ← Todos os métodos
  </a>
);

const Missing = () => (
  <section>
    <Back />
    <p>Este teste não está no último resultado.</p>
  </section>
);

function lead(source: Source, rows: Row[]): string {
  const n = (s: Row["status"]) => rows.filter((r) => r.status === s).length;
  if (source === "candles") {
    const ok = n("Aprovado") + n("Pronto para o cofre");
    return ok ? `${ok} de ${rows.length} testes passaram nas provas.` : `Nenhum dos ${rows.length} testes passou nas provas. Isso é comum em operações curtas: o custo consome o ganho.`;
  }
  const good = n("Promissor");
  const few = n("Poucos dados");
  return `${good ? `${good} de ${rows.length} testes ${good > 1 ? "são promissores" : "é promissor"}. Com tantos testes, alguns passam só por sorte.` : `Nenhum dos ${rows.length} testes é promissor.`} Reprovados: ${n("Reprovado")}. Com poucos dados: ${few}. Um mês serve para reprovar, não para aprovar.`;
}

function Ranking({ rows, source, asset, surf }: { rows: Row[]; source: Source; asset: Asset; surf: boolean }) {
  const [all, setAll] = useState(false);
  const past = rows.some((r) => r.old);
  // The best come first: a method's first row is its best.
  const best = rows.filter((r, i) => rows.findIndex((x) => x.method === r.method) === i);
  return (
    <>
      <p className="b3-lead">{lead(source, rows)}</p>
      <div className="b3-choices">
        <Choice label="Linhas" options={[["best", `O melhor de cada método (${best.length})`], ["all", `Todos os testes (${rows.length})`]]} value={all ? "all" : "best"} onChange={(v) => setAll(v === "all")} />
      </div>
      <Table head={["Método", "Operações", "Acerto", "Empata em", ...(surf ? [] : ["Por operação"]), "Total", ...(surf ? ["Sem as 3 melhores"] : []), ...(past ? ["Anos antigos"] : []), "Situação"]} caption={`1 contrato, já com custos e antes do imposto. “Empata em” é o acerto necessário para não perder dinheiro.${past ? " “Anos antigos” é o resultado por operação em candles de 2017 a 2023; o * marca método criado a partir desses anos." : ""}${asset === "WDO" ? " A taxa do mini dólar, R$ 1,20 na entrada e na saída, é uma estimativa." : ""}`}>
        {(all ? rows : best).map((r) => (
          <tr key={r.id} className="b3-row">
            <th scope="row" className="b3-name">
              <a href={`#/b3/scalper/${encodeURIComponent(r.id)}`}>{r.name}</a>
              <span className="b3-muted b3-sub">
                {r.minutes} min · {exitName(r.target)}
              </span>
            </th>
            <Num label="Operações">{number(r.stats.trades)}</Num>
            <Num label="Acerto">{r.stats.trades ? pct(r.stats.hit) : "—"}</Num>
            <Num label="Empata em">{r.stats.trades ? pct(r.stats.breakEven) : "—"}</Num>
            {!surf && <Num label="Por operação">{r.stats.trades ? money(r.stats.perTrade) : "—"}</Num>}
            <Num label="Total">{r.stats.trades ? money(r.stats.total) : "—"}</Num>
            {surf && <Num label="Sem as 3 melhores">{r.stats.trades > 3 ? money(r.withoutBest) : "—"}</Num>}
            {past && <Num label="Anos antigos">{r.old?.trades ? `${money(r.old.perTrade)}${r.old.seen ? " *" : ""}` : "—"}</Num>}
            <Num label="Situação">
              <Status row={r} />
            </Num>
          </tr>
        ))}
      </Table>
    </>
  );
}

const WHY: Partial<Record<Row["status"], string>> = { Reprovado: "Por que foi reprovado", "Poucos dados": "O que falta para julgar" };

function Detail({ row }: { row: Row }) {
  const [state, again] = useAnswer<Details>(`/b3/scalp/${encodeURIComponent(row.id)}`);
  return (
    <section>
      <Back />
      <h2>
        {row.name} <Status row={row} />
      </h2>
      <p className="b3-muted">
        {NAME[row.asset]} · candles de {row.minutes} min · {exitName(row.target)}
      </p>
      {row.reasons.length > 0 && (
        <>
          <h3>{WHY[row.status]}</h3>
          <ul className="b3-reasons">
            {row.reasons.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </>
      )}
      {row.status === "Promissor" && <p>Passou na triagem de um mês. Isso não prova que funciona: falta o teste com 12 meses de candles.{row.old === null && ` Também não há candles antigos de ${row.minutes} min neste ativo para conferir: veja como o método foi em 5 min.`}</p>}
      {row.status === "Pronto para o cofre" && (
        <p>
          Passou nas provas. O teste final só pode ser feito <strong>uma vez</strong>:{" "}
          <code>
            pnpm b3:scalp cofre {row.method} {row.asset}
          </code>
        </p>
      )}
      {row.status === "Aprovado" && <p>Passou também no cofre. Aprovado não significa recomendado: o próximo passo é acompanhar ao vivo, sem dinheiro.</p>}
      {row.old?.seen && <p>Este método foi criado a partir dos anos antigos. O resultado neles não prova nada: só vale o que ele fizer daqui para a frente.</p>}
      <dl className="b3-facts">
        <div>
          <dt>Acerto</dt>
          <dd>{row.stats.trades ? `${pct(row.stats.hit)} (empata em ${pct(row.stats.breakEven)})` : "—"}</dd>
        </div>
        <div>
          <dt>Total</dt>
          <dd>{money(row.stats.total)}</dd>
        </div>
        <div>
          <dt>Sem as 3 melhores operações</dt>
          <dd>{row.stats.trades > 3 ? money(row.withoutBest) : "—"}</dd>
        </div>
        <div>
          <dt>Com o dobro dos custos</dt>
          <dd>{money(row.total2x)}</dd>
        </div>
        <div>
          <dt>Ganha de entradas aleatórias</dt>
          <dd>{row.control === null ? "não medido" : `em ${pct(row.control)} (mínimo: 95%)`}</dd>
        </div>
        {row.fromBars !== null && (
          <div>
            <dt>Total se só houvesse candles de 1 min</dt>
            <dd>{money(row.fromBars)}</dd>
          </div>
        )}
        {row.old && (
          <div>
            <dt>
              Anos antigos, {date(row.old.from)} a {date(row.old.until)}
            </dt>
            <dd>{row.old.trades ? `${money(row.old.total)} em ${number(row.old.trades)} operações (${money(row.old.perTrade)} cada)` : "nenhuma operação"}</dd>
          </div>
        )}
        <div>
          <dt>Entradas dispensadas por custo alto</dt>
          <dd>{number(row.skippedCost)}</dd>
        </div>
      </dl>
      {state.kind === "ok" && <Lists data={state.data} />}
      {(state.kind === "offline" || state.kind === "login" || state.kind === "missing") && (
        <p className="b3-warning" role="alert">
          ■ Não foi possível carregar os detalhes. <button onClick={again}>Tentar de novo</button>
        </p>
      )}
    </section>
  );
}

function Lists({ data }: { data: Details }) {
  const [allDays, setAllDays] = useState(false);
  const [allTrades, setAllTrades] = useState(false);
  if (!data.trades.length) return <p>Este método não entrou em nenhuma operação no período.</p>;
  const days = [...data.days].reverse();
  const trades = [...data.trades].reverse();
  return (
    <>
      <Table head={["Hora da entrada", "Operações", "Resultado"]} caption="Por hora">
        {data.hours.map((h) => (
          <tr key={h.hour} className="b3-row">
            <th scope="row">{h.hour}h</th>
            <Num label="Operações">{number(h.trades)}</Num>
            <Num label="Resultado">{money(h.reais)}</Num>
          </tr>
        ))}
      </Table>
      <Table head={["Dia", "Resultado"]} caption="Por dia">
        {(allDays ? days : days.slice(0, FIRST)).map((d) => (
          <tr key={d.date} className="b3-row">
            <th scope="row">{date(d.date)}</th>
            <Num label="Resultado">{money(d.reais)}</Num>
          </tr>
        ))}
      </Table>
      {!allDays && days.length > FIRST && (
        <button type="button" onClick={() => setAllDays(true)}>
          Mostrar todos os dias
        </button>
      )}
      <Table head={["Entrada", "Lado", "Preço", "Saída", "Preço de saída", "Saiu por", "Resultado"]} caption={`Operações, da mais recente para a mais antiga (${number(trades.length)})`}>
        {(allTrades ? trades : trades.slice(0, FIRST)).map((t) => (
          <tr key={`${t.in} ${t.out}`} className="b3-row">
            <th scope="row">
              {date(t.date)} {clock.format(t.in)}
            </th>
            <Num label="Lado">{t.side > 0 ? "compra" : "venda"}</Num>
            <Num label="Preço">{number(t.entry, t.entry < 20_000 ? 1 : 0)}</Num>
            <Num label="Saída">{clock.format(t.out)}</Num>
            <Num label="Preço de saída">{number(t.exit, t.entry < 20_000 ? 1 : 0)}</Num>
            <Num label="Saiu por">{t.why}</Num>
            <Num label="Resultado">{money(t.reais)}</Num>
          </tr>
        ))}
      </Table>
      {!allTrades && trades.length > FIRST && (
        <button type="button" onClick={() => setAllTrades(true)}>
          Mostrar todas as operações
        </button>
      )}
    </>
  );
}
