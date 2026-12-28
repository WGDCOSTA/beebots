// #/b3/indicadores: the seven classic indicators of the mini index, the mini dollar and gold. In place of a "confidence",
// how often each reading came true in the old years. The only signals here are those of the frozen rules.
import { useEffect, useState } from "react";
import { beeName } from "./B3Bee";
import { Dial, Twin, type LineOf, type Zone } from "./B3Dial";
import { useFeed, type B3Snapshot } from "./B3Feed";
import { Card, state } from "./B3Live";
import { Choice, Head, Login, NAME, Num, number, pct, signed, Table } from "./B3Shell";
import { Waiting } from "./B3Tape";

type Market = "WIN" | "WDO" | "XAU";
type Id = "ifr" | "macd" | "estocastico" | "adx" | "roc" | "cci" | "mfi" | "placar";
type Side = -1 | 0 | 1;
interface Past {
  n: number;
  share: number;
  chance: number;
  luck: number;
  shares: [number, number];
  points: [number, number];
  verdict: "acaso" | "contra" | "nao-paga" | "paga";
}
type After = [Past | null, Past | null, Past | null];
interface Item {
  id: Id;
  value: number | null;
  lines: Array<Array<number | null>>;
  side: Side;
  age: number;
  past: { rise: After; fall: After };
}
interface Board {
  market: Market;
  minutes: number;
  at: number | null;
  price: number | null;
  stale: boolean;
  have: number;
  need: number;
  candles: Array<{ at: number; price: number }>;
  items: Item[];
  cost: number;
  periods: [string, string];
}

const AFTER = [1, 3, 6] as const;
/** The one in the headline: neither the next candle nor half a session. */
const MAIN = 1;
const EVERY_MS = 5_000;
const SIZES = ["1", "5", "15", "30", "60"] as const;
type Size = (typeof SIZES)[number];
const sizeName = (m: string | number) => (Number(m) === 60 ? "1 hora" : `${m} min`);
const MARKET: Record<Market, { name: string; d: number; points: number; point: number | null; unit: string }> = {
  WIN: { name: NAME.WIN, d: 0, points: 0, point: 0.2, unit: "pontos" },
  WDO: { name: NAME.WDO, d: 1, points: 2, point: 10, unit: "pontos" },
  XAU: { name: "Ouro (XAUUSD)", d: 2, points: 2, point: null, unit: "dólares por onça" },
};

