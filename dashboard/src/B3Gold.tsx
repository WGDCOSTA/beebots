// The gold specialist's part of #/b3: its two bees, with their own account. Prices in dollars an ounce, results in reais.
import { BeeFace, beeName } from "./B3Bee";
import type { GoldBeeView, GoldTradeView, GoldView, B3Snapshot } from "./B3Feed";
import { money, number } from "./B3Shell";
import { Sizer } from "./B3Sizer";
import { HERE } from "./b3Time";

const when = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const plain = (reais: number) => money(reais).replace("+", "");
const gain = (reais: number) => (reais === 0 ? plain(0) : money(reais));
const dollars = (x: number) => `US$ ${number(x, 2)}`;
const trades = (n: number) => `${number(n)} ${n === 1 ? "operação" : "operações"}`;
const size = (ounces: number) => `${number(ounces)} oz (${number(ounces / 100, 2)} lote)`;
const tone = (x: number) => (x > 0 ? "b3-good" : x < 0 ? "b3-bad" : undefined);
const rate = (a: { wins: number; trades: number }) => (a.trades ? `${number((100 * a.wins) / a.trades)}%` : "—");

export function Gold({ live }: { live: B3Snapshot }) {
  const g = live.gold;
  const facts: Array<[string, string, string]> = [
    ["Ouro agora", g.price === null ? "—" : dollars(g.price), g.rate === null ? "sem cotação do dólar" : `dólar a R$ ${number(g.rate, 2)}`],
    ["Ontem", g.day ? (g.day.calm ? "Dia calmo" : "Dia agitado") : "—", g.day ? (g.day.calm ? "as regras podem entrar hoje" : "as regras não entram hoje") : "sem dados do dia"],
    ["Hoje", gain(g.today), "resultado encerrado"],
    ["Saldo", gain(g.balance), "com custos"],
    ["Operações", number(g.trades), g.trades ? `${rate(g)} com lucro` : "nenhuma encerrada"],
    ["Risco livre hoje", plain(g.room), `de ${plain(g.limits.day)}`],
  ];
  return (
    <section>
      <h2>Ouro (XAUUSD)</h2>
      <ul className="b3-feed">
        <li>{g.gray ? `■ ${g.gray}` : "● Ao vivo, preço da OKX"}</li>
      </ul>
      {g.error && (
        <p className="b3-warning" role="alert">
          ■ {g.error}
        </p>
      )}
      <dl className="b3-facts">
        {facts.map(([label, value, under]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {value}
              <span className="b3-muted b3-sub">{under}</span>
            </dd>
          </div>
        ))}
      </dl>
      <div className="b3-hive">
        {g.bees.map((b) => (
          <Bee key={b.rule} b={b} />
        ))}
      </div>
      <details>
        <summary>Como as abelhas do ouro operam, e o que esperar</summary>
        <p className="b3-lead">
          Depois de um dia calmo, elas seguem o preço quando ele passa de um número redondo: a Garimpeira nos múltiplos de US$ 10, a Pepita nos de US$ 50. Saem no stop ou às 16h45 de Nova York. Cada entrada arrisca até {plain(g.limits.risk)}, e as duas param quando a perda do dia, somada ao
          risco aberto, passaria de {plain(g.limits.day)}. Não entram perto dos números de emprego e inflação dos EUA nem da decisão do Fed.
        </p>
        <p className="b3-lead">
          Nos testes, ganharam em todos os cinco períodos de 2006 a dezembro de 2026, com custos. Com até {plain(g.limits.risk)} por entrada, a conta de 2020 a 2026 rendeu em média R$ 32 por dia, e chegou a cair R$ 35 mil antes de se recuperar. É promissor, mas não está provado. O preço da sua corretora pode diferir alguns dólares deste.
        </p>
      </details>
      <Sizer start="XAUUSD" live={live} />
    </section>
  );
}

/** Its price, its account and its two bees in a few lines, for the first page. */
export function GoldBrief({ g }: { g: GoldView }) {
  return (
    <>
      {g.error && <p className="b3-warning">■ {g.error}</p>}
      <p className="b3-gold-now">
        {g.price === null ? "—" : dollars(g.price)}
        <span className="b3-muted b3-sub">{g.gray ? `■ ${g.gray}` : "● Ao vivo, preço da OKX"}</span>
      </p>
      <dl className="b3-pairs">
        <div>
          <dt>Hoje</dt>
          <dd className={tone(g.today)}>{gain(g.today)}</dd>
        </div>
        <div>
          <dt>Saldo</dt>
          <dd className={tone(g.balance)}>{gain(g.balance)}</dd>
        </div>
        <div>
          <dt>Risco livre hoje</dt>
          <dd>{plain(g.room)}</dd>
        </div>
      </dl>
      <ul className="b3-few">
        {g.bees.map((b) => (
          <li key={b.rule}>
            <BeeFace method={b.rule} size={36} />
            <span>
              {beeName(b.rule)}
              <span className="b3-muted b3-sub">{goldStatus(b)}</span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function goldStatus(b: GoldBeeView): string {
  const p = b.position;
  if (p) return `${p.side > 0 ? "▲ Comprada" : "▼ Vendida"} · ${size(p.ounces)} desde ${when.format(p.signalAt)}${p.now === null ? " · sem cotação agora" : ` · ${gain(p.now)} agora`}`;
  if (b.retired) return "■ Aposentada: a regra caiu mais do que o normal";
  return b.waiting ? `■ De fora: ${b.waiting}` : "○ Esperando sinal";
}

function outcome(t: GoldTradeView): string {
  if (t.skipped) return `não entrou: ${t.skipped}`;
  const r = t.result;
  return `${t.side > 0 ? "▲" : "▼"} ${size(t.ounces)} · ${!r ? "aberta" : r.why === "sem dados" ? "sem dados do fim" : `${gain(r.reais)} · ${r.why}`}`;
}

function Bee({ b }: { b: GoldBeeView }) {
  const { account: a, position: p } = b;
  return (
    <article className={`b3-bee${p ? " b3-in" : ""}`}>
      <header>
        <BeeFace method={b.rule} size={84} />
        <div>
          <h3>{beeName(b.rule)}</h3>
          <p>
            Ouro
            <span className="b3-muted b3-sub">{b.name}</span>
          </p>
        </div>
      </header>
      <p className="b3-badge">{goldStatus(b)}</p>
      {p && (
        <p className="b3-muted">
          Entrada {dollars(p.entry)} · stop {dollars(p.stop)} · {plain(p.atStop)} se bater no stop
        </p>
      )}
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
      <p className="b3-muted">{a.trades ? `${trades(a.trades)}.` : "Nenhuma operação encerrada."}</p>
      {b.last.length > 0 && (
        <details>
          <summary>Últimos sinais</summary>
          <ul>
            {b.last.map((t) => (
              <li key={t.signalAt}>
                <strong>{when.format(t.signalAt)}</strong> {outcome(t)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}
