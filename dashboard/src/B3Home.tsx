// #/b3, the first page: the team of bees, what each one is doing now, its trades and its account. All of it is made-up
// money: the page has no way to send an order. A result in progress is shown only with a live quote.
import { useEffect, type ReactNode } from "react";
import { BeeFace, beeName } from "./B3Bee";
import { DirectionBrief } from "./B3Direction";
import { ForexBrief, forexStatus, forexTerms } from "./B3Forex";
import { GoldBrief, goldStatus } from "./B3Gold";
import { indexOf } from "../../src/b3/indices/markets.js";
import { move } from "./B3Markets";
import { Card, POINT } from "./B3Live";
import { NewsBrief, NewsStop } from "./B3Newsroom";
import { AbroadBrief, Owl, OWL, owlStatus } from "./B3Night";
import { Followed } from "./B3Suggested";
import { useFeed, type B3Snapshot, type BeeView, type NewsView, type NightView, type Signals, type TeamView, type TradeView } from "./B3Feed";
import { date, Head, Login, money, NAME, Num, number, Table, useAnswer, type Asset } from "./B3Shell";
import { activeFirst, turnText } from "./b3Front";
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
  rules: Array<{ method: string; trades: number; total: number; old: { trades: number; total: number } | null }>;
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
  return (
    <main className="b3">
      <Head tab="inicio" onLeft={view === "data" ? () => void ask() : undefined} />
      {offline && (
        <p className="b3-warning" role="alert">
          ■ Sem conexão com o Beebots B3. Abra o atalho Beebots B3.
        </p>
      )}
      {live && <Front live={live} records={past.kind === "ok" && "rules" in past.data ? past.data.rules : []} />}
      <footer className="b3-muted">Dinheiro fictício. Este programa não envia ordens.</footer>
    </main>
  );
}

function Front({ live, records }: { live: B3Snapshot; records: Past["rules"] }) {
  const { team: t, signals: s, news, night, gold, forex, indices } = live;
  const care = [news.warning, ...s.assets.map((a) => a.note && `${a.asset}: ${a.note}`)].filter((x): x is string => !!x);
  const old = (b: BeeView) => records.find((x) => x.method === b.method)?.old ?? null;
  return (
    <>
      {[t.error, s.error].map(
        (x) =>
          x && (
            <p key={x} className="b3-warning" role="alert">
              ■ {x}
            </p>
          ),
      )}
      <NewsStop r={live.room} />
      <Followed list={live.suggested} />
      <Summary t={t} s={s} turn={turnText(live.turns, live.now)} />
      <NewsLine n={news} />
      <Care items={care} />
      <div className="b3-front">
        <Doing live={live} records={records} />
        <article className="b3-panel">
          <h2>Direção provável do dia</h2>
          {live.stats.map((x) => (
            <DirectionBrief key={x.asset} asset={x.asset} o={x.outlook} />
          ))}
          <p className="b3-muted">
            Descreve o dia, não é sinal de entrada. <a href="#/b3/estatisticas">Ver as estatísticas</a>
          </p>
        </article>
      </div>
      <h2>O time do mini índice e do mini dólar</h2>
      <ul className="b3-feed">
        <li>Média por dia operado: {t.sessions ? gain(t.balance / t.sessions) : "—"}</li>
        <li>
          Dias na meta: {number(t.reached)} de {number(t.sessions)}
        </li>
        <li>Pior dia: {t.sessions ? gain(t.worst) : "—"}</li>
        <li>Maior queda: {plain(t.fall)}</li>
      </ul>
      <div className="b3-hive">
        {t.bees
          .filter((b) => !b.training)
          .map((b) => (
            <article key={b.method} className={`b3-bee${b.position ? " b3-in" : ""}`}>
              <header>
                <BeeFace method={b.method} size={64} />
                <div>
                  <h3>{beeName(b.method)}</h3>
                  <p>
                    {NAME[b.asset]}
                    <span className="b3-muted b3-sub">{b.name}</span>
                  </p>
                </div>
              </header>
              <Bee b={b} from={t.from} s={s} old={old(b)} />
            </article>
          ))}
      </div>
      <Latest bees={t.bees} />
      <Practice t={t} s={s} owl={night.bee} old={old} />
      <div className="b3-trio">
        <article className="b3-panel">
          <h2>Notícias</h2>
          <NewsBrief r={live.room} />
          <a href="#/b3/noticias">Ver todas as notícias</a>
        </article>
        <article className="b3-panel">
          <h2>Lá fora</h2>
          <AbroadBrief n={night} />
          <a href="#/b3/exterior">Ver o que influencia a bolsa</a>
          <a href="#/b3/mercados">Ver as bolsas do mundo</a>
        </article>
        <article className="b3-panel">
          <h2>Ouro (XAUUSD)</h2>
          <GoldBrief g={gold} />
          <a href="#/b3/ouro">Ver a conta e as abelhas do ouro</a>
        </article>
        <article className="b3-panel">
          <h2>Forex</h2>
          <ForexBrief f={forex} />
          <a href="#/b3/forex">Ver a equipe, os pares e a calculadora</a>
        </article>
        <article className="b3-panel">
          <h2>EUA e índices</h2>
          <ul className="b3-feed">
            {indices.markets.map((m) => (
              <li key={m.id}>
                <strong>{m.name}</strong> {m.price === null ? "sem preço agora" : `${number(m.price, m.digits)} · ${move(m.change)}`}
              </li>
            ))}
          </ul>
          <p className="b3-muted">{indices.error ?? indices.gray ?? "Trampolim compra quedas fortes de poucos dias, com dinheiro fictício."}</p>
          <a href="#/admin/indices">Abrir o painel dos EUA e dos índices</a>
        </article>
      </div>
      <Limits t={t} />
    </>
  );
}

