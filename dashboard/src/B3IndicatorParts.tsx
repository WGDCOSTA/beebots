// The pieces of #/b3/indicadores: one indicator in detail, why the price moves, the marks of the moment and the full table.
import { useState } from "react";
import { ABOUT } from "../../src/b3/indicators/about.js";
import { defaults, specOf } from "../../src/b3/indicators/calc.js";
import { why } from "../../src/b3/indicators/why.js";
import type { Board, Id, Item, Past, Side, Sides, Stir, Taste } from "./b3Board";
import { MOST } from "./b3Board";
import { Dial, type Zone } from "./B3Dial";
import type { B3Snapshot } from "./B3Feed";
import { joined, tradesOf, type Market } from "./b3Prices";
import { NAME, Num, number, pct, signed, Table } from "./B3Shell";
import { quoteOf } from "./B3TradeChart";
import { HERE } from "./b3Time";

const AFTER = [1, 3, 6] as const;
/** The one in the headline: neither the next candle nor half a session. */
const MAIN = 1;
export const sizeName = (m: string | number) => (Number(m) === 60 ? "1 hora" : `${m} min`);
export const MARKET: Record<Market, { name: string; d: number; points: number; point: number | null; unit: string }> = {
  WIN: { name: NAME.WIN, d: 0, points: 0, point: 0.2, unit: "pontos" },
  WDO: { name: NAME.WDO, d: 1, points: 2, point: 10, unit: "pontos" },
  XAU: { name: "Ouro (XAUUSD)", d: 2, points: 2, point: null, unit: "dólares por onça" },
};
type M = (typeof MARKET)[Market];
export const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, hour: "2-digit", minute: "2-digit" });
export const full = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const day = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, day: "2-digit", month: "2-digit" });

export interface Kind {
  d: number;
  unit: string;
}
const kindOf = (id: Id, b: Board): Kind => ({ d: ABOUT[id].d ?? MARKET[b.market].d, unit: ABOUT[id].unit ?? "" });
export const lineText = (x: number | null, { d, unit }: Kind) => (x === null ? "—" : `${signed(x, d).replace("+", "")}${unit}`);
export const valueOf = (i: Item, b: Board) => lineText(i.value, kindOf(i.id, b));
export const short = (s: Side) => String(s) as "1" | "0" | "-1";
export const ARROW: Record<Side, string> = { "1": "▲", "0": "○", "-1": "▼" };
/** What only tells how much the price moves gets no arrow. */
const markOf = (id: Id, side: Side) => (specOf(id).kind === "size" ? "◆" : ARROW[side]);
export const saysOf = (i: Item) => `${markOf(i.id, i.side)} ${ABOUT[i.id].says[short(i.side)]}`;
const EXPECTS: Record<Side, string> = { "1": "▲ os livros esperam alta", "0": "○ os livros não esperam nada", "-1": "▼ os livros esperam queda" };

const of = <T,>(x: Sides<T> | null, side: Side) => (x && side ? (side === 1 ? x.rise : x.fall) : null);
const times = (x: number) => `${number(x, 2)}×`;

/** In a card: how often it came true. */
export function Hits({ i }: { i: Item }) {
  if (i.own) return <span className="b3-muted">Período mudado: acerto não medido</span>;
  const [p, q] = [of(i.past, i.side)?.[MAIN], of(i.size, i.side)?.[MAIN]];
  if (p) return <span className="b3-muted">Acertou {pct(p.share)}{p.verdict === "acaso" ? ", igual ao acaso" : p.verdict === "contra" ? ", pior que o acaso" : p.verdict === "paga" ? ", e pagou o custo" : ", sem pagar o custo"}</span>;
  if (q) return <span className="b3-muted">Depois, o preço andou {times(q.times)} o comum{q.verdict === "acaso" ? " (acaso)" : ""}</span>;
  return <span className="b3-muted">{i.size ? "Não diz o lado" : "Neutro: sem acerto a mostrar"}</span>;
}