interface About {
  name: string;
  full: string;
  /** What it says, by side: the price should rise, nothing, the price should fall. */
  says: Record<Side, string>;
  range?: [number, number];
  bands: number[];
  low?: string;
  high?: string;
  d: number;
  lines: Array<[name: string, tone: string]>;
  what: string;
  how: string;
}
const EXTREMES = { "1": "Sobrevendido", "0": "Neutro", "-1": "Sobrecomprado" };
const BLUE = "b3-s-strategy";
const ABOUT: Record<Id, About> = {
  ifr: {
    name: "IFR", full: "IFR (RSI), 14 candles", says: EXTREMES, range: [0, 100], bands: [30, 70], low: "Sobrevendido", high: "Sobrecomprado", d: 1, lines: [["IFR", BLUE]],
    what: "Compara a força das altas com a das quedas nos últimos 14 candles, de 0 a 100.",
    how: "Acima de 70, os livros dizem que subiu demais e esperam queda. Abaixo de 30, que caiu demais e esperam alta.",
  },
  macd: {
    name: "MACD", full: "MACD 12, 26, 9", says: { "1": "Acima do sinal", "0": "Em cima do sinal", "-1": "Abaixo do sinal" }, bands: [0], d: 2, lines: [["MACD", BLUE], ["Sinal", "b3-s-cdi"]],
    what: "A distância entre uma média rápida (12) e uma lenta (26) do preço. A linha de sinal é a média de 9 dessa distância.",
    how: "Quando o MACD cruza o sinal para cima, os livros esperam alta. Para baixo, queda.",
  },
  estocastico: {
    name: "Estocástico", full: "Estocástico lento 14, 3, 3", says: EXTREMES, range: [0, 100], bands: [20, 80], low: "Sobrevendido", high: "Sobrecomprado", d: 1, lines: [["%K", BLUE], ["%D", "b3-s-cdi"]],
    what: "Onde o preço está entre a mínima (0) e a máxima (100) dos últimos 14 candles.",
    how: "Acima de 80 está perto da máxima, e os livros esperam queda. Abaixo de 20, perto da mínima, e esperam alta.",
  },
  adx: {
    name: "ADX", full: "ADX, 14 candles", says: { "1": "Tendência de alta", "0": "Sem tendência forte", "-1": "Tendência de baixa" }, range: [0, 100], bands: [25], low: "Sem tendência", high: "Tendência forte", d: 1,
    lines: [["ADX", BLUE], ["+DI, força da alta", "b3-s-hold"], ["−DI, força da baixa", "b3-s-cdi"]],
    what: "Mede a força da tendência, sem dizer o lado. O lado vem de qual linha está por cima: +DI, alta; −DI, baixa.",
    how: "Com ADX de 25 ou mais, os livros esperam que a tendência continue.",
  },
  roc: {
    name: "ROC", full: "ROC, 12 candles", says: { "1": "Subindo", "0": "Parado", "-1": "Caindo" }, bands: [0], d: 2, lines: [["ROC, em %", BLUE]],
    what: "Quanto por cento o preço andou nos últimos 12 candles.",
    how: "Acima de zero, os livros esperam que a alta continue. Abaixo, que a queda continue.",
  },
  cci: {
    name: "CCI", full: "CCI, 20 candles", says: EXTREMES, range: [-300, 300], bands: [-100, 100], low: "Sobrevendido", high: "Sobrecomprado", d: 0, lines: [["CCI", BLUE]],
    what: "Quanto o preço se afastou da própria média de 20 candles, comparado com o afastamento comum.",
    how: "Acima de 100, os livros dizem que esticou demais e esperam queda. Abaixo de −100, esperam alta.",
  },
  mfi: {
    name: "MFI", full: "MFI, 14 candles", says: EXTREMES, range: [0, 100], bands: [20, 80], low: "Sobrevendido", high: "Sobrecomprado", d: 1, lines: [["MFI", BLUE]],
    what: "É um IFR que também conta o volume: compara o dinheiro que entrou nas altas com o das quedas.",
    how: "Acima de 80, os livros esperam queda. Abaixo de 20, alta.",
  },
  placar: {
    name: "Placar", full: "Placar de todos os indicadores", says: { "1": "Maioria espera alta", "0": "Sem maioria", "-1": "Maioria espera queda" }, range: [-7, 7], bands: [-3, 3], low: "Queda", high: "Alta", d: 0, lines: [["Placar", BLUE]],
    what: "Quantos indicadores esperam alta menos quantos esperam queda.",
    how: "Com 3 ou mais de diferença, dizemos que há maioria. É o que muitos aplicativos chamam de sinal com confiança.",
  },
};

const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const full = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const EXPECTS: Record<Side, string> = { "1": "▲ os livros esperam alta", "0": "○ os livros não esperam nada", "-1": "▼ os livros esperam queda" };
const ARROW: Record<Side, string> = { "1": "▲", "0": "○", "-1": "▼" };
const valueOf = (i: Item) => (i.value === null ? "—" : i.id === "placar" || i.id === "roc" || i.id === "macd" ? signed(i.value, ABOUT[i.id].d) : signed(i.value, ABOUT[i.id].d).replace("+", "")) + (i.id === "roc" && i.value !== null ? "%" : "");

