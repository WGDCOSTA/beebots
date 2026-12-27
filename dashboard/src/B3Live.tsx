// The live signals, on top of #/b3/scalper. A direction is shown only with a live quote, and an invitation only while the
// signal is fresh. It is a simulation of one contract: the page has no way to send an order.
import { useEffect, useRef, useState } from "react";
import { B3Agent } from "./B3Agent";
import { useFeed, type RuleView, type Signals, type SignalView } from "./B3Feed";
import { date, money, NAME, Num, number, Table, useAnswer, type Asset } from "./B3Shell";
import { playOrder, unlockAudio } from "./sound";

const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const price = (a: Asset, x: number) => number(x, a === "WIN" ? 0 : 1);
const plural = (n: number, one: string, many: string) => `${number(n)} ${n === 1 ? one : many}`;
/** Reais a point, one contract. */
const POINT: Record<Asset, number> = { WIN: 0.2, WDO: 10 };
const SIDE = { "1": "▲ COMPRA", "-1": "▼ VENDA" } as const;

function left(ms: number): string {
  const min = Math.max(0, Math.ceil(ms / 60_000));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
}

interface Past {
  rules: Array<{ method: string; trades: number; total: number; old: { trades: number; total: number } | null }>;
}

export function B3Live() {
  const { live, offline } = useFeed();
  const [sound, setSound] = useState(false);
  const [past] = useAnswer<Past | { empty: true }>("/b3/scalp/diario");
  const invited = live?.signals.rules.filter((r) => !r.watch && r.signal?.invite).map((r) => `${r.method} ${r.signal!.signalAt}`).join() ?? "";
  const heard = useRef<string[] | null>(null);
  useEffect(() => {
    if (!live) return;
    const now = invited.split(",").filter(Boolean);
    // What was already there when the page opened is not news.
    if (sound && heard.current && now.some((k) => !heard.current!.includes(k))) playOrder("open");
    heard.current = [...(heard.current ?? []), ...now];
  }, [invited, sound, live]);

  const records = past.kind === "ok" && "rules" in past.data ? past.data.rules : [];
  return (
    <section>
      <div className="b3-live-head">
        <h2>Sinais ao vivo</h2>
        <button type="button" aria-pressed={sound} onClick={() => setSound(!sound && unlockAudio())}>
          Som: {sound ? "ligado" : "desligado"}
        </button>
      </div>
      {offline && (
        <p className="b3-warning" role="alert">
          ■ Sem conexão com o Beebots B3. Abra o atalho Beebots B3.
        </p>
      )}
      {live && <Board s={live.signals} now={live.now} records={records} />}
      <Check />
      {live && <B3Agent a={live.agent} signals={live.signals} />}
    </section>
  );
}

function Board({ s, now, records }: { s: Signals; now: number; records: Past["rules"] }) {
  const grayOf = (a: Asset) => s.assets.find((x) => x.asset === a)!.gray;
  const watched = s.rules.filter((r) => r.watch);
  const open = s.rules.filter((r) => !r.watch && r.signal && !r.signal.result).sort((a, b) => b.signal!.signalAt - a.signal!.signalAt);
  return (
    <>
      <ul className="b3-feed">
        {s.assets.map((a) => (
          <li key={a.asset}>
            <strong>{NAME[a.asset]}:</strong> {a.gray ? `■ ${a.gray}` : "● Ao vivo"}
            {a.closesAt !== null && a.closesAt > now && ` · fecha em ${left(a.closesAt - now)}`}
          </li>
        ))}
      </ul>
      {s.error && (
        <p className="b3-warning" role="alert">
          ■ {s.error}
        </p>
      )}
      {s.assets.filter((a) => a.note).map((a) => (
        <p key={a.asset} className="b3-warning">
          ■ {a.asset}: {a.note}
        </p>
      ))}
      <div aria-live="polite">
        {open.map((r) => (
          <Card key={`${r.method}${r.signal!.signalAt}`} r={r} x={r.signal!} now={now} gray={grayOf(r.asset)} record={records.find((p) => p.method === r.method)} />
        ))}
        {!open.length && <p className="b3-lead">Nenhum sinal agora. As seis regras dão, somadas, cerca de 2 por dia.</p>}
      </div>
      <Situation rows={s.rules.filter((r) => !r.watch)} grayOf={grayOf} caption="Candidatas, ainda sem prova. Simulação de 1 contrato, já com custos: nada é enviado à corretora." />
      <details>
        <summary>Em observação: outras {watched.length} regras, só anotadas</summary>
        <Situation rows={watched} grayOf={grayOf} caption="Não viram convite nem tocam som." />
      </details>
    </>
  );
}

function badge(x: SignalView, now: number): string {
  if (x.invite) return `NOVO · há ${number(Math.max(0, Math.round((now - x.signalAt) / 1000)))} s`;
  return x.late ? `ATRASADO · das ${clock.format(x.signalAt)}, só para registro` : `PASSOU · não entre mais · em operação desde ${clock.format(x.signalAt)}`;
}

