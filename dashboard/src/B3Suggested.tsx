// The signals that the AIs suggest: a region, a stop and a target. The owner accepts one and is warned when the price gets
// there. Nothing here sends an order.
import { useState } from "react";
import type { PanelView } from "../../src/b3/opinion/panel.js";
import type { SignalScore, Suggestion } from "../../src/b3/opinion/signals.js";
import { clock, full, MARKET } from "./B3IndicatorParts";
import { money, Num, number, signed, Table } from "./B3Shell";

const SIDE = { "1": "▲ Compra", "-1": "▼ Venda" } as const;
const price = (s: Suggestion, x: number) => number(x, MARKET[s.market].d);
const moved = (s: Suggestion, x: number) => `${signed(x, MARKET[s.market].points)} ${MARKET[s.market].unit}`;
/** Where it goes in, or the worst price of the region while it has not. */
const entryOf = (s: Suggestion) => s.touched?.price ?? (s.side > 0 ? s.high : s.low);
const contracts = (n: number) => `${n} ${n === 1 ? "contrato" : "contratos"}`;
/** "−490 pontos, −R$ 490 bruto com 5 contratos". */
function gain(s: Suggestion, at: number): string {
  const [points, { point }, n] = [(at - entryOf(s)) * s.side, MARKET[s.market], s.contracts === null ? null : Math.max(1, s.contracts)];
  return n === null || point === null ? moved(s, points) : `${moved(s, points)}, ${money(points * point * n)} bruto com ${contracts(n)}`;
}

export function stateOf(s: Suggestion): string {
  const { touched: t, end } = s;
  if (end?.why === "não tocou") return `○ Venceu às ${clock.format(end.at)} sem o preço tocar a região.`;
  if (end?.why === "passou direto") return `○ O preço passou direto da região e do stop às ${clock.format(end.at)}. Não valeu.`;
  if (end) {
    const how = { alvo: "● Chegou ao alvo", stop: "■ Bateu no stop", tempo: "○ O prazo acabou", "sem dados": "○ Ficou sem preço para conferir" }[end.why];
    return `${how} às ${clock.format(end.at)}${end.price === null ? "" : `: ${gain(s, end.price)}`}.`;
  }
  return t ? `◆ Tocou a região às ${clock.format(t.at)}, em ${price(s, t.price)}. Vai até o alvo, o stop ou no máximo 2 horas.` : `○ Esperando o preço chegar à região, até ${clock.format(s.until)}.`;
}

/** What came back: the new view, or why not. */
async function send(id: number, yes: boolean): Promise<PanelView | string> {
  try {
    const r = await fetch("/b3/parecer/sinal", { method: "POST", body: JSON.stringify({ id, aceito: yes }) });
    const body = (await r.json()) as PanelView | { error: string };
    return "error" in body ? body.error : body;
  } catch {
    return "O Beebots B3 não respondeu. Tente de novo.";
  }
}

export function SignalCard({ s, onView, name = false }: { s: Suggestion; onView?: (v: PanelView) => void; name?: boolean }) {
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const on = s.accepted !== null;
  const press = async () => {
    setBusy(true);
    const r = await send(s.id, !on);
    setBusy(false);
    setSaid(typeof r === "string" ? r : null);
    if (typeof r !== "string") onView?.(r);
  };
  return (
    <div className={`b3-sg${on && !s.end ? " b3-sg-on" : ""}`}>
      <p className={`b3-sg-side ${s.side > 0 ? "b3-buy" : "b3-sell"}`}>
        {SIDE[s.side]} {name && `· ${MARKET[s.market].name} · ${s.name}`}
      </p>
      <dl>
        <div>
          <dt>Região</dt>
          <dd>{s.low === s.high ? price(s, s.low) : `${price(s, s.low)} a ${price(s, s.high)}`}</dd>
        </div>
        <div>
          <dt>Stop</dt>
          <dd>
            {price(s, s.stop)} <span className="b3-muted">{gain(s, s.stop)}</span>
          </dd>
        </div>
        <div>
          <dt>Alvo</dt>
          <dd>
            {price(s, s.target)} <span className="b3-muted">{gain(s, s.target)}</span>
          </dd>
        </div>
      </dl>
      {s.contracts === 0 && <p className="b3-warning">■ 1 contrato já arrisca mais que o seu limite por operação.</p>}
      <p>{s.why}</p>
      <p role="status">{stateOf(s)}</p>
      {!s.end && (
        <button type="button" aria-pressed={on} disabled={busy} onClick={() => void press()}>
          {on ? "Parar de avisar" : "Aceitar e me avisar"}
        </button>
      )}
      {said && (
        <p className="b3-warning" role="alert">
          ■ {said}
        </p>
      )}
    </div>
  );
}

