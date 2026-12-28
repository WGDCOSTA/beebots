// #/b3/estatisticas: how often each thing happened, for the owner's own analysis. Counts of the past and live totals of who
// hits the market. Nothing on this page says to buy or to sell.
import { useEffect, useState } from "react";
import { Bars, net } from "./B3Bars";
import { Direction } from "./B3Direction";
import { useFeed, type AbroadSide, type After, type PressureView, type Share } from "./B3Feed";
import { chance, Choice, date, Head, hour, Login, NAME, Num, number, pct, Table, useAnswer, type Asset } from "./B3Shell";

type Size = "p" | "m" | "g";
interface Both {
  day: Share;
  rest: Share;
}
interface Odd {
  n: number;
  share: number;
  points: number;
  beyondLuck: boolean;
}
interface Report {
  asset: Asset;
  periods: [string, string];
  sizes: Array<{ id: Size; from: number; to: number | null }>;
  times: Array<{ time: string } & Record<Size, Both>>;
  abroad: Array<{ id: AbroadSide } & Both>;
  hours: Array<{ hour: number; low: number; middle: number; high: number }>;
  gaps: Array<{ upTo: number | null; share: Share }>;
  odds: { source: "diario" | "dezembro"; sessions: number; cost: number; rows: Array<{ kind: string; name: string; bet: "a favor" | "contra"; n: number; after: Record<After, Odd | null> }> };
  brokers: { sessions: number; last: string; rows: Array<{ code: number; name: string; share: number; perOrder: number; big: number; net: number }> } | null;
}

const AFTER = [1, 5, 15, 30] as const;
const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const percent = (x: number) => `${number(100 * x, 1)}%`;
const digits = (a: Asset) => (a === "WIN" ? 0 : 1);
const signed = (x: number, d: number) => (Number(x.toFixed(d)) === 0 ? number(0, d) : `${x < 0 ? "−" : "+"}${number(Math.abs(x), d)}`);
/** Reais a point, one contract. */
const POINT: Record<Asset, number> = { WIN: 0.2, WDO: 10 };
const TICK: Record<Asset, number> = { WIN: 5, WDO: 0.5 };

export function B3Stats() {
  const { view, live, offline, ask } = useFeed();
  const [asset, setAsset] = useState<Asset>("WIN");
  const [answer, again] = useAnswer<Report>(`/b3/stats/${asset}`);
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
  const now = live?.stats.find((x) => x.asset === asset);
  const r = answer.kind === "ok" && answer.data.asset === asset ? answer.data : null;
  const last = live?.assets.find((a) => a.root === asset)?.last ?? null;
  return (
    <main className="b3">
      <Head tab="estatisticas" onLeft={view === "data" ? () => void ask() : undefined} />
      {offline && (
        <p className="b3-warning" role="alert">
          ■ Sem conexão com o Beebots B3. Abra o atalho Beebots B3.
        </p>
      )}
      <div className="b3-choices">
        <Choice label="Ativo" options={[["WIN", NAME.WIN], ["WDO", NAME.WDO]]} value={asset} onChange={setAsset} />
      </div>
      <p className="b3-lead">Quantas vezes cada coisa aconteceu em dias parecidos. Perto de 50% é cara ou coroa. Serve para a sua análise; nada aqui manda comprar ou vender.</p>
      {now && (
        <>
          <h2>Direção provável do dia</h2>
          <div className="b3-hive">
            <Direction asset={asset} o={now.outlook} />
          </div>
          <Pressure p={now.pressure} asset={asset} odds={r?.odds ?? null} />
        </>
      )}
      {r && (
        <>
          <Odds o={r.odds} asset={asset} />
          <Day r={r} />
          <Hours r={r} last={last} />
          <Gaps r={r} />
          <Brokers b={r.brokers} />
        </>
      )}
      {answer.kind === "offline" && (
        <p className="b3-warning" role="alert">
          ■ As estatísticas não carregaram. <button onClick={again}>Tentar de novo</button>
        </p>
      )}
      <footer className="b3-muted">Somente consulta. Este programa não envia ordens.</footer>
    </main>
  );
}

