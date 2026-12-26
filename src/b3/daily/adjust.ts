// Turns raw prices into series that splits, bonuses and dividends do not distort. COTAHIST numbers every corporate
// event, so a fall without a new number is a real fall and stays. What cannot be explained becomes a pending item and
// breaks the series there, instead of becoming a false signal.
import type { DailyRow } from "./cotahist.js";
import { tradingName, type CashEvent, type SplitEvent } from "./events.js";
import { linkedRows, segments } from "./renames.js";
import type { DailyStore } from "./store.js";

export interface Day extends DailyRow {
  /** Multiplies the real price into the adjusted one. */
  adj: number;
  /** New shares per old one on this day; 1 if nothing happened. */
  split: number;
  /** R$ per share after tax, for whoever held it the session before. */
  cash: number;
  missingCash: boolean;
  /** An unexplained event: the series starts again here. */
  brk: boolean;
}

export interface Pending {
  ticker: string;
  date: string;
  mark: string;
  /** Opening price over the previous close. */
  jump: number;
  why: string;
}

const ROUND = [1.5, 2, 3, 4, 5, 8, 10, 20, 30, 40, 50, 100, 1000, 10_000].flatMap((x) => [x, 1 / x]);
const ROUND_TOLERANCE = 0.06;
const FACTOR_TOLERANCE = 0.15;
const LEFTOVER = 0.05;
const REAL_JUMP = 0.25;
const YAHOO_DAYS = 3;

/** Withheld from interest on capital. Dividends are exempt at this portfolio's size. */
const jcpTax = (date: string) => (date < "2026-01-01" ? 0.15 : 0.175);
const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

export function adjust(rows: DailyRow[], cash: CashEvent[], splits: SplitEvent[]): { days: Day[]; pending: Pending[] } {
  const out: Day[] = rows.map((r) => ({ ...r, adj: 1, split: 1, cash: 0, missingCash: false, brk: false }));
  const pending: Pending[] = [];
  const gross = new Float64Array(rows.length);
  const used = new Set<SplitEvent>();

  for (let i = 1; i < out.length; i++) {
    const day = out[i]!;
    const prev = out[i - 1]!;
    const between = (d: string) => d >= prev.date && d < day.date;
    const manual = splits.find((s) => s.source === "manual" && s.day > prev.date && s.day <= day.date);
    // A new code starts its own numbering, so only its price can tell.
    const renamed = day.ticker !== prev.ticker && day.isin !== prev.isin;
    const event = renamed || day.dist !== prev.dist;
    if (!event && !manual) continue;

    const paid = cash.filter((c) => c.cls === prev.cls && between(c.lastDay));
    const total = paid.reduce((s, c) => s + c.value, 0);
    const trusted = total < prev.close && paid.every((c) => c.priorClose === null || Math.abs(c.priorClose / prev.close - 1) <= 0.05);
    if (paid.length && trusted) {
      gross[i] = total;
      day.cash = paid.reduce((s, c) => s + c.value * (c.kind === "JCP" ? 1 - jcpTax(day.date) : 1), 0);
    } else day.missingCash = !renamed && /[DJ]/.test(day.mark);

    if (manual) {
      day.split = manual.factor;
      continue;
    }
    const jump = day.open / prev.close;
    const base = prev.close - gross[i]!;
    /** How far the price is from what the factor would make it, judged by the kinder of open and close. */
    const error = (factor: number) => Math.min(...[day.open, day.close].map((p) => Math.abs((p * factor) / base - 1)));
    const best = (factors: number[], tolerance: number) => {
      const f = factors.sort((a, b) => error(a) - error(b))[0];
      return f !== undefined && error(f) <= tolerance ? f : undefined;
    };

    const official = [...new Set(splits.filter((s) => s.source === "b3" && between(s.day)).map((s) => s.factor))];
    let factor = best(official.length > 1 ? [...official, official.reduce((a, b) => a * b)] : official, FACTOR_TOLERANCE);
    const marked = /[BG]/.test(day.mark) && !renamed;
    if (factor === undefined && marked) {
      const near = splits.filter((s) => s.source === "yahoo" && !used.has(s) && days(s.day, day.date) <= YAHOO_DAYS);
      factor = best(near.map((s) => s.factor), FACTOR_TOLERANCE) ?? best([...ROUND], ROUND_TOLERANCE);
    }
    if (factor !== undefined) {
      day.split = factor;
      // Yahoo lists the same split too; a mark that lingers must not apply it twice.
      for (const s of splits) if (s.source === "yahoo" && days(s.day, day.date) <= 10 && Math.abs(s.factor / factor - 1) < 0.02) used.add(s);
      continue;
    }
    const leftover = marked && /[DJ]/.test(day.mark) && error(1) <= LEFTOVER;
    if ((marked && !leftover) || error(1) > REAL_JUMP) {
      day.brk = true;
      pending.push({
        ticker: day.ticker,
        date: day.date,
        mark: day.mark,
        jump: Number(jump.toFixed(4)),
        why: official.length ? `o fator informado pela B3 (${official.join(", ")}) não combina com o preço` : marked ? "bonificação ou desdobramento sem fator conhecido" : "salto de preço em um evento sem fator conhecido",
      });
    }
  }

  for (let i = out.length - 1; i > 0; i--) out[i - 1]!.adj = (out[i]!.adj / out[i]!.split) * (1 - gross[i]! / rows[i - 1]!.close);
  return { days: out, pending };
}

