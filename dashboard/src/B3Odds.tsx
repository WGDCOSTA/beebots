// The old days in charts: each with its numbers in a table under it. Nothing here is a signal.
import { useState } from "react";
import type { BrokersView } from "../../src/b3/stats/brokers.js";
import type { SceneOdds } from "../../src/b3/stats/scenes.js";
import { net } from "./B3Bars";
import type { AbroadSide, After, OutlookView, Share } from "./B3Feed";
import { chance, Choice, date, digits, hour, Num, number, pct, signed, Table, type Asset } from "./B3Shell";
import { Waiting } from "./B3Tape";

export type Size = "p" | "m" | "g";
interface Both {
  day: Share;
  rest: Share;
}
interface Odd {
  n: number;
  share: number;
  points: number;
  /** How far from half luck alone may go. */
  luck: number;
  beyondLuck: boolean;
}
interface OddRow {
  kind: string;
  name: string;
  /** What counts as right. */
  expects: string;
  n: number;
  after: Record<After, Odd | null>;
}
export interface Report {
  asset: Asset;
  periods: [string, string];
  sizes: Array<{ id: Size; from: number; to: number | null }>;
  times: Array<{ time: string } & Record<Size, Both>>;
  abroad: Array<{ id: AbroadSide } & Both>;
  hours: Array<{ hour: number; low: number; middle: number; high: number }>;
  gaps: Array<{ upTo: number | null; share: Share }>;
  odds: { source: "diario" | "dezembro"; sessions: number; cost: number; rows: Array<{ kind: string; name: string; bet: "a favor" | "contra"; n: number; after: Record<After, Odd | null> }> };
  scenes: SceneOdds;
  readings: { sessions: number; enough: number; since: string | null; cost: number; rows: Array<Omit<OddRow, "expects">> };
  brokers: BrokersView | null;
}

const AFTER = [1, 5, 15, 30] as const;
const percent = (x: number) => `${number(100 * x, 1)}%`;
/** Reais a point, one contract. */
const POINT: Record<Asset, number> = { WIN: 0.2, WDO: 10 };
const TICK: Record<Asset, number> = { WIN: 5, WDO: 0.5 };

const [W, H] = [300, 170];
const [L, R, T, B] = [38, 10, 10, 24];
const [LOW, HIGH] = [0.4, 1];
const LINES = [["day", "Fecha do mesmo lado", "b3-s-strategy"], ["rest", "Ainda anda para esse lado", "b3-s-cdi"]] as const;

export function DayOdds({ r, o }: { r: Report; o: OutlookView | null }) {
  const label = (s: Report["sizes"][number]) => (s.to === null ? `${percent(s.from)} ou mais` : `${percent(s.from)} a ${percent(s.to)}`);
  const x = (i: number) => L + 8 + (i / (r.times.length - 1)) * (W - L - R - 16);
  const y = (v: number) => T + (1 - (v - LOW) / (HIGH - LOW)) * (H - T - B);
  const far = o?.side ? Math.abs(o.move) : null;
  return (
    <section className="b3-panel b3-span">
      <h3>O dia fecha do lado em que já está?</h3>
      <p className="b3-lead">
        Pela hora e pela distância do fechamento anterior. A linha azul sobe porque o movimento já aconteceu; a laranja mostra o que ainda resta dali até o fim, e fica perto de 50%: cara ou coroa.
      </p>
      <ul className="b3-legend">
        {LINES.map(([k, name, c]) => (
          <li key={k}>
            <i className={`b3-key ${c}`} aria-hidden /> {name}
          </li>
        ))}
        {far !== null && <li>◯ Onde o dia de hoje está</li>}
      </ul>
      <div className="b3-three">
        {r.sizes.map((s) => {
          const mine = far !== null && far >= s.from && (s.to === null || far < s.to);
          return (
            <figure key={s.id} className={mine ? "b3-mine" : undefined}>
              <figcaption>
                Está a <strong>{label(s)}</strong>
              </figcaption>
              <svg viewBox={`0 0 ${W} ${H}`} className="b3-mini" role="img" aria-label={`Distância de ${label(s)}. ${r.times.map((t) => `${hour(t.time)}: ${chance(t[s.id].day.share)} e ${pct(t[s.id].rest.share)}`).join("; ")}.`}>
                {[0.5, 0.75, 1].map((v) => (
                  <g key={v}>
                    <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={v === 0.5 ? "b3-zero" : "b3-grid"} />
                    <text x={L - 6} y={y(v) + 4} textAnchor="end">
                      {pct(v)}
                    </text>
                  </g>
                ))}
                {r.times.map((t, i) => (
                  <text key={t.time} x={x(i)} y={H - 6} textAnchor="middle">
                    {hour(t.time)}
                  </text>
                ))}
                {LINES.map(([k, name, c]) => (
                  <g key={k} className={c}>
                    <polyline points={r.times.map((t, i) => `${x(i)},${y(t[s.id][k].share)}`).join(" ")} />
                    {r.times.map((t, i) => (
                      <g key={t.time}>
                        {mine && t.time === o!.from && <circle cx={x(i)} cy={y(t[s.id][k].share)} r={8} className="b3-ring" />}
                        <circle cx={x(i)} cy={y(t[s.id][k].share)} r={4}>
                          <title>{`${hour(t.time)} · ${name}: ${chance(t[s.id][k].share)} de ${t[s.id][k].n} dias`}</title>
                        </circle>
                      </g>
                    ))}
                  </g>
                ))}
              </svg>
            </figure>
          );
        })}
      </div>
      <details>
        <summary>Ver em tabela</summary>
        <Table head={["Hora", ...r.sizes.map(label)]} caption={`Contagem de ${r.periods[0]} e de ${r.periods[1]}. O número grande diz em quantos dias o fechamento ficou do mesmo lado.`}>
          {r.times.map((t) => (
            <tr key={t.time} className="b3-row">
              <th scope="row">{hour(t.time)}</th>
              {r.sizes.map((s) => (
                <Num key={s.id} label={label(s)}>
                  {chance(t[s.id].day.share)}
                  <span className="b3-muted b3-sub">depois: {pct(t[s.id].rest.share)}</span>
                  <span className="b3-muted b3-sub">{number(t[s.id].day.n)} dias</span>
                </Num>
              ))}
            </tr>
          ))}
        </Table>
      </details>
    </section>
  );
}

