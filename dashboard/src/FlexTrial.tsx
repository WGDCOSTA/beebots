// What the past says of a strategy of the owner's. It never approves one: the best answer is that it deserves to be followed.
import { lazy, Suspense, useMemo, useState } from "react";
import type { Recipe } from "../../src/b3/flex/recipe.js";
import type { Trial } from "../../src/b3/flex/trial.js";
import type { Trade as Drawn } from "./b3Prices";
import { number } from "./B3Shell";
import { DataTable, HBars, LineChart, PnlBars, SERIES } from "./consoleCharts";
import { at, axis, big, Card, count, gain, Kpi, plain, priceOf, rate, tone } from "./Desk";

const B3Candles = lazy(() => import("./B3Candles"));
export const VERDICT: Record<Trial["verdict"]["kind"], [string, string]> = {
  perdeu: ["■ Perdeu dinheiro", "bad"], poucos: ["○ Operou pouco demais para dizer", ""], sorte: ["▲ Pode ter sido sorte", "warn"], fragil: ["▲ Frágil", "warn"], acompanhar: ["● Vale acompanhar sem dinheiro", "good"],
};
const EXITS: Record<string, string> = { alvo: "Alvo", stop: "Stop", "stop móvel": "Stop móvel", "zero a zero": "Zero a zero", tempo: "Tempo esgotado", regra: "A regra mandou sair", fechamento: "Fim do pregão" };
const day = (date: string) => date.split("-").reverse().join("/");
const DAY = 86_400_000;
const noon = (date: string) => Date.parse(`${date}T12:00:00Z`);
const sums = (xs: number[]) => xs.reduce<number[]>((a, x) => [...a, (a.at(-1) ?? 0) + x], []);
const colored = (rows: Array<{ label: string; value: number; n: number }>) => rows.map((r) => ({ label: r.label, value: r.value, sub: count(r.n, "operação", "operações"), color: r.value >= 0 ? "var(--good)" : "var(--critical)" }));

function Days({ t, r }: { t: Trial; r: Recipe }) {
  const { drawn, trades } = t.recent;
  const withTrades = drawn.filter((d) => trades.some((x) => x.date === d.date));
  const [date, setDate] = useState((withTrades.at(-1) ?? drawn.at(-1))?.date ?? "");
  const one = drawn.find((d) => d.date === date);
  const shown = useMemo(() => trades.filter((x) => x.date === date).map((x): Drawn => ({ key: String(x.in), name: r.name, team: true, side: x.side, at: x.in, entry: x.entry, stop: x.entry, target: null, open: false, end: { at: x.out, price: x.exit } })), [trades, date, r.name]);
  if (!one) return null;
  return (
    <Card title="As operações no gráfico" sub="Os 8 pregões mais recentes. As setas mostram onde entrou e saiu." wide>
      <div className="chips" role="group" aria-label="Pregão">
        {drawn.map((d) => (
          <button key={d.date} className={`chip ${d.date === date ? "on" : ""}`} aria-pressed={d.date === date} onClick={() => setDate(d.date)}>
            {day(d.date).slice(0, 5)} <span className="dim num">{trades.filter((x) => x.date === d.date).length}</span>
          </button>
        ))}
      </div>
      <Suspense fallback={<div className="cx-empty" style={{ height: 340 }}>Abrindo o gráfico…</div>}>
        <div className="b3 adm-in">
          <B3Candles key={date} bars={one.candles.map(([end, o, h, l, c, vol]) => ({ at: end, o, h, l, c, vol }))} minutes={r.minutes} d={r.asset === "WIN" ? 0 : 1} trades={shown} chosen={null} forming={0} />
        </div>
      </Suspense>
    </Card>
  );
}

