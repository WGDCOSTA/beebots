// The 12 families of the first batch. Each decides at the close of a session, with adjusted prices up to that session.
import { createHash } from "node:crypto";
import type { Ctx, Paper } from "./context.js";
import { above, deviation, highest, lowest, mean, median, rsi, type Series } from "./indicators.js";

export interface Signals {
  /** Not null: buy. The highest come first. */
  score(ticker: string, i: number): number | null;
  exit(ticker: string, i: number): boolean;
}

export interface Strategy {
  family: string;
  /** For the owner. Not part of the rule. */
  label: string;
  params: Record<string, number>;
  /** Sells after this many sessions, whatever the signal. */
  maxDays?: number;
  prepare(ctx: Ctx): Signals;
}

export interface Family {
  label: string;
  grid: Array<Record<string, number>>;
  make(params: Record<string, number>): Strategy;
}

/** One share between two unexplained events. `at` gives the session of each day. */
export interface Stretch {
  close: Series;
  high: Series;
  low: Series;
  volume: Series;
  at: Int32Array;
  ctx: Ctx;
}

/** Fills `score` (NaN: no signal) and `exit` for the days of one stretch. */
export type Rule = (s: Stretch, score: Series, exit: Uint8Array) => void;

/** Applies a one-share rule to every share, starting again after each unexplained event. */
export function perShare(ctx: Ctx, rule: Rule): Signals {
  const done = new Map<string, { paper: Paper; score: Series; exit: Uint8Array }>();
  for (const [ticker, paper] of ctx.papers) {
    const { days, row } = paper;
    const session = new Int32Array(days.length);
    row.forEach((j, i) => j >= 0 && (session[j] = i));
    const score = new Float64Array(days.length).fill(NaN);
    const exit = new Uint8Array(days.length);
    const starts = days.flatMap((d, j) => (j === 0 || d.brk ? [j] : []));
    starts.forEach((a, k) => {
      const b = starts[k + 1] ?? days.length;
      const part = days.slice(a, b);
      const take = (key: "close" | "high" | "low") => Float64Array.from(part, (d) => d[key] * d.adj);
      rule(
        { close: take("close"), high: take("high"), low: take("low"), volume: Float64Array.from(part, (d) => d.volume), at: session.subarray(a, b), ctx },
        score.subarray(a, b),
        exit.subarray(a, b),
      );
    });
    done.set(ticker, { paper, score, exit });
  }
  return {
    score(ticker, i) {
      const d = done.get(ticker);
      const j = d?.paper.row[i] ?? -1;
      const v = j < 0 ? NaN : d!.score[j]!;
      return Number.isNaN(v) ? null : v;
    },
    exit(ticker, i) {
      const d = done.get(ticker);
      const j = d?.paper.row[i] ?? -1;
      return j >= 0 && d!.exit[j] === 1;
    },
  };
}

type P = Record<string, number>;
const family = (name: string, label: string, grid: P[], rule: (p: P) => Rule, maxDays?: number): [string, Family] => [
  name,
  { label, grid, make: (params) => ({ family: name, label, params, maxDays, prepare: (ctx) => perShare(ctx, rule(params)) }) },
];
const each = (key: string, values: number[]): P[] => values.map((v) => ({ [key]: v }));

const SKIP = 21;
const BUY_TOP = 10;
const KEEP_TOP = 20;

/** Ranks the month's universe by its return over `n` sessions, leaving out the last month. */
function relativeMomentum(ctx: Ctx, n: number): Signals {
  const momentum = perShare(ctx, (s, score) => {
    for (let j = n; j < s.close.length; j++) score[j] = s.close[j - SKIP]! / s.close[j - n]! - 1;
  });
  const ranks = ctx.sessions.map((d, i) => {
    const members = ctx.uni.get(d.slice(0, 7)) ?? [];
    const values = members.flatMap((t) => {
      const v = momentum.score(t, i);
      return v === null ? [] : [{ t, v }];
    });
    return new Map(values.sort((a, b) => b.v - a.v).map(({ t }, k) => [t, k]));
  });
  return {
    score: (t, i) => ((ranks[i]!.get(t) ?? Infinity) < BUY_TOP ? momentum.score(t, i) : null),
    // Without a trade there is no opinion; out of the universe, it goes.
    exit: (t, i) => ranks[i]!.size > 0 && (ctx.papers.get(t)?.row[i] ?? -1) >= 0 && (ranks[i]!.get(t) ?? Infinity) >= KEEP_TOP,
  };
}