function useBoard(market: Market, minutes: Size): [Board | null, string | null] {
  const [got, setGot] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    setError(null);
    const ask = async () => {
      try {
        const r = await fetch(`/b3/indicadores/${market}/${minutes}`, { cache: "no-store", signal: stop.signal });
        if (r.ok) setGot((await r.json()) as Board);
        // Without a session the page is already asking for the password.
        setError(r.ok || r.status === 401 ? null : "Os preços não chegaram. O programa tenta de novo sozinho.");
      } catch {
        if (!stop.signal.aborted) setError("Os indicadores não carregaram. O programa tenta de novo sozinho.");
      }
    };
    void ask();
    const t = setInterval(() => void ask(), EVERY_MS);
    return () => {
      clearInterval(t);
      stop.abort();
    };
  }, [market, minutes]);
  return [got?.market === market && String(got.minutes) === minutes ? got : null, error];
}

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
  const [b, error] = useBoard(market, size);
  const m = MARKET[market];
  const now = b?.items.find((i) => i.id === picked) ?? b?.items[0];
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
      {b && b.have < b.need && (
        <p className="b3-warning">
          ■ {b.have ? `Há ${b.have} candles de ${sizeName(size)}, e o indicador mais lento precisa de ${b.need}.` : "Ainda não há candles deste ativo."} {market === "XAU" ? "Eles chegam sozinhos da internet." : "Abra o MetaTrader 5 e o atalho Beebots B3. À noite, pnpm b3:scalp diario traz os pregões anteriores."}
        </p>
      )}
      {!b && !error && <Waiting>Carregando</Waiting>}
      {b && now && (
        <>
          <div className="b3-picks" role="group" aria-label="Indicador">
            {b.items.map((i) => (
              <button key={i.id} type="button" aria-pressed={i.id === now.id} onClick={() => setPicked(i.id)}>
                <span>{ABOUT[i.id].name}</span>
                <strong>{valueOf(i)}</strong>
                <span>{i.value === null ? "faltam candles" : `${ARROW[i.side]} ${ABOUT[i.id].says[i.side]}`}</span>
              </button>
            ))}
          </div>
          <div className="b3-desk">
            <div>
              <Drawn b={b} i={now} m={m} />
            </div>
            <div className="b3-side">
              <Now i={now} />
              <Measured i={now} b={b} m={m} />
            </div>
          </div>
          <Everything b={b} m={m} />
        </>
      )}
      {live && <Rules market={market} live={live} />}
    </>
  );
}

/** The dial's ends: fixed, or as far from zero as the line went in the chart. */
function rangeOf(i: Item): [number, number] {
  const far = Math.max(...i.lines.flat().map((v) => Math.abs(v ?? 0)), 1e-9);
  return ABOUT[i.id].range ?? [-far, far];
}

function zonesOf({ id, side }: Item, [lo, hi]: [number, number]): Zone[] {
  const { bands } = ABOUT[id];
  if (id === "adx") return [{ from: lo, to: 25 }, { from: 25, to: hi, tone: side < 0 ? "b3-sell" : "b3-buy" }];
  if (bands.length === 1) return [{ from: lo, to: 0, tone: "b3-sell" }, { from: 0, to: hi, tone: "b3-buy" }];
  // Overbought expects a fall; a high score expects a rise.
  const [low, high] = id === "placar" ? (["b3-sell", "b3-buy"] as const) : (["b3-buy", "b3-sell"] as const);
  return [{ from: lo, to: bands[0]!, tone: low }, { from: bands[0]!, to: bands[1]! }, { from: bands[1]!, to: hi, tone: high }];
}

function Now({ i }: { i: Item }) {
  const a = ABOUT[i.id];
  const range = rangeOf(i);
  const says = i.value === null ? "Faltam candles" : a.says[i.side];
  return (
    <section className="b3-panel">
      <h3>{a.full}</h3>
      <Dial value={i.value} text={valueOf(i)} range={range} zones={zonesOf(i, range)} marks={a.bands.map((v) => [v, number(v)])} label={`${a.full}: ${valueOf(i)}, ${says}`} />
      <p className="b3-reading">
        <strong>{says}</strong>
        {i.value !== null && <span>{EXPECTS[i.side]}</span>}
        {i.value !== null && <span className="b3-muted">{i.age === 1 ? "começou neste candle" : `há ${number(i.age)} candles`}</span>}
      </p>
      <p className="b3-lead">
        {a.what} {a.how}
      </p>
    </section>
  );
}