/** The dial's ends: fixed, or as far from zero as the line went in the chart. */
function rangeOf(i: Item): [number, number] {
  const far = Math.max(...i.lines.flat().map((v) => Math.abs(v ?? 0)), Math.abs(i.value ?? 0), 1e-9);
  const { range, bands } = ABOUT[i.id];
  if (range) return [range[0], range[1]];
  if (i.id === "vortex") return [0.5, 1.5];
  return bands && bands[0]! > 0 ? [0, Math.max(2 * bands.at(-1)!, far)] : [-far, far];
}
const [BUY, SELL] = ["b3-buy", "b3-sell"] as const;
/** Coloured only where the zone itself is the reading. */
function zonesOf({ id, side }: Item, [lo, hi]: [number, number]): Zone[] {
  const bands = ABOUT[id].bands ?? [];
  const cuts = [lo, ...bands, hi];
  const tone = (k: number): Zone["tone"] => {
    if (id === "adx") return k ? (side < 0 ? SELL : BUY) : undefined;
    if (id === "cmf") return k === 0 ? SELL : k === 2 ? BUY : undefined;
    if (["roc", "awesome", "forcaindex"].includes(id)) return k ? BUY : SELL;
    if (["ifr", "ifrest", "estocastico", "williams", "cci", "ultimate", "mfi"].includes(id)) return k === 0 ? BUY : k === 2 ? SELL : undefined;
    return undefined;
  };
  return cuts.slice(1).map((to, k): Zone => ({ from: cuts[k]!, to, ...(tone(k) && { tone: tone(k)! }) }));
}

function Settings({ i, taste, setTaste }: { i: Item; taste: Taste; setTaste: (t: Taste) => void }) {
  const { params } = specOf(i.id);
  const now = taste.settings[i.id] ?? defaults(i.id);
  const [typed, setTyped] = useState(now.map(String));
  if (!params.length) return <p className="b3-muted">Este não tem período para mudar.</p>;
  const values = typed.map(Number);
  const wrong = params.find((p, k) => !Number.isInteger(values[k]) || values[k]! < p.min || values[k]! > p.max);
  const save = (v: number[]) => {
    const { [i.id]: _, ...rest } = taste.settings;
    setTaste({ ...taste, settings: v.some((x, k) => x !== params[k]!.value) ? { ...rest, [i.id]: v } : rest });
    setTyped(v.map(String));
  };
  return (
    <form
      className="b3-i-set"
      onSubmit={(e) => {
        e.preventDefault();
        if (!wrong) save(values);
      }}
    >
      {params.map((p, k) => (
        <label key={p.name}>
          {p.name}
          <input type="number" inputMode="numeric" min={p.min} max={p.max} step={1} value={typed[k]} onChange={(e) => setTyped(typed.map((x, n) => (n === k ? e.target.value : x)))} />
        </label>
      ))}
      <button type="submit" disabled={!!wrong || values.every((v, k) => v === now[k])}>
        Aplicar
      </button>
      {i.own && (
        <button type="button" onClick={() => save(defaults(i.id))}>
          Padrão ({defaults(i.id).join(", ")})
        </button>
      )}
      {wrong && (
        <span className="b3-muted" role="alert">
          {wrong.name}: de {wrong.min} a {wrong.max}
        </span>
      )}
    </form>
  );
}

