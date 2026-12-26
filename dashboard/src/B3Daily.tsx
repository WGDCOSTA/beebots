// #/b3/diario: what the daily lab concluded. The lab runs on the command line; this only shows its last result.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { B3Chart } from "./B3Chart";
import { Head, Login } from "./B3Shell";

interface Row {
  family: string;
  params: Record<string, number>;
  label: string;
  total: number;
  year: number;
  drawdown: number;
  total2x: number;
  tax: number;
  trades: number;
  beatsCdi: boolean;
  vault: "—" | "lucro" | "prejuízo";
  status: "Aprovada" | "Pronta para o cofre" | "Reprovada";
  reasons: string[];
  missingCashShare: number;
}

interface Report {
  created: string;
  dataUntil: string;
  attempts: number;
  pending: number;
  rows: Row[];
}

interface Trade {
  ticker: string;
  in: string;
  out: string;
  pnl: number;
  ret: number;
  why: string;
  missingCash: boolean;
}

export interface Curve {
  dates: string[];
  strategy: number[];
  cdi: number[];
  hold: number[];
  years: Array<{ year: string; strategy: number; cdi: number; hold: number }>;
  falls: Array<{ from: string; bottom: string; back: string | null; depth: number }>;
  trades: Trade[];
}

const STATUS: Record<Row["status"], { icon: string; tone: string }> = {
  Aprovada: { icon: "●", tone: "good" },
  "Pronta para o cofre": { icon: "◆", tone: "ready" },
  Reprovada: { icon: "○", tone: "bad" },
};
const FIRST_TRADES = 50;

const number = (x: number, d: number) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }).format(x);
const pct = (x: number, d = 1) => `${x < 0 ? "−" : "+"}${number(Math.abs(100 * x), d)}%`;
const money = (x: number) => `${x < 0 ? "−" : ""}R$ ${number(Math.abs(x), 0)}`;
const date = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const NAMES: Record<string, string> = { n: "janela, em pregões:", curta: "média curta:", longa: "média longa:", x: "limite:", k: "multiplicador:" };
const settings = (p: Record<string, number>) => Object.entries(p).map(([k, v]) => `${NAMES[k] ?? `${k.replace(/^\w+\.(\w+)\.\d$/, "$1")}:`} ${number(v, Number.isInteger(v) ? 0 : 1)}`).join(" · ");

type State<T> = { kind: "loading" } | { kind: "login" } | { kind: "offline" } | { kind: "missing" } | { kind: "ok"; data: T };

function useAnswer<T>(url: string): [State<T>, () => void] {
  const [state, setState] = useState<State<T>>({ kind: "loading" });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    const stop = new AbortController();
    setState({ kind: "loading" });
    fetch(url, { cache: "no-store", signal: stop.signal })
      .then(async (r) => {
        if (r.status === 401) setState({ kind: "login" });
        else if (r.status === 404) setState({ kind: "missing" });
        else if (r.ok) setState({ kind: "ok", data: (await r.json()) as T });
        else setState({ kind: "offline" });
      })
      .catch(() => !stop.signal.aborted && setState({ kind: "offline" }));
    return () => stop.abort();
  }, [url, turn]);
  return [state, useCallback(() => setTurn((t) => t + 1), [])];
}

function Status({ row }: { row: Row }) {
  const s = STATUS[row.status];
  return (
    <span className={`b3-verdict b3-${s.tone}`}>
      <span aria-hidden>{s.icon}</span> {row.status}
    </span>
  );
}

