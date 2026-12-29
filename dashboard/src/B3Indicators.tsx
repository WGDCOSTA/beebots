// #/b3/indicadores: the board of all the indicators, of the mini index, the mini dollar and gold. In place of a
// "confidence", how often each reading came true in the old years. The only signals here are those of the frozen rules.
import { useEffect, useRef, useState } from "react";
import { ABOUT, FAMILY } from "../../src/b3/indicators/about.js";
import { FAMILIES, IDS, MAJORITY, majority, scoreOf, specOf, votesOf, type Family } from "../../src/b3/indicators/calc.js";
import { beeName } from "./B3Bee";
import { FACTORY, MOST, useBoard, useTaste, type Board, type Id, type Item, type Side, type Taste } from "./b3Board";
import type { LineOf, Over } from "./B3Candles";
import { useFeed, type B3Snapshot } from "./B3Feed";
import { Card, state } from "./B3Live";
import { ARROW, clock, Detail, Everything, full, Hits, lineText, MARKET, Marks, saysOf, short, sizeName, valueOf, Why, type Kind } from "./B3IndicatorParts";
import { Opinions } from "./B3Opinion";
import { Followed } from "./B3Suggested";
import type { Market } from "./b3Prices";
import { Choice, Head, Login, Num, number, Table } from "./B3Shell";
import { Waiting } from "./B3Tape";
import { TradeChart } from "./B3TradeChart";

const SIZES = ["1", "5", "15", "30", "60"] as const;
type Size = (typeof SIZES)[number];
/** In the order in which they were put on the chart. The one looked at, when it is not among them, comes in white. */
const TONES = ["b3-s-hold", "b3-s-yellow", "b3-s-violet"];
const LOOKED = "b3-s-text";
const LOWER = ["b3-s-strategy", "b3-s-cdi", "b3-s-hold"];
const STEPS: Id[] = ["pivos", "camarilla", "fibonacci", "ontem", "abertura", "redondos", "perfil", "donchian"];

export function B3Indicators() {
  const { view, live, offline, ask } = useFeed();
  const [market, setMarket] = useState<Market>("WIN");
  const [size, setSize] = useState<Size>("5");
  const [picked, setPicked] = useState<Id>("ifr");
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    document.title = "Beebots B3 · Indicadores";
  }, []);
  if (view === "login")
    return (
      <main className="b3">
        <Login
          onDone={() => {
            void ask();
            setTurn((t) => t + 1);
          }}
        />
      </main>
    );
  return (
    <main className="b3 b3-wide">
      <Head tab="indicadores" onLeft={view === "data" ? () => void ask() : undefined} />
      {offline && (
        <p className="b3-warning" role="alert">
          ■ Sem conexão com o Beebots B3. Abra o atalho Beebots B3.
        </p>
      )}
      <Body key={turn} {...{ market, setMarket, size, setSize, picked, setPicked, live }} />
      <footer className="b3-muted">Somente consulta. Este programa não envia ordens.</footer>
    </main>
  );
}

