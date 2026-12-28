// The markets abroad on #/b3, and the bee in training that follows the night of the S&P 500.
import { BeeFace, beeName } from "./B3Bee";
import type { NightTradeView, NightView } from "./B3Feed";
import { money, Num, number, Table } from "./B3Shell";

const when = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const plain = (reais: number) => money(reais).replace("+", "");
const gain = (reais: number) => (reais === 0 ? plain(0) : money(reais));
const tone = (x: number) => (x > 0 ? "b3-good" : x < 0 ? "b3-bad" : undefined);
const contracts = (n: number) => `${number(n)} ${n === 1 ? "contrato" : "contratos"}`;
const percent = (x: number) => {
  const shown = number(Math.abs(100 * x), 2);
  return Number(Math.abs(100 * x).toFixed(2)) === 0 ? `= ${shown}%` : x > 0 ? `▲ +${shown}%` : `▼ −${shown}%`;
};

/** Of the strong days since 2013, how often the Ibovespa rose with it, and fell with it, that same day. */
const MARKETS: Record<NightView["markets"][number]["id"], { name: string; under: string; up: number; down: number }> = {
  sp500: { name: "S&P 500", under: "pelo fundo SPY", up: 79, down: 83 },
  petroleo: { name: "Petróleo", under: "WTI, por barril", up: 65, down: 64 },
  ouro: { name: "Ouro", under: "por onça", up: 57, down: 55 },
  cobre: { name: "Cobre", under: "por libra", up: 70, down: 70 },
};

export function Abroad({ n }: { n: NightView }) {
  return (
    <section>
      <h2>Lá fora</h2>
      {n.error && (
        <p className="b3-warning" role="alert">
          ■ {n.error}
        </p>
      )}
      <Table head={["Mercado", "Agora", `Desde ${when.format(n.since)}`]}>
        {n.markets.map((m) => (
          <tr key={m.id} className="b3-row">
            <th scope="row" className="b3-name">
              {MARKETS[m.id].name}
              <span className="b3-muted b3-sub">{MARKETS[m.id].under}</span>
            </th>
            <Num label="Agora">{m.price === null ? "sem cotação" : `US$ ${number(m.price, 2)}`}</Num>
            <Num label={`Desde ${when.format(n.since)}`}>
              <strong className={m.change === null ? undefined : tone(m.change)}>{m.change === null ? "—" : percent(m.change)}</strong>
            </Num>
          </tr>
        ))}
      </Table>
      <p className="b3-lead">Serve para entender o dia, não para entrar: quando o movimento aparece lá, o preço daqui já mudou.</p>
      <details>
        <summary>Quanto o Ibovespa acompanha cada um</summary>
        <p className="b3-lead">Nos dias fortes desde 2013, no mesmo dia. Num dia qualquer, o Ibovespa sobe 51% das vezes.</p>
        <Table head={["Mercado", "Sobe forte: Ibovespa sobe", "Cai forte: Ibovespa cai"]}>
          {Object.values(MARKETS).map((m) => (
            <tr key={m.name} className="b3-row">
              <th scope="row" className="b3-name">
                {m.name}
              </th>
              <Num label="Sobe forte: Ibovespa sobe">{m.up}%</Num>
              <Num label="Cai forte: Ibovespa cai">{m.down}%</Num>
            </tr>
          ))}
        </Table>
      </details>
    </section>
  );
}

const points = (x: number) => number(x, 1);

function status(b: NightView["bee"]): string {
  const p = b.position;
  if (p) return `${p.side > 0 ? "▲ Comprada" : "▼ Vendida"} · ${contracts(p.contracts)} desde ${when.format(p.signalAt)}${p.now === null ? " · sem cotação agora" : ` · ${gain(p.now)} agora`}`;
  if (b.retired) return "■ Aposentada: a regra caiu mais do que o normal";
  return `○ Esperando: ${b.waiting}`;
}
function outcome(t: NightTradeView): string {
  if (t.skipped) return `não entrou: ${t.skipped}`;
  const r = t.result;
  return `${t.side > 0 ? "▲" : "▼"} ${contracts(t.contracts)} · ${!r ? "aberta" : r.why === "sem dados" ? "sem dados do fim" : `${gain(r.reais)} · ${r.why}`}`;
}

export function Owl({ b }: { b: NightView["bee"] }) {
  const { account: a, position: p } = b;
  return (
    <article className={`b3-bee${p ? " b3-in" : ""}`}>
      <header>
        <BeeFace method="noite-sp500" size={84} />
        <div>
          <h3>{beeName("noite-sp500")}</h3>
          <p>
            Mini dólar
            <span className="b3-muted b3-sub">Volta depois da noite forte do S&P</span>
          </p>
        </div>
      </header>
      <p className="b3-badge">{status(b)}</p>
      {p && (
        <p className="b3-muted">
          Entrada {points(p.entry!)} · stop {points(p.stop!)} · {plain(p.atStop)} se bater no stop
        </p>
      )}
      <dl>
        <div>
          <dt>Saldo</dt>
          <dd className={tone(a.balance)}>{a.trades ? gain(a.balance) : "—"}</dd>
        </div>
        <div>
          <dt>Acerto</dt>
          <dd>{a.trades ? `${number((100 * a.wins) / a.trades)}%` : "—"}</dd>
        </div>
        <div>
          <dt>Maior queda</dt>
          <dd>{a.trades ? plain(a.fall) : "—"}</dd>
        </div>
      </dl>
      <p className="b3-muted">{a.trades ? `${number(a.trades)} ${a.trades === 1 ? "operação" : "operações"}.` : "Nenhuma operação encerrada."} Cerca de 1 a 2 por semana.</p>
      <details>
        <summary>Como ela opera</summary>
        <p>S&P 500 subiu forte à noite: compra o mini dólar às 9h05. Caiu forte: vende. Sai no stop ou no fim do pregão. Nos testes antigos lucrou, mas sem prova forte, e perdeu em dezembro de 2026.</p>
      </details>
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