export function B3Daily({ family }: { family: string | null }) {
  const [report, again] = useAnswer<Report | { empty: true }>("/b3/daily");
  useEffect(() => {
    document.title = "Beebots B3 · Diário";
  }, []);

  if (report.kind === "login")
    return (
      <main className="b3">
        <Login onDone={again} />
      </main>
    );
  const data = report.kind === "ok" && !("empty" in report.data) ? report.data : null;
  const row = data?.rows.find((r) => r.family === family);
  return (
    <main className="b3">
      <Head tab="diario" onLeft={report.kind === "ok" ? again : undefined}>
        {data && (
          <p>
            dados até {date(data.dataUntil)} · {number(data.attempts, 0)} testes feitos · {number(data.pending, 0)} pendências
          </p>
        )}
      </Head>
      {report.kind === "offline" && (
        <p className="b3-warning" role="alert">
          ■ Sem conexão com o Beebots B3. Abra o atalho Beebots B3. <button onClick={again}>Tentar de novo</button>
        </p>
      )}
      {report.kind === "ok" && !data && (
        <section className="b3-empty">
          <h2>Ainda não há testes</h2>
          <p>Na pasta do projeto, rode estes três comandos, um de cada vez:</p>
          <pre>pnpm b3:lab baixar{"\n"}pnpm b3:lab proventos{"\n"}pnpm b3:lab testar</pre>
          <button onClick={again}>Já rodei</button>
        </section>
      )}
      {data && family === null && <Ranking rows={data.rows} />}
      {data && family !== null && (row ? <Detail key={family} row={row} /> : <Missing />)}
      <footer className="b3-muted">Simulação com dados passados. Não é recomendação de compra.</footer>
    </main>
  );
}

const Back = () => (
  <a className="b3-back" href="#/b3/diario">
    ← Ranking
  </a>
);

const Missing = () => (
  <section>
    <Back />
    <p>Esta estratégia não está no último resultado.</p>
  </section>
);

