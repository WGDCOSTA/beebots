// One indicator drawn: a half dial with its zones, and its line under the price's, candle by candle.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ticks } from "./B3Flow";
import { number } from "./B3Shell";

export interface Zone {
  from: number;
  to: number;
  tone?: "b3-buy" | "b3-sell";
  /** Above the end of the arc. */
  name?: string;
}

const [CX, CY, R] = [130, 122, 96];
const spot = (share: number, r: number): [number, number] => [CX - r * Math.cos(Math.PI * share), CY - r * Math.sin(Math.PI * share)];
const arc = (a: number, b: number) => {
  const [[x1, y1], [x2, y2]] = [spot(a, R), spot(b, R)];
  return `M${x1} ${y1}A${R} ${R} 0 0 1 ${x2} ${y2}`;
};

export function Dial({ value, text, range: [lo, hi], zones, marks, label }: { value: number | null; text: string; range: [number, number]; zones: Zone[]; marks: Array<[at: number, text: string]>; label: string }) {
  const share = (v: number) => Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  const needle = value === null ? null : spot(share(value), R - 16);
  return (
    <svg viewBox="0 0 260 172" className="b3-dial" role="img" aria-label={label}>
      {zones.map((z) => (
        <path key={z.from} d={arc(share(z.from) + 0.004, share(z.to) - 0.004)} className={z.tone} />
      ))}
      {marks.map(([at, t]) => {
        const s = share(at);
        const [x, y] = spot(s, R + 13);
        return (
          <text key={at} x={x} y={y + 4} textAnchor={s < 0.35 ? "end" : s > 0.65 ? "start" : "middle"}>
            {t}
          </text>
        );
      })}
      {needle && (
        <>
          <line x1={CX} y1={CY} x2={needle[0]} y2={needle[1]} />
          <circle cx={CX} cy={CY} r={5} />
        </>
      )}
      <text x={CX} y={160} textAnchor="middle" className="b3-dial-value">
        {text}
      </text>
    </svg>
  );
}

const clock = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const day = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
const [LEFT, RIGHT, TOP, PRICE_H, GAP, LINE_H, FOOT] = [64, 12, 10, 150, 28, 130, 22];
const HEIGHT = TOP + PRICE_H + GAP + LINE_H + FOOT;
const FLOOR = TOP + PRICE_H + GAP;

export interface LineOf {
  name: string;
  tone: string;
  values: Array<number | null>;
}

