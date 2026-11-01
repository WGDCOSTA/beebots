import type { Candle } from "./types.js";

/** Align closed hourly RETURNS by timestamp, never price levels or row offsets. */
export function relationship(asset: Candle[], benchmark: Candle[]): { samples: number; correlation: number; beta: number; residualPct: number } | null {
  const returns = (bars: Candle[]) => {
    const c = bars.filter((b) => b.confirmed && b.c > 0).slice(-169);
    const out = new Map<number, number>();
    for (let i = 1; i < c.length; i++) {
      if (c[i]!.ts - c[i - 1]!.ts === 3_600_000) out.set(c[i]!.ts, Math.log(c[i]!.c / c[i - 1]!.c));
    }
    return out;
  };
  const a = returns(asset), b = returns(benchmark);
  const pairs = [...a].filter(([t]) => b.has(t)).map(([t, v]) => [v, b.get(t)!] as const);
  if (pairs.length < 48) return null;
  const ma = pairs.reduce((s, p) => s + p[0], 0) / pairs.length;
  const mb = pairs.reduce((s, p) => s + p[1], 0) / pairs.length;
  let va = 0, vb = 0, cov = 0;
  for (const [x, y] of pairs) { va += (x - ma) ** 2; vb += (y - mb) ** 2; cov += (x - ma) * (y - mb); }
  if (va < 1e-15 || vb < 1e-15) return null;
  const beta = cov / vb;
  const last = pairs[pairs.length - 1]!;
  return { samples: pairs.length, correlation: Math.max(-1, Math.min(1, cov / Math.sqrt(va * vb))), beta, residualPct: 100 * (last[0] - beta * last[1]) };
}