/** `codigo;data;fator`, for what a person looked up. The date is the first one with the new number of shares. */
export function parseManual(csv: string): Map<string, SplitEvent[]> {
  const out = new Map<string, SplitEvent[]>();
  csv.split(/\r?\n/).forEach((line, i) => {
    if (i === 0 || !line.trim()) return;
    const [ticker = "", date = "", value = ""] = line.split(";").map((x) => x.trim());
    const day = /^\d{2}\/\d{2}\/\d{4}$/.test(date) ? date.split("/").reverse().join("-") : date;
    const factor = Number(value.replace(",", "."));
    if (!ticker || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !(factor > 0)) throw new Error(`ajustes.csv, linha ${i + 1}: esperado codigo;data;fator, como BBAS3;16/04/2024;2.`);
    out.set(ticker, [...(out.get(ticker) ?? []), { day, factor, source: "manual" }]);
  });
  return out;
}

export interface Linked {
  series: Map<string, Day[]>;
  pending: Pending[];
}

/** One adjusted series per share, across its codes and trading names, under its newest code. */
export function linked(store: DailyStore, only?: ReadonlySet<string>, manual: ReadonlyMap<string, SplitEvent[]> = new Map()): Linked {
  const parts = segments(store.tickers());
  const series = new Map<string, Day[]>();
  const pending: Pending[] = [];
  for (const [key, rows] of linkedRows(store, only)) {
    // The same payment shows up under more than one trading name: the first name that has the day wins.
    const cash = new Map<string, CashEvent[]>();
    for (const name of new Set(rows.map((r) => tradingName(r.name)))) {
      const own = new Map<string, CashEvent[]>();
      for (const c of store.cash(name)) own.set(`${c.cls} ${c.lastDay}`, [...(own.get(`${c.cls} ${c.lastDay}`) ?? []), c]);
      for (const [k, list] of own) if (!cash.has(k)) cash.set(k, list);
    }
    const codes = [...new Set(parts.get(key)!.map((p) => p.ticker))];
    const r = adjust(rows, [...cash.values()].flat(), codes.flatMap((t) => [...(manual.get(t) ?? []), ...store.splits(t)]));
    series.set(key, r.days);
    pending.push(...r.pending);
  }
  pending.sort((a, b) => (a.date < b.date ? -1 : 1));
  return { series, pending };
}

/** For the owner to compare with another chart: the most traded shares at five dates spread over their history. */
export function checklist(series: ReadonlyMap<string, Day[]>, size = 20): string {
  const end = Math.max(...[...series.values()].map((d) => Date.parse(d.at(-1)!.date)));
  const recent = (d: Day[]) => d.slice(-120).reduce((s, x) => s + x.volume, 0);
  const top = [...series].filter(([, d]) => Date.parse(d.at(-1)!.date) === end).sort((a, b) => recent(b[1]) - recent(a[1]));
  const n = (x: number) => x.toFixed(2).replace(".", ",");
  const lines = top.slice(0, size).flatMap(([ticker, d]) =>
    [0.02, 0.25, 0.5, 0.75, 0.98].map((f) => {
      const x = d[Math.floor(f * d.length)]!;
      return `${ticker};${x.date.split("-").reverse().join("/")};${n(x.close)};${n(x.close * x.adj)};`;
    }),
  );
  return ["codigo;data;fechamento;ajustado;profit", ...lines].join("\n") + "\n";
}
