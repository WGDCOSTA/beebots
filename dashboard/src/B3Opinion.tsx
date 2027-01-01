// "Analisar", on #/b3/indicadores: four AIs give their opinion about the asset, each on its own, and the price says later
// whether they were right. It is asked for by hand only.
import { useCallback, useEffect, useState } from "react";
import type { Asked, Opinion, PanelView, Score } from "../../src/b3/opinion/panel.js";
import type { Side } from "./b3Board";
import type { Market } from "./b3Prices";
import { ARROW, clock, full, MARKET, sizeName } from "./B3IndicatorParts";
import { Recorded, SignalCard } from "./B3Suggested";
import { Num, number, signed, Table } from "./B3Shell";

const HALF_HOUR = 30 * 60_000;
const [QUICK_MS, SLOW_MS] = [1_500, 20_000];
const SAYS: Record<Side, string> = { "1": "▲ Alta", "0": "○ Sem vantagem", "-1": "▼ Queda" };
const TONE: Record<Side, string> = { "1": "b3-buy", "0": "", "-1": "b3-sell" };
const LIST = new Intl.ListFormat("pt-BR");
const VERDICT = { paga: "● Acerta e paga o custo", "nao-paga": "▲ Acerta, mas não paga o custo", acaso: "○ Igual ao acaso" } as const;

interface Props {
  market: Market;
  minutes: string;
  /** Indicators left out, and settings changed, as they go in an address. */
  off: string;
  settings: string;
  stale: boolean;
}

export function Opinions({ market, minutes, off, settings, stale }: Props) {
  const [view, setView] = useState<PanelView | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const ask = useCallback(async () => {
    try {
      const r = await fetch("/b3/parecer", { cache: "no-store" });
      if (r.ok) setView((await r.json()) as PanelView);
    } catch {
      // The page already tells when the program is out of reach.
    }
  }, []);
  const busy = !!view?.waiting.length;
  useEffect(() => {
    void ask();
    const t = setInterval(() => void ask(), busy ? QUICK_MS : SLOW_MS);
    return () => clearInterval(t);
  }, [ask, busy]);
  if (!view) return null;

  const analyse = async () => {
    setSending(true);
    setSaid(null);
    try {
      const r = await fetch("/b3/parecer", { method: "POST", body: JSON.stringify({ ativo: market, minutos: Number(minutes), fora: off, ajuste: settings }) });
      const body = (await r.json()) as PanelView | { error: string };
      if (r.ok) setView(body as PanelView);
      else setSaid("error" in body ? body.error : null);
    } catch {
      setSaid("O Beebots B3 não respondeu. Veja se ele está aberto e tente de novo.");
    }
    setSending(false);
  };
  const on = view.brains.filter((b) => b.on);
  const mine = view.latest.find((a) => a.market === market);
  const running = busy && view.latest[0]?.market === market;
  const old = view.latest.filter((a) => a !== mine);
  const why = !on.length ? "Coloque a chave de ao menos uma IA na aba Dados." : stale ? "Só com o mercado aberto: depois é preciso conferir o preço." : !view.left ? `O limite de ${view.daily} análises por dia acabou.` : null;
  return (
    <section className="b3-panel b3-op" aria-label="Parecer das IAs">
      <div className="b3-op-head">
        <div>
          <h3>Parecer das IAs</h3>
          <p className="b3-lead">
            {on.length > 1 ? `${LIST.format(on.map((b) => b.label))} olham` : on.length ? `${on[0]!.label} olha` : "Claude, ChatGPT, Kimi e GLM olham"} os mesmos dados de {MARKET[market].name} e {on.length === 1 ? "diz" : "cada uma diz"} para onde acha que o preço vai em 30 minutos. {on.length === 1 ? "Também sugere" : "Elas também sugerem"} sinais com região, stop e alvo: aceite um e o programa avisa quando o preço chegar lá.
          </p>
        </div>
        <div className="b3-op-go">
          <button type="button" className="b3-op-ask" disabled={busy || sending || why !== null} onClick={() => void analyse()}>
            {busy || sending ? "Analisando…" : "Analisar"}
          </button>
          <span className="b3-muted">{why ?? `Restam ${view.left} de ${view.daily} hoje. Cada uma é paga nas suas contas.`}</span>
          {!on.length && <a href="#/b3/dados">Abrir a aba Dados</a>}
        </div>
      </div>
      {said && (
        <p className="b3-warning" role="alert">
          ■ {said}
        </p>
      )}
      {mine && <Latest a={mine} view={view} waiting={running ? view.waiting : []} onView={setView} />}
      {old.length > 0 && (
        <details>
          <summary>Pareceres anteriores</summary>
          <Table head={["Quando", "Ativo", "Maioria", ...view.brains.map((b) => b.label)]}>
            {old.map((a) => (
              <tr key={a.id} className="b3-row">
                <th scope="row">{full.format(a.at)}</th>
                <Num label="Ativo">
                  {MARKET[a.market].name}, {sizeName(a.minutes)}
                </Num>
                <Num label="Maioria">{ARROW[a.tally]}</Num>
                {view.brains.map((b) => {
                  const o = a.opinions.find((x) => x.brain === b.id);
                  return (
                    <Num key={b.id} label={b.label}>
                      {!o || o.side === null ? "—" : `${ARROW[o.side]} ${o.side ? outcome(o, a)?.short ?? "" : ""}`}
                    </Num>
                  );
                })}
              </tr>
            ))}
          </Table>
        </details>
      )}
      <Recorded view={view} />
      <Scores view={view} />
      <p className="b3-muted">
        Vão para as IAs só os dados do mercado desta página: candles, indicadores, agressores, book, notícias e agenda. Nada da sua conta. O parecer está em observação: nenhuma abelha usa e nenhuma ordem sai daqui.
      </p>
    </section>
  );
}

