// Growth of the same money in the strategy, at the interbank rate and in the basket. One axis, in % since the start.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Curve } from "./B3Daily";

const PAD = { top: 12, right: 12, bottom: 26, left: 52 };
const HEIGHT = 280;
export const SERIES = [
  { key: "strategy", label: "Estratégia" },
  { key: "cdi", label: "CDI" },
  { key: "hold", label: "Comprar e segurar" },
] as const;

const pct = (x: number) => `${x < 0 ? "−" : "+"}${Math.abs(100 * x).toFixed(0)}%`;
const monthOf = (d: string) => `${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** Round steps that leave about four gridlines. */
function ticks(lo: number, hi: number): number[] {
  const step = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 25].find((s) => (hi - lo) / s <= 5) ?? 100;
  const out: number[] = [];
  for (let k = Math.ceil(lo / step); k * step <= hi; k++) out.push(k * step);
  return out;
}

export function B3Chart({ curve, title }: { curve: Curve; title: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => e && setWidth(e.contentRect.width));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);

  const n = curve.dates.length;
  const values = SERIES.flatMap((s) => curve[s.key].map((v) => v - 1));
  const lo = Math.min(0, ...values) - 0.02;
  const hi = Math.max(0, ...values) + 0.02;
  const x = (i: number) => PAD.left + (n < 2 ? 0 : (i / (n - 1)) * (width - PAD.left - PAD.right));
  const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * (HEIGHT - PAD.top - PAD.bottom);
  const years = curve.dates.flatMap((d, i) => (i > 0 && d.slice(0, 4) !== curve.dates[i - 1]!.slice(0, 4) ? [i] : []));

  const move = (e: PointerEvent) => {
    const px = e.clientX - box.current!.getBoundingClientRect().left;
    setHover(Math.max(0, Math.min(n - 1, Math.round(((px - PAD.left) / (width - PAD.left - PAD.right)) * (n - 1)))));
  };
  const key = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    setHover((h) => Math.max(0, Math.min(n - 1, (h ?? (step > 0 ? -1 : n)) + step)));
  };

  return (
    <figure className="b3-chart">
      <figcaption>
        <h3>{title}</h3>
        <ul className="b3-legend">
          {SERIES.map((s) => (
            <li key={s.key}>
              <i className={`b3-key b3-s-${s.key}`} aria-hidden /> {s.label} <strong>{pct(curve[s.key].at(-1)! - 1)}</strong>
            </li>
          ))}
        </ul>
      </figcaption>
      <div
        ref={box}
        className="b3-plot"
        role="img"
        tabIndex={0}
        aria-label={`${title}. ${SERIES.map((s) => `${s.label}: ${pct(curve[s.key].at(-1)! - 1)}`).join("; ")}. A tabela por ano traz os mesmos números.`}
        onPointerMove={move}
        onPointerLeave={() => setHover(null)}
        onKeyDown={key}
        onBlur={() => setHover(null)}
      >
        {width > 0 && (
          <svg width={width} height={HEIGHT} aria-hidden>
            {ticks(lo, hi).map((v) => (
              <g key={v}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} className={Math.abs(v) < 1e-9 ? "b3-zero" : "b3-grid"} />
                <text x={PAD.left - 8} y={y(v) + 4} textAnchor="end">
                  {Math.abs(v) < 1e-9 ? "0%" : pct(v)}
                </text>
              </g>
            ))}
            {years.map((i) => (
              <text key={i} x={x(i)} y={HEIGHT - 6} textAnchor="middle">
                {curve.dates[i]!.slice(0, 4)}
              </text>
            ))}
            {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={HEIGHT - PAD.bottom} className="b3-zero" />}
            {[...SERIES].reverse().map((s) => (
              <g key={s.key} className={`b3-s-${s.key}`}>
                <polyline points={curve[s.key].map((v, i) => `${x(i).toFixed(1)},${y(v - 1).toFixed(1)}`).join(" ")} />
                {hover !== null && <circle cx={x(hover)} cy={y(curve[s.key][hover]! - 1)} r={4.5} />}
              </g>
            ))}
          </svg>
        )}
        {hover !== null && (
          <div className="b3-tip" style={x(hover) < width / 2 ? { left: x(hover) + 12 } : { right: width - x(hover) + 12 }}>
            <span className="b3-muted">{monthOf(curve.dates[hover]!)}</span>
            {SERIES.map((s) => (
              <span key={s.key}>
                <i className={`b3-key b3-s-${s.key}`} aria-hidden /> <strong>{pct(curve[s.key][hover]! - 1)}</strong> {s.label}
              </span>
            ))}
          </div>
        )}
      </div>
    </figure>
  );
}