function Body({ market, setMarket, size, setSize, picked, setPicked, live }: { market: Market; setMarket: (m: Market) => void; size: Size; setSize: (s: Size) => void; picked: Id; setPicked: (i: Id) => void; live: B3Snapshot | null }) {
  const [taste, setTaste] = useTaste();
  const shown = [...new Set([picked, ...taste.over])];
  const settings = Object.entries(taste.settings).map(([id, v]) => [id, ...v].join("."));
  const [b, error] = useBoard(market, size, `?linhas=${shown.join()}${settings.length ? `&ajuste=${settings.join()}` : ""}`);
  const m = MARKET[market];
  const now = b?.items.find((i) => i.id === picked) ?? b?.items[0];
  const detail = useRef<HTMLDivElement>(null);
  const look = (id: Id) => {
    setPicked(id);
    detail.current?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  };
  const silent = b?.items.filter((i) => i.value === null) ?? [];
  const mine = b?.items.filter((i) => !taste.off.includes(i.id)) ?? [];
  return (
    <>
      <div className="b3-bar">
        <Choice label="Ativo" options={(Object.keys(MARKET) as Market[]).map((k) => [k, MARKET[k].name])} value={market} onChange={setMarket} />
        <Choice label="Tempo de cada candle" options={SIZES.map((s) => [s, sizeName(s)])} value={size} onChange={setSize} />
        {b?.price != null && (
          <p>
            <strong>{number(b.price, m.d)}</strong> <span className="b3-muted">fechamento das {b.stale ? full.format(b.at!) : clock.format(b.at!)}</span>
          </p>
        )}
      </div>
      <p className="b3-lead">O que cada indicador mostra agora e quantas vezes essa leitura deu certo em dias antigos. Serve para a sua análise; os indicadores não mandam comprar nem vender.</p>
      {error && (
        <p className="b3-warning" role="alert">
          ■ {error}
        </p>
      )}
      {b?.at != null && b.stale && <p className="b3-warning">■ Mercado fechado ou sem dados novos. Estas são as leituras das {full.format(b.at)}.</p>}
      {b && silent.length > 0 && (
        <p className="b3-warning">
          ■ {b.have ? `Há ${number(b.have)} candles de ${sizeName(size)}. Faltam candles para: ${silent.map((i) => ABOUT[i.id].name).join(", ")}.` : "Ainda não há candles deste ativo."} {market === "XAU" ? "Eles chegam sozinhos da internet." : "Abra o MetaTrader 5 e o atalho Beebots B3. À noite, pnpm b3:scalp diario traz os pregões anteriores."}
        </p>
      )}
      {!b && !error && <Waiting>Carregando</Waiting>}
      {b && now && b.candles.length > 0 && (
        <>
          <Votes b={b} mine={mine} live={live} />
          {live && <Followed list={live.suggested.filter((s) => s.market === market)} />}
          <Opinions market={market} minutes={size} off={taste.off.join()} settings={settings.join()} stale={b.stale} />
          <div className="b3-i-desk">
            <div className="b3-stack">
              <Drawn {...{ b, now, live, taste, setTaste }} />
              <div ref={detail} className="b3-i-spot">
                <Detail {...{ i: now, b, taste, setTaste }} />
              </div>
            </div>
            <div className="b3-stack">
              <Why b={b} live={live} />
              <Marks b={b} mine={mine} live={live} look={look} />
            </div>
          </div>
          <Cards {...{ b, picked: now.id, look, taste, setTaste }} />
          <Everything b={b} />
        </>
      )}
      {live && <Rules market={market} live={live} />}
    </>
  );
}

const VOTE: Record<Side, string> = { "1": "▲ alta", "0": "○ sem lado", "-1": "▼ queda" };
const TONE: Record<Side, string> = { "1": "b3-buy", "0": "", "-1": "b3-sell" };

