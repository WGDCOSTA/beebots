// The day so far in two aligned charts with one time axis, the price and all that was bought less all that was sold; and
// the contracts at each price. Asked for every ten seconds, which is how often the engine learns something new.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { net } from "./B3Bars";
import { digits, Num, number, signed, Table, type Asset } from "./B3Shell";
import { HERE } from "./b3Time";

export interface Flow {
  minutes: Array<[at: number, price: number, net: number]>;
  levels: Array<{ price: number; buy: number; sell: number }>;
  step: number;
  busiest: number;
  average: number;
}
const EVERY_MS = 10_000;
const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: HERE, hour: "2-digit", minute: "2-digit" });

export function useFlow(asset: Asset, on: boolean): Flow | null {
  const [got, setGot] = useState<{ asset: Asset; flow: Flow | null } | null>(null);
  useEffect(() => {
    if (!on) return;
    const stop = new AbortController();
    const ask = () =>
      fetch(`/b3/stats/${asset}/fluxo`, { cache: "no-store", signal: stop.signal })
        .then(async (r) => r.ok && setGot((await r.json()) as { asset: Asset; flow: Flow | null }))
        // The page already says when the engine does not answer.
        .catch(() => undefined);
    void ask();
    const t = setInterval(() => void ask(), EVERY_MS);
    return () => {
      clearInterval(t);
      stop.abort();
    };
  }, [asset, on]);
  return got?.asset === asset ? got.flow : null;
}

const [LEFT, RIGHT] = [64, 12];
const [TOP, PRICE_H, GAP, NET_H, FOOT] = [10, 190, 26, 110, 22];
const HEIGHT = TOP + PRICE_H + GAP + NET_H + FOOT;
const HOUR = 3_600_000;

/** Round steps that leave about `n` gridlines. */
export function ticks(lo: number, hi: number, n: number): number[] {
  const raw = (hi - lo) / n || 1;
  const unit = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * unit).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let k = Math.ceil(lo / step); k * step <= hi; k++) out.push(k * step);
  return out;
}

/** Something that was seen at a moment, with the side that it points to. */
export interface Mark {
  at: number;
  side: 1 | -1;
}

export function DayFlow({ f, asset, marks = [] }: { f: Flow; asset: Asset; marks?: Mark[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => e && setWidth(e.contentRect.width));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);
  const d = digits(asset);
  const m = f.minutes;
  const n = m.length;
  const [from, to] = [m[0]![0], Math.max(m.at(-1)![0], m[0]![0] + HOUR)];
  const prices = m.map((x) => x[1]);
  const pad = Math.max((Math.max(...prices) - Math.min(...prices)) * 0.06, f.step);
  const [lo, hi] = [Math.min(...prices, f.average) - pad, Math.max(...prices, f.average) + pad];
  const [low, high] = [Math.min(0, ...m.map((x) => x[2])) * 1.08, Math.max(1, ...m.map((x) => x[2])) * 1.08];
  const x = (at: number) => LEFT + ((at - from) / (to - from)) * (width - LEFT - RIGHT);
  const y = (p: number) => TOP + (1 - (p - lo) / (hi - lo)) * PRICE_H;
  const floor = TOP + PRICE_H + GAP;
  const z = (v: number) => floor + (1 - (v - low) / (high - low)) * NET_H;
  const line = (f: (p: (typeof m)[number]) => number) => m.map((p) => `${x(p[0]).toFixed(1)},${f(p).toFixed(1)}`).join(" ");
  const hours: number[] = [];
  for (let at = Math.ceil(from / HOUR) * HOUR; at <= to; at += HOUR) hours.push(at);
  const every = width < 520 ? 2 : 1;
  const at = hover === null ? undefined : m[Math.min(hover, n - 1)];

  const move = (e: PointerEvent) => {
    const px = e.clientX - box.current!.getBoundingClientRect().left;
    const t = from + ((px - LEFT) / (width - LEFT - RIGHT)) * (to - from);
    let best = 0;
    for (let i = 1; i < n; i++) if (Math.abs(m[i]![0] - t) < Math.abs(m[best]![0] - t)) best = i;
    setHover(best);
  };
  const key = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    setHover((h) => Math.max(0, Math.min(n - 1, (h ?? (step > 0 ? -1 : n)) + step)));
  };
  const last = m.at(-1)!;
  return (
    <figure className="b3-panel">
      <figcaption>
        <h3>Preço e saldo dos agressores, minuto a minuto</h3>
        <ul className="b3-legend">
          <li>
            <i className="b3-key b3-s-price" aria-hidden /> Preço <strong>{number(last[1], d)}</strong>
          </li>
          <li>
            <i className="b3-key b3-dash" aria-hidden /> Preço médio do dia <strong>{number(f.average, d)}</strong>
          </li>
          <li>
            Saldo do dia <strong>{net(last[2])}</strong>
          </li>
          {marks.length > 0 && <li>▲ ▼ Cenário completo, para o lado da aposta</li>}
        </ul>
      </figcaption>
      <div
        ref={box}
        className="b3-plot"
        style={{ height: HEIGHT }}
        role="img"
        tabIndex={0}
        aria-label={`Preço ${number(last[1], d)}; saldo dos agressores no dia: ${net(last[2])}. A tabela de cada 15 minutos traz o saldo em números.`}
        onPointerMove={move}
        onPointerLeave={() => setHover(null)}
        onKeyDown={key}
        onBlur={() => setHover(null)}
      >
        {width > 0 && (
          <svg width={width} height={HEIGHT} aria-hidden>
            <defs>
              <clipPath id="b3-over">
                <rect x={0} y={floor} width={width} height={Math.max(0, z(0) - floor)} />
              </clipPath>
              <clipPath id="b3-under">
                <rect x={0} y={z(0)} width={width} height={Math.max(0, floor + NET_H - z(0))} />
              </clipPath>
            </defs>
            {ticks(lo, hi, 4).map((v) => (
              <g key={v}>
                <line x1={LEFT} x2={width - RIGHT} y1={y(v)} y2={y(v)} className="b3-grid" />
                <text x={LEFT - 8} y={y(v) + 4} textAnchor="end">
                  {number(v, d)}
                </text>
              </g>
            ))}
            {ticks(low, high, 3).map((v) => (
              <g key={v}>
                <line x1={LEFT} x2={width - RIGHT} y1={z(v)} y2={z(v)} className={v === 0 ? "b3-zero" : "b3-grid"} />
                <text x={LEFT - 8} y={z(v) + 4} textAnchor="end">
                  {Math.abs(v) >= 1000 ? `${signed(v / 1000, 0)} mil` : signed(v, 0)}
                </text>
              </g>
            ))}
            <text x={LEFT} y={floor - 8}>
              Comprado menos vendido, em contratos
            </text>
            {hours.filter((_, i) => i % every === 0).map((h) => (
              <text key={h} x={x(h)} y={HEIGHT - 4} textAnchor="middle">
                {clock.format(h).slice(0, 2)}h
              </text>
            ))}
            <line x1={LEFT} x2={width - RIGHT} y1={y(f.average)} y2={y(f.average)} className="b3-average" />
            <g className="b3-s-price">
              <polyline points={line((p) => y(p[1]))} />
            </g>
            {marks.flatMap((k) => {
              const p = m.findLast((q) => q[0] <= k.at) ?? m[0]!;
              const [cx, cy] = [x(k.at), y(p[1]) + 12 * k.side];
              return <path key={`${k.at}${k.side}`} d={`M${cx - 5},${cy + 4 * k.side} h10 l-5,${-8 * k.side} z`} className={k.side > 0 ? "b3-ag-up" : "b3-ag-down"} />;
            })}
            {(["over", "under"] as const).map((side) => (
              <g key={side} className={side === "over" ? "b3-buy" : "b3-sell"} clipPath={`url(#b3-${side})`}>
                <polygon points={`${x(from)},${z(0)} ${line((p) => z(p[2]))} ${x(last[0])},${z(0)}`} />
                <polyline points={line((p) => z(p[2]))} />
              </g>
            ))}
            {at && (
              <>
                <line x1={x(at[0])} x2={x(at[0])} y1={TOP} y2={floor + NET_H} className="b3-zero" />
                <g className="b3-s-price">
                  <circle cx={x(at[0])} cy={y(at[1])} r={4.5} />
                </g>
                <g className={at[2] < 0 ? "b3-sell" : "b3-buy"}>
                  <circle cx={x(at[0])} cy={z(at[2])} r={4.5} />
                </g>
              </>
            )}
          </svg>
        )}
        {at && (
          <div className="b3-tip" style={x(at[0]) < width / 2 ? { left: x(at[0]) + 12 } : { right: width - x(at[0]) + 12 }}>
            <span className="b3-muted">{clock.format(at[0])}</span>
            <strong>{number(at[1], d)}</strong>
            <span>{net(at[2])}</span>
          </div>
        )}
      </div>
    </figure>
  );
}

