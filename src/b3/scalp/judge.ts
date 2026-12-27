// Is a method better than chance, after its costs? A month of trades can only reject; a year of candles can approve.
import type { Day } from "./candles.js";
import { COST, lastEntry, single, type Run, type Target } from "./sim.js";

export interface Stats {
  trades: number;
  hit: number;
  /** The hit rate at which these average gains and losses cancel out. */
  breakEven: number;
  /** In reais, after costs. */
  perTrade: number;
  total: number;
  /** Gains over losses. */
  factor: number;
  days: number;
}

const VERSIONS = 200;
const MIN_CONTROL = 0.95;
const MIN_FACTOR = 1.15;
const MAX_DAY = 0.25;
const MAX_LUCK = 0.05;
const MIN_SCREEN = { trades: 30, days: 15 };
const MIN_TRADES = 200;
/** Stands for "no losses", which JSON has no number for. */
const NO_LOSS = 99;

const pct = (x: number, d = 0) => `${(x * 100).toFixed(d).replace(".", ",")}%`;
const profit = (r: Run) => r.trades.reduce((a, t) => a + t.reais, 0);

export function stats(run: Run, days: number): Stats {
  const n = run.trades.length;
  const won = run.trades.filter((t) => t.reais > 0);
  const gain = won.reduce((a, t) => a + t.reais, 0);
  const total = profit(run);
  const loss = gain - total;
  const [win, lose] = [won.length ? gain / won.length : 0, n > won.length ? loss / (n - won.length) : 0];
  return {
    trades: n, hit: n ? won.length / n : 0, breakEven: win + lose ? lose / (win + lose) : 0, perTrade: n ? total / n : 0, total,
    factor: loss > 1e-9 ? gain / loss : gain > 0 ? NO_LOSS : 0, days,
  };
}

/**
 * Share of 200 random versions that this run beats, in average reais per trade. Each version repeats the run's trades,
 * with the same stop and target distances and nearly the same time of day, on another day and to a random side.
 */
