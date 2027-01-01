// The acceptance tests. Their purpose is to reject: most strategies that look good in the past do so by chance.
import type { Ctx } from "./context.js";
import type { Options, Run } from "./sim.js";

export interface Verdict {
  passed: boolean;
  /** In Portuguese, for the owner. */
  reasons: string[];
}

const SESSIONS_YEAR = 252;
const MAX_SHARE = 0.25;
const MAX_YEAR = 0.5;
const MAX_LUCK = 0.05;

const profit = (r: Run) => r.equity.at(-1)! - r.equity[0]!;
const growth = (r: Run) => r.equity.at(-1)! / r.equity[0]! - 1;
/** Idle money compounds to the interbank rate only up to rounding noise. */
export const beats = (a: Run, b: Run) => growth(a) > growth(b) + 1e-9;
const pct = (x: number, digits = 0) => `${(100 * x).toFixed(digits).replace(".", ",")}%`;

export function drawdown(r: Run): number {
  let top = 0;
  let worst = 0;
  for (const e of r.equity) {
    top = Math.max(top, e);
    worst = Math.max(worst, 1 - e / top);
  }
  return worst;
}

export function stats(r: Run): { total: number; year: number; drawdown: number } {
  const total = growth(r);
  return { total, year: (1 + total) ** (SESSIONS_YEAR / Math.max(1, r.equity.length - 1)) - 1, drawdown: drawdown(r) };
}

/** The same money left at the interbank rate. */
export function cdiRun(ctx: Ctx, o: Options): Run {
  const from = ctx.sessions.findIndex((d) => d >= o.from);
  const to = ctx.sessions.findLastIndex((d) => d <= o.to);
  return { dates: ctx.sessions.slice(from, to + 1), equity: ctx.cdi.slice(from, to + 1).map((x) => (100_000 * x) / ctx.cdi[from]!), trades: [], tax: 0 };
}

/** Daily return above the interbank rate. */
export function excess(r: Run, cdi: Run): Float64Array {
  return Float64Array.from({ length: r.equity.length - 1 }, (_, i) => r.equity[i + 1]! / r.equity[i]! - cdi.equity[i + 1]! / cdi.equity[i]!);
}

export function byYear(r: Run): Array<{ year: string; gain: number }> {
  const out: Array<{ year: string; gain: number }> = [];
  r.dates.forEach((d, i) => {
    const year = d.slice(0, 4);
    if (out.at(-1)?.year !== year) out.push({ year, gain: 0 });
    if (i) out.at(-1)!.gain += r.equity[i]! - r.equity[i - 1]!;
  });
  return out;
}

/**
 * The chance that the best of all attempts would look this good without any of them having an edge. Shuffles the same
 * blocks of days for every attempt, so attempts that resemble each other count as few, and a crowd counts as many.
 */
export function luck(excesses: Float64Array[], pick: number, { block = 21, samples = 2000, seed = 1 } = {}): number {
  const n = excesses[pick]!.length;
  const blocks = Math.ceil(n / block);
  const total = blocks * block;
  const score = (sum: number, squares: number, count: number) => {
    const m = sum / count;
    const sd = Math.sqrt(Math.max(0, squares / count - m * m));
    return sd < 1e-9 ? 0 : (m / sd) * Math.sqrt(count);
  };
  // Running sums over the days written twice in a row, so that a block may go past the end and around.
  const sums = excesses.map((x) => {
    const m = x.reduce((a, b) => a + b, 0) / n;
    const sum = new Float64Array(n + block + 1);
    const squares = new Float64Array(n + block + 1);
    for (let i = 0; i < n + block; i++) {
      const v = x[i % n]! - m;
      sum[i + 1] = sum[i]! + v;
      squares[i + 1] = squares[i]! + v * v;
    }
    return { sum, squares };
  });
  const mine = excesses[pick]!;
  const actual = score(mine.reduce((a, b) => a + b, 0), mine.reduce((a, b) => a + b * b, 0), n);

  let state = seed >>> 0 || 1;
  const random = () => {
    // xorshift32
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
  const starts = new Int32Array(blocks);
  let reached = 0;
  for (let k = 0; k < samples; k++) {
    for (let b = 0; b < blocks; b++) starts[b] = Math.floor(random() * n);
    for (const { sum, squares } of sums) {
      let [a, q] = [0, 0];
      for (const s of starts) {
        a += sum[s + block]! - sum[s]!;
        q += squares[s + block]! - squares[s]!;
      }
      if (score(a, q, total) * Math.sqrt(n / total) >= actual) {
        reached++;
        break;
      }
    }
  }
  return (reached + 1) / (samples + 1);
}

interface Common {
  run: Run;
  run2x: Run;
  cdi: Run;
  hold: Run;
}

function common({ run, run2x, cdi, hold }: Common, trades: number): string[] {
  const why: string[] = [];
  if (profit(run) <= 0) why.push("não deu lucro depois dos custos");
  if (profit(run2x) <= 0) why.push("não dá lucro com o dobro dos custos");
  if (!beats(run, cdi)) why.push("perde do CDI");
  if (!beats(run, hold)) why.push("perde de comprar e segurar as mesmas ações");
  const [mine, theirs] = [drawdown(run), drawdown(hold)];
  if (mine > theirs + 1e-9) why.push(`queda máxima de ${pct(mine, 1)}, maior que a de comprar e segurar (${pct(theirs, 1)})`);
  if (run.trades.length < trades) why.push(`só ${run.trades.length} operações (mínimo: ${trades})`);
  const shares = new Map<string, number>();
  let gain = 0;
  for (const t of run.trades) {
    shares.set(t.ticker, (shares.get(t.ticker) ?? 0) + t.pnl);
    gain += t.pnl;
  }
  const [ticker, most] = [...shares].sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
  if (gain > 0 && most / gain > MAX_SHARE + 1e-9) why.push(`${pct(most / gain)} do lucro vem de uma ação só, ${ticker} (máximo: ${pct(MAX_SHARE)})`);
  return why;
}

export function judgeChoice(x: Common & { neighbours: Run[]; luck: number }): Verdict {
  const reasons = common(x, 100);
  const best = byYear(x.run).sort((a, b) => b.gain - a.gain)[0];
  const part = best && profit(x.run) > 0 ? best.gain / profit(x.run) : 0;
  if (part > MAX_YEAR + 1e-9) reasons.push(`${pct(part)} do lucro vem de um ano só, ${best!.year} (máximo: ${pct(MAX_YEAR)})`);
  const bad = x.neighbours.filter((n) => profit(n) <= 0).length;
  if (bad) reasons.push(`${bad} de ${x.neighbours.length} parâmetros vizinhos não dá lucro`);
  if (x.luck >= MAX_LUCK) reasons.push(`pode ser sorte: chance de ${pct(x.luck, 1)} (máximo: ${pct(MAX_LUCK)})`);
  return { passed: reasons.length === 0, reasons };
}

export function judgeVault(x: Common): Verdict {
  const reasons = common(x, 30);
  return { passed: reasons.length === 0, reasons };
}