/** Contracts bought and sold by hitting at each price. The side of the bar is who hit; its length, how many. */
export function ByPrice({ f, asset, last }: { f: Flow; asset: Asset; last: number | null }) {
  const d = digits(asset);
  const most = Math.max(1, ...f.levels.map((l) => l.buy + l.sell));
  const name = (p: number) => number(p, d);
  const here = last === null ? null : Math.floor(last / f.step) * f.step;
  return (
    <figure className="b3-panel">
      <figcaption>
        <h3>Contratos por preço, hoje</h3>
        <ul className="b3-legend">
          <li>
            <i className="b3-key b3-buy" aria-hidden /> Compra agredindo
          </li>
          <li>
            <i className="b3-key b3-sell" aria-hidden /> Venda agredindo
          </li>
          <li>
            Mais negociado: <strong>{name(f.busiest)}</strong>
          </li>
        </ul>
      </figcaption>
      <ul className="b3-profile">
        {f.levels.map((l) => (
          <li key={l.price} className={l.price === here ? "b3-here" : undefined} title={`${name(l.price)}: ${number(l.buy)} comprados, ${number(l.sell)} vendidos`}>
            <span>
              {l.price === here ? "▸ " : ""}
              {name(l.price)}
            </span>
            <span className="b3-track">
              <i className="b3-buy" style={{ width: `${(100 * l.buy) / most}%` }} />
              <i className="b3-sell" style={{ width: `${(100 * l.sell) / most}%` }} />
            </span>
          </li>
        ))}
      </ul>
      <p className="b3-muted">Cada faixa tem {number(f.step, d)} pontos. ▸ é onde o preço está. Aproximado: cada 10 segundos contam no último preço deles.</p>
      <details>
        <summary>Ver em tabela</summary>
        <Table head={["A partir de", "Compra", "Venda"]}>
          {f.levels.map((l) => (
            <tr key={l.price} className="b3-row">
              <th scope="row">{name(l.price)}</th>
              <Num label="Compra">{number(l.buy)}</Num>
              <Num label="Venda">{number(l.sell)}</Num>
            </tr>
          ))}
        </Table>
      </details>
    </figure>
  );
}