export function beatsControl(run: Run, days: Day[], target: Target, seed: number): number {
  const n = run.trades.length;
  const open = days.filter((d) => d.candles.length);
  if (!n || !open.length) return 0;
  let state = seed >>> 0 || 1;
  const random = () => {
    // xorshift32
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
  const midnight = (date: string) => Date.parse(`${date}T00:00:00Z`);
  const length = open[0]!.candles[0]!.end - open[0]!.candles[0]!.ts;
  const slip = 2 * COST[open[0]!.asset].tick;
  const trades = run.trades.map((t, i) => {
    const order = run.orders[i]!.order;
    return { clock: t.in - midnight(t.date), order: { ...order, stop: (t.entry - t.side * slip - order.stop) * t.side } };
  });
  const mine = profit(run) / n;
  let beaten = 0;
  for (let v = 0; v < VERSIONS; v++) {
    let sum = 0;
    let count = 0;
    for (const { clock, order } of trades) {
      const day = open[Math.floor(random() * open.length)]!;
      const wanted = midnight(day.date) + clock + (random() - 0.5) * 3_600_000;
      const at = Math.max(day.candles[0]!.end, Math.min(wanted, lastEntry(day) - 1));
      const t = single(day, at, { ...order, side: random() < 0.5 ? 1 : -1 }, target, target === "surf" ? Infinity : at + run.hold * length);
      if (!t) continue;
      sum += t.reais;
      count++;
    }
    if (!count || mine > sum / count) beaten++;
  }
  return beaten / VERSIONS;
}

const CONTROL = (c: number) => `ganha de só ${pct(c, 1)} das versões com entrada aleatória (mínimo: ${pct(MIN_CONTROL)})`;

export function screen(s: Stats, control: number): { status: "Reprovado" | "Poucos dados" | "Promissor"; reasons: string[] } {
  const few: string[] = [];
  if (s.trades < MIN_SCREEN.trades) few.push(`só ${s.trades} operações (mínimo: ${MIN_SCREEN.trades})`);
  if (s.days < MIN_SCREEN.days) few.push(`só ${s.days} pregões (mínimo: ${MIN_SCREEN.days})`);
  if (few.length) return { status: "Poucos dados", reasons: few };
  const reasons: string[] = [];
  if (s.total <= 0) reasons.push("deu prejuízo depois dos custos");
  if (control < MIN_CONTROL) reasons.push(CONTROL(control));
  return { status: reasons.length ? "Reprovado" : "Promissor", reasons };
}

/** The same combination in the candles of past years. */
export interface Old {
  from: string;
  until: string;
  sessions: number;
  trades: number;
  perTrade: number;
  total: number;
  /** Reais per trade that candles this long took from this month's result, against the same days with every trade. */
  hidden: number;
  /** The method was made by looking at these years. */
  seen: boolean;
}

const MIN_OLD = 100;
type Screened = ReturnType<typeof screen>;

/** The old years can only take away. */
export function judgeOld(now: Screened, old: Old | null): Screened {
  if (now.status === "Reprovado" || !old || old.trades < MIN_OLD || old.perTrade > 0) return now;
  const lost = `perdeu nos anos antigos: R$ ${Math.abs(old.perTrade).toFixed(2).replace(".", ",")} por operação, em ${old.trades} operações de ${old.from.slice(0, 4)} a ${old.until.slice(0, 4)}`;
  if (old.perTrade + old.hidden <= 0) return { status: "Reprovado", reasons: [lost] };
  return now.status === "Promissor" ? { status: "Poucos dados", reasons: [`${lost}. Mas os candles escondem parte do resultado deste teste, e a perda pode vir disso`] } : now;
}

export interface Verdict {
  passed: boolean;
  reasons: string[];
}

/** A null control or luck was not measured yet, and gives no reason. */
export function approve(x: { run: Run; run2x: Run; control: number | null; luck: number | null; dates: string[] }): Verdict {
  const reasons: string[] = [];
  const s = stats(x.run, x.dates.length);
  if (s.trades < MIN_TRADES) reasons.push(`só ${s.trades} operações (mínimo: ${MIN_TRADES})`);
  if (s.total <= 0) reasons.push("não deu lucro depois dos custos");
  if (profit(x.run2x) <= 0) reasons.push("não dá lucro com o dobro dos custos");
  if (s.factor < MIN_FACTOR) reasons.push(`fator de lucro de ${s.factor.toFixed(2).replace(".", ",")} (mínimo: 1,15)`);
  const middle = x.dates[Math.floor(x.dates.length / 2)] ?? "";
  const halves = [0, 0];
  const byDay = new Map<string, number>();
  for (const t of x.run.trades) {
    halves[t.date < middle ? 0 : 1]! += t.reais;
    byDay.set(t.date, (byDay.get(t.date) ?? 0) + t.reais);
  }
  if (s.total > 0) {
    if (halves[0]! <= 0) reasons.push("não deu lucro na primeira metade do período");
    if (halves[1]! <= 0) reasons.push("não deu lucro na segunda metade do período");
    const [date, most] = [...byDay].sort((a, b) => b[1] - a[1])[0]!;
    if (most / s.total > MAX_DAY + 1e-9) reasons.push(`${pct(most / s.total)} do lucro vem de um dia só, ${date.split("-").reverse().join("/")} (máximo: ${pct(MAX_DAY)})`);
  }
  if (x.control !== null && x.control < MIN_CONTROL) reasons.push(CONTROL(x.control));
  if (x.luck !== null && x.luck >= MAX_LUCK) reasons.push(`pode ser sorte: chance de ${pct(x.luck, 1)} (máximo: ${pct(MAX_LUCK)})`);
  return { passed: !reasons.length, reasons };
}

export function approveVault(run: Run, run2x: Run): Verdict {
  const reasons: string[] = [];
  if (profit(run) <= 0) reasons.push("não deu lucro depois dos custos");
  if (profit(run2x) <= 0) reasons.push("não dá lucro com o dobro dos custos");
  return { passed: !reasons.length, reasons };
}