function Votes({ b, mine, live }: { b: Board; mine: Item[]; live: B3Snapshot | null }) {
  const votes = votesOf(mine);
  const score = scoreOf(votes);
  const side = majority(score);
  const measured = mine.length === b.items.length && !mine.some((i) => i.own);
  const past = measured && side ? (side > 0 ? b.score.past.rise : b.score.past.fall)[1] : null;
  const p = live?.stats.find((s) => s.asset === b.market)?.pressure;
  const all = p?.five ? p.five.buy + p.five.sell : 0;
  return (
    <section aria-label="Placar das famílias">
      <dl className="b3-tiles b3-i-votes">
        <div>
          <dt>Placar das famílias</dt>
          <dd>
            <strong>{side ? `${ARROW[side]} Maioria espera ${side > 0 ? "alta" : "queda"}` : "○ Sem maioria"}</strong>
            <span className="b3-muted b3-sub">
              {votes.filter((v) => v.vote > 0).length} de alta, {votes.filter((v) => v.vote < 0).length} de queda, {votes.filter((v) => !v.vote).length} sem lado
            </span>
            <span className="b3-muted b3-sub">
              {past ? `Em dias antigos, acertou ${(100 * past.share).toFixed(0)}% das vezes ${past.verdict === "acaso" ? "(o acaso daria o mesmo)" : ""}` : measured ? `Maioria pede ${MAJORITY} famílias de diferença` : "Sua escolha é diferente da que foi medida: sem acerto conhecido"}
            </span>
          </dd>
        </div>
        {FAMILIES.map((f) => {
          const v = votes.find((x) => x.family === f);
          return (
            <div key={f}>
              <dt>{FAMILY[f].name}</dt>
              <dd>
                <strong>{v ? VOTE[v.vote] : "—"}</strong>
                {v ? (
                  <>
                    <span className="b3-track b3-duel" aria-hidden>
                      <i className="b3-buy" style={{ flex: v.up }} />
                      <i className="b3-i-none" style={{ flex: v.all - v.up - v.down }} />
                      <i className="b3-sell" style={{ flex: v.down }} />
                    </span>
                    <span className="b3-muted b3-sub">
                      {v.up} de alta, {v.down} de queda, {v.all - v.up - v.down} sem lado
                    </span>
                  </>
                ) : (
                  <span className="b3-muted b3-sub">{b.market === "XAU" && f === "volume" ? "O histórico do ouro não traz o volume" : "Nenhum escolhido"}</span>
                )}
              </dd>
            </div>
          );
        })}
        {b.market !== "XAU" && (
          <div>
            <dt>Agressores, 5 minutos</dt>
            <dd>
              <strong>{p?.five && all ? (Math.abs(p.five.buy - p.five.sell) < 0.08 * all ? "○ equilibrados" : p.five.buy > p.five.sell ? "▲ compra" : "▼ venda") : "—"}</strong>
              {p?.five && all ? (
                <>
                  <span className="b3-track b3-duel" aria-hidden>
                    <i className="b3-buy" style={{ flex: p.five.buy }} />
                    <i className="b3-sell" style={{ flex: p.five.sell }} />
                  </span>
                  <span className="b3-muted b3-sub">{((100 * p.five.buy) / all).toFixed(0)}% compraram a mercado. Fora do placar: não há anos antigos para medir</span>
                </>
              ) : (
                <span className="b3-muted b3-sub">{p?.gray ?? "Sem dados de agressão agora"}</span>
              )}
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}

function Drawn({ b, now, live, taste, setTaste }: { b: Board; now: Item; live: B3Snapshot | null; taste: Taste; setTaste: (t: Taste) => void }) {
  const a = ABOUT[now.id];
  const m = MARKET[b.market];
  const flat = !specOf(now.id).over;
  const item = (id: Id) => b.items.find((i) => i.id === id);
  const drawn = [...taste.over.map((id, k) => [id, TONES[k]!] as const), ...(flat || taste.over.includes(now.id) ? [] : [[now.id, LOOKED] as const])].filter(([id]) => item(id));
  const over = drawn.map(([id, tone]): Over => ({ id, tone, shape: id === "sar" ? "dots" : STEPS.includes(id) ? "steps" : "line", values: item(id)!.lines })).filter((o) => o.values.length);
  const lines = flat && now.lines.length ? a.lines.map((name, k): LineOf => ({ name, tone: LOWER[k]!, values: now.lines[k]! })) : [];
  const free = IDS.filter((id) => specOf(id).over && item(id) && !taste.over.includes(id));
  const rows = b.candles.map((c, k) => ({ ...c, k })).slice(-12).reverse();
  const kind: Kind = { d: a.d ?? m.d, unit: a.unit ?? "" };
  return (
    <section className="b3-panel">
      <h3>
        Preço e indicadores, candles de {sizeName(b.minutes)}
      </h3>
      <ul className="b3-legend">
        {drawn.map(([id, tone]) => (
          <li key={id}>
            <i className={`b3-key ${tone}`} aria-hidden /> {ABOUT[id].name}
            {taste.over.includes(id) ? (
              <button type="button" className="b3-i-x" aria-label={`Tirar ${ABOUT[id].name} do gráfico`} onClick={() => setTaste({ ...taste, over: taste.over.filter((x) => x !== id) })}>
                ×
              </button>
            ) : (
              <span className="b3-muted"> (em exame)</span>
            )}
          </li>
        ))}
        {lines.map((l) => (
          <li key={l.name}>
            <i className={`b3-key ${l.tone}`} aria-hidden /> {l.name}, embaixo
          </li>
        ))}
        <li>
          <i className="b3-i-dot b3-buy" aria-hidden />
          <i className="b3-i-dot b3-sell" aria-hidden /> {a.name} entrou numa leitura
        </li>
      </ul>
      <label className="b3-pick b3-i-add">
        {taste.over.length < MOST ? "Pôr no gráfico" : `No gráfico cabem ${MOST}. Tire um para pôr outro`}
        <select value="" disabled={taste.over.length >= MOST} onChange={(e) => setTaste({ ...taste, over: [...taste.over, e.target.value as Id] })}>
          <option value="">Escolha um indicador</option>
          {free.map((id) => (
            <option key={id} value={id}>
              {ABOUT[id].full}
            </option>
          ))}
        </select>
      </label>
      <TradeChart b={b} live={live} d={m.d} over={over} turns={now.turns.map(([at, side]) => [at, specOf(now.id).kind === "size" ? 0 : side])} {...(lines.length && { lower: { id: now.id, lines, bands: [...(a.bands ?? [])], range: now.id === "cci" || !a.range ? null : [a.range[0], a.range[1]], digits: kind.d } })} />
      <details>
        <summary>Ver os últimos {rows.length} em tabela</summary>
        <Table head={["Fechou às", "Preço", ...(now.lines.length ? a.lines : [])]}>
          {rows.map((c) => (
            <tr key={c.at} className="b3-row">
              <th scope="row">{full.format(c.at)}</th>
              <Num label="Preço">{number(c.c, m.d)}</Num>
              {now.lines.map((l, k) => (
                <Num key={a.lines[k]} label={a.lines[k]!}>
                  {lineText(l[c.k] ?? null, kind)}
                </Num>
              ))}
            </tr>
          ))}
        </Table>
      </details>
    </section>
  );
}

function Cards({ b, picked, look, taste, setTaste }: { b: Board; picked: Id; look: (id: Id) => void; taste: Taste; setTaste: (t: Taste) => void }) {
  const off = new Set(taste.off);
  const set = (ids: Id[], on: boolean) => setTaste({ ...taste, off: on ? taste.off.filter((id) => !ids.includes(id)) : [...new Set([...taste.off, ...ids])] });
  const changed = off.size > 0 || Object.keys(taste.settings).length > 0;
  return (
    <section className="b3-i-all">
      <div className="b3-live-head">
        <h2>Todos os indicadores</h2>
        {changed && (
          <button type="button" onClick={() => setTaste({ ...FACTORY, over: taste.over })}>
            Voltar ao padrão
          </button>
        )}
      </div>
      <p className="b3-lead">Desmarque os que você não usa: eles saem do placar e das marcações. Toque em um para ver a explicação, mudar o período e ver o acerto.</p>
      {FAMILIES.map((f: Family) => {
        const ids = b.items.filter((i) => specOf(i.id).family === f);
        if (!ids.length) return null;
        const on = ids.filter((i) => !off.has(i.id)).length;
        return (
          <section key={f}>
            <div className="b3-i-family">
              <h3>{FAMILY[f].name}</h3>
              <span className="b3-muted">{FAMILY[f].asks}</span>
              <button type="button" onClick={() => set(ids.map((i) => i.id), on === 0)}>
                {on ? "Desmarcar todos" : "Marcar todos"}
              </button>
            </div>
            <ul className="b3-i-cards">
              {ids.map((i) => (
                <li key={i.id} className={off.has(i.id) ? "b3-i-off" : undefined}>
                  <input type="checkbox" aria-label={`Usar ${ABOUT[i.id].name}`} checked={!off.has(i.id)} onChange={(e) => set([i.id], e.target.checked)} />
                  <button type="button" aria-pressed={i.id === picked} onClick={() => look(i.id)}>
                    <span>
                      {ABOUT[i.id].name}
                      {i.own && <em> {i.params.join("/")}</em>}
                    </span>
                    <strong>{valueOf(i, b)}</strong>
                    <span className={i.side && specOf(i.id).kind === "way" ? `b3-i-side ${TONE[i.side]}` : "b3-i-side"}>{i.value === null ? "faltam candles" : saysOf(i)}</span>
                    <Hits i={i} />
                    {i.soon && i.soon.side !== i.side && <span className="b3-muted">Agora iria para “{ABOUT[i.id].says[short(i.soon.side)]}”; pode mudar até o candle fechar</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </section>
  );
}

/** The only reading of this page that a rule follows, to find out if it was luck. */
const READING = "estocastico-topo";

function Rules({ market, live }: { market: Market; live: B3Snapshot }) {
  const lead = "Os únicos sinais desta página: entrada, stop, alvo e motivo. São regras candidatas em conta fictícia, ainda sem prova, e não usam o placar dos indicadores.";
  if (market === "XAU") {
    const g = live.gold;
    return (
      <section>
        <h2>Sinais do ouro</h2>
        <p className="b3-lead">{lead}</p>
        <ul className="b3-list b3-panel b3-roomy">
          {g.bees.map((x) => {
            const p = x.position;
            return (
              <li key={x.rule}>
                <strong>
                  {beeName(x.rule)}: {p ? `${p.side === 1 ? "▲ COMPRA" : "▼ VENDA"} em US$ ${number(p.entry, 2)}, stop em US$ ${number(p.stop, 2)}` : "sem sinal agora"}
                </strong>
                <span className="b3-muted">
                  {p ? `Risco de US$ ${number(Math.abs(p.entry - p.stop), 2)} por onça, R$ ${number(Math.abs(p.atStop), 2)} no tamanho da abelha. Sem alvo: sai no stop ou no fim do dia.` : (g.gray ?? x.waiting ?? "esperando o preço passar de um número redondo")}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    );
  }
  const rules = live.signals.rules.filter((r) => r.asset === market && (!r.watch || r.method === READING));
  const gray = live.signals.assets.find((a) => a.asset === market)?.gray ?? null;
  const open = rules.filter((r) => !r.watch && r.signal && !r.signal.result);
  return (
    <section>
      <h2>Sinais das regras</h2>
      <p className="b3-lead">{lead}</p>
      {open.map((r) => (
        <Card key={r.method} r={r} x={r.signal!} now={live.now} gray={gray} record={undefined} />
      ))}
      <ul className="b3-list b3-panel b3-roomy">
        {rules.filter((r) => !open.includes(r)).map((r) => (
          <li key={r.method}>
            <strong>{r.name}</strong>
            <span className="b3-muted">
              {r.watch && "em observação, só anotada · "}
              {state(r, gray)}
            </span>
          </li>
        ))}
        {!rules.length && <li>Nenhuma regra acompanha este ativo</li>}
      </ul>
    </section>
  );
}