function Pressure({ p, asset, odds }: { p: PressureView; asset: Asset; odds: Report["odds"] | null }) {
  const d = digits(asset);
  const hits = (x: { buy: number; sell: number }) => {
    const all = x.buy + x.sell;
    return all ? `${pct(x.buy / all)} compra · ${pct(x.sell / all)} venda` : "—";
  };
  const known = p.day.buy + p.day.sell > 0;
  const facts: Array<[string, string, string]> = [
    ["Últimos 5 minutos", p.five ? hits(p.five) : "—", p.five ? `${net(p.five.buy - p.five.sell)}; preço andou ${signed(p.five.points, d)} pontos` : "sem dados de agora"],
    ["Hoje", known ? hits(p.day) : "—", known ? net(p.day.buy - p.day.sell) : "nada recebido"],
  ];
  return (
    <section>
      <h2>Quem está agredindo agora</h2>
      <p className="b3-lead">
        Agredir é comprar no preço de quem vende, ou vender no preço de quem compra, sem esperar na fila. {p.until !== null && `Dados até ${clock.format(p.until)}.`}
      </p>
      {p.gray && <p className="b3-badge">■ {p.gray}</p>}
      {p.coverage !== null && (p.coverage < 0.9 || p.coverage > 1.1) && <p className="b3-warning">■ Os agressores recebidos somam {pct(p.coverage)} dos contratos negociados hoje. Leia estes números com reserva.</p>}
      {known && (
        <>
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
          <Bars blocks={p.blocks} />
          <h3>Reações vistas hoje</h3>
          {!p.moves.length && <p className="b3-lead">Nenhuma até agora. Elas começam a aparecer às 9h30.</p>}
          {p.moves.length > 0 && (
            <Table head={["Reação", "Hora", "Lado", "No passado, 5 min", "No passado, 15 min", "Hoje, 5 min", "Hoje, 15 min"]} caption="Lado: o que a reação sugere. No passado: em quantos por cento das vezes o preço foi para esse lado. Hoje: pontos a favor (+) ou contra (−).">
              {p.moves.map((m) => {
                const usual = odds?.rows.find((x) => x.kind === m.kind);
                return (
                  <tr key={`${m.kind}${m.at}`} className="b3-row">
                    <th scope="row" className="b3-name">
                      {m.name}
                    </th>
                    <Num label="Hora">{clock.format(m.at)}</Num>
                    <Num label="Lado">{m.side > 0 ? "▲ alta" : "▼ baixa"}</Num>
                    {([5, 15] as const).map((t) => (
                      <Num key={t} label={`No passado, ${t} min`}>
                        {usual?.after[t] ? pct(usual.after[t].share) : "—"}
                      </Num>
                    ))}
                    {([5, 15] as const).map((t) => (
                      <Num key={t} label={`Hoje, ${t} min`}>
                        {m.after[t] === null ? "esperando" : signed(m.after[t], d)}
                      </Num>
                    ))}
                  </tr>
                );
              })}
            </Table>
          )}
        </>
      )}
    </section>
  );
}

function Odds({ o, asset }: { o: Report["odds"]; asset: Asset }) {
  const beyond = o.rows.some((x) => AFTER.some((m) => x.after[m]?.beyondLuck));
  const d = asset === "WIN" ? 0 : 2;
  return (
    <section>
      <h2>O que o preço fez depois de cada agressão</h2>
      <p className="b3-lead">
        {o.source === "diario" ? `Do seu diário: ${number(o.sessions)} pregões.` : `De ${number(o.sessions)} pregões entre 27/11 e 23/12/2026. Quando o seu diário tiver esse tanto, os números passam a ser os dele.`}{" "}
        {beyond ? "Os marcados com ● se afastam do acaso." : "Nenhum resultado se afasta do acaso: sozinha, a agressão ainda não mostra para onde o preço vai."} Entrar e sair custa {number(o.cost, asset === "WIN" ? 1 : 2)} pontos.
      </p>
      <Table head={["Reação", "Vezes", ...AFTER.map((m) => `${m} min`)]} caption="Em quantos por cento das vezes o preço foi para o lado esperado. Embaixo, a média em pontos, antes dos custos.">
        {o.rows.map((x) => (
          <tr key={x.kind} className="b3-row">
            <th scope="row" className="b3-name">
              {x.name}
              <span className="b3-muted b3-sub">{x.bet === "a favor" ? "espera que o preço siga o agressor" : "espera que o preço vá contra o agressor"}</span>
            </th>
            <Num label="Vezes">{number(x.n)}</Num>
            {AFTER.map((m) => {
              const a = x.after[m];
              return (
                <Num key={m} label={`${m} min`}>
                  {a ? `${a.beyondLuck ? "● " : ""}${pct(a.share)}` : "—"}
                  {a && <span className="b3-muted b3-sub">{signed(a.points, d)} pontos</span>}
                </Num>
              );
            })}
          </tr>
        ))}
      </Table>
    </section>
  );
}

const ABROAD: Record<AbroadSide, string> = { igual: "S&P 500 a favor", calmo: "S&P 500 quase parado", contra: "S&P 500 contra" };

function Pair({ x }: { x: Both }) {
  return (
    <>
      {chance(x.day.share)}
      <span className="b3-muted b3-sub">depois: {pct(x.rest.share)}</span>
      <span className="b3-muted b3-sub">{number(x.day.n)} dias</span>
    </>
  );
}