/** By candle, not by hour: the nights take no room. */
export function Twin({ candles, lines, bands, range, d, digits }: { candles: Array<{ at: number; price: number }>; lines: LineOf[]; bands: number[]; range: [number, number] | null; d: number; digits: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => e && setWidth(e.contentRect.width));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);
  const n = candles.length;
  const prices = candles.map((c) => c.price);
  const pad = (Math.max(...prices) - Math.min(...prices)) * 0.06 || 1;
  const [lo, hi] = [Math.min(...prices) - pad, Math.max(...prices) + pad];
  const known = [...lines.flatMap((l) => l.values.filter((v) => v !== null)), ...bands];
  const [low, high] = range ?? [Math.min(...known) * 1.08, Math.max(...known) * 1.08 || 1];
  const x = (i: number) => LEFT + (n < 2 ? 0 : i / (n - 1)) * (width - LEFT - RIGHT);
  const y = (p: number) => TOP + (1 - (p - lo) / (hi - lo)) * PRICE_H;
  const z = (v: number) => FLOOR + (1 - (Math.max(low, Math.min(high, v)) - low) / (high - low)) * LINE_H;
  const at = hover === null ? undefined : candles[Math.min(hover, n - 1)];
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(width / 110))));
  const newDay = (i: number) => i === 0 || day.format(candles[i]!.at) !== day.format(candles[i - 1]!.at);
  const some = candles.map((_, i) => i).filter((i) => i % every === 0 && i <= n - every / 2);
  const when = (i: number, before: number | undefined) => (before === undefined || day.format(candles[before]!.at) !== day.format(candles[i]!.at) ? `${day.format(candles[i]!.at)} ${clock.format(candles[i]!.at)}` : clock.format(candles[i]!.at));

  const move = (e: PointerEvent) => setHover(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - box.current!.getBoundingClientRect().left - LEFT) / (width - LEFT - RIGHT)) * (n - 1)))));
  const key = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    setHover((h) => Math.max(0, Math.min(n - 1, (h ?? (step > 0 ? -1 : n)) + step)));
  };
  return (
    <div ref={box} className="b3-plot" style={{ height: HEIGHT }} role="img" tabIndex={0} aria-label="Preço e indicador, candle a candle. A tabela embaixo traz os últimos em números." onPointerMove={move} onPointerLeave={() => setHover(null)} onKeyDown={key} onBlur={() => setHover(null)}>
      {width > 0 && n > 0 && (
        <svg width={width} height={HEIGHT} aria-hidden>
          {ticks(lo, hi, 3).map((v) => (
            <g key={v}>
              <line x1={LEFT} x2={width - RIGHT} y1={y(v)} y2={y(v)} className="b3-grid" />
              <text x={LEFT - 8} y={y(v) + 4} textAnchor="end">
                {number(v, d)}
              </text>
            </g>
          ))}
          {(range ? [range[0], ...bands, range[1]] : ticks(low, high, 3).concat(bands)).filter((v, i, all) => all.indexOf(v) === i).map((v) => (
            <g key={v}>
              <line x1={LEFT} x2={width - RIGHT} y1={z(v)} y2={z(v)} className={bands.includes(v) ? "b3-band" : "b3-grid"} />
              <text x={LEFT - 8} y={z(v) + 4} textAnchor="end">
                {number(v, Math.abs(v) < 10 && v % 1 ? digits : 0)}
              </text>
            </g>
          ))}
          {candles.map((c, i) => i > 0 && newDay(i) && <line key={c.at} x1={x(i - 0.5)} x2={x(i - 0.5)} y1={TOP} y2={FLOOR + LINE_H} className="b3-grid" />)}
          {some.map((i, k) => (
            <text key={i} x={x(i)} y={HEIGHT - 4} textAnchor={k ? "middle" : "start"}>
              {when(i, some[k - 1])}
            </text>
          ))}
          <g className="b3-s-price">
            <polyline points={candles.map((c, i) => `${x(i).toFixed(1)},${y(c.price).toFixed(1)}`).join(" ")} />
          </g>
          {[...lines].reverse().map((l) => (
            <g key={l.name} className={l.tone}>
              <polyline points={l.values.flatMap((v, i) => (v === null ? [] : [`${x(i).toFixed(1)},${z(v).toFixed(1)}`])).join(" ")} />
            </g>
          ))}
          {at && (
            <>
              <line x1={x(hover!)} x2={x(hover!)} y1={TOP} y2={FLOOR + LINE_H} className="b3-zero" />
              <g className="b3-s-price">
                <circle cx={x(hover!)} cy={y(at.price)} r={4.5} />
              </g>
              {lines.map((l) => l.values[hover!] !== null && l.values[hover!] !== undefined && (
                <g key={l.name} className={l.tone}>
                  <circle cx={x(hover!)} cy={z(l.values[hover!]!)} r={4.5} />
                </g>
              ))}
            </>
          )}
        </svg>
      )}
      {at && (
        <div className="b3-tip" style={x(hover!) > width / 2 ? { right: width - x(hover!) + 12 } : { left: x(hover!) + 12 }}>
          <span>
            {day.format(at.at)}, candle das {clock.format(at.at)}
          </span>
          <span>
            Preço <strong>{number(at.price, d)}</strong>
          </span>
          {lines.map((l) => (
            <span key={l.name}>
              <i className={`b3-key ${l.tone}`} aria-hidden /> {l.name} <strong>{l.values[hover!] === null || l.values[hover!] === undefined ? "—" : number(l.values[hover!]!, digits)}</strong>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
