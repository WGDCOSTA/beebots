// The forex team's part of #/b3: its two bees, how stretched each pair is, and the size and cost of a trade of the owner's.
import { useState } from "react";
import { costOf, marginOf, PAIRS, planOf, type AccountKind, type PairId } from "../../src/b3/forex/pairs.js";
import { BeeFace, beeName } from "./B3Bee";
import type { ForexBeeView, ForexPairView, ForexTradeView, ForexView } from "./B3Feed";
import { money, number } from "./B3Shell";
import { HERE } from "./b3Time";

const when = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, hour: "2-digit", minute: "2-digit" });
const day = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, weekday: "short" });
const plain = (reais: number) => money(reais).replace("+", "");
const gain = (reais: number) => (reais === 0 ? plain(0) : money(reais));
const tone = (x: number) => (x > 0 ? "b3-good" : x < 0 ? "b3-bad" : undefined);
const rate = (a: { wins: number; trades: number }) => (a.trades ? `${number((100 * a.wins) / a.trades)}%` : "—");
const priceOf = (pair: string, x: number) => number(x, pair.endsWith("JPY") ? 3 : 5);
const lots = (x: number) => `${number(x, 2)} lote`;
const pips = (x: number) => `${number(x, 1)} pips`;
const named = (id: string) => `${id.slice(0, 3)}/${id.slice(3)}`;

const windowText = ({ window: w }: ForexView): [string, string] =>
  w.on ? [`Até ${clock.format(w.at)}`, "podem entrar agora"] : [`${day.format(w.at)} ${clock.format(w.at)}`, "fora do horário de entrada"];

export function Forex({ f }: { f: ForexView }) {
  const [turn, under] = windowText(f);
  const facts: Array<[string, string, string]> = [
    ["Entradas", turn, under],
    ["Hoje", gain(f.today), "resultado encerrado"],
    ["Saldo", gain(f.balance), "com custos"],
    ["Operações", number(f.trades), f.trades ? `${rate(f)} com lucro` : "nenhuma encerrada"],
    ["Maior queda", f.trades ? plain(f.fall) : "—", "do saldo"],
    ["Risco livre hoje", plain(f.room), `de ${plain(f.limits.day)}`],
  ];
  return (
    <section>
      <h2>Equipe forex</h2>
      <ul className="b3-feed">
        <li>{f.gray ? `■ ${f.gray}` : "● Ao vivo: preço do Yahoo, spread da Swissquote"}</li>
      </ul>
      {f.error && (
        <p className="b3-warning" role="alert">
          ■ {f.error}
        </p>
      )}
      <dl className="b3-facts">
        {facts.map(([label, value, note]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {value}
              <span className="b3-muted b3-sub">{note}</span>
            </dd>
          </div>
        ))}
      </dl>
      <div className="b3-hive">
        {f.bees.map((b) => (
          <Bee key={b.rule} b={b} />
        ))}
      </div>
      <details>
        <summary>Como a equipe opera, e o que esperar</summary>
        <p className="b3-lead">
          A ideia das duas é a mesma: na noite calma de Nova York, um par que esticou demais costuma devolver parte do caminho. A {beeName("elastico-20h")} mede o esticão contra as últimas 20 horas e só trabalha depois de um dia agitado. A {beeName("elastico-4h")} mede as últimas 4 horas. As duas entram contra o movimento, com stop, e saem
          no stop ou às 16h45 de Nova York. Não há alvo: foi assim que renderam mais.
        </p>
        <p className="b3-lead">
          Cada entrada arrisca até {plain(f.limits.risk)}. Somados, perda do dia e risco aberto não passam de {plain(f.limits.day)}, o que dá no máximo 4 operações juntas. Não entram com spread acima do dobro do comum, nem perto de notícia forte.
        </p>
        <p className="b3-lead">
          Nos testes com 10 pares, as duas ganharam em 2008-2018, onde foram escolhidas, e também em 2019-2021, 2022-2024 e 2025-2026, que a busca não viu. Com estes limites, a conta faria cerca de 7 operações por mês e renderia em média R$ 33 por dia útil, já com custos, mas chegaria a cair R$ 13.000 antes de se recuperar. Só metade dos meses fecharia no
          lucro. É promissor, mas não está provado.
        </p>
      </details>
      <Pairs f={f} />
      <Sizer f={f} />
    </section>
  );
}