function Latest({ a, view, waiting, onView }: { a: Asked; view: PanelView; waiting: PanelView["waiting"]; onView: (v: PanelView) => void }) {
  const answered = a.opinions.filter((o) => o.side !== null);
  const count = (s: Side) => answered.filter((o) => o.side === s).length;
  const words = `${count(1)} de alta, ${count(-1)} de queda, ${count(0)} sem vantagem`;
  const late = waiting.length ? 0 : Math.floor((Date.now() - a.at) / 60_000);
  return (
    <>
      <p className="b3-direction" role="status">
        {waiting.length ? `Faltam ${waiting.length} de ${waiting.length + a.opinions.length} respostas` : !answered.length ? "Nenhuma IA respondeu" : a.tally ? `${ARROW[a.tally]} A maioria espera ${a.tally > 0 ? "alta" : "queda"}` : answered.length > 1 ? "○ Sem maioria" : "○ Só uma IA respondeu"}
      </p>
      <p className="b3-lead">
        {words}. Pedido às {clock.format(a.at)}, com o preço em {number(a.price, MARKET[a.market].d)} e candles de {sizeName(a.minutes)}.{a.usd > 0 && ` Custou cerca de US$ ${number(a.usd, 2)}.`}
      </p>
      {late >= 30 && <p className="b3-lead">■ Este parecer valia por 30 minutos, que já passaram.</p>}
      <ul className="b3-op-cards">
        {view.brains.map((b) => {
          const o = a.opinions.find((x) => x.brain === b.id);
          return <Card key={b.id} {...{ a, b, o, waiting: waiting.includes(b.id), signals: view.signals.filter((s) => s.ask === a.id && s.brain === b.id), onView }} />;
        })}
      </ul>
    </>
  );
}

