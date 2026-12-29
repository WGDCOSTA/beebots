// #/b3/agressores: who hits the market in the two minis. First the known patterns, how far each is from complete and the
// made-up trade of those that are; then the flow of the day; then how each pattern and each broker behaved before.
import { useEffect, useState } from "react";
import type { Episode, Part, Scene } from "../../src/b3/scalp/reactions.js";
import type { Limits } from "../../src/b3/controls.js";
import type { Forming } from "../../src/b3/stats/pressure.js";
import { useChime } from "./B3Alarm";
import { Bars } from "./B3Bars";
import { useFeed, type StatsView } from "./B3Feed";
import { ByPrice, DayFlow, useFlow } from "./B3Flow";
import { ReadingOdds, Reactions, type Report } from "./B3Odds";
import { Choice, date, digits, Head, hour, Login, money, NAME, Num, number, pct, signed, Table, useAnswer, type Asset } from "./B3Shell";
import { Panel, Tiles } from "./B3Stats";
import { LiveBrokers, Times, Waiting } from "./B3Tape";
import { HERE } from "./b3Time";

type Kind = Scene["kind"];
type Odds = Report["scenes"];
const EVERY_MS = 3000;
const POINT: Record<Asset, number> = { WIN: 0.2, WDO: 10 };
type Live = Forming & { asset: Asset; limits: Limits };
const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, hour: "2-digit", minute: "2-digit" });
const SIDE = { "1": "▲ compra", "-1": "▼ venda" } as const;

const ABOUT: Record<Kind, { name: string; says: string }> = {
  impulso: { name: "Impulso", says: "Agressores fortes de um lado, e o preço anda com eles. A aposta é que continue." },
  absorcao: { name: "Absorção", says: "Agressores fortes, mas o preço não sai do lugar: alguém grande segura. A aposta é contra eles." },
  "absorcao-extremo": { name: "Absorção no topo ou fundo", says: "O mesmo, na máxima ou na mínima dos últimos 30 minutos. A aposta é contra eles." },
  exaustao: { name: "Exaustão", says: "Um impulso forte e, no minuto seguinte, a agressão vira de lado. A aposta é na volta." },
  divergencia: { name: "Divergência", says: "O preço faz nova máxima ou mínima, e o saldo dos agressores não acompanha. A aposta é na volta." },
};

function useScenes(asset: Asset, on: boolean): Live | null {
  const [got, setGot] = useState<Live | null>(null);
  useEffect(() => {
    if (!on) return;
    const stop = new AbortController();
    const ask = () =>
      fetch(`/b3/stats/${asset}/cenarios`, { cache: "no-store", signal: stop.signal })
        .then(async (r) => r.ok && setGot((await r.json()) as Live))
        // The page already says when the engine does not answer.
        .catch(() => undefined);
    void ask();
    const t = setInterval(() => void ask(), EVERY_MS);
    return () => {
      clearInterval(t);
      stop.abort();
    };
  }, [asset, on]);
  return got?.asset === asset ? got : null;
}