function Drawn({ b, i, m }: { b: Board; i: Item; m: (typeof MARKET)[Market] }) {
  const a = ABOUT[i.id];
  const lines = a.lines.map(([name, tone], k): LineOf => ({ name, tone, values: i.lines[k]! }));
  const rows = b.candles.map((c, k) => ({ ...c, k })).slice(-12).reverse();
  if (!b.candles.length) return <Waiting>Sem candles para desenhar</Waiting>;
  return (
    <section className="b3-panel">
      <h3>
        Preço e {a.name}, candles de {sizeName(b.minutes)}
      </h3>
      <ul className="b3-legend">
        <li>
          <i className="b3-key b3-s-price" aria-hidden /> Preço
        </li>
        {lines.map((l) => (
          <li key={l.name}>
            <i className={`b3-key ${l.tone}`} aria-hidden /> {l.name}
          </li>
        ))}
        <li>
          <i className="b3-key b3-dash" aria-hidden /> {a.bands.map((v) => number(v)).join(" e ")}
        </li>
      </ul>
      <Twin candles={b.candles} lines={lines} bands={a.bands} range={i.id === "cci" ? null : (a.range ?? null)} d={m.d} digits={a.d} />
      <details>
        <summary>Ver os últimos {rows.length} em tabela</summary>
        <Table head={["Fechou às", "Preço", ...lines.map((l) => l.name)]}>
          {rows.map((c) => (
            <tr key={c.at} className="b3-row">
              <th scope="row">{full.format(c.at)}</th>
              <Num label="Preço">{number(c.price, m.d)}</Num>
              {lines.map((l) => (
                <Num key={l.name} label={l.name}>
                  {l.values[c.k] === null ? "—" : number(l.values[c.k]!, a.d)}
                </Num>
              ))}
            </tr>
          ))}
        </Table>
      </details>
    </section>
  );
}

const candles = (n: number) => (n === 1 ? "1 candle" : `${n} candles`);
const points = (x: number, m: (typeof MARKET)[Market]) => `${signed(x, m.points)} ${m.points === 0 && Math.abs(Math.round(x)) === 1 ? "ponto" : m.unit}`;
const reais = (x: number, m: (typeof MARKET)[Market]) => (m.point === null ? "" : ` (R$ ${number(Math.abs(x) * m.point, 2)} por contrato)`);
const luckOf = (p: Past) => `${pct(Math.max(0, p.chance - p.luck), 1)} a ${pct(Math.min(1, p.chance + p.luck), 1)}`;

function verdict(p: Past, b: Board, m: (typeof MARKET)[Market]): string {
  const cost = `${number(b.cost, m.points || 1)} ${m.unit}${reais(b.cost, m)}`;
  if (p.verdict === "acaso") return "É o que o acaso daria: sozinha, esta leitura não mostrou para onde o preço vai.";
  if (p.verdict === "contra") return "Errou mais do que o acaso explica: o preço costumou ir para o outro lado.";
  if (p.verdict === "nao-paga") return `Acertou um pouco mais que o acaso, mas o ganho médio não pagou os ${cost} de entrar e sair nas duas épocas.`;
  return `Acertou mais que o acaso, e o ganho médio, em pontos de hoje, passou dos ${cost} de entrar e sair nas duas épocas. É uma pista, não uma prova: contamos perto de 700 combinações, e algumas passam por sorte.`;
}

/** From 30% to 70%. */
const place = (x: number) => `${Math.max(0, Math.min(100, ((x - 0.3) / 0.4) * 100))}%`;

const KEY = "Bolinha: o acerto. Faixa cinza: o que o acaso daria. ●: saiu do acaso nas duas épocas. Linha do meio: 50%.";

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