/** The accepted ones that are running, or ended today. */
export function Followed({ list }: { list: Suggestion[] }) {
  if (!list.length) return null;
  return (
    <section className="b3-panel b3-followed" aria-label="Sinais que você aceitou">
      <h2>Sinais que você aceitou</h2>
      <div className="b3-sgs">
        {[...list].sort((a, b) => Number(!!a.end) - Number(!!b.end) || b.at - a.at).map((s) => (
          <SignalCard key={s.id} s={s} name />
        ))}
      </div>
      <p className="b3-muted">O aviso sai em todas as páginas, com o som ligado, e no celular, se ele estiver ligado em Dados. São ideias de IA, ainda sem prova. Nenhuma ordem sai daqui.</p>
    </section>
  );
}

/** All of the last analyses, accepted or not. */
export function Recorded({ view }: { view: PanelView }) {
  if (!view.signals.length) return null;
  return (
    <details>
      <summary>Sinais gravados</summary>
      <Table head={["Quando", "Quem", "Sinal", "Região", "Stop", "Alvo", "Aceito", "Como foi"]}>
        {[...view.signals].reverse().map((s) => (
          <tr key={s.id} className="b3-row">
            <th scope="row">{full.format(s.at)}</th>
            <Num label="Quem">{s.name}</Num>
            <Num label="Sinal">
              {SIDE[s.side]} {s.market === "XAU" ? "Ouro" : s.market}
            </Num>
            <Num label="Região">
              {price(s, s.low)} a {price(s, s.high)}
            </Num>
            <Num label="Stop">{price(s, s.stop)}</Num>
            <Num label="Alvo">{price(s, s.target)}</Num>
            <Num label="Aceito">{s.accepted === null ? "não" : "sim"}</Num>
            <Num label="Como foi">{!s.end ? (s.touched ? "◆ em andamento" : "○ esperando") : s.end.price === null ? `○ ${s.end.why}` : `${s.end.why}: ${moved(s, (s.end.price - s.touched!.price) * s.side)}`}</Num>
          </tr>
        ))}
      </Table>
      <SignalScores score={view.signalScore} brains={view.brains} />
      <p className="b3-muted">Contam os aceitos e os não aceitos, um de cada vez por IA. Quem ficou algum tempo sem preço não conta.</p>
    </details>
  );
}

export function SignalScores({ score, brains }: { score: SignalScore[]; brains: Array<{ id: SignalScore["id"]; label: string }> }) {
  return (
    <Table head={["Quem", "Sinais", "Tocaram e terminaram", "Alvo", "Stop", "Média após o custo", "Veredito"]}>
      {score.map((x) => (
        <tr key={x.id} className="b3-row">
          <th scope="row">{brains.find((b) => b.id === x.id)!.label}</th>
          <Num label="Sinais">{x.proposed}</Num>
          <Num label="Tocaram e terminaram">{x.n}</Num>
          <Num label="Alvo">{x.target}</Num>
          <Num label="Stop">{x.stop}</Num>
          <Num label="Média após o custo">{x.n ? `${signed(100 * x.net, 3)}%` : "—"}</Num>
          <Num label="Veredito">{x.verdict ? (x.verdict === "paga" ? "● Paga o custo" : "○ Sem prova") : `Faltam ${Math.max(0, 50 - x.n)}`}</Num>
        </tr>
      ))}
    </Table>
  );
}
