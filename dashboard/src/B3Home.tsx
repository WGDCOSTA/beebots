// #/b3, the first page: the team of bees, what each one is doing now, its trades and its account. All of it is made-up
// money: the page has no way to send an order. A result in progress is shown only with a live quote.
import { useEffect } from "react";
import { BeeFace, beeName } from "./B3Bee";
import { Direction } from "./B3Direction";
import { Abroad, Owl } from "./B3Night";
import { Gold } from "./B3Gold";
import { Newsroom } from "./B3Newsroom";
import { useFeed, type BeeView, type NewsView, type NightView, type Signals, type TeamView, type TradeView } from "./B3Feed";
import { date, Head, Login, money, NAME, Num, number, Table, useAnswer, type Asset } from "./B3Shell";
import { HERE } from "./b3Time";

const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, hour: "2-digit", minute: "2-digit" });
const plain = (reais: number) => money(reais).replace("+", "");
const gain = (reais: number) => (reais === 0 ? plain(0) : money(reais));
const plural = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`;
const price = (a: Asset, x: number) => number(x, a === "WIN" ? 0 : 1);
const points = (a: Asset, x: number) => `${x < 0 ? "−" : "+"}${price(a, Math.abs(x))} pontos`;
const contracts = (n: number) => plural(n, "contrato", "contratos");
const trades = (n: number) => plural(n, "operação", "operações");
const tone = (x: number) => (x > 0 ? "b3-good" : x < 0 ? "b3-bad" : undefined);

interface Past {
  rules: Array<{ method: string; old: { trades: number; total: number } | null }>;
}

export function B3Home() {
  const { view, live, offline, ask } = useFeed();
  const [past, again] = useAnswer<Past | { empty: true }>("/b3/scalp/diario");
  useEffect(() => {
    document.title = "Beebots B3";
  }, []);
  if (view === "login")
    return (
      <main className="b3">
        <Login
          onDone={() => {
            void ask();
            again();
          }}
        />
      </main>
    );
  const old = past.kind === "ok" && "rules" in past.data ? past.data.rules : [];
  return (
    <main className="b3">
      <Head tab="inicio" onLeft={view === "data" ? () => void ask() : undefined} />
      {offline && (
        <p className="b3-warning" role="alert">
          ■ Sem conexão com o Beebots B3. Abra o atalho Beebots B3.
        </p>
      )}
      {live && (
        <section>
          <h2>Direção provável do dia</h2>
          <div className="b3-hive">
            {live.stats.map((x) => (
              <Direction key={x.asset} asset={x.asset} o={x.outlook} />
            ))}
          </div>
          <p className="b3-lead">
            É a conta dos dias antigos parecidos com hoje, e não um sinal de entrada. Os números completos estão em <a href="#/b3/estatisticas">Estatísticas</a>.
          </p>
        </section>
      )}
      {live && <Newsroom r={live.room} c={live.critic} />}
      {live && <Abroad n={live.night} />}
      {live && <Hive t={live.team} s={live.signals} news={live.news} night={live.night} old={old} />}
      {live && <Gold g={live.gold} />}
      <footer className="b3-muted">Dinheiro fictício. Este programa não envia ordens.</footer>
    </main>
  );
}

function Hive({ t, s, news, night, old }: { t: TeamView; s: Signals; news: NewsView; night: NightView; old: Past["rules"] }) {
  const cards = (training: boolean) =>
    t.bees.filter((b) => b.training === training).map((b) => <Bee key={b.method} b={b} from={t.from} s={s} old={old.find((x) => x.method === b.method)?.old ?? null} />);
  const practice = t.bees.filter((b) => b.training && b.today.trades > 0);
  const facts: Array<[string, string, string]> = [
    ["Hoje", gain(t.today), `meta: ${plain(t.goal)} ou mais`],
    ["Saldo", gain(t.balance), `desde ${date(t.from)}, com custos`],
    ["Operações", number(t.trades), t.trades ? `${number((100 * t.wins) / t.trades)}% com lucro` : "nenhuma encerrada"],
    ["Média por dia operado", t.sessions ? gain(t.balance / t.sessions) : "—", `${number(t.reached)} de ${plural(t.sessions, "dia", "dias")} na meta`],
    ["Pior dia", t.sessions ? gain(t.worst) : "—", `maior queda: ${plain(t.fall)}`],
    ["Risco livre hoje", plain(t.room), `de ${plain(t.limits.day)}`],
  ];
  return (
    <>
      <h2>O time do mini índice e do mini dólar</h2>
      <p className="b3-lead">
        O time do <a href="#ouro" onClick={(e) => (e.preventDefault(), document.getElementById("ouro")?.scrollIntoView())}>ouro</a> tem a própria conta, no fim desta página.
      </p>
      <ul className="b3-feed">
        {s.assets.map((a) => (
          <li key={a.asset}>
            <strong>{NAME[a.asset]}:</strong> {a.gray ? `■ ${a.gray}` : "● Ao vivo"}
          </li>
        ))}
      </ul>
      {[t.error, s.error, news.warning, ...s.assets.map((a) => a.note && `${a.asset}: ${a.note}`)].map(
        (x) =>
          x && (
            <p key={x} className="b3-warning" role="alert">
              ■ {x}
            </p>
          ),
      )}
      <NewsLine n={news} />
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
      {t.rehearsal.trades > 0 && (
        <p className="b3-lead">
          Ensaio antes de {date(t.from)}, fora do saldo: {trades(t.rehearsal.trades)}, {gain(t.rehearsal.balance)}.
        </p>
      )}
      <div className="b3-hive">{cards(false)}</div>
      <Latest bees={t.bees} />
      <h2>Em treino</h2>
      <p className="b3-lead">
        Seguem regras em observação: juntas, devem dar cerca de 14 operações por dia, além das 2 do time. Ioiô e Bailarina seguem métodos públicos que ganharam em dezembro de 2026, mas perdem nos anos antigos. A Gangorra só anota se a leitura do estocástico, achada na página Indicadores, era sorte. A Coruja segue a noite do S&P 500 e tem conta e limite próprios. O dinheiro delas não entra na conta do time.
        {practice.length > 0 && ` Hoje: ${trades(practice.reduce((a, b) => a + b.today.trades, 0))}, ${gain(practice.reduce((a, b) => a + b.today.reais, 0))}.`}
      </p>
      <div className="b3-hive">
        {cards(true)}
        <Owl b={night.bee} />
      </div>
      <details>
        <summary>Limites que os agentes nunca mudam, e o que esperar da meta</summary>
        <p className="b3-lead">
          Cada entrada usa de 1 a {t.limits.contracts} contratos: quantos couberem em {plain(t.limits.risk)} de risco até o stop, e pelo menos 1. O time para quando a perda do dia, somada ao risco das posições abertas, chegaria a {plain(t.limits.day)}. Se o preço saltar o stop, a perda pode
          passar um pouco disso. Cada agente para no dia depois de {t.limits.stops} stops seguidos, e larga de vez a regra que cair demais. Ninguém entra de 5 minutos antes a 15 minutos depois do IPCA, do IPCA-15, do PIB e do emprego e da inflação dos EUA, nem até 1 hora depois da decisão do Fed.
        </p>
        <p className="b3-lead">Nos anos antigos, com esses limites, o time rendeu em média R$ 190 por dia e passou de R$ 500 em 3 de cada 10 dias. Em dezembro de 2026, perdeu. Nada está provado em dias novos.</p>
      </details>
    </>
  );
}

const when = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function NewsLine({ n }: { n: NewsView }) {
  const today = n.today.map((x) => (x.at === null ? `${x.name} (depois do fechamento, sem pausa)` : `${x.name} às ${clock.format(x.at)}`));
  return (
    <p className="b3-lead">
      {n.now && <strong>‖ Pausa por notícia até {clock.format(n.now.until)}: {n.now.name}. Ninguém entra; quem está em operação continua com o stop. </strong>}
      {today.length ? `Notícias de hoje: ${today.join(", ")}.` : n.next && `Sem pausa por notícia hoje. Próxima: ${n.next.name}, ${when.format(n.next.at)}.`}
    </p>
  );
}

function status(b: BeeView, now: number | null | undefined, gray: string | null): string {
  if (b.position) {
    const p = b.position;
    return `${p.side > 0 ? "▲ Comprada" : "▼ Vendida"} · ${contracts(p.contracts)} desde ${clock.format(p.signalAt)}${gray ? " · sem cotação agora" : now == null ? "" : ` · ${gain(now * p.contracts)} agora`}`;
  }
  if (b.retired) return `■ Aposentada em ${date(b.retired.date)}, depois de cair ${plain(b.retired.fall)} por contrato`;
  return b.stopped ? `■ Parada hoje: ${b.stopped}` : "○ Esperando sinal";
}

function Bee({ b, from, s, old }: { b: BeeView; from: string; s: Signals; old: { trades: number; total: number } | null }) {
  const signal = s.rules.find((r) => r.method === b.method)?.signal;
  const now = b.position && signal?.signalAt === b.position.signalAt ? signal.now : null;
  const gray = s.assets.find((a) => a.asset === b.asset)?.gray ?? null;
  const { account: a, rehearsal: e, position: p } = b;
  return (
    <article className={`b3-bee${p ? " b3-in" : ""}`}>
      <header>
        <BeeFace method={b.method} size={84} />
        <div>
          <h3>{beeName(b.method)}</h3>
          <p>
            {NAME[b.asset]}
            <span className="b3-muted b3-sub">{b.name}</span>
          </p>
        </div>
      </header>
      <p className="b3-badge">{status(b, now, gray)}</p>
      {p && (
        <p className="b3-muted">
          Entrada {price(b.asset, p.entry)} · stop inicial {price(b.asset, p.stop)} ({points(b.asset, (p.stop - p.entry) * p.side)})
        </p>
      )}
      <dl>
        <div>
          <dt>Hoje</dt>
          <dd className={tone(b.today.reais)}>{b.today.trades ? gain(b.today.reais) : "—"}</dd>
        </div>
        <div>
          <dt>Saldo</dt>
          <dd className={tone(a.balance)}>{a.trades ? gain(a.balance) : "—"}</dd>
        </div>
        <div>
          <dt>Acerto</dt>
          <dd>{a.trades ? `${number((100 * a.wins) / a.trades)}%` : "—"}</dd>
        </div>
      </dl>
      <p className="b3-muted">
        {a.trades ? `${trades(a.trades)}, maior queda ${plain(a.fall)}.` : `Nenhuma operação encerrada desde ${date(from)}.`}
        {e.trades > 0 && ` Ensaio: ${trades(e.trades)}, ${gain(e.balance)}.`}
        {old && ` Anos antigos, 1 contrato: ${trades(old.trades)}, ${gain(old.total)}.`}
      </p>
      {b.last.length > 0 && (
        <details>
          <summary>Últimos sinais</summary>
          <ul>
            {b.last.map((x) => (
              <li key={x.signalAt}>
                <strong>
                  {date(x.date).slice(0, 5)} {clock.format(x.signalAt)}
                </strong>{" "}
                {x.skipped ? `não entrou: ${x.skipped}` : `${x.side > 0 ? "▲" : "▼"} ${contracts(x.contracts)} · ${outcome(b.asset, x)}`}
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}

function outcome(asset: Asset, x: TradeView): string {
  if (!x.result) return "aberta";
  return x.result.why === "sem dados" ? "sem dados do fim" : `${points(asset, x.result.points)} · ${gain(x.result.reais)} · ${x.result.why}`;
}

const SHOWN = 15;
function Latest({ bees }: { bees: BeeView[] }) {
  const all = bees.filter((b) => !b.training).flatMap((b) => b.last.filter((x) => x.result && x.result.why !== "sem dados").map((x) => ({ b, x, r: x.result! })));
  const rows = all.sort((p, q) => q.r.at - p.r.at).slice(0, SHOWN);
  return (
    <>
      <h2>Últimas operações do time</h2>
      {!rows.length && <p className="b3-lead">Nenhuma ainda. Juntas, as seis regras dão cerca de 2 por dia, com o mercado aberto e o leitor ligado.</p>}
      {rows.length > 0 && (
        <Table head={["Agente", "Operação", "Entrada", "Saída", "Pontos", "Bruto", "Com custos"]}>
          {rows.map(({ b, x, r }) => (
            <tr key={`${b.method}${x.signalAt}`} className="b3-row">
              <th scope="row" className="b3-name">
                <span className="b3-who">
                  <BeeFace method={b.method} size={36} />
                  <span>
                    {beeName(b.method)}
                    <span className="b3-muted b3-sub">
                      {date(x.date)}
                      {x.example && " · ensaio"}
                    </span>
                  </span>
                </span>
              </th>
              <Num label="Operação">
                {x.side > 0 ? "▲ Compra" : "▼ Venda"}
                <span className="b3-muted b3-sub">
                  {contracts(x.contracts)} de {b.asset}
                </span>
              </Num>
              <Num label="Entrada">
                {price(b.asset, x.entry!)}
                <span className="b3-muted b3-sub">{clock.format(x.signalAt)}</span>
              </Num>
              <Num label="Saída">
                {price(b.asset, r.price)}
                <span className="b3-muted b3-sub">
                  {clock.format(r.at)} · {r.why}
                </span>
              </Num>
              <Num label="Pontos">{points(b.asset, r.points).replace(" pontos", "")}</Num>
              <Num label="Bruto">{gain(r.gross)}</Num>
              <Num label="Com custos">
                <strong className={tone(r.reais)}>{gain(r.reais)}</strong>
              </Num>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