/** The result of the day against the goal, what can still be lost, and how long until the market opens or closes. */
function Summary({ t, s, turn }: { t: TeamView; s: Signals; turn: ReturnType<typeof turnText> }) {
  const inTrade = t.bees.filter((b) => !b.training && b.position);
  const open = inTrade.map((b) => nowOf(b, s));
  const known = open.filter((x) => x !== null);
  const tiles: Array<[string, string, string, string?]> = [
    ["Resultado de hoje", gain(t.today), t.today >= t.goal ? `★ meta de ${plain(t.goal)} batida` : `meta: ${plain(t.goal)}, faltam ${plain(t.goal - t.today)}`, tone(t.today)],
    ["Risco livre hoje", plain(t.room), `de ${plain(t.limits.day)} que o time pode perder no dia`],
    ["Saldo", gain(t.balance), t.trades ? `${trades(t.trades)} desde ${date(t.from)}, ${number((100 * t.wins) / t.trades)}% com lucro` : `nenhuma operação encerrada desde ${date(t.from)}`, tone(t.balance)],
    [turn.label, turn.value, turn.under],
  ];
  return (
    <>
      <dl className="b3-tiles b3-top">
        {tiles.map(([label, value, under, color]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <strong className={color}>{value}</strong>
              <span className="b3-muted b3-sub">{under}</span>
              {label === "Resultado de hoje" && (
                <>
                  <span className="b3-goal" aria-hidden="true">
                    <i style={{ width: `${100 * Math.min(1, Math.max(0, t.today / t.goal))}%` }} />
                  </span>
                  {inTrade.length > 0 && <span className="b3-muted b3-sub">{known.length === open.length ? `mais ${gain(known.reduce((a, b) => a + b, 0))} em aberto` : "e há operação aberta sem cotação agora"}</span>}
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {t.rehearsal.trades > 0 && (
        <p className="b3-lead">
          Ensaio antes de {date(t.from)}, fora do saldo: {trades(t.rehearsal.trades)}, {gain(t.rehearsal.balance)}.
        </p>
      )}
    </>
  );
}

function Care({ items }: { items: string[] }) {
  if (!items.length) return null;
  if (items.length === 1) return <p className="b3-care-line">■ {items[0]}</p>;
  return (
    <details className="b3-care-line">
      <summary>■ {number(items.length)} avisos de manutenção</summary>
      <ul>
        {items.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    </details>
  );
}

const signalOf = (b: BeeView, s: Signals) => {
  const x = s.rules.find((r) => r.method === b.method)?.signal;
  return x && b.position && x.signalAt === b.position.signalAt ? x : null;
};
/** Of all its contracts, with costs. */
const nowOf = (b: BeeView, s: Signals) => {
  const now = signalOf(b, s)?.now;
  return b.position && now != null ? now * b.position.contracts : null;
};
interface Held {
  method: string;
  /** When a bee can hold more than one. */
  key?: string;
  what: string;
  now: number | null;
  terms: string;
  aside?: string;
}
function doingOf({ team, signals: s, night, gold, forex, indices }: B3Snapshot): Held[] {
  const ends = (a: Asset, p: NonNullable<BeeView["position"]>, at: number) => {
    const n = (at - p.entry) * p.side;
    return `${price(a, at)} (${points(a, n)}, ${money(n * POINT[a] * p.contracts)} bruto)`;
  };
  const rows: Held[] = team.bees
    .filter((b) => b.position)
    .sort((a, b) => Number(a.training) - Number(b.training))
    .map((b) => {
      const p = b.position!;
      const x = signalOf(b, s);
      return {
        method: b.method,
        what: `${p.side > 0 ? "▲ Comprada" : "▼ Vendida"} em ${contracts(p.contracts)} de ${b.asset} desde ${clock.format(p.signalAt)}`,
        now: nowOf(b, s),
        terms: `Entrada ${price(b.asset, p.entry)} · stop inicial ${ends(b.asset, p, p.stop)}${x ? ` · ${x.target === null ? "sem alvo: sai no fim do pregão" : `alvo ${ends(b.asset, p, x.target)}`}` : ""}`,
        aside: b.training ? "em treino" : undefined,
      };
    });
  const o = night.bee.position;
  if (o) rows.push({ method: OWL.method, what: owlStatus(night.bee).split(" · ").slice(0, 2).join(" · "), now: o.now, terms: `Entrada ${price("WDO", o.entry!)} · stop ${price("WDO", o.stop!)} · ${money(o.atStop)} se bater no stop`, aside: "em treino" });
  for (const b of gold.bees) if (b.position) rows.push({ method: b.rule, what: goldStatus(b).split(" · ").slice(0, 2).join(" · "), now: b.position.now, terms: `Ouro a US$ ${number(b.position.entry, 2)} · stop US$ ${number(b.position.stop, 2)} · ${money(b.position.atStop)} se bater no stop`, aside: "conta do ouro" });
  for (const b of forex.bees) for (const p of b.positions) rows.push({ method: b.rule, key: `${b.rule}${p.pair}`, what: forexStatus(p).split(" · ").slice(0, 2).join(" · "), now: p.now, terms: forexTerms(p), aside: "conta do forex" });
  for (const b of indices.bees) for (const p of b.positions) rows.push({ method: b.rule, key: `${b.rule}${p.market}`, what: `${p.side > 0 ? "▲ Comprada" : "▼ Vendida"} em ${indexOf(p.market).name} desde ${clock.format(p.signalAt)}`, now: p.now, terms: `Entrada ${number(p.entry, indexOf(p.market).digits)} · stop ${number(p.stop, indexOf(p.market).digits)} · ${money(p.atStop)} se bater no stop`, aside: "conta dos índices" });
  return rows;
}

/** The fresh signals and the open trades. */
function Doing({ live, records }: { live: B3Snapshot; records: Past["rules"] }) {
  const { signals: s, now, turns } = live;
  const fresh = s.rules.filter((r) => !r.watch && r.signal?.invite && !r.signal.result);
  const rows = doingOf(live);
  return (
    <article className="b3-panel">
      <h2>Agora</h2>
      <ul className="b3-feed">
        {s.assets.map((a) => (
          <li key={a.asset}>
            {a.asset === "WIN" ? "Mini índice" : "Mini dólar"}: {a.gray ? `■ ${a.gray}` : "● Ao vivo"}
          </li>
        ))}
      </ul>
      <div aria-live="polite">
        {fresh.map((r) => (
          <Card key={`${r.method}${r.signal!.signalAt}`} r={r} x={r.signal!} now={now} gray={s.assets.find((a) => a.asset === r.asset)?.gray ?? null} record={records.find((p) => p.method === r.method)} />
        ))}
      </div>
      {rows.length > 0 && (
        <ul className="b3-few">
          {rows.map((x) => (
            <li key={x.key ?? x.method}>
              <BeeFace method={x.method} size={48} />
              <span>
                <strong>{beeName(x.method)}</strong>
                {x.aside && <span className="b3-muted"> · {x.aside}</span>}
                <span className="b3-sub">{x.what}</span>
                <span className="b3-muted b3-sub">{x.terms}</span>
              </span>
              <strong className={x.now === null ? "b3-muted" : tone(x.now)}>{x.now === null ? "sem cotação" : gain(x.now)}</strong>
            </li>
          ))}
        </ul>
      )}
      {!rows.length && !fresh.length && <p>○ Nenhuma operação aberta e nenhum sinal novo. {turns.WIN.open || turns.WDO.open ? "O time costuma dar 1 ou 2 sinais por dia." : "A B3 está fechada."}</p>}
      <a href="#/b3/scalper">Ver todos os sinais</a>
    </article>
  );
}

/** One line for each bee in training; it opens to show the rest. */
function Practice({ t, s, owl, old }: { t: TeamView; s: Signals; owl: NightView["bee"]; old: (b: BeeView) => { trades: number; total: number } | null }) {
  const bees = activeFirst(t.bees.filter((b) => b.training));
  const traded = bees.filter((b) => b.today.trades > 0);
  const night = (
    <Mini key={OWL.method} method={OWL.method} asset="WDO" on={!!owl.position} status={owlStatus(owl)} value={owl.position?.now ?? null}>
      <p className="b3-muted">{OWL.name}</p>
      <Owl b={owl} />
    </Mini>
  );
  return (
    <section>
      <h2>Em treino</h2>
      <p className="b3-lead">
        {traded.length ? `Hoje: ${trades(traded.reduce((a, b) => a + b.today.trades, 0))}, ${gain(traded.reduce((a, b) => a + b.today.reais, 0))}. ` : ""}O dinheiro delas não entra na conta do time. Clique em uma para ver a regra e os sinais.
      </p>
      <div className="b3-trainees">
        {owl.position && night}
        {bees.map((b) => (
          <Mini key={b.method} method={b.method} asset={b.asset} on={!!b.position} status={status(b, null, null)} value={b.position ? nowOf(b, s) : b.today.trades ? b.today.reais : null}>
            <p className="b3-muted">{b.name}</p>
            <Bee b={b} from={t.from} s={s} old={old(b)} />
          </Mini>
        ))}
        {!owl.position && night}
      </div>
      <details>
        <summary>De onde vieram as abelhas em treino</summary>
        <p className="b3-lead">
          Seguem regras em observação: juntas, devem dar cerca de 11 operações por dia, além de 1 ou 2 do time. Trovão, Serena e Pico, do mini dólar, saíram do time porque não passaram na prova de 2014 a 2018. Ioiô e Bailarina seguem métodos públicos que ganharam em dezembro de 2026, mas perdem nos anos antigos. A Timoneira segue a nossa estratégia própria, que soma 13 leituras: ganhou de 2014 a 2018 e perdeu de 2021 a 2023. A Coruja segue a noite do S&P 500 e tem conta e limite próprios.
        </p>
      </details>
    </section>
  );
}

const Mini = ({ method, asset, on, status, value, children }: { method: string; asset: Asset; on: boolean; status: string; value: number | null; children: ReactNode }) => (
  <details className={`b3-trainee${on ? " b3-in" : ""}`}>
    <summary>
      <BeeFace method={method} size={36} />
      <span>
        <strong>{beeName(method)}</strong> <span className="b3-muted">{asset}</span>
        <span className="b3-muted b3-sub">{status}</span>
      </span>
      {value !== null && <strong className={tone(value)}>{gain(value)}</strong>}
    </summary>
    <div className="b3-bee">{children}</div>
  </details>
);

function Limits({ t }: { t: TeamView }) {
  return (
    <details>
      <summary>Limites que só você muda, no Painel geral, e o que esperar da meta</summary>
      <p className="b3-lead">
        Cada entrada usa {t.limits.contracts === 1 ? "1 contrato" : `de 1 a ${t.limits.contracts} contratos`}: quantos couberem em {plain(t.limits.risk)} de risco até o stop, e pelo menos 1. O time para quando a perda do dia, somada ao risco das posições abertas, chegaria a {plain(t.limits.day)}. Se o preço saltar o stop, a perda pode
        passar um pouco disso. Cada agente para no dia depois de {t.limits.stops} stops seguidos, e larga de vez a regra que cair demais. Ninguém entra de 5 minutos antes a 15 minutos depois do IPCA, do IPCA-15, do PIB e do emprego e da inflação dos EUA, nem até 1 hora depois da decisão do Fed.
      </p>
      <p className="b3-lead">Na prova de 2014 a 2018, com 1 contrato e já com custos, as três do time renderam juntas em média R$ 33 por dia, bem longe da meta. Em dezembro de 2026, perderam. Nada está provado em dias novos.</p>
    </details>
  );
}

const when = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function NewsLine({ n }: { n: NewsView }) {
  const today = n.today.map((x) => (x.at === null ? `${x.name} (depois do fechamento, sem pausa)` : `${x.name} às ${clock.format(x.at)}`));
  return (
    <p className="b3-lead">
      {n.now && <strong>‖ Pausa por notícia até {clock.format(n.now.until)}: {n.now.name}. Ninguém entra; quem está em operação continua com o stop. </strong>}
      {today.length ? `Notícias de hoje: ${today.join(", ")}.` : n.next && `Nenhuma notícia com hora marcada hoje. Próxima: ${n.next.name}, ${when.format(n.next.at)}.`}
    </p>
  );
}

function status(b: BeeView, now: number | null | undefined, gray: string | null): string {
  if (b.position) {
    const p = b.position;
    return `${p.side > 0 ? "▲ Comprada" : "▼ Vendida"} · ${contracts(p.contracts)} desde ${clock.format(p.signalAt)}${gray ? " · sem cotação agora" : now == null ? "" : ` · ${gain(now)} agora`}`;
  }
  if (b.retired?.fall === null) return `■ Aposentada em ${date(b.retired.date)}, por decisão sua`;
  if (b.retired) return `■ Aposentada em ${date(b.retired.date)}, depois de cair ${plain(b.retired.fall)} por contrato`;
  return b.stopped ? (b.stopped === "pausada por você" ? "■ Pausada por você" : `■ Parada hoje: ${b.stopped}`) : "○ Esperando sinal";
}

/** What a card says of a bee, under its face. */
function Bee({ b, from, s, old }: { b: BeeView; from: string; s: Signals; old: { trades: number; total: number } | null }) {
  const now = nowOf(b, s);
  const gray = s.assets.find((a) => a.asset === b.asset)?.gray ?? null;
  const { account: a, rehearsal: e, position: p } = b;
  return (
    <>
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
    </>
  );
}

function outcome(asset: Asset, x: TradeView): string {
  if (!x.result) return "aberta";
  return x.result.why === "sem dados" ? "sem dados do fim" : `${points(asset, x.result.points)} · ${gain(x.result.reais)} · ${x.result.why}`;
}

const [FIRST, SHOWN] = [5, 15];
function Latest({ bees }: { bees: BeeView[] }) {
  const all = bees.filter((b) => !b.training).flatMap((b) => b.last.filter((x) => x.result && x.result.why !== "sem dados").map((x) => ({ b, x, r: x.result! })));
  const rows = all.sort((p, q) => q.r.at - p.r.at).slice(0, SHOWN);
  const table = (some: typeof rows) => (
    <Table head={["Agente", "Operação", "Entrada", "Saída", "Pontos", "Bruto", "Com custos"]}>
      {some.map(({ b, x, r }) => (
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
  );
  return (
    <>
      <h2>Últimas operações do time</h2>
      {!rows.length && <p className="b3-lead">Nenhuma ainda. Juntas, as três regras dão 1 ou 2 por dia, com o mercado aberto e o leitor ligado.</p>}
      {rows.length > 0 && table(rows.slice(0, FIRST))}
      {rows.length > FIRST && (
        <details>
          <summary>Ver mais {number(rows.length - FIRST)}</summary>
          {table(rows.slice(FIRST))}
        </details>
      )}
    </>
  );
}