function Pairs({ f }: { f: ForexView }) {
  return (
    <>
      <h3>Os pares agora</h3>
      <p className="b3-lead">O esticão mostra o quanto falta para o sinal: em 100%, a abelha entra contra o movimento, se estiver no horário. O custo compara o spread da conta Standard com o que o par anda num dia: quanto menor, melhor.</p>
      <table className="b3-table">
        <thead>
          <tr>
            <th scope="col">Par</th>
            <th scope="col" className="b3-num">Preço</th>
            <th scope="col" className="b3-num">Spread agora</th>
            <th scope="col" className="b3-num">Dia comum</th>
            <th scope="col" className="b3-num">Custo</th>
            {f.bees.map((b) => (
              <th key={b.rule} scope="col">
                Esticão da {beeName(b.rule)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {f.pairs.map((p) => (
            <tr key={p.id} className="b3-row">
              <th scope="row">{named(p.id)}</th>
              <td className="b3-num" data-label="Preço">{p.price === null ? "—" : priceOf(p.id, p.price)}</td>
              <td className="b3-num" data-label="Spread agora">
                <SpreadNow p={p} />
              </td>
              <td className="b3-num" data-label="Dia comum">{p.usual === null ? "—" : `${number(p.usual)} pips`}</td>
              <td className="b3-num" data-label="Custo">
                {p.usual === null ? "—" : `${number((100 * costOf(p.id, "comum")) / p.usual)}% do dia`}
              </td>
              {f.bees.map((b) => (
                <td key={b.rule} data-label={`Esticão da ${beeName(b.rule)}`}>
                  <Stretch x={p.stretch[b.rule]} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function SpreadNow({ p }: { p: ForexPairView }) {
  if (p.spread === null) return <span className="b3-muted">XM comum: {number(p.usualSpread, 1)}</span>;
  const wide = p.spread > 2 * p.usualSpread;
  return (
    <span className={wide ? "b3-bad" : undefined}>
      {wide && "■ "}
      {pips(p.spread)}
      <span className="b3-muted b3-sub">{wide ? "largo demais" : `XM comum: ${number(p.usualSpread, 1)}`}</span>
    </span>
  );
}

function Stretch({ x }: { x: number | undefined }) {
  if (x === undefined) return <span className="b3-muted">—</span>;
  const share = Math.min(1, Math.abs(x));
  return (
    <span className="b3-stretch">
      <i aria-hidden="true">
        <i style={{ width: `${50 * share}%`, [x < 0 ? "right" : "left"]: "50%" }} className={share >= 1 ? "b3-full" : undefined} />
      </i>
      {x > 0 ? "▲" : "▼"} {number(100 * Math.abs(x))}%
    </span>
  );
}

const ACCOUNTS: Array<[AccountKind, string]> = [["comum", "Standard ou Micro"], ["baixa", "Ultra Low"]];
const VERDICT = {
  bom: ["b3-good", "● Custo aceitável"],
  "atenção": ["", "▲ Custo alto: só vale com alvo bem maior que o stop"],
  caro: ["b3-bad", "■ Caro demais: o spread leva mais de um quinto do stop"],
} as const;

/** The owner's, for the margin. */
const LEVERAGE = 888;

/** For the owner's own trades: what fits the risk, and what the spread takes. */
function Sizer({ f }: { f: ForexView }) {
  const [pair, setPair] = useState<PairId>("EURUSD");
  const [account, setAccount] = useState<AccountKind>("comum");
  const [stop, setStop] = useState("25");
  const [risk, setRisk] = useState(String(f.limits.risk));
  const read = (x: string) => Number(x.replace(/\./g, "").replace(",", "."));
  const plan = planOf({ pair, account, stop: Number(stop.replace(",", ".")), risk: read(risk), rates: f.rates });
  const margin = plan && marginOf(pair, plan.lots, LEVERAGE, f.rates);
  return (
    <article className="b3-panel b3-sizer">
      <h3>Calcule a sua operação</h3>
      <form onSubmit={(e) => e.preventDefault()}>
        <label>
          Par
          <select value={pair} onChange={(e) => setPair(e.target.value as PairId)}>
            {PAIRS.map((p) => (
              <option key={p.id} value={p.id}>
                {named(p.id)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Conta na XM
          <select value={account} onChange={(e) => setAccount(e.target.value as AccountKind)}>
            {ACCOUNTS.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Stop, em pips
          <input inputMode="decimal" value={stop} onChange={(e) => setStop(e.target.value)} />
        </label>
        <label>
          Risco, em reais
          <input inputMode="decimal" value={risk} onChange={(e) => setRisk(e.target.value)} />
        </label>
      </form>
      <div aria-live="polite">
        {plan ? (
          <>
            <dl className="b3-pairs">
              <div>
                <dt>Tamanho</dt>
                <dd>{lots(plan.lots)}</dd>
              </div>
              <div>
                <dt>Perda no stop, com custo</dt>
                <dd>{plain(plan.loss)}</dd>
              </div>
              <div>
                <dt>Custo da operação</dt>
                <dd>
                  {plain(plan.cost)}, {number(100 * plan.eaten)}% do stop
                </dd>
              </div>
              {margin !== null && (
                <div>
                  <dt>Margem presa, com 1:{LEVERAGE}</dt>
                  <dd>{plain(margin)}</dd>
                </div>
              )}
            </dl>
            <p className={VERDICT[plan.verdict][0]}>{VERDICT[plan.verdict][1]}</p>
          </>
        ) : (
          <p className="b3-muted">{f.rates.USD ? "Digite um stop e um risco que caibam no menor lote, de 0,01." : "Sem a cotação do real agora."}</p>
        )}
      </div>
      <p className="b3-muted">A margem fica presa enquanto a operação está aberta e volta no fim. Ela não diz quanto você pode perder: escolha o tamanho pelo risco, nunca pela margem.</p>
      <p className="b3-muted">Usa o spread médio da XM, medido entre setembro e dezembro de 2026. Os da conta Ultra Low são em parte estimativas. O da sua conta aparece no MetaTrader e pode ser outro. Um lote aqui são 100 mil unidades; na conta Micro da XM são mil, então multiplique por 100.</p>
    </article>
  );
}

export function forexStatus(p: ForexTradeView & { now: number | null }): string {
  return `${p.side > 0 ? "▲ Comprada" : "▼ Vendida"} em ${named(p.pair)} · ${lots(p.lots)} desde ${when.format(p.signalAt)}${p.now === null ? " · sem cotação agora" : ` · ${gain(p.now)} agora`}`;
}
export const forexTerms = (p: ForexTradeView) => `Entrada ${priceOf(p.pair, p.entry)} · stop ${priceOf(p.pair, p.stop)} (${pips(p.risk)}) · ${money(p.atStop)} se bater no stop`;

function outcome(t: ForexTradeView): string {
  const what = `${t.side > 0 ? "▲" : "▼"} ${named(t.pair)}`;
  if (t.skipped) return `${what} · não entrou: ${t.skipped}`;
  const r = t.result;
  return `${what} · ${lots(t.lots)} · ${!r ? "aberta" : r.why === "sem dados" ? "sem dados do fim" : `${gain(r.reais)} · ${r.why}`}`;
}

function Bee({ b }: { b: ForexBeeView }) {
  const { account: a, positions } = b;
  return (
    <article className={`b3-bee${positions.length ? " b3-in" : ""}`}>
      <header>
        <BeeFace method={b.rule} size={84} />
        <div>
          <h3>{beeName(b.rule)}</h3>
          <p>
            Forex
            <span className="b3-muted b3-sub">{b.name}</span>
          </p>
        </div>
      </header>
      {!positions.length && <p className="b3-badge">{b.retired ? "■ Aposentada: a regra caiu mais do que o normal" : "○ Esperando sinal"}</p>}
      {positions.map((p) => (
        <div key={`${p.pair}${p.signalAt}`}>
          <p className="b3-badge">{forexStatus(p)}</p>
          <p className="b3-muted">{forexTerms(p)}</p>
        </div>
      ))}
      <dl>
        <div>
          <dt>Saldo</dt>
          <dd className={tone(a.balance)}>{a.trades ? gain(a.balance) : "—"}</dd>
        </div>
        <div>
          <dt>Acerto</dt>
          <dd>{rate(a)}</dd>
        </div>
        <div>
          <dt>Maior queda</dt>
          <dd>{a.trades ? plain(a.fall) : "—"}</dd>
        </div>
      </dl>
      <p className="b3-muted">{a.trades ? `${number(a.trades)} ${a.trades === 1 ? "operação" : "operações"}.` : "Nenhuma operação encerrada."}</p>
      {b.last.length > 0 && (
        <details>
          <summary>Últimos sinais</summary>
          <ul>
            {b.last.map((t) => (
              <li key={`${t.pair}${t.signalAt}`}>
                <strong>{when.format(t.signalAt)}</strong> {outcome(t)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}

/** Its account and its bees in a few lines, for the first page. */
export function ForexBrief({ f }: { f: ForexView }) {
  const [turn, under] = windowText(f);
  return (
    <>
      {f.error && <p className="b3-warning">■ {f.error}</p>}
      <p>{f.gray ? `■ ${f.gray}` : `Entradas: ${turn}, ${under}`}</p>
      <dl className="b3-pairs">
        <div>
          <dt>Hoje</dt>
          <dd className={tone(f.today)}>{gain(f.today)}</dd>
        </div>
        <div>
          <dt>Saldo</dt>
          <dd className={tone(f.balance)}>{gain(f.balance)}</dd>
        </div>
        <div>
          <dt>Risco livre hoje</dt>
          <dd>{plain(f.room)}</dd>
        </div>
      </dl>
      <ul className="b3-few">
        {f.bees.map((b) => (
          <li key={b.rule}>
            <BeeFace method={b.rule} size={36} />
            <span>
              {beeName(b.rule)}
              <span className="b3-muted b3-sub">{b.positions.length ? `${b.positions.length} em aberto: ${b.positions.map((p) => named(p.pair)).join(", ")}` : b.retired ? "■ Aposentada" : "○ Esperando sinal"}</span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