function Day({ r }: { r: Report }) {
  const label = (s: Report["sizes"][number]) => (s.to === null ? `${percent(s.from)} ou mais` : `${percent(s.from)} a ${percent(s.to)}`);
  return (
    <section>
      <h2>O dia fecha do lado em que já está?</h2>
      <p className="b3-lead">
        Contagem de {r.periods[0]} e de {r.periods[1]}. O número grande diz em quantos dias o fechamento ficou do mesmo lado. “Depois” diz em quantos o preço ainda andou para esse lado daquela hora até o fim: aí é quase cara ou coroa, porque o movimento já aconteceu.
      </p>
      <Table head={["Hora", ...r.sizes.map(label)]} caption="Pela distância do fechamento anterior, para cima ou para baixo.">
        {r.times.map((t) => (
          <tr key={t.time} className="b3-row">
            <th scope="row">{hour(t.time)}</th>
            {r.sizes.map((s) => (
              <Num key={s.id} label={label(s)}>
                <Pair x={t[s.id]} />
              </Num>
            ))}
          </tr>
        ))}
      </Table>
      <Table head={["Mercado americano", "Fecha do mesmo lado", "Continua dali em diante"]} caption={`Todas as horas juntas: cada dia entra até 5 vezes.${r.asset === "WDO" ? " Para o dólar, o S&P 500 a favor é o que vai para o lado contrário." : ""}`}>
        {r.abroad.map((x) => (
          <tr key={x.id} className="b3-row">
            <th scope="row">{ABROAD[x.id]}</th>
            <Num label="Fecha do mesmo lado">{chance(x.day.share)}</Num>
            <Num label="Continua dali em diante">{pct(x.rest.share)}</Num>
          </tr>
        ))}
      </Table>
    </section>
  );
}

function Hours({ r, last }: { r: Report; last: number | null }) {
  const { asset } = r;
  const cell = (x: number) => {
    if (last === null) return `${number(100 * x, 2)}%`;
    const points = Math.round((x * last) / TICK[asset]) * TICK[asset];
    return (
      <>
        {number(points, digits(asset))} pontos
        <span className="b3-muted b3-sub">R$ {number(points * POINT[asset])} por contrato</span>
      </>
    );
  };
  return (
    <section>
      <h2>Quanto o preço costuma andar em cada hora</h2>
      <p className="b3-lead">
        Da mínima à máxima, em {r.periods[1]}
        {last === null ? "." : `, com o preço de agora (${number(last, digits(asset))}).`} Ajuda a ver se o seu stop cabe no vai e vem normal da hora.
      </p>
      <Table head={["Hora", "Hora calma", "Normal", "Hora agitada"]} caption="Uma em cada 4 horas anda menos que a calma; uma em cada 4 anda mais que a agitada. Valores brutos.">
        {r.hours.map((h) => (
          <tr key={h.hour} className="b3-row">
            <th scope="row">{h.hour ? `${h.hour}h às ${h.hour + 1}h` : "Pregão inteiro"}</th>
            <Num label="Hora calma">{cell(h.low)}</Num>
            <Num label="Normal">{cell(h.middle)}</Num>
            <Num label="Hora agitada">{cell(h.high)}</Num>
          </tr>
        ))}
      </Table>
    </section>
  );
}

function Gaps({ r }: { r: Report }) {
  return (
    <section>
      <h2>O preço volta ao fechamento anterior?</h2>
      <p className="b3-lead">Quando o pregão abre longe do fechamento anterior (o gap), em quantos dias o preço voltou até ele antes do fim.</p>
      <Table head={["Abriu a", "Voltou no mesmo dia", "Conforme a época", "Dias"]}>
        {r.gaps.map((g, i) => (
          <tr key={g.upTo} className="b3-row">
            <th scope="row">{g.upTo === null ? `mais de ${percent(r.gaps[i - 1]!.upTo!)}` : `até ${percent(g.upTo)}`}</th>
            <Num label="Voltou no mesmo dia">{pct(g.share.share)}</Num>
            <Num label="Conforme a época">
              {pct(g.share.low)} a {pct(g.share.high)}
            </Num>
            <Num label="Dias">{number(g.share.n)}</Num>
          </tr>
        ))}
      </Table>
    </section>
  );
}

function Brokers({ b }: { b: Report["brokers"] }) {
  return (
    <section>
      <h2>O estilo de cada corretora ao agredir</h2>
      {!b && <p className="b3-lead">Aparece depois da primeira noite do diário, que baixa os negócios da B3 com o nome das corretoras.</p>}
      {b && (
        <>
          <p className="b3-lead">
            Dos últimos {number(b.sessions)} pregões baixados. A B3 mostra a corretora, nunca o cliente, e só depois do pregão. Quem agrediu é deduzido dos negócios.
          </p>
          <Table head={["Corretora", "Parte da agressão", "Contratos por ordem", "Em ordens grandes", `Saldo em ${date(b.last)}`]}>
            {b.rows.map((x) => (
              <tr key={x.code} className="b3-row">
                <th scope="row">{x.name}</th>
                <Num label="Parte da agressão">{percent(x.share)}</Num>
                <Num label="Contratos por ordem">{number(x.perOrder, 1)}</Num>
                <Num label="Em ordens grandes">{pct(x.big)}</Num>
                <Num label={`Saldo em ${date(b.last)}`}>{net(x.net)}</Num>
              </tr>
            ))}
          </Table>
        </>
      )}
    </section>
  );
}