const share = (x: Share, dot = false) => (
  <span className="b3-track b3-half">
    {!dot && <i className="b3-s-strategy" style={{ width: `${100 * x.share}%` }} />}
    <u style={{ left: `${100 * x.low}%`, width: `${100 * (x.high - x.low)}%` }} />
  </span>
);
const ABROAD: Record<AbroadSide, string> = { igual: "S&P 500 a favor", calmo: "S&P 500 quase parado", contra: "S&P 500 contra" };

export function Abroad({ r }: { r: Report }) {
  return (
    <section className="b3-panel">
      <h3>Com o mercado americano a favor ou contra</h3>
      <p className="b3-lead">Em quantos dias o fechamento ficou do lado em que o preço já estava.</p>
      <ul className="b3-rank">
        {r.abroad.map((x) => (
          <li key={x.id}>
            <span>{ABROAD[x.id]}</span>
            {share(x.day)}
            <span>
              {chance(x.day.share)}
              <span className="b3-muted b3-sub">depois: {pct(x.rest.share)}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="b3-muted">
        Linha do meio: 50%. Traço claro: de uma época à outra. Todas as horas juntas.{r.asset === "WDO" && " Para o dólar, o S&P 500 a favor é o que vai para o lado contrário."}
      </p>
    </section>
  );
}

export function Gaps({ r }: { r: Report }) {
  const label = (i: number) => (r.gaps[i]!.upTo === null ? `Mais de ${percent(r.gaps[i - 1]!.upTo!)}` : `Até ${percent(r.gaps[i]!.upTo!)}`);
  return (
    <section className="b3-panel">
      <h3>Abriu longe: o preço volta ao fechamento anterior?</h3>
      <p className="b3-lead">Pela distância da abertura (o gap), em quantos dias o preço voltou antes do fim.</p>
      <ul className="b3-rank">
        {r.gaps.map((g, i) => (
          <li key={g.upTo}>
            <span>{label(i)}</span>
            {share(g.share)}
            <span>
              {pct(g.share.share)}
              <span className="b3-muted b3-sub">{number(g.share.n)} dias</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="b3-muted">Linha do meio: 50%. Traço claro: de uma época à outra.</p>
    </section>
  );
}

export function Hours({ r, last, now }: { r: Report; last: number | null; now: number | null }) {
  const { asset } = r;
  const size = (x: number) => (last === null ? null : Math.round((x * last) / TICK[asset]) * TICK[asset]);
  const text = (x: number) => {
    const points = size(x);
    return points === null ? `${number(100 * x, 2)}%` : `${number(points, digits(asset))} pontos`;
  };
  const reais = (x: number) => {
    const points = size(x);
    return points === null ? null : <span className="b3-muted b3-sub">R$ {number(points * POINT[asset])} por contrato</span>;
  };
  const hours = r.hours.filter((h) => h.hour);
  const of = (h: number) => hour(`${String(h).padStart(2, "0")}:00`);
  const most = Math.max(...hours.map((h) => h.high));
  const at = (x: number) => `${(100 * x) / most}%`;
  const session = r.hours.find((h) => !h.hour);
  return (
    <section className="b3-panel">
      <h3>Quanto o preço costuma andar em cada hora</h3>
      <p className="b3-lead">Da mínima à máxima, em {r.periods[1]}. Ajuda a ver se o seu stop cabe no vai e vem normal da hora.</p>
      <ul className="b3-rank b3-hours">
        {hours.map((h) => (
          <li key={h.hour} className={h.hour === now ? "b3-here" : undefined} title={`Hora calma ${text(h.low)}, normal ${text(h.middle)}, agitada ${text(h.high)}`}>
            <span>
              {h.hour === now ? "▸ " : ""}
              {of(h.hour)}
            </span>
            <span className="b3-track">
              <u className="b3-range" style={{ left: at(h.low), width: at(h.high - h.low) }} />
              <s style={{ left: at(h.middle) }} />
            </span>
            <span>
              {text(h.middle)}
              {reais(h.middle)}
            </span>
          </li>
        ))}
      </ul>
      <p className="b3-muted">
        Barra: da hora calma à agitada, metade dos dias. Linha branca: o normal.{session && ` O pregão inteiro anda ${text(session.middle)}.`}
      </p>
      <details>
        <summary>Ver em tabela</summary>
        <Table head={["Hora", "Hora calma", "Normal", "Hora agitada"]} caption={`Uma em cada 4 horas anda menos que a calma; uma em cada 4 anda mais que a agitada. Valores brutos${last === null ? "" : `, com o preço de agora (${number(last, digits(asset))})`}.`}>
          {r.hours.map((h) => (
            <tr key={h.hour} className="b3-row">
              <th scope="row">{h.hour ? `${of(h.hour)} às ${of(h.hour + 1)}` : "Pregão inteiro"}</th>
              {([["Hora calma", h.low], ["Normal", h.middle], ["Hora agitada", h.high]] as const).map(([k, v]) => (
                <Num key={k} label={k}>
                  {text(v)}
                  {reais(v)}
                </Num>
              ))}
            </tr>
          ))}
        </Table>
      </details>
    </section>
  );
}

/** The scale of the dots: from 10% to 90%. */
const spot = (x: number) => `${Math.max(0, Math.min(100, ((x - 0.1) / 0.8) * 100))}%`;

/** The chosen time of each kind against luck, and all the times in a table. */
function Against({ rows, asset, what }: { rows: OddRow[]; asset: Asset; what: string }) {
  const [m, setM] = useState<"1" | "5" | "15" | "30">("5");
  const after = Number(m) as After;
  const d = asset === "WIN" ? 0 : 2;
  return (
    <>
      <Choice label="Tempo depois" options={AFTER.map((t) => [String(t) as typeof m, `${t} min`])} value={m} onChange={setM} />
      <ul className="b3-rank">
        {rows.map((x) => {
          const a = x.after[after];
          return (
            <li key={x.kind} title={a ? `${number(a.n)} vezes` : undefined}>
              <span>{x.name}</span>
              <span className="b3-track b3-half">
                {a && (
                  <>
                    <em style={{ left: spot(0.5 - a.luck), right: `calc(100% - ${spot(0.5 + a.luck)})` }} />
                    <b className="b3-s-strategy" style={{ left: spot(a.share) }} />
                  </>
                )}
              </span>
              <span>
                {a ? `${a.beyondLuck ? "● " : ""}${pct(a.share)}` : "—"}
                {a && <span className="b3-muted b3-sub">{signed(a.points, d)} pontos</span>}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="b3-muted">Bolinha: em quantos por cento das vezes o preço foi para o lado esperado. Faixa cinza: o que o acaso sozinho daria. Linha do meio: 50%.</p>
      <details>
        <summary>Ver em tabela</summary>
        <Table head={[what, "Vezes", ...AFTER.map((t) => `${t} min`)]} caption="Embaixo, a média em pontos, antes dos custos.">
          {rows.map((x) => (
            <tr key={x.kind} className="b3-row">
              <th scope="row" className="b3-name">
                {x.name}
                <span className="b3-muted b3-sub">{x.expects}</span>
              </th>
              <Num label="Vezes">{number(x.n)}</Num>
              {AFTER.map((t) => {
                const a = x.after[t];
                return (
                  <Num key={t} label={`${t} min`}>
                    {a ? `${a.beyondLuck ? "● " : ""}${pct(a.share)}` : "—"}
                    {a && <span className="b3-muted b3-sub">{signed(a.points, d)} pontos</span>}
                  </Num>
                );
              })}
            </tr>
          ))}
        </Table>
      </details>
    </>
  );
}

const anyBeyond = (rows: Array<Pick<OddRow, "after">>) => rows.some((x) => AFTER.some((t) => x.after[t]?.beyondLuck));

export function Reactions({ o, asset }: { o: Report["odds"]; asset: Asset }) {
  const rows = o.rows.map((x) => ({ ...x, expects: x.bet === "a favor" ? "espera que o preço siga o agressor" : "espera que o preço vá contra o agressor" }));
  return (
    <section className="b3-panel">
      <h3>O que o preço fez depois de cada agressão</h3>
      <p className="b3-lead">
        {anyBeyond(rows) ? "As marcadas com ● saem da faixa do acaso." : "Nenhuma sai da faixa do acaso: sozinha, a agressão ainda não mostra para onde o preço vai."} Entrar e sair custa {number(o.cost, asset === "WIN" ? 1 : 2)} pontos.{" "}
        {o.source === "diario" ? `Do seu diário: ${number(o.sessions)} pregões.` : `De ${number(o.sessions)} pregões entre 27/11 e 23/12/2026; quando o seu diário tiver esse tanto, passam a ser os dele.`}
      </p>
      <Against rows={rows} asset={asset} what="Reação" />
    </section>
  );
}

const EXPECTS: Record<string, string> = {
  fila: "espera que o preço vá para longe da fila maior",
  parede: "espera que o preço se afaste do lote",
  ritmo: "espera que o preço siga quem agride mais",
  lotes: "espera que o preço siga os lotes grandes",
  varrida: "espera que o preço siga a varrida",
};

export function ReadingOdds({ o, asset }: { o: Report["readings"]; asset: Asset }) {
  const ready = o.sessions >= o.enough;
  const days = `${number(o.sessions)} ${o.sessions === 1 ? "pregão" : "pregões"}`;
  return (
    <section className="b3-panel">
      <h3>O que o preço fez depois de cada leitura do book e da fita</h3>
      {!o.sessions && <Waiting>A gravação começa sozinha no primeiro pregão com book ou fita ao vivo</Waiting>}
      {o.sessions > 0 && (
        <>
          <p className="b3-lead">
            {!ready && <strong>Ainda juntando: {number(o.sessions)} de {number(o.enough)} pregões. Não conclua nada antes disso. </strong>}
            {ready && (anyBeyond(o.rows) ? "As marcadas com ● saem da faixa do acaso. " : "Nenhuma sai da faixa do acaso até agora. ")}
            {ready && `Gravadas em ${days} desde ${date(o.since!)}. `}
            Entrar e sair custa {number(o.cost, asset === "WIN" ? 1 : 2)} pontos.
          </p>
          <Against rows={o.rows.map((x) => ({ ...x, expects: EXPECTS[x.kind]! }))} asset={asset} what="Leitura" />
        </>
      )}
    </section>
  );
}

export function Brokers({ b }: { b: Report["brokers"] }) {
  const most = Math.max(...(b?.rows ?? []).map((x) => x.share), 0.01);
  return (
    <section className="b3-panel b3-span">
      <h3>O estilo de cada corretora ao agredir</h3>
      {!b && <p className="b3-lead">Aparece depois da primeira noite do diário, que baixa os negócios da B3 com o nome das corretoras.</p>}
      {b && (
        <>
          <p className="b3-lead">Parte de toda a agressão dos últimos {number(b.sessions)} pregões baixados. A B3 mostra a corretora, nunca o cliente. Quem agrediu é deduzido dos negócios.</p>
          <ul className="b3-rank b3-two">
            {b.rows.map((x) => (
              <li key={x.code}>
                <span>{x.name}</span>
                <span className="b3-track">
                  <i className="b3-s-strategy" style={{ width: `${(100 * x.share) / most}%` }} />
                </span>
                <span>
                  {percent(x.share)}
                  <span className="b3-muted b3-sub">{number(x.perOrder, 1)} por ordem</span>
                </span>
              </li>
            ))}
          </ul>
          <details>
            <summary>Ver em tabela</summary>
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
          </details>
        </>
      )}
    </section>
  );
}