export function TrialView({ t, r, when, attempts }: { t: Trial; r: Recipe; when: number; attempts: number }) {
  const { recent, old, original, verdict } = t;
  const s = recent.stats;
  const [label, mood] = VERDICT[verdict.kind];
  return (
    <div className="fx-trial">
      <section className={`pcard fx-verdict ${mood}`} aria-live="polite">
        <h3>{label}</h3>
        <ul className="cx-list">
          {verdict.reasons.map((x) => <li key={x}>{x[0]!.toUpperCase() + x.slice(1)}.</li>)}
        </ul>
        <p className="dim small">
          Teste de {at(when)}, com 1 contrato e custos. Mudar a estratégia depois de olhar o resultado é escolher pelo passado: isso não prova que ela vai ganhar.
          {attempts > 1 && ` Você já testou ${attempts} versões diferentes. Mesmo que nenhuma valesse nada, cerca de ${number(Math.max(1, Math.round(attempts * 0.05)))} de ${attempts} ${Math.round(attempts * 0.05) <= 1 ? "passaria" : "passariam"} por sorte na prova do sorteio.`}
        </p>
      </section>
      <div className="ptiles cx-kpis">
        <Kpi label={`Recentes · ${count(recent.sessions, "pregão", "pregões")}`} value={big(s.total)} mood={tone(s.total)}>{`${count(s.trades, "operação", "operações")}, ${s.trades ? `${number(100 * s.hit)}% com lucro` : "nenhuma encerrada"}`}</Kpi>
        <Kpi label={old ? `Anos antigos · ${old.from.slice(0, 4)}–${old.until.slice(0, 4)}` : "Anos antigos"} value={old ? big(old.stats.total) : "–"} mood={old ? tone(old.stats.total) : ""}>{old ? `${count(old.stats.trades, "operação", "operações")}, ${number(100 * old.stats.hit)}% com lucro` : "Não estão neste computador. Baixe com pnpm b3:scalp antigos"}</Kpi>
        <Kpi label="Com o dobro do custo" value={big(recent.costly)} mood={tone(recent.costly)}>Nos recentes, se entrar e sair for mais caro</Kpi>
        <Kpi label="Maior queda" value={plain(recent.fall)}>{old ? `Nos anos antigos: ${plain(old.fall)}` : "Nos pregões recentes"}</Kpi>
        <Kpi label="Contra o sorteio" value={(old ?? recent).control === null ? "–" : `${number(100 * (old ?? recent).control!)}%`}>{`Das versões com entradas sorteadas que ela venceu, ${old ? "nos anos antigos" : "nos recentes"}. Precisa de 95%`}</Kpi>
        {original && <Kpi label="A abelha original" value={big(original.recent.total)} mood={tone(original.recent.total)}>{`Nos mesmos pregões${original.old ? `. Anos antigos: ${big(original.old.total)}` : ""}`}</Kpi>}
      </div>
      <div className="cx-grid">
        <Card title="Saldo nos pregões recentes" sub="Somando dia a dia, em reais, com 1 contrato.">
          <LineChart x={recent.days.map((d) => noon(d.date))} bucketMs={DAY} series={[{ id: "saldo", label: "Saldo", color: SERIES[0]!, values: sums(recent.days.map((d) => d.reais)) }]} format={gain} axis={axis} zero />
        </Card>
        <Card title="Resultado de cada pregão" sub="Em reais.">
          <PnlBars x={recent.days.map((d) => noon(d.date))} bucketMs={DAY} values={recent.days.map((d) => d.reais)} format={gain} axis={axis} />
        </Card>
        <Card title="Se um número fosse um pouco diferente" sub={`Uma boa ideia continua ganhando com os números vizinhos. ${old ? "Nos anos antigos." : "Nos pregões recentes."}`}>
          {t.near.length ? <HBars format={gain} rows={t.near.map((n) => ({ label: n.what, value: old ? n.old! : n.recent, color: (old ? n.old! : n.recent) >= 0 ? "var(--good)" : "var(--critical)" }))} /> : <div className="cx-empty">Esta estratégia não tem números para mudar.</div>}
        </Card>
        {old ? (
          <Card title="Cada ano antigo" sub="Em reais, com 1 contrato.">
            <HBars format={gain} rows={colored(old.years.map((y) => ({ label: y.year, value: y.reais, n: y.trades })))} />
          </Card>
        ) : (
          <Card title="Como saiu" sub="Nos pregões recentes, em reais.">
            {recent.exits.length ? <HBars format={gain} rows={colored(recent.exits.map((e) => ({ label: EXITS[e.why] ?? e.why, value: e.reais, n: e.trades })))} /> : <div className="cx-empty">Nenhuma operação.</div>}
          </Card>
        )}
        <Card title="Por hora do pregão" sub="Nos recentes, hora de Brasília, em reais.">
          {recent.hours.length ? <HBars format={gain} rows={colored(recent.hours.map((h) => ({ label: `${h.hour}h`, value: h.reais, n: h.trades })))} /> : <div className="cx-empty">Nenhuma operação.</div>}
        </Card>
        {old && (
          <Card title="Como saiu" sub="Nos pregões recentes, em reais.">
            {recent.exits.length ? <HBars format={gain} rows={colored(recent.exits.map((e) => ({ label: EXITS[e.why] ?? e.why, value: e.reais, n: e.trades })))} /> : <div className="cx-empty">Nenhuma operação.</div>}
          </Card>
        )}
        <Days key={when} t={t} r={r} />
        <Card title="Todas as operações recentes" sub={`${rate({ wins: recent.trades.filter((x) => x.reais > 0).length, trades: recent.trades.length })} com lucro.`} wide>
          <DataTable
            name="teste-oficina"
            rows={[...recent.trades].reverse()}
            empty="Nenhuma operação."
            cols={[
              { key: "in", label: "Entrada", value: (x) => x.in, render: (x) => at(x.in) },
              { key: "out", label: "Saída", value: (x) => x.out, render: (x) => at(x.out) },
              { key: "side", label: "Lado", value: (x) => (x.side > 0 ? "▲ Compra" : "▼ Venda") },
              { key: "entry", label: "Preço", num: true, value: (x) => x.entry, render: (x) => priceOf(r.asset, x.entry) },
              { key: "exit", label: "Preço de saída", num: true, value: (x) => x.exit, render: (x) => priceOf(r.asset, x.exit) },
              { key: "points", label: "Pontos", num: true, value: (x) => x.points, render: (x) => number(x.points, r.asset === "WIN" ? 0 : 1) },
              { key: "why", label: "Motivo", value: (x) => EXITS[x.why] ?? x.why },
              { key: "reais", label: "Resultado", num: true, value: (x) => x.reais, render: (x) => <span className={tone(x.reais)}>{gain(x.reais)}</span> },
            ]}
          />
        </Card>
      </div>
    </div>
  );
}
