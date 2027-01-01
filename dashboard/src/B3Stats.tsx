// #/b3/estatisticas, in two views. "Ao vivo": the book, the tape and the flow of the day. "Probabilidades": how often each
// thing happened. Signals are only those of the frozen rules; everything else describes and says so.
import { useEffect, useState, type ReactNode } from "react";
import { Bars, net } from "./B3Bars";
import { Direction } from "./B3Direction";
import { useFeed, type B3Snapshot, type PressureView, type StatsView } from "./B3Feed";
import { ByPrice, DayFlow, useFlow } from "./B3Flow";
import { Card, state } from "./B3Live";
import { Abroad, Brokers, DayOdds, Gaps, Hours, Reactions, ReadingOdds, type Report } from "./B3Odds";
import { hour, chance, Choice, digits, Head, Login, NAME, Num, number, pct, signed, Table, useAnswer, type Asset } from "./B3Shell";
import { Ladder, LiveBrokers, Times, Waiting } from "./B3Tape";
import { BRASILIA, HERE, shifted } from "./b3Time";

type View = "vivo" | "chances";
const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, hour: "2-digit", minute: "2-digit" });
/** The hour in Brasília, as in the study. */
const hourOf = (at: number) => new Date(shifted(at, BRASILIA)).getUTCHours();