export const FAMILIES: Record<string, Family> = Object.fromEntries([
  family("medias", "Cruzamento de médias", [{ curta: 10, longa: 50 }, { curta: 20, longa: 100 }, { curta: 50, longa: 200 }], (p) => ({ close }, score, exit) => {
    const [a, b] = [mean(close, p.curta!), mean(close, p.longa!)];
    close.forEach((_, j) => {
      if (above(a[j]!, b[j]!)) score[j] = a[j]! / b[j]! - 1;
      else if (above(b[j]!, a[j]!)) exit[j] = 1;
    });
  }),
  family("media200", "Preço acima da média", each("n", [150, 200, 250]), (p) => ({ close }, score, exit) => {
    const m = mean(close, p.n!);
    close.forEach((c, j) => {
      if (above(c, m[j]!)) score[j] = c / m[j]! - 1;
      else if (above(m[j]!, c)) exit[j] = 1;
    });
  }),
  family("rompimento", "Rompimento de máximas", each("n", [20, 55, 100]), (p) => ({ close }, score, exit) => {
    const [top, bottom] = [highest(close, p.n!), lowest(close, Math.round(p.n! / 2))];
    for (let j = 1; j < close.length; j++) {
      if (above(close[j]!, top[j - 1]!)) score[j] = close[j]! / top[j - 1]! - 1;
      else if (above(bottom[j - 1]!, close[j]!)) exit[j] = 1;
    }
  }),
  family("momento", "Momento contra o CDI", each("n", [126, 189, 252]), (p) => ({ close, at, ctx }, score, exit) => {
    for (let j = p.n!; j < close.length; j++) {
      const gain = close[j]! / close[j - p.n!]!;
      const cdi = ctx.cdi[at[j]!]! / ctx.cdi[at[j - p.n!]!]!;
      if (above(gain, cdi)) score[j] = gain / cdi - 1;
      else exit[j] = 1;
    }
  }),
  [
    "momentoRelativo",
    {
      label: "Momento entre ações",
      grid: each("n", [126, 189, 252]),
      make: (params) => ({ family: "momentoRelativo", label: "Momento entre ações", params, prepare: (ctx) => relativeMomentum(ctx, params.n!) }),
    },
  ] as [string, Family],
  family("ifr2", "IFR 2 em tendência de alta", each("x", [5, 10, 15]), (p) => ({ close }, score, exit) => {
    const [r, trend, fast] = [rsi(close, 2), mean(close, 200), mean(close, 5)];
    close.forEach((c, j) => {
      if (above(c, fast[j]!)) exit[j] = 1;
      else if (r[j]! < p.x! && above(c, trend[j]!)) score[j] = p.x! - r[j]!;
    });
  }),
  family("ifr14", "IFR 14 sobrevendido", each("x", [25, 30, 35]), (p) => ({ close }, score, exit) => {
    const r = rsi(close, 14);
    close.forEach((_, j) => {
      if (r[j]! < p.x!) score[j] = p.x! - r[j]!;
      else if (r[j]! > 55) exit[j] = 1;
    });
  }),
  family("bollinger", "Bandas de Bollinger", each("k", [1.5, 2, 2.5]), (p) => ({ close }, score, exit) => {
    const [m, sd] = [mean(close, 20), deviation(close, 20)];
    close.forEach((c, j) => {
      const band = m[j]! - p.k! * sd[j]!;
      if (above(band, c)) score[j] = (band - c) / sd[j]!;
      else if (above(c, m[j]!)) exit[j] = 1;
    });
  }),
  family("media5", "Retorno à média de 5 dias", each("x", [3, 5, 7]), (p) => ({ close }, score, exit) => {
    const [fast, trend] = [mean(close, 5), mean(close, 200)];
    close.forEach((c, j) => {
      if (above(c, fast[j]!)) exit[j] = 1;
      else if (above(fast[j]! * (1 - p.x! / 100), c) && above(c, trend[j]!)) score[j] = 1 - c / fast[j]!;
    });
  }),
  family("contracao", "Contração de volatilidade", each("n", [60, 120, 180]), (p) => ({ high, low, close }, score, exit) => {
    const [top, bottom] = [highest(high, 10), lowest(low, 10)];
    const range = top.map((t, j) => t / bottom[j]! - 1);
    const least = lowest(range, p.n!);
    for (let j = 1; j < close.length; j++) {
      if (above(bottom[j - 1]!, close[j]!)) exit[j] = 1;
      else if (above(close[j]!, top[j - 1]!) && range[j - 1]! <= least[j - 1]! + 1e-9) score[j] = close[j]! / top[j - 1]! - 1;
    }
  }),
  family(
    "volume",
    "Volume anormal",
    each("k", [2, 3, 4]),
    (p) => ({ close, volume }, score) => {
      const usual = median(volume, 20);
      for (let j = 1; j < close.length; j++) if (volume[j]! > p.k! * usual[j - 1]! && above(close[j]!, close[j - 1]!)) score[j] = volume[j]! / usual[j - 1]!;
    },
    10,
  ),
  family("forca", "Força contra o índice", each("n", [60, 120, 200]), (p) => ({ close, at, ctx }, score, exit) => {
    const ratio = close.map((c, j) => c / ctx.index[at[j]!]!);
    const [top, m] = [highest(ratio, p.n!), mean(ratio, p.n!)];
    for (let j = 1; j < close.length; j++) {
      if (above(ratio[j]!, top[j - 1]!)) score[j] = ratio[j]! / m[j]! - 1;
      else if (above(m[j]!, ratio[j]!)) exit[j] = 1;
    }
  }),
]);

/** Identifies a rule by what it does: the same family and numbers, under any name, are the same attempt. */
export function ruleId(s: { family: string; params: Record<string, number> }): string {
  const params = Object.entries(s.params).sort(([a], [b]) => (a < b ? -1 : 1));
  return createHash("sha256").update(JSON.stringify([s.family, params])).digest("hex");
}