function Table({ head, caption, children }: { head: string[]; caption?: string; children: ReactNode }) {
  return (
    <table className="b3-table">
      {caption && <caption>{caption}</caption>}
      <thead>
        <tr>
          {head.map((h, i) => (
            <th key={h} scope="col" className={i ? "b3-num" : undefined}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

const Num = ({ label, children }: { label: string; children: ReactNode }) => (
  <td data-label={label} className="b3-num">
    {children}
  </td>
);

function Ranking({ rows }: { rows: Row[] }) {
  const passed = rows.filter((r) => r.status !== "Reprovada").length;
  return (
    <>
      <p className="b3-lead">
        {passed ? `${passed} de ${rows.length} famílias passaram nas provas.` : `Nenhuma das ${rows.length} famílias passou em todas as provas. Isso é comum: a maioria das estratégias só parece boa por acaso.`}
      </p>
      <Table head={["Estratégia", "Resultado", "Por ano", "Queda máx.", "CDI", "Cofre", "Situação"]} caption="Resultados de 2019 a 2022, depois dos custos. O cofre vai de 2023 até hoje.">
        {rows.map((r) => (
          <tr key={r.family} className="b3-row">
            <th scope="row">
              <a href={`#/b3/diario/${encodeURIComponent(r.family)}`}>{r.label}</a>
            </th>
            <Num label="Resultado">{pct(r.total)}</Num>
            <Num label="Por ano">{pct(r.year)}</Num>
            <Num label="Queda máx.">{pct(-r.drawdown)}</Num>
            <Num label="CDI">{r.beatsCdi ? "ganha" : "perde"}</Num>
            <Num label="Cofre">{r.vault}</Num>
            <Num label="Situação">
              <Status row={r} />
            </Num>
          </tr>
        ))}
      </Table>
    </>
  );
}

function Detail({ row }: { row: Row }) {
  const [state, again] = useAnswer<{ choice: Curve; vault: Curve | null }>(`/b3/daily/${encodeURIComponent(row.family)}`);
  return (
    <section>
      <Back />
      <h2>
        {row.label} <Status row={row} />
      </h2>
      <p className="b3-muted">{settings(row.params)}</p>
      {row.reasons.length > 0 && (
        <>
          <h3>Por que foi reprovada</h3>
          <ul className="b3-reasons">
            {row.reasons.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </>
      )}
      {row.status === "Pronta para o cofre" && (
        <p>
          Passou em todas as provas de 2019 a 2022. O teste final só pode ser feito <strong>uma vez</strong>: <code>pnpm b3:lab cofre {row.family}</code>
        </p>
      )}
      {row.status === "Aprovada" && <p>Passou também no cofre. Aprovada não significa recomendada: o próximo passo é acompanhar ao vivo, sem dinheiro.</p>}
      <dl className="b3-facts">
        <div>
          <dt>Operações</dt>
          <dd>{number(row.trades, 0)}</dd>
        </div>
        <div>
          <dt>Com o dobro dos custos</dt>
          <dd>{pct(row.total2x)}</dd>
        </div>
        <div>
          <dt>Imposto de renda estimado</dt>
          <dd>{pct(-row.tax)}</dd>
        </div>
        <div>
          <dt>Com dividendo de valor desconhecido</dt>
          <dd>{number(100 * row.missingCashShare, 0)}%</dd>
        </div>
      </dl>
      {state.kind === "ok" && (
        <>
          <Period curve={state.data.choice} title="De 2019 a 2022" />
          {state.data.vault && <Period curve={state.data.vault} title="No cofre, de 2023 em diante" />}
        </>
      )}
      {(state.kind === "offline" || state.kind === "login" || state.kind === "missing") && (
        <p className="b3-warning" role="alert">
          ■ Não foi possível carregar os detalhes. <button onClick={again}>Tentar de novo</button>
        </p>
      )}
    </section>
  );
}

function Period({ curve, title }: { curve: Curve; title: string }) {
  const [all, setAll] = useState(false);
  const trades = [...curve.trades].reverse();
  return (
    <>
      <B3Chart curve={curve} title={title} />
      <Table head={["Ano", "Estratégia", "CDI", "Comprar e segurar"]} caption="Por ano">
        {curve.years.map((y) => (
          <tr key={y.year} className="b3-row">
            <th scope="row">{y.year}</th>
            <Num label="Estratégia">{pct(y.strategy)}</Num>
            <Num label="CDI">{pct(y.cdi)}</Num>
            <Num label="Comprar e segurar">{pct(y.hold)}</Num>
          </tr>
        ))}
      </Table>
      {curve.falls.length > 0 && (
        <Table head={["Topo", "Queda", "Fundo", "Recuperou em"]} caption="Piores quedas">
          {curve.falls.map((f) => (
            <tr key={f.from} className="b3-row">
              <th scope="row">{date(f.from)}</th>
              <Num label="Queda">{pct(-f.depth)}</Num>
              <Num label="Fundo">{date(f.bottom)}</Num>
              <Num label="Recuperou em">{f.back ? date(f.back) : "ainda não"}</Num>
            </tr>
          ))}
        </Table>
      )}
      {trades.length > 0 && (
        <>
          <Table head={["Ação", "Compra", "Venda", "Resultado", "Em %", "Saiu por"]} caption={`Operações, da mais recente para a mais antiga (${number(trades.length, 0)})`}>
            {(all ? trades : trades.slice(0, FIRST_TRADES)).map((t) => (
              <tr key={`${t.ticker} ${t.in} ${t.out}`} className="b3-row">
                <th scope="row">{t.ticker}</th>
                <Num label="Compra">{date(t.in)}</Num>
                <Num label="Venda">{date(t.out)}</Num>
                <Num label="Resultado">{money(t.pnl)}</Num>
                <Num label="Em %">{pct(t.ret)}</Num>
                <Num label="Saiu por">
                  {t.why}
                  {t.missingCash && " *"}
                </Num>
              </tr>
            ))}
          </Table>
          {trades.some((t) => t.missingCash) && <p className="b3-muted">* Houve dividendo de valor desconhecido no período: o resultado real foi melhor.</p>}
          {!all && trades.length > FIRST_TRADES && (
            <button type="button" onClick={() => setAll(true)}>
              Mostrar todas
            </button>
          )}
        </>
      )}
    </>
  );
}
