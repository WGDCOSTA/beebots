// The markets abroad on #/b3, and the bee in training that follows the night of the S&P 500.
import type { NightTradeView, NightView } from "./B3Feed";
import { hour, money, Num, number, Table } from "./B3Shell";
import { HERE } from "./b3Time";

const when = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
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
  sp500: { name: "S&P 500", under: "pelo fundo SPY", up: 79, down: 82 },
  petroleo: { name: "Petróleo", under: "WTI, por barril", up: 65, down: 64 },
  ouro: { name: "Ouro", under: "por onça", up: 57, down: 55 },
  cobre: { name: "Cobre", under: "por libra", up: 70, down: 70 },
  coreia: { name: "Coreia do Sul", under: "emergente, fundo EWY", up: 76, down: 80 },
  taiwan: { name: "Taiwan", under: "emergente, fundo EWT", up: 78, down: 80 },
};

const CAUSES: Record<NonNullable<NightView["cause"]>["from"], string> = {
  fora: "● O movimento vem de fora",
  misto: "◐ Parte vem de fora, parte é daqui",
  daqui: "■ O movimento é daqui",
  calmo: "○ Mini índice quase parado: nada a explicar",
};
const signed = (x: number) => percent(x).slice(2);

function CauseLine({ c }: { c: NightView["cause"] }) {
  if (!c) return <p className="b3-lead">De fora ou daqui? O aviso aparece com o pregão aberto e as cotações ao vivo.</p>;
  return (
    <>
      <p className="b3-badge">{CAUSES[c.from]}</p>
      <p className="b3-lead">
        Desde o fechamento anterior, o mini índice andou {signed(c.index)}. {c.from !== "calmo" && `Só pelo que houve lá fora, seria perto de ${signed(c.expected)}. `}
        De manhã, o aviso ainda muda muito.
      </p>
    </>
  );
}

export function Abroad({ n }: { n: NightView }) {
  return (
    <section>
      <h2>Lá fora</h2>
      {n.error && (
        <p className="b3-warning" role="alert">
          ■ {n.error}
        </p>
      )}
      <CauseLine c={n.cause} />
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
        <p className="b3-lead">
          O aviso compara o mini índice com o que S&P, cobre, Coreia e Taiwan costumam explicar. Metade ou mais: vem de fora. Menos de um quarto, ou no sentido contrário: é daqui, como política, juros ou notícia de empresa. Ele descreve o dia e não prevê o próximo movimento.
        </p>
      </details>
    </section>
  );
}

/** The same markets in a few lines, for the first page. */
export function AbroadBrief({ n }: { n: NightView }) {
  return (
    <>
      {n.error && <p className="b3-warning">■ {n.error}</p>}
      {n.cause && <p className="b3-badge">{CAUSES[n.cause.from]}</p>}
      <dl className="b3-pairs">
        {n.markets.map((m) => (
          <div key={m.id}>
            <dt>{MARKETS[m.id].name}</dt>
            <dd className={m.change === null ? undefined : tone(m.change)}>{m.change === null ? "—" : percent(m.change)}</dd>
          </div>
        ))}
      </dl>
      <p className="b3-muted">Desde {when.format(n.since).replace(",", " às")}, o último fechamento do mini dólar.</p>
    </>
  );
}

const points = (x: number) => number(x, 1);

export function owlStatus(b: NightView["bee"]): string {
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

export const OWL = { method: "noite-sp500", name: "Volta depois da noite forte do S&P" };
export function Owl({ b }: { b: NightView["bee"] }) {
  const { account: a, position: p } = b;
  return (
    <>
      <p className="b3-badge">{owlStatus(b)}</p>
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
        <p>S&P 500 subiu forte à noite: compra o mini dólar às {hour("09:05")}. Caiu forte: vende. Sai no stop ou no fim do pregão. Nos testes antigos lucrou, mas sem prova forte, e perdeu em dezembro de 2026.</p>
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
    </>
  );
}
