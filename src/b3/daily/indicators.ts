// Indicators over one stretch of a share's history. Each value uses its own day and earlier ones only, and is NaN
// until there is enough past. Comparisons go through `above`: adjusted prices carry rounding noise.
export type Series = Float64Array;

export const above = (a: number, b: number) => a > b * (1 + 1e-9);

function rolling(n: number, length: number, at: (from: number, to: number) => number): Series {
  const out = new Float64Array(length).fill(NaN);
  for (let i = n - 1; i < length; i++) out[i] = at(i - n + 1, i);
  return out;
}

export function mean(x: Series, n: number): Series {
  return rolling(n, x.length, (a, b) => {
    let s = 0;
    for (let i = a; i <= b; i++) s += x[i]!;
    return s / n;
  });
}

export function deviation(x: Series, n: number): Series {
  const m = mean(x, n);
  return rolling(n, x.length, (a, b) => {
    let s = 0;
    for (let i = a; i <= b; i++) s += (x[i]! - m[b]!) ** 2;
    return Math.sqrt(s / n);
  });
}

export function highest(x: Series, n: number): Series {
  return rolling(n, x.length, (a, b) => {
    let m = -Infinity;
    for (let i = a; i <= b; i++) m = Math.max(m, x[i]!);
    return m;
  });
}

export function lowest(x: Series, n: number): Series {
  return rolling(n, x.length, (a, b) => {
    let m = Infinity;
    for (let i = a; i <= b; i++) m = Math.min(m, x[i]!);
    return m;
  });
}

export const median = (x: Series, n: number): Series => rolling(n, x.length, (a, b) => {
  const s = x.slice(a, b + 1).sort();
  return (s[(n - 1) >> 1]! + s[n >> 1]!) / 2;
});

/** Wilder's relative strength index. */
export function rsi(x: Series, n: number): Series {
  const out = new Float64Array(x.length).fill(NaN);
  let gain = 0;
  let loss = 0;
  for (let i = 1; i < x.length; i++) {
    const change = x[i]! / x[i - 1]! - 1;
    const w = i <= n ? 1 / n : (n - 1) / n;
    gain = (i <= n ? gain : gain * w) + Math.max(change, 0) / n;
    loss = (i <= n ? loss : loss * w) + Math.max(-change, 0) / n;
    if (i >= n) out[i] = gain + loss < 1e-12 ? 50 : (100 * gain) / (gain + loss);
  }
  return out;
}