export function B3Aggressors() {
  const { view, live, offline, ask } = useFeed();
  const [asset, setAsset] = useState<Asset>("WIN");
  const [answer, again] = useAnswer<Report>(`/b3/stats/${asset}`);
  const now = live?.stats.find((x) => x.asset === asset);
  const f = useScenes(asset, view === "data");
  const open = f && !f.gray ? f.episodes.filter((e) => e.trade && !e.trade.end) : [];
  useChime(f && open.map((e) => `${asset} ${e.kind} ${e.doneAt}`));
  useEffect(() => {
    document.title = "Beebots B3 · Agressores";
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
  const quote = live?.assets.find((a) => a.root === asset);
  const last = quote?.last ?? null;
  const r = answer.kind === "ok" && answer.data.asset === asset ? answer.data : null;
  return (
    <main className="b3 b3-wide">
      <Head tab="agressores" onLeft={view === "data" ? () => void ask() : undefined} />
      {offline && (
        <p className="b3-warning" role="alert">
          ■ Sem conexão com o Beebots B3. Abra o atalho Beebots B3.
        </p>
      )}
      <div className="b3-bar">
        <Choice label="Ativo" options={[["WIN", NAME.WIN], ["WDO", NAME.WDO]]} value={asset} onChange={setAsset} />
        {quote && (
          <p>
            <strong>{last === null ? "—" : number(last, digits(asset))}</strong> <span className="b3-muted">{quote.symbol ?? "sem contrato"}</span>
          </p>
        )}
      </div>
      <p className="b3-lead">Agressor é quem não espera: compra no preço de quem vende, ou vende no preço de quem compra. É ele que faz o preço andar.</p>
      <h2>Cenários agora</h2>
      <Radar f={f} open={open} odds={r?.scenes ?? null} asset={asset} last={last} now={live?.now ?? null} />
      {now && <Day s={now} f={f} asset={asset} last={last} />}
      {f && f.episodes.length > 0 && <Today episodes={f.episodes} asset={asset} />}
      <h2>Como eles se comportam</h2>
      {answer.kind === "loading" && <Waiting>Lendo os pregões guardados</Waiting>}
      <div className="b3-board">
        {r && (
          <>
            <Past o={r.scenes} asset={asset} />
            <Style b={r.brokers} />
            <DayHours b={r.brokers} />
            <Reactions o={r.odds} asset={asset} />
            <ReadingOdds o={r.readings} asset={asset} />
          </>
        )}
      </div>
      {answer.kind === "offline" && (
        <p className="b3-warning" role="alert">
          ■ As estatísticas não carregaram. <button onClick={again}>Tentar de novo</button>
        </p>
      )}
      <footer className="b3-muted">Somente consulta. Este programa não envia ordens.</footer>
    </main>
  );
}

function Radar({ f, open, odds, asset, last, now }: { f: Live | null; open: Episode[]; odds: Odds | null; asset: Asset; last: number | null; now: number | null }) {
  const scenes = f?.now ?? null;
  const rank = { completo: 0, montando: 1, longe: 2 };
  const sides = new Set(open.map((e) => e.side));
  return (
    <>
      {!scenes && (
        <Waiting>
          {f?.gray ?? (f?.until ? `Os cenários são procurados das ${hour("09:30")} às ${hour("17:30")}` : "Carregando")}
        </Waiting>
      )}
      {sides.size === 2 && <p className="b3-warning">■ Há sinais para os dois lados ao mesmo tempo. Eles se anulam.</p>}
      {f && open.length > 0 && (
        <div className="b3-ag-open">
          {open.map((e) => (
            <Signal key={`${e.kind}${e.doneAt}`} e={e} odds={odds} asset={asset} last={last} limits={f.limits} />
          ))}
        </div>
      )}
      <ul className="b3-ag-scenes">
        {(scenes ? [...scenes].sort((a, b) => rank[a.state] - rank[b.state]) : []).map((s) => (
          <SceneCard key={s.kind} s={s} odds={odds} asset={asset} now={now} />
        ))}
        {!scenes &&
          (Object.keys(ABOUT) as Kind[]).map((k) => (
            <li key={k} className="b3-panel">
              <h3>{ABOUT[k].name}</h3>
              <p className="b3-lead">{ABOUT[k].says}</p>
              <PastLine kind={k} odds={odds} />
            </li>
          ))}
      </ul>
    </>
  );
}

function PastLine({ kind, odds }: { kind: Kind; odds: Odds | null }) {
  const x = odds?.rows.find((r) => r.kind === kind);
  if (!x || !x.signs) return null;
  return (
    <p className="b3-muted">
      Depois do primeiro sinal, completou em {pct(x.completed / x.signs)} das vezes.
      {x.trades > 0 && ` Completo, ganhou ${x.won} de ${x.trades} operações (${pct(x.won / x.trades)})${x.beyondLuck ? "" : ": dentro do acaso"}.`}
    </p>
  );
}

const STATE = { completo: "● Completo", montando: "▸ Montando", longe: "○ Longe" } as const;

function SceneCard({ s, odds, asset, now }: { s: Scene; odds: Odds | null; asset: Asset; now: number | null }) {
  const minutes = now === null ? 0 : Math.max(0, Math.floor((now - s.since) / 60_000));
  return (
    <li className={`b3-panel b3-ag-${s.state}`}>
      <h3>{ABOUT[s.kind].name}</h3>
      <p>
        <strong>{STATE[s.state]}</strong>
        {s.state !== "longe" && (
          <>
            {" "}
            · {SIDE[s.side]} <span className="b3-muted">{minutes ? `há ${minutes} min` : "agora"}</span>
          </>
        )}
      </p>
      <ul className="b3-ag-parts">
        {s.parts.map((p) => (
          <PartRow key={p.name} p={p} asset={asset} />
        ))}
      </ul>
      <details>
        <summary>O que é, e o que deu antes</summary>
        <p className="b3-lead">{ABOUT[s.kind].says}</p>
        <PastLine kind={s.kind} odds={odds} />
      </details>
    </li>
  );
}

const MET = { sim: ["✓", "atingido"], perto: ["▸", "perto"], nao: ["○", "falta"] } as const;

function PartRow({ p, asset }: { p: Part; asset: Asset }) {
  const d = p.unit === "pontos" ? digits(asset) : 0;
  const unit = p.unit === "%" ? "%" : "";
  const show = (x: number) => `${x < 0 ? "−" : ""}${number(Math.abs(x), d)}${unit}`;
  const [icon, word] = MET[p.state];
  return (
    <li className={`b3-ag-${p.state}`}>
      <span aria-hidden>{icon}</span>
      <span>
        {p.name}
        <span className="b3-muted b3-sub">
          {p.unit === "contratos" && p.need <= 1 ? (p.state === "sim" ? `sim, por ${show(p.now)} contratos` : "ainda não") : `${show(p.now)}${p.goal === "min" ? `; precisa de ${show(p.need)}` : `; pode ter até ${show(p.need)}`}${unit ? "" : ` ${p.unit}`}`}
          <span className="b3-ag-word"> ({word})</span>
        </span>
        {p.goal === "min" && p.need > 1 && (
          <span className="b3-track" aria-hidden>
            <i className="b3-s-strategy" style={{ width: `${100 * Math.max(0, Math.min(1, p.now / p.need))}%` }} />
          </span>
        )}
      </span>
    </li>
  );
}

/** What a trade is worth with the owner's own limits: whole contracts for the risk, and never too many. */
const contractsOf = (asset: Asset, points: number, l: Limits) => Math.min(l.contracts, Math.floor(l.risk / (points * POINT[asset])));

function Signal({ e, odds, asset, last, limits }: { e: Episode; odds: Odds | null; asset: Asset; last: number | null; limits: Limits }) {
  const t = e.trade!;
  const d = digits(asset);
  const n = contractsOf(asset, t.size, limits);
  const reais = (points: number) => money(points * POINT[asset] * Math.max(1, n));
  const x = odds?.rows.find((r) => r.kind === e.kind);
  return (
    <section className={`b3-panel b3-ag-signal ${e.side > 0 ? "b3-ag-buy" : "b3-ag-sell"}`} aria-label={`Sinal em observação: ${ABOUT[e.kind].name}`}>
      <h3>
        {e.side > 0 ? "▲ Compra" : "▼ Venda"} · {ABOUT[e.kind].name}
      </h3>
      <p className="b3-muted">Sinal em observação, completo às {clock.format(e.doneAt!)}. É uma operação fictícia, sem prova de que ganha.</p>
      <dl className="b3-facts">
        <div>
          <dt>Entrada</dt>
          <dd>{number(t.price, d)}</dd>
        </div>
        <div>
          <dt>Stop</dt>
          <dd>
            {number(t.price - e.side * t.size, d)}
            <span className="b3-muted b3-sub">
              {signed(-t.size, d)} pontos, {reais(-t.size)}
            </span>
          </dd>
        </div>
        <div>
          <dt>Alvo</dt>
          <dd>
            {number(t.price + e.side * t.size, d)}
            <span className="b3-muted b3-sub">
              {signed(t.size, d)} pontos, {reais(t.size)}
            </span>
          </dd>
        </div>
        <div>
          <dt>Agora</dt>
          <dd>
            {last === null ? "—" : `${signed((last - t.price) * e.side, d)} pontos`}
            {last !== null && <span className="b3-muted b3-sub">{reais((last - t.price) * e.side)}</span>}
          </dd>
        </div>
      </dl>
      <p>
        Contas para {Math.max(1, n)} {Math.max(1, n) === 1 ? "contrato" : "contratos"}, arriscando até R$ {number(limits.risk)}, sem os custos. Sai sozinha em 30 minutos.
        {x && x.trades > 0 && ` Antes, ganhou ${pct(x.won / x.trades)} de ${x.trades}${x.beyondLuck ? "" : ": dentro do acaso"}.`}
      </p>
    </section>
  );
}

function Day({ s, f, asset, last }: { s: StatsView; f: Forming | null; asset: Asset; last: number | null }) {
  const { pressure: p, tape: t } = s;
  const known = p.day.buy + p.day.sell > 0;
  const flow = useFlow(asset, known);
  const marks = (f?.episodes ?? []).flatMap((e) => (e.doneAt ? [{ at: e.doneAt, side: e.side }] : []));
  if (!known)
    return (
      <>
        <h2>O dia deles</h2>
        <Waiting>{p.gray ?? "Sem dados de agressão hoje"}. Abra o MetaTrader 5 ou a ProfitDLL e o atalho Beebots B3</Waiting>
      </>
    );
  return (
    <>
      <h2>O dia deles</h2>
      <Tiles s={s} d={digits(asset)} />
      <div className="b3-ag-day">
        <div className="b3-stack">
          {flow ? <DayFlow f={flow} asset={asset} marks={marks} /> : <Panel title="Preço e saldo dos agressores, minuto a minuto">{<Waiting>{p.gray ?? "Carregando"}</Waiting>}</Panel>}
          {p.blocks.length > 0 && <Bars blocks={p.blocks} />}
          {flow && <ByPrice f={flow} asset={asset} last={last} />}
        </div>
        <div className="b3-stack">
          <Times t={t} asset={asset} />
          <LiveBrokers t={t} />
        </div>
      </div>
    </>
  );
}

const ENDS = { alvo: "alvo", stop: "stop", tempo: "30 minutos" } as const;

function Today({ episodes, asset }: { episodes: Episode[]; asset: Asset }) {
  const d = digits(asset);
  const done = episodes.filter((e) => e.doneAt);
  const over = done.flatMap((e) => (e.trade?.end ? [e.trade.points!] : []));
  const total = over.reduce((a, x) => a + x, 0);
  return (
    <section className="b3-panel b3-ag-today">
      <h3>Cenários de hoje</h3>
      <p className="b3-lead">
        {done.length} completos e {episodes.length - done.length} que pararam no caminho.
        {over.length > 0 && ` Operações fictícias encerradas: ${over.length}, com ${over.filter((x) => x > 0).length} ganhas, ${signed(total, d)} pontos (${money(total * POINT[asset])} com 1 contrato, sem os custos).`}
      </p>
      {done.length > 0 && (
        <details open={done.length <= 6}>
          <summary>Ver um por um</summary>
          <Table head={["Cenário", "Primeiro sinal", "Completo", "Lado", "Entrada", "Saída", "Pontos", "1 contrato"]}>
            {done.map((e) => (
              <tr key={`${e.kind}${e.doneAt}`} className="b3-row">
                <th scope="row" className="b3-name">
                  {ABOUT[e.kind].name}
                </th>
                <Num label="Primeiro sinal">{clock.format(e.at)}</Num>
                <Num label="Completo">{clock.format(e.doneAt!)}</Num>
                <Num label="Lado">{SIDE[e.side]}</Num>
                <Num label="Entrada">{e.trade ? number(e.trade.price, d) : "esperando"}</Num>
                <Num label="Saída">{e.trade?.end ? `${ENDS[e.trade.end]}, ${clock.format(e.trade.endAt!)}` : "aberta"}</Num>
                <Num label="Pontos">{e.trade?.end ? signed(e.trade.points!, d) : "—"}</Num>
                <Num label="1 contrato">{e.trade?.end ? money(e.trade.points! * POINT[asset]) : "—"}</Num>
              </tr>
            ))}
          </Table>
        </details>
      )}
    </section>
  );
}

function Past({ o, asset }: { o: Odds; asset: Asset }) {
  const beyond = o.rows.some((x) => x.beyondLuck);
  return (
    <section className="b3-panel b3-span">
      <h3>No que cada cenário deu</h3>
      <p className="b3-lead">
        {beyond ? "Os marcados com ● saem da faixa do acaso." : "Nenhum sai da faixa do acaso: não opere por eles ainda."} O stop e o alvo ficam à mesma distância, 2 vezes o que o preço costuma andar em 5 minutos.{" "}
        {o.source === "seus" ? `Dos seus ${number(o.sessions)} pregões gravados.` : `De ${number(o.sessions)} pregões entre 27/11 e 23/12/2026. Os seus entram no lugar quando chegarem a ${number(o.need)}: há ${number(o.own)}.`}
      </p>
      <Table head={["Cenário", "Primeiros sinais", "Completaram", "Aviso antes", "Operações", "Ganhas", "Média já com o custo"]} caption="Aviso antes: do primeiro sinal até completar, na metade das vezes.">
        {o.rows.map((x) => (
          <tr key={x.kind} className="b3-row">
            <th scope="row" className="b3-name">
              {x.beyondLuck ? "● " : ""}
              {ABOUT[x.kind].name}
              <span className="b3-muted b3-sub">aposta {x.bet === "a favor" ? "a favor dos agressores" : "contra os agressores"}</span>
            </th>
            <Num label="Primeiros sinais">{number(x.signs)}</Num>
            <Num label="Completaram">{x.signs ? pct(x.completed / x.signs) : "—"}</Num>
            <Num label="Aviso antes">{x.completed ? `${number(x.lead)} s` : "—"}</Num>
            <Num label="Operações">{number(x.trades)}</Num>
            <Num label="Ganhas">{x.trades ? pct(x.won / x.trades) : "—"}</Num>
            <Num label="Média já com o custo">{x.trades ? `${signed(x.net, asset === "WIN" ? 0 : 1)} pontos` : "—"}</Num>
          </tr>
        ))}
      </Table>
    </section>
  );
}

/** Past 3 deviations, a broker insists on its side, or goes back on it, more than luck would. */
const habit = (a: { n: number; k: number }) => (a.n && Math.abs(2 * a.k - a.n) / Math.sqrt(a.n) >= 3 ? (2 * a.k > a.n ? "insiste no lado" : "troca de lado") : "sem hábito claro");

function Style({ b }: { b: Report["brokers"] }) {
  return (
    <section className="b3-panel b3-span">
      <h3>O comportamento de cada corretora</h3>
      {!b && <p className="b3-lead">Aparece depois da primeira noite do diário, que baixa os negócios da B3 com o nome das corretoras.</p>}
      {b && (
        <>
          <p className="b3-lead">
            Dos últimos {number(b.sessions)} pregões baixados, até {date(b.last)}. A B3 mostra a corretora, que reúne milhares de clientes, nunca a pessoa. Quem agrediu é deduzido dos negócios. O hábito fala delas, não do preço.
          </p>
          <Table
            head={["Corretora", "Parte da agressão", "Contratos por ordem", "Em ordens grandes", "Mesmo lado 5 min depois", "Hora mais ativa", "Sobra no dia"]}
            caption="Sobra no dia: de tudo que agrediu, quanto ficou de um lado só. Perto de zero, comprou e vendeu quase igual."
          >
            {b.rows.map((x) => {
              const top = x.hours.indexOf(Math.max(...x.hours));
              return (
                <tr key={x.code} className="b3-row">
                  <th scope="row" className="b3-name">
                    {x.name}
                    <span className="b3-muted b3-sub">{habit(x.again)}</span>
                  </th>
                  <Num label="Parte da agressão">{pct(x.share, 1)}</Num>
                  <Num label="Contratos por ordem">{number(x.perOrder, 1)}</Num>
                  <Num label="Em ordens grandes">{pct(x.big)}</Num>
                  <Num label="Mesmo lado 5 min depois">{x.again.n ? pct(x.again.k / x.again.n) : "—"}</Num>
                  <Num label="Hora mais ativa">{`${hour(`${String(b.from + top).padStart(2, "0")}:00`)} (${pct(x.hours[top]!)})`}</Num>
                  <Num label="Sobra no dia">{pct(x.lean)}</Num>
                </tr>
              );
            })}
          </Table>
        </>
      )}
    </section>
  );
}

function DayHours({ b }: { b: Report["brokers"] }) {
  if (!b) return null;
  const rows = b.hours.map((h, i) => ({ ...h, at: hour(`${String(b.from + i).padStart(2, "0")}:00`) }));
  const most = Math.max(1, ...rows.map((h) => h.contracts));
  return (
    <section className="b3-panel b3-span">
      <h3>A que horas eles agridem</h3>
      <p className="b3-lead">Contratos agredidos em cada hora de um pregão médio, no seu horário, e quanto veio em ordens grandes.</p>
      <ul className="b3-rank b3-hours">
        {rows.map((h) => (
          <li key={h.at}>
            <span>{h.at}</span>
            <span className="b3-track">
              <i className="b3-s-strategy" style={{ width: `${(100 * h.contracts) / most}%` }} />
            </span>
            <span>
              {number(h.contracts / 1000)} mil <span className="b3-muted">{pct(h.big)} grandes</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