export function B3Stats() {
  const { view, live, offline, ask } = useFeed();
  const [asset, setAsset] = useState<Asset>("WIN");
  const [picked, setPicked] = useState<View | null>(null);
  const [answer, again] = useAnswer<Report>(`/b3/stats/${asset}`);
  const ready = live?.reader.connected;
  // Without a reader there is nothing live to see: start on the odds. Once shown, only the owner changes it.
  useEffect(() => {
    if (ready !== undefined) setPicked((p) => p ?? (ready ? "vivo" : "chances"));
  }, [ready]);
  useEffect(() => {
    document.title = "Beebots B3 · Estatísticas";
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
  const shown = picked ?? "chances";
  const now = live?.stats.find((x) => x.asset === asset);
  const quote = live?.assets.find((a) => a.root === asset);
  const last = quote?.last ?? null;
  const r = answer.kind === "ok" && answer.data.asset === asset ? answer.data : null;
  return (
    <main className="b3 b3-wide">
      <Head tab="estatisticas" onLeft={view === "data" ? () => void ask() : undefined} />
      {offline && (
        <p className="b3-warning" role="alert">
          ■ Sem conexão com o Beebots B3. Abra o atalho Beebots B3.
        </p>
      )}
      <div className="b3-bar">
        <Choice label="Ativo" options={[["WIN", NAME.WIN], ["WDO", NAME.WDO]]} value={asset} onChange={setAsset} />
        <Choice label="O que ver" options={[["vivo", "Ao vivo"], ["chances", "Probabilidades"]]} value={shown} onChange={setPicked} />
        {quote && (
          <p>
            <strong>{last === null ? "—" : number(last, digits(asset))}</strong> <span className="b3-muted">{quote.symbol ?? "sem contrato"}</span>
          </p>
        )}
      </div>
      {live && now && shown === "vivo" && <Now s={now} live={live} asset={asset} last={last} odds={r?.odds ?? null} kept={r?.readings ?? null} />}
      {shown === "chances" && (
        <>
          <p className="b3-lead">Quantas vezes cada coisa aconteceu em dias parecidos. Perto de 50% é cara ou coroa. Serve para a sua análise; nada aqui manda comprar ou vender.</p>
          <div className="b3-board">
            {now && (
              <div className="b3-span">
                <Direction asset={asset} o={now.outlook} />
              </div>
            )}
            {r && (
              <>
                <DayOdds r={r} o={now?.outlook ?? null} />
                <Reactions o={r.odds} asset={asset} />
                <ReadingOdds o={r.readings} asset={asset} />
                <Hours r={r} last={last} now={live && quote?.state !== "closed" ? hourOf(live.now) : null} />
                <div className="b3-stack">
                  <Abroad r={r} />
                  <Gaps r={r} />
                </div>
                <Brokers b={r.brokers} />
              </>
            )}
          </div>
          {answer.kind === "offline" && (
            <p className="b3-warning" role="alert">
              ■ As estatísticas não carregaram. <button onClick={again}>Tentar de novo</button>
            </p>
          )}
        </>
      )}
      <footer className="b3-muted">Somente consulta. Este programa não envia ordens.</footer>
    </main>
  );
}

function Now({ s, live, asset, last, odds, kept }: { s: StatsView; live: B3Snapshot; asset: Asset; last: number | null; odds: Report["odds"] | null; kept: Report["readings"] | null }) {
  const { pressure: p, tape: t } = s;
  const known = p.day.buy + p.day.sell > 0;
  const flow = useFlow(asset, known);
  const d = digits(asset);
  const source = live.reader.connected && live.reader.mt5 === "ok";
  const feeds: Array<[string, boolean, string]> = [
    ["Cotação", source && last !== null, "MT5 ou ProfitDLL"],
    ["Agressão", known && !p.gray, "MT5 ou ProfitDLL"],
    ["Book", t.book !== null, "MT5 ou ProfitDLL"],
    ["Fita", !t.gray && t.orders.length > 0, "MT5 ou ProfitDLL"],
    ["Corretoras", !t.gray && t.brokers !== null, "só ProfitDLL"],
  ];
  return (
    <>
      <ul className="b3-chips" aria-label="O que está chegando agora">
        {feeds.map(([name, on, from]) => (
          <li key={name} className={on ? "b3-on" : undefined}>
            {on ? "●" : "○"} {name} <span>{on ? "chegando" : `(${from})`}</span>
          </li>
        ))}
      </ul>
      {!source && (
        <p className="b3-lead">
          Tudo pronto, esperando a fonte. Abra o MetaTrader 5 ou a ProfitDLL e o atalho Beebots B3: o book, a fita e os gráficos se enchem sozinhos.
        </p>
      )}
      {p.coverage !== null && (p.coverage < 0.9 || p.coverage > 1.1) && <p className="b3-warning">■ Os agressores recebidos somam {pct(p.coverage)} dos contratos negociados hoje. Leia estes números com reserva.</p>}
      <Tiles s={s} d={d} />
      <div className="b3-desk">
        <div>
          {flow ? <DayFlow f={flow} asset={asset} /> : <Panel title="Preço e saldo dos agressores, minuto a minuto">{<Waiting>{p.gray ?? "Carregando"}</Waiting>}</Panel>}
          {p.blocks.length > 0 && <Bars blocks={p.blocks} />}
          {flow && <ByPrice f={flow} asset={asset} last={last} />}
        </div>
        <div className="b3-side">
          <Ladder t={t} asset={asset} last={last} />
          <Times t={t} asset={asset} />
          <Readings s={s} kept={kept} />
          <LiveBrokers t={t} />
        </div>
      </div>
      <h2>Sinais e reações</h2>
      <div className="b3-board">
        <Signals live={live} asset={asset} />
        <Moves p={p} odds={odds} d={d} />
      </div>
    </>
  );
}

export const Panel = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="b3-panel">
    <h3>{title}</h3>
    {children}
  </section>
);

/** Two sides of a whole, named in words as well. */
function Split({ buy }: { buy: number }) {
  return (
    <>
      <span className="b3-track b3-duel" aria-hidden>
        <i className="b3-buy" style={{ width: `${100 * buy}%` }} />
        <i className="b3-sell" style={{ width: `${100 * (1 - buy)}%` }} />
      </span>
      <span className="b3-ends">
        <span>{pct(buy)} compra</span>
        <span>{pct(1 - buy)} venda</span>
      </span>
    </>
  );
}

export function Tiles({ s, d }: { s: StatsView; d: number }) {
  const { outlook: o, pressure: p, tape: t } = s;
  const all = (x: { buy: number; sell: number }) => x.buy + x.sell;
  const tiles: Array<[string, ReactNode, string]> = [
    [
      "Direção provável do dia",
      <strong key="v">{o?.day ? `${o.side === 1 ? "▲ Alta" : "▼ Baixa"} ${chance(o.day.share)}` : "○ Sem direção"}</strong>,
      o?.rest ? `daqui em diante: ${pct(o.rest.share)}${Math.abs(o.rest.share - 0.5) <= 0.06 ? ", quase cara ou coroa" : " dos dias"}` : o ? "perto demais do fechamento anterior" : `aparece às ${hour("09:30")}, com cotação`,
    ],
    ["Agressão, 5 minutos", p.five && all(p.five) ? <Split key="v" buy={p.five.buy / all(p.five)} /> : <strong key="v">—</strong>, p.five ? `preço andou ${signed(p.five.points, d)} pontos` : (p.gray ?? "sem dados")],
    ["Agressão, hoje", all(p.day) ? <Split key="v" buy={p.day.buy / all(p.day)} /> : <strong key="v">—</strong>, all(p.day) ? net(p.day.buy - p.day.sell) : "nada recebido"],
    ["Book perto do preço", t.book ? <Split key="v" buy={t.book.buy} /> : <strong key="v">—</strong>, t.book ? `5 melhores preços; diferença de ${number(t.book.spread, d)}` : (t.gray ?? "sem book agora")],
    ["Ritmo da fita", <strong key="v">{t.gray ? "—" : number(t.pace.minute)}</strong>, t.gray ?? (t.pace.usual === null ? "contratos no último minuto" : `contratos no último minuto; comum: ${number(t.pace.usual)}`)],
  ];
  return (
    <dl className="b3-tiles">
      {tiles.map(([label, value, under]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
          <dd className="b3-muted">{under}</dd>
        </div>
      ))}
    </dl>
  );
}

function Signals({ live, asset }: { live: B3Snapshot; asset: Asset }) {
  const rules = live.signals.rules.filter((r) => r.asset === asset && !r.watch);
  const gray = live.signals.assets.find((a) => a.asset === asset)?.gray ?? null;
  const open = rules.filter((r) => r.signal && !r.signal.result);
  return (
    <section className="b3-panel">
      <h3>Sinais das regras</h3>
      <p className="b3-lead">Os únicos sinais de compra ou venda desta página. São regras candidatas, ainda sem prova.</p>
      {open.map((r) => (
        <Card key={r.method} r={r} x={r.signal!} now={live.now} gray={gray} record={undefined} />
      ))}
      {!rules.length && <Waiting>Nenhuma regra do time acompanha este ativo{asset === "WDO" && ": as do mini dólar estão em treino"}</Waiting>}
      <ul className="b3-list">
        {rules.filter((r) => !open.includes(r)).map((r) => (
          <li key={r.method}>
            <strong>{r.name}</strong>
            <span className="b3-muted">{state(r, gray)}</span>
          </li>
        ))}
      </ul>
      <p>
        <a href="#/b3/scalper">Ver todos os sinais</a>
      </p>
    </section>
  );
}

const WAY = { "1": "▲ compra", "-1": "▼ venda", "0": "○ sem lado" } as const;

function Readings({ s, kept }: { s: StatsView; kept: Report["readings"] | null }) {
  const { gray, readings } = s.tape;
  const ready = kept !== null && kept.sessions >= kept.enough;
  const past = (id: string) => (ready ? kept.rows.find((x) => x.kind === id)?.after[5] : null);
  return (
    <section className="b3-panel">
      <h3>Leituras do book e da fita</h3>
      <p className="b3-lead">O que chama a atenção agora. Descreve, não prevê.{kept && !ready && ` Cada leitura é gravada com o que o preço fez depois: ${kept.sessions} de ${kept.enough} pregões.`}</p>
      {gray && <Waiting>{gray}</Waiting>}
      {!gray && !readings.length && <Waiting>Nada fora do comum agora</Waiting>}
      <ul className="b3-list">
        {readings.map((r) => (
          <li key={`${r.id}${r.side}`}>
            <strong>
              {r.name} · {WAY[r.side]}
            </strong>
            <span className="b3-muted">
              {r.text}
              {past(r.id) && ` No passado, em 5 min, o preço foi para esse lado em ${pct(past(r.id)!.share)}${past(r.id)!.beyondLuck ? "" : ": dentro do acaso"}.`}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const NEWEST = 4;

function Moves({ p, odds, d }: { p: PressureView; odds: Report["odds"] | null; d: number }) {
  const usual = (kind: string, m: 5 | 15) => {
    const a = odds?.rows.find((x) => x.kind === kind)?.after[m];
    return a ? pct(a.share) : null;
  };
  const beyond = odds?.rows.some((x) => Object.values(x.after).some((a) => a?.beyondLuck));
  return (
    <section className="b3-panel">
      <h3>Reações vistas hoje</h3>
      <p className="b3-lead">O lado é o que a reação sugere.{odds && (beyond ? " No passado, só algumas se afastaram de cara ou coroa." : " No passado, nenhuma se afastou de cara ou coroa.")}</p>
      {!p.moves.length && <Waiting>{p.gray ?? `Nenhuma até agora. Elas começam a aparecer às ${hour("09:30")}`}</Waiting>}
      <ul className="b3-list">
        {p.moves.slice(0, NEWEST).map((m) => (
          <li key={`${m.kind}${m.at}`}>
            <strong>
              {clock.format(m.at)} · {m.name} · {m.side > 0 ? "▲ alta" : "▼ baixa"}
            </strong>
            <span className="b3-muted">
              Em 5 min: {m.after[5] === null ? "esperando" : `${signed(m.after[5], d)} pontos`}.{usual(m.kind, 5) && ` No passado acertou ${usual(m.kind, 5)}.`}
            </span>
          </li>
        ))}
      </ul>
      {p.moves.length > 0 && (
        <details>
          <summary>Ver as {p.moves.length} últimas em tabela</summary>
          <Table head={["Reação", "Hora", "Lado", "No passado, 5 min", "No passado, 15 min", "Hoje, 5 min", "Hoje, 15 min"]} caption="No passado: em quantos por cento das vezes o preço foi para esse lado. Hoje: pontos a favor (+) ou contra (−).">
            {p.moves.map((m) => (
              <tr key={`${m.kind}${m.at}`} className="b3-row">
                <th scope="row" className="b3-name">
                  {m.name}
                </th>
                <Num label="Hora">{clock.format(m.at)}</Num>
                <Num label="Lado">{m.side > 0 ? "▲ alta" : "▼ baixa"}</Num>
                {([5, 15] as const).map((x) => (
                  <Num key={x} label={`No passado, ${x} min`}>
                    {usual(m.kind, x) ?? "—"}
                  </Num>
                ))}
                {([5, 15] as const).map((x) => (
                  <Num key={x} label={`Hoje, ${x} min`}>
                    {m.after[x] === null ? "esperando" : signed(m.after[x], d)}
                  </Num>
                ))}
              </tr>
            ))}
          </Table>
        </details>
      )}
    </section>
  );
}