export function Detail({ i, b, taste, setTaste }: { i: Item; b: Board; taste: Taste; setTaste: (t: Taste) => void }) {
  const a = ABOUT[i.id];
  const m = MARKET[b.market];
  const spec = specOf(i.id);
  const kind = kindOf(i.id, b);
  const range = rangeOf(i);
  const says = i.value === null ? "Faltam candles" : a.says[short(i.side)];
  const dial = !spec.over && (a.range || a.bands);
  const on = taste.over.includes(i.id);
  return (
    <div className="b3-i-detail">
      <section className="b3-panel">
        <h3>{a.full}</h3>
        {dial && <Dial value={i.value} text={valueOf(i, b)} range={range} zones={zonesOf(i, range)} marks={(a.bands ?? []).map((v) => [v, number(v, Number.isInteger(v) ? 0 : 2)])} label={`${a.full}: ${valueOf(i, b)}, ${says}`} />}
        <p className="b3-reading">
          <strong>{says}</strong>
          {i.value !== null && spec.kind === "way" && <span>{EXPECTS[i.side]}</span>}
          {i.value !== null && <span className="b3-muted">{i.age === 1 ? "começou neste candle" : `há ${number(i.age)} candles`}</span>}
          {i.soon && i.soon.side !== i.side && <span className="b3-muted">Com o candle de agora, iria para “{a.says[short(i.soon.side)]}”. Pode mudar até ele fechar.</span>}
        </p>
        {!dial && (
          <dl className="b3-i-lines">
            {a.lines.map((name, k) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>
                  {lineText(i.last[k] ?? null, kind)}
                  {spec.over && b.price !== null && i.last[k] != null && <span className="b3-muted"> o preço está {signed(b.price - i.last[k]!, m.points || 1)}</span>}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </section>
      <section className="b3-panel">
        <h3>O que é e como ler</h3>
        <p className="b3-lead">
          {a.what} {a.how}
        </p>
        <Settings key={`${i.id}${taste.settings[i.id]?.join() ?? ""}`} {...{ i, taste, setTaste }} />
        {spec.over && (
          <p>
            <button type="button" disabled={!on && taste.over.length >= MOST} onClick={() => setTaste({ ...taste, over: on ? taste.over.filter((x) => x !== i.id) : [...taste.over, i.id] })}>
              {on ? "Tirar do gráfico" : taste.over.length >= MOST ? `Gráfico cheio: cabem ${MOST}` : "Deixar no gráfico"}
            </button>
          </p>
        )}
      </section>
      {i.size ? <Stirred i={i} size={i.size} /> : <Measured i={i} b={b} m={m} />}
    </div>
  );
}

const candles = (n: number) => (n === 1 ? "1 candle" : `${n} candles`);
const points = (x: number, m: M) => `${signed(x, m.points)} ${m.points === 0 && Math.abs(Math.round(x)) === 1 ? "ponto" : m.unit}`;
const reais = (x: number, m: M) => (m.point === null ? "" : ` (R$ ${number(Math.abs(x) * m.point, 2)} por contrato)`);
const luckOf = (p: Past) => `${pct(Math.max(0, p.chance - p.luck), 1)} a ${pct(Math.min(1, p.chance + p.luck), 1)}`;

function verdict(p: Past, b: Board, m: M): string {
  const cost = `${number(b.cost, m.points || 1)} ${m.unit}${reais(b.cost, m)}`;
  if (p.verdict === "acaso") return "É o que o acaso daria: sozinha, esta leitura não mostrou para onde o preço vai.";
  if (p.verdict === "contra") return "Errou mais do que o acaso explica: o preço costumou ir para o outro lado.";
  if (p.verdict === "nao-paga") return `Acertou um pouco mais que o acaso, mas o ganho médio não pagou os ${cost} de entrar e sair nas duas épocas.`;
  return `Acertou mais que o acaso, e o ganho médio, em pontos de hoje, passou dos ${cost} de entrar e sair nas duas épocas. É uma pista, não uma prova: contamos mais de 3 mil combinações, e algumas passam por sorte.`;
}

/** From 30% to 70%. */
const place = (x: number) => `${Math.max(0, Math.min(100, ((x - 0.3) / 0.4) * 100))}%`;
const KEY = "Entrada na abertura do candle seguinte. Bolinha: o acerto. Faixa cinza: o que o acaso daria. ●: saiu do acaso nas duas épocas. Linha do meio: 50%.";

const Mark = ({ name, p }: { name: string; p: Past }) => (
  <li title={`${number(p.n)} casos`}>
    <span>{name}</span>
    <span className="b3-track b3-half">
      <em style={{ left: place(p.chance - p.luck), right: `calc(100% - ${place(p.chance + p.luck)})` }} />
      <b className="b3-s-strategy" style={{ left: place(p.share) }} />
    </span>
    <span>
      {p.verdict === "acaso" ? "" : "● "}
      {pct(p.share, 1)}
    </span>
  </li>
);

function Measured({ i, b, m }: { i: Item; b: Board; m: M }) {
  const says = ABOUT[i.id].says;
  const after = of(i.past, i.side);
  const p = after?.[MAIN];
  if (!i.past)
    return (
      <section className="b3-panel">
        <h3>Quantas vezes isso deu certo</h3>
        <p className="b3-lead">Não medido. A conta dos anos antigos foi feita com o período padrão ({defaults(i.id).join(", ")}). Com {i.params.join(", ")}, o acerto pode ser outro.</p>
      </section>
    );
  return (
    <section className="b3-panel">
      <h3>Quantas vezes isso deu certo</h3>
      {!p && (
        <>
          <p className="b3-lead">
            {i.value === null ? "Ainda sem leitura." : "Agora está neutro."} Quando este indicador entrou numa leitura, o preço foi para o lado esperado, {candles(AFTER[MAIN])} depois, em:
          </p>
          <ul className="b3-rank">
            {([1, -1] as const).map((side) => {
              const x = of(i.past, side)![MAIN];
              return x && <Mark key={side} name={`${ARROW[side]} ${says[short(side)]}`} p={x} />;
            })}
          </ul>
          <p className="b3-muted">{KEY}</p>
        </>
      )}
      {p && after && (
        <>
          <p className="b3-direction">{pct(p.share, 1)} das vezes</p>
          <p className="b3-lead">
            em {number(p.n)} casos, o preço {i.side === 1 ? "subiu" : "caiu"} {candles(AFTER[MAIN])} depois de o indicador entrar em “{says[short(i.side)]}”. O acaso sozinho daria de {luckOf(p)}.
          </p>
          <ul className="b3-rank">{after.map((x, k) => x && <Mark key={AFTER[k]} name={`${candles(AFTER[k]!)} depois`} p={x} />)}</ul>
          <p className="b3-muted">{KEY}</p>
          <p>
            <strong>{verdict(p, b, m)}</strong>
          </p>
          <dl className="b3-facts">
            {i.periods.map((name, k) => (
              <div key={name}>
                <dt className="b3-muted">{name}</dt>
                <dd>
                  {pct(p.shares[k]!)}
                  <span className="b3-muted b3-sub">em média {points(p.points[k]!, m)}, antes dos custos</span>
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}

const STIR: Record<Stir["verdict"], string> = { acaso: "igual ao acaso", mais: "● mexe mais", menos: "● mexe menos" };
function Stirred({ i, size }: { i: Item; size: Sides<Stir> }) {
  const sides = i.side ? [i.side] : ([1, -1] as const);
  return (
    <section className="b3-panel">
      <h3>O que veio depois</h3>
      <p className="b3-lead">Este indicador não diz o lado, só quanto o preço costuma andar. 1× é o movimento comum naquele horário do dia.</p>
      {sides.map((side) => (
        <div key={side}>
          <h4>{ABOUT[i.id].says[short(side)]}</h4>
          <dl className="b3-i-lines">
            {of(size, side)!.map(
              (x, k) =>
                x && (
                  <div key={AFTER[k]}>
                    <dt>
                      {candles(AFTER[k]!)} depois <span className="b3-muted">({number(x.n)} casos)</span>
                    </dt>
                    <dd>
                      {times(x.times)} <span className="b3-muted">{STIR[x.verdict]}</span>
                    </dd>
                  </div>
                ),
            )}
          </dl>
        </div>
      ))}
      <p className="b3-muted">
        De {i.periods[0]} e de {i.periods[1]}. ●: saiu do acaso nas duas épocas.
      </p>
    </section>
  );
}

const SIZE = { forte: "movimento forte", comum: "movimento comum", parado: "quase parado" };
const ICON: Record<string, string> = { nivel: "Nível", agressao: "Agressores", noticia: "Notícia", agenda: "Agenda", fora: "Mercado de fora", agitacao: "Agitação" };

/** What came together with the last move. */
export function Why({ b, live }: { b: Board; live: B3Snapshot | null }) {
  const m = MARKET[b.market];
  const now = live?.now ?? 0;
  const { alert } = live?.room ?? {};
  const w = why(
    { market: b.market, minutes: b.minutes, candles: joined(b, quoteOf(live, b.market)), items: b.items },
    {
      cause: live?.night.cause ?? null,
      alert: alert && alert.until > now ? alert : null,
      event: b.market === "XAU" ? null : (live?.news.now?.name ?? null),
      five: live?.stats.find((s) => s.asset === b.market)?.pressure.five ?? null,
    },
    (ts) => clock.format(ts),
  );
  return (
    <section className="b3-panel">
      <h3>Por que o preço está andando</h3>
      {w.points === null ? (
        <p className="b3-lead">Faltam candles deste pregão.</p>
      ) : (
        <>
          <p className="b3-direction">
            {w.side ? ARROW[w.side] : "○"} {points(w.points, m)}
          </p>
          <p className="b3-lead">
            {w.candles === 1 ? "no último candle" : `nos últimos ${w.candles} candles`}: {SIZE[w.size]}. O comum é {number(w.usual, m.points)}.
          </p>
          {w.reasons.length > 0 && (
            <ul className="b3-i-why">
              {w.reasons.map((r, k) => (
                <li key={k}>
                  <strong>
                    {r.side ? ARROW[r.side] : "◆"} {ICON[r.kind]}
                  </strong>
                  <span>{r.text}</span>
                  {!r.fits && r.side !== 0 && <span className="b3-muted">Aponta para o outro lado.</span>}
                </li>
              ))}
            </ul>
          )}
          {!w.reasons.length && <p>{w.side ? "Sem causa visível nos dados que temos: nenhum nível cruzado, notícia ou agressão fora do comum." : "Sem movimento que peça explicação."}</p>}
          {w.reasons.length > 0 && <p className="b3-muted">São coisas que aconteceram junto com o movimento. Acontecer junto não prova que foi a causa.</p>}
        </>
      )}
    </section>
  );
}

const SHOWN = 9;
/** Entries into readings, moves of the aggressors and simulated trades, the newest first. */
export function Marks({ b, mine, live, look }: { b: Board; mine: Item[]; live: B3Snapshot | null; look: (id: Id) => void }) {
  const turns = new Map<number, Array<[Id, Side]>>();
  for (const i of mine) for (const [at, side] of i.turns) turns.set(at, [...(turns.get(at) ?? []), [i.id, side]]);
  const from = b.candles.at(-SHOWN * 4)?.at ?? 0;
  const moves = live?.stats.find((s) => s.asset === b.market)?.pressure.moves ?? [];
  const trades = live ? tradesOf(live, b.market).filter((t) => !t.zone) : [];
  const rows = [
    ...[...turns].map(([at, ids]) => ({
      key: `i${at}`,
      at,
      body: ([1, -1, 0] as const).map((side) => {
        const some = ids.filter(([id, s]) => (specOf(id).kind === "size" ? side === 0 : s === side));
        return (
          some.length > 0 && (
            <span key={side}>
              {side ? ARROW[side] : "◆"}{" "}
              {some.map(([id, s]) => (
                <button key={id} type="button" className="b3-i-link" title={ABOUT[id].says[short(s)]} onClick={() => look(id)}>
                  {ABOUT[id].name}
                  {side === 0 ? `: ${ABOUT[id].says[short(s)].toLowerCase()}` : ""}
                </button>
              ))}
            </span>
          )
        );
      }),
    })),
    ...moves.map((x) => ({ key: `a${x.at}${x.kind}`, at: x.at, body: <span>{ARROW[x.side]} Agressores: {x.name.toLowerCase()}</span> })),
    ...trades.map((t) => ({ key: `t${t.key}`, at: t.at, body: <strong>{t.side > 0 ? "▲ Compra" : "▼ Venda"} simulada: {t.name}{t.team ? "" : ", em observação"}</strong> })),
  ]
    .filter((r) => r.at >= from)
    .sort((x, y) => y.at - x.at)
    .slice(0, SHOWN);
  const today = b.at === null ? "" : day.format(b.at);
  return (
    <section className="b3-panel">
      <h3>Marcações</h3>
      <p className="b3-lead">Quem entrou numa leitura em cada candle que fechou: ▲ esperam alta, ▼ esperam queda, ◆ sem lado.</p>
      {rows.length ? (
        <ol className="b3-i-marks">
          {rows.map((r) => (
            <li key={r.key}>
              <time dateTime={new Date(r.at).toISOString()}>{day.format(r.at) === today ? clock.format(r.at) : full.format(r.at)}</time>
              <div>{r.body}</div>
            </li>
          ))}
        </ol>
      ) : (
        <p>Nada mudou nos últimos candles.</p>
      )}
    </section>
  );
}

const WORD: Record<Past["verdict"], string> = { acaso: "acaso", contra: "● errou mais", "nao-paga": "● não paga o custo", paga: "● pagou o custo" };

export function Everything({ b }: { b: Board }) {
  const m = MARKET[b.market];
  const rows = b.items.flatMap((i) => (i.past || i.size ? ([1, -1] as const).map((side) => ({ i, side, past: of(i.past, side), size: of(i.size, side) })) : [])).filter((r) => (r.past ?? r.size)!.some(Boolean));
  if (!rows.length) return null;
  const mine = (r: (typeof rows)[number]) => r.i.side === r.side && r.i.value !== null;
  const cases = (r: (typeof rows)[number]) => (r.past ?? r.size)![MAIN]?.n;
  return (
    <details className="b3-panel b3-roomy">
      <summary>Ver o acerto de todas as leituras, em candles de {sizeName(b.minutes)}</summary>
      <Table
        head={["Leitura", "Vezes", ...AFTER.map((n) => `${candles(n)} depois`)]}
        caption={`A entrada é na abertura do candle seguinte à leitura. Embaixo de cada acerto, a média em ${m.unit} de cada época, antes do custo de ${number(b.cost, m.points || 1)}. ▸ marca as leituras de agora. Todos os casos entram na conta; quem faz uma operação por vez pode ganhar menos. Os que não dizem o lado mostram quanto o preço andou: 1× é o comum.`}
      >
        {rows.map((r) => (
          <tr key={`${r.i.id}${r.side}`} className="b3-row">
            <th scope="row" className="b3-name">
              {mine(r) ? "▸ " : ""}
              {ABOUT[r.i.id].name}: {ABOUT[r.i.id].says[short(r.side)].toLowerCase()}
              <span className="b3-muted b3-sub">{r.size ? "não diz o lado" : r.side === 1 ? "espera alta" : "espera queda"}</span>
            </th>
            <Num label="Vezes">{cases(r) ? number(cases(r)!) : "—"}</Num>
            {AFTER.map((n, k) => {
              const [p, q] = [r.past?.[k], r.size?.[k]];
              return (
                <Num key={n} label={`${candles(n)} depois`}>
                  {p ? pct(p.share) : q ? times(q.times) : "—"}
                  {p && (
                    <>
                      <span className="b3-muted b3-sub">{WORD[p.verdict]}</span>
                      <span className="b3-muted b3-sub">
                        {signed(p.points[0], m.points)} · {signed(p.points[1], m.points)}
                      </span>
                    </>
                  )}
                  {q && <span className="b3-muted b3-sub">{STIR[q.verdict]}</span>}
                </Num>
              );
            })}
          </tr>
        ))}
      </Table>
    </details>
  );
}