function Card({ a, b, o, waiting, signals, onView }: { a: Asked; b: PanelView["brains"][number]; o: Opinion | undefined; waiting: boolean; signals: PanelView["signals"]; onView: (v: PanelView) => void }) {
  const end = o && outcome(o, a);
  return (
    <li>
      <h4>
        {b.label} <span className="b3-muted">{b.vendor}</span>
      </h4>
      {!o || o.side === null ? (
        <p className="b3-muted">{waiting ? "Pensando…" : o ? `■ ${o.error}` : b.on ? "Não participou desta." : "○ Sem chave. Ela entra na aba Dados."}</p>
      ) : (
        <>
          <p className={`b3-op-side ${TONE[o.side]}`}>{SAYS[o.side]}</p>
          <p>{o.why}</p>
          {o.against && (
            <p>
              <strong>Contra: </strong>
              {o.against}
            </p>
          )}
          {o.side !== 0 && (
            <p>
              <strong>Mudaria de ideia: </strong>
              {o.flip === null ? "não disse um preço" : `${o.side > 0 ? "abaixo de" : "acima de"} ${number(o.flip, MARKET[a.market].d)}`}
            </p>
          )}
          <p className="b3-muted">{end ? end.long : `A conferir às ${clock.format(o.at + HALF_HOUR)}.`}</p>
          <h5>{signals.length > 1 ? "Sinais sugeridos" : signals.length ? "Sinal sugerido" : "Não sugeriu sinal"}</h5>
          {signals.map((s) => (
            <SignalCard key={s.id} s={s} onView={onView} />
          ))}
          {o.dropped > 0 && <p className="b3-muted">{o.dropped === 1 ? "1 sinal foi descartado" : `${o.dropped} sinais foram descartados`}: preços que não fazem sentido ou perto demais do fechamento.</p>}
        </>
      )}
    </li>
  );
}

/** What the price did, once it is known. */
function outcome(o: Opinion, a: Asked): { long: string; short: string } | null {
  if (o.after === undefined && o.price !== null) return null;
  if (o.after == null) return { long: "Sem preço para conferir.", short: "" };
  const m = MARKET[a.market];
  const points = o.after * o.price!;
  const went = `Em 30 minutos o preço andou ${signed(points, m.points)} ${m.unit}`;
  if (!o.side) return { long: `${went}.`, short: "" };
  const net = o.side * points - a.cost * a.price;
  const right = o.side * points > 0;
  return { long: `${went}: ${right ? (net > 0 ? "● acertou" : "▲ acertou, mas não pagou o custo") : "■ errou"}.`, short: right ? "acertou" : "errou" };
}

function Scores({ view }: { view: PanelView }) {
  const label = (s: Score) => (s.id === "maioria" ? "Maioria" : view.brains.find((b) => b.id === s.id)!.label);
  if (!view.score.some((s) => s.n || s.none)) return <p className="b3-muted">Cada parecer é conferido 30 minutos depois. O veredito sai com {view.needs.opinions} pareceres com lado de cada IA; até lá, ninguém sabe se elas acertam.</p>;
  return (
    <details>
      <summary>Quem acerta mais</summary>
      <Table head={["Quem", "Conferidos", "Acertos", "Média após o custo", "Sem vantagem", "Veredito"]}>
        {view.score.map((s) => (
          <tr key={s.id} className="b3-row">
            <th scope="row">{label(s)}</th>
            <Num label="Conferidos">{s.n}</Num>
            <Num label="Acertos">{s.n ? `${s.hits} de ${Math.min(s.n, view.needs.opinions)}` : "—"}</Num>
            <Num label="Média após o custo">{s.n ? `${signed(100 * s.net, 3)}%` : "—"}</Num>
            <Num label="Sem vantagem">{s.none}</Num>
            <Num label="Veredito">{s.verdict ? VERDICT[s.verdict] : `Faltam ${view.needs.opinions - s.n}`}</Num>
          </tr>
        ))}
      </Table>
      <p className="b3-muted">
        Contam os pareceres com lado, com 30 minutos ou mais entre um e outro. São precisos {view.needs.hits} acertos nos primeiros {view.needs.opinions}: menos que isso, a sorte explica.
      </p>
    </details>
  );
}