function Card({ r, x, now, gray, record }: { r: RuleView; x: SignalView; now: number; gray: string | null; record: Past["rules"][number] | undefined }) {
  const a = r.asset;
  if (gray)
    return (
      <article className="b3-signal">
        <h3>
          {a} · {r.name}
        </h3>
        <p>
          ■ {gray}. O sinal das {clock.format(x.signalAt)} volta a aparecer com a cotação.
        </p>
      </article>
    );
  const points = (n: number) => `${n < 0 ? "−" : "+"}${price(a, Math.abs(n))} pontos`;
  const ends = (n: number | null, net: number | null) => (n === null || net === null ? [] : [points(n), `${money(n * POINT[a])} bruto`, `${money(net)} com custos`]);
  const facts: Array<[string, string, string[]]> = [
    ["Entrada", x.entry === null ? "—" : price(a, x.entry), ["a mercado", "1 contrato"]],
    ["Stop", price(a, x.stop), ends(x.stopPoints, x.atStop)],
    ["Alvo", x.target === null ? "Fim do pregão" : price(a, x.target), ends(x.targetPoints, x.atTarget)],
    ["Agora", x.now === null ? "—" : money(x.now), x.moved === null ? [] : [points(x.moved), "com custos"]],
  ];
  return (
    <article className={`b3-signal${x.invite ? " b3-new" : ""}`}>
      <h3>
        {SIDE[x.side]} · {a} · {r.name}
      </h3>
      <p className="b3-badge">{badge(x, now)}</p>
      <dl className="b3-facts">
        {facts.map(([label, value, under]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {value}
              {under.map((line) => (
                <span key={line} className="b3-muted b3-sub">
                  {line}
                </span>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      {x.invite && x.size && (
        <p>
          Tamanho máximo para arriscar {money(x.size.loss).replace("+", "")}: {x.size.contracts ? plural(x.size.contracts, "contrato", "contratos") : "nenhum contrato cabe"}. A simulação usa 1.
        </p>
      )}
      <p>Por quê: {x.why}</p>
      <p className="b3-muted">
        Candidata · dias novos: {record?.trades ? `${plural(record.trades, "operação", "operações")}, ${money(record.total)}` : "nenhuma operação"}
        {record?.old && ` · anos antigos, de onde a regra saiu: ${plural(record.old.trades, "operação", "operações")}, ${money(record.old.total)}`}
      </p>
    </article>
  );
}

function state(r: RuleView, gray: string | null): string {
  const x = r.signal;
  if (!x) return r.waiting;
  const at = clock.format(x.signalAt);
  if (x.result) {
    if (x.result.why === "sem dados") return `sinal às ${at}, sem dados do fim`;
    return `${x.result.why} às ${clock.format(x.result.at)} · ${money(x.result.reais)}${x.result.estimated ? " (estimado)" : ""}`;
  }
  return `em operação desde ${at}${gray ? ` · ${gray.toLowerCase()}` : x.now === null ? "" : ` · agora ${money(x.now)}`}`;
}

const Situation = ({ rows, grayOf, caption }: { rows: RuleView[]; grayOf: (a: Asset) => string | null; caption: string }) => (
  <Table head={["Regra", "Hoje"]} caption={caption}>
    {rows.map((r) => (
      <tr key={r.method} className="b3-row">
        <th scope="row" className="b3-name">
          {r.name}
          <span className="b3-muted b3-sub">{NAME[r.asset]}</span>
        </th>
        <td data-label="Hoje" className="b3-num b3-name">
          {state(r, grayOf(r.asset))}
        </td>
      </tr>
    ))}
  </Table>
);

interface Checked {
  sessions: number;
  candles: { onTime: number; middleMs: number; worstMs: number };
  same: number;
  slip: { n: number; reais: number } | null;
  differences: Array<{ asset: Asset; date: string; name: string; signalAt: number; side: 1 | -1; where: string; reason: string }>;
}
const SHOWN = 20;

/** Did the screen show what the night found? */
function Check() {
  const [answer] = useAnswer<Checked | { empty: true }>("/b3/scalp/conferencia");
  if (answer.kind !== "ok" || "empty" in answer.data) return null;
  const c = answer.data;
  return (
    <details>
      <summary>
        Conferência com os negócios da B3: {plural(c.same, "sinal igual", "sinais iguais")}, {plural(c.differences.length, "diferença", "diferenças")}
      </summary>
      <p className="b3-lead">
        {plural(c.sessions, "pregão conferido", "pregões conferidos")}, com {plural(c.candles.onTime, "candle avaliado", "candles avaliados")} na hora: atraso comum de {number(c.candles.middleMs / 1000, 1)} s, maior de {number(c.candles.worstMs / 1000, 1)} s.
        {c.slip && ` Em ${plural(c.slip.n, "sinal seguido", "sinais seguidos")} do começo ao fim, o preço da tela deu ${money(c.slip.reais)} por operação em relação à simulação da noite.`}
      </p>
      {c.differences.length > 0 && (
        <Table head={["Sinal", "Onde", "Motivo provável"]} caption={c.differences.length > SHOWN ? `As ${SHOWN} últimas diferenças.` : undefined}>
          {c.differences.slice(0, SHOWN).map((x) => (
            <tr key={`${x.name}${x.signalAt}${x.where}`} className="b3-row">
              <th scope="row" className="b3-name">
                {date(x.date)} {clock.format(x.signalAt)}
                <span className="b3-muted b3-sub">
                  {x.asset} · {x.name}
                </span>
              </th>
              <Num label="Onde">{x.where}</Num>
              <td data-label="Motivo provável" className="b3-num b3-name">
                {x.reason}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </details>
  );
}
