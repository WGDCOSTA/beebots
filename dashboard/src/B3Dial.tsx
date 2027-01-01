// One indicator as a half dial with its zones.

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