function Measured({ i, b, m }: { i: Item; b: Board; m: (typeof MARKET)[Market] }) {
  const after = i.side ? (i.side === 1 ? i.past.rise : i.past.fall) : null;
  const p = after?.[MAIN];
  return (
    <section className="b3-panel">
      <h3>Quantas vezes isso deu certo</h3>
      {!p && (
        <>
          <p className="b3-lead">{i.value === null ? "Ainda sem leitura." : "Agora está neutro."} Quando este indicador saiu do neutro, o preço foi para o lado esperado, {candles(AFTER[MAIN])} depois, em:</p>
          <ul className="b3-rank">
            {([1, -1] as const).map((side) => {
              const x = (side === 1 ? i.past.rise : i.past.fall)[MAIN];
              return x && <Mark key={side} name={`${ARROW[side]} ${ABOUT[i.id].says[side]}`} p={x} />;
            })}
          </ul>
          <p className="b3-muted">{KEY}</p>
        </>
      )}
      {p && after && (
        <>
          <p className="b3-direction">{pct(p.share, 1)} das vezes</p>
          <p className="b3-lead">
            em {number(p.n)} casos, o preço {i.side === 1 ? "subiu" : "caiu"} {candles(AFTER[MAIN])} depois de o indicador entrar em “{ABOUT[i.id].says[i.side]}”. O acaso sozinho daria de {luckOf(p)}.
          </p>
          <ul className="b3-rank">
            {after.map((x, k) => x && <Mark key={AFTER[k]} name={`${candles(AFTER[k]!)} depois`} p={x} />)}
          </ul>
          <p className="b3-muted">{KEY}</p>
          <p>
            <strong>{verdict(p, b, m)}</strong>
          </p>
          <dl className="b3-facts">
            {b.periods.map((name, k) => (
              <div key={name}>
                <dt className="b3-muted">{name}</dt>
                <dd>
                  {pct(p.shares[k]!)}
                  <span className="b3-muted b3-sub">
                    em média {points(p.points[k]!, m)}, antes dos custos
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}

const WORD: Record<Past["verdict"], string> = { acaso: "acaso", contra: "● errou mais", "nao-paga": "● não paga o custo", paga: "● pagou o custo" };

function Everything({ b, m }: { b: Board; m: (typeof MARKET)[Market] }) {
  const rows = b.items.flatMap((i) => ([1, -1] as const).map((side) => ({ i, side, after: side === 1 ? i.past.rise : i.past.fall })));
  if (rows.every((r) => !r.after[0])) return null;
  const mine = (r: (typeof rows)[number]) => r.i.side === r.side && r.i.value !== null;
  return (
    <details className="b3-panel b3-roomy">
      <summary>Ver o acerto de todas as leituras, em candles de {sizeName(b.minutes)}</summary>
      <Table head={["Leitura", "Vezes", ...AFTER.map((n) => `${candles(n)} depois`)]} caption={`De ${b.periods[0]} e de ${b.periods[1]}. Embaixo de cada acerto, a média em ${m.unit} de cada época, antes do custo de ${number(b.cost, m.points || 1)}. ▸ marca as leituras de agora. Todos os casos entram na conta; quem faz uma operação por vez pode ganhar menos.`}>
        {rows.map((r) => (
          <tr key={`${r.i.id}${r.side}`} className="b3-row">
            <th scope="row" className="b3-name">
              {mine(r) ? "▸ " : ""}
              {ABOUT[r.i.id].name}: {ABOUT[r.i.id].says[r.side].toLowerCase()}
              <span className="b3-muted b3-sub">{r.side === 1 ? "espera alta" : "espera queda"}</span>
            </th>
            <Num label="Vezes">{r.after[MAIN] ? number(r.after[MAIN].n) : "—"}</Num>
            {AFTER.map((n, k) => {
              const p = r.after[k];
              return (
                <Num key={n} label={`${candles(n)} depois`}>
                  {p ? pct(p.share) : "—"}
                  {p && (
                    <>
                      <span className="b3-muted b3-sub">{WORD[p.verdict]}</span>
                      <span className="b3-muted b3-sub">
                        {signed(p.points[0], m.points)} · {signed(p.points[1], m.points)}
                      </span>
                    </>
                  )}
                </Num>
              );
            })}
          </tr>
        ))}
      </Table>
    </details>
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
