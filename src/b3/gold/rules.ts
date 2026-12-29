// The two rules of the gold specialist, over five-minute candles of gold in dollars an ounce. Both follow the crossing of a
// round number after a calm day, and hold until the stop or the end of the day. They came out of some 700 thousand
// combinations chosen on 2006 to 2019, and gained in 2020-22, in 2023 to April 2026, and from May to December 2026 too, the
// last one looked at only once. docs/B3_OURO.md has the numbers. Pure: the same candles always give the same trades.
import { tzOffsetMs } from "../../lab/gold/time.js";

export const BAR_MS = 5 * 60_000;
const DAY_MS = 86_400_000;
/** Dollars an ounce, in and out: 0.55 of spread, measured on the owner's kind of account, and 0.05 of slippage each way. */
export const COST = 0.65;

export interface Bar {
  ts: number;
  o: number;
  h: number;
  l: number;
  c: number;
}

export type RuleId = "redondo-10" | "redondo-50";
export interface GoldRule {
  id: RuleId;
  name: string;
  step: number;
  /** Of the usual range of a day. */
  stop: number;
  /** Only while the day has moved less than this share of its usual range. */
  within: number | null;
  /** In risks. A fall of the balance that 250 trades drawn from 2020 to 2026 pass once in a hundred. */
  fall: number;
}
export const RULES: readonly GoldRule[] = [
  { id: "redondo-10", name: "Passa de um múltiplo de US$ 10, após dia calmo", step: 10, stop: 0.2, within: 0.5, fall: 62 },
  { id: "redondo-50", name: "Passa de um múltiplo de US$ 50, após dia calmo", step: 50, stop: 0.35, within: null, fall: 29 },
];
const ruleOf = (id: RuleId) => RULES.find((r) => r.id === id)!;

const NY = "America/New_York";
/** Minutes since 18:00 in New York. Out by 16:45; the market stops at 17:00. */
const SHUT = 23 * 60;
const OUT = SHUT - 15;

/** The gold day, named after the date on which it ends. Null when the market is closed. */
export function sessionOf(ts: number): { date: string; minute: number } | null {
  const shifted = ts + tzOffsetMs(NY, ts) + 6 * 3_600_000;
  const day = Math.floor(shifted / DAY_MS);
  const minute = Math.floor((shifted - day * DAY_MS) / 60_000);
  // Day 0, 1 January 1970, was a Thursday.
  const weekday = (day + 4) % 7;
  return minute >= SHUT || weekday === 0 || weekday === 6 ? null : { date: new Date(day * DAY_MS).toISOString().slice(0, 10), minute };
}

export interface Exit {
  /** The close of the candle that ended it. */
  at: number;
  price: number;
  /** Dollars an ounce, before costs. */
  gross: number;
  why: "stop" | "fim do dia";
}
export interface GoldTrade {
  date: string;
  signalAt: number;
  side: 1 | -1;
  /** The round number crossed. */
  level: number;
  entry: number;
  /** Dollars an ounce from the entry to the stop. */
  risk: number;
  exit: Exit | null;
}
export interface GoldDay {
  date: string;
  /** Yesterday moved less than the median of the last twenty days. */
  calm: boolean;
  /** The mean range of the last twenty days. */
  usual: number;
  /** Share of it that today has already moved. */
  moved: number;
}

const LOOK = 20;
/** Fewer candles than this is a holiday or a hole, and does not count as a day. */
const FULL = 100;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return (s[(s.length - 1) >> 1]! + s[s.length >> 1]!) / 2;
};

/** Plays a rule over `bars`, in order. Those from `closed` on are still forming: they can give an entry, never an exit. */
export function play(bars: readonly Bar[], id: RuleId, closed: number): { trades: GoldTrade[]; day: GoldDay | null } {
  const rule = ruleOf(id);
  const trades: GoldTrade[] = [];
  const ranges: number[] = [];
  let day: GoldDay | null = null;
  let date = "";
  let first = true;
  let [high, low, count] = [0, 0, 0];
  let last: Bar | null = null;
  let open: GoldTrade | null = null;
  let signal: Pick<GoldTrade, "signalAt" | "side" | "level"> | null = null;

  const end = (bar: Bar, price: number, why: Exit["why"]) => {
    open!.exit = { at: bar.ts + BAR_MS, price, gross: open!.side * (price - open!.entry), why };
    open = null;
  };

  for (const [i, bar] of bars.entries()) {
    const s = sessionOf(bar.ts);
    if (!s) continue;
    if (s.date !== date) {
      // A day that stopped early: its last price is all there is.
      if (open && last) end(last, last.c, "fim do dia");
      // The first day may have begun before the data did.
      if (count >= FULL && !first) ranges.push(high - low);
      first = date === "";
      const recent = ranges.slice(-LOOK);
      date = s.date;
      day = recent.length < LOOK ? null : { date, calm: recent.at(-1)! < median(recent), usual: recent.reduce((a, b) => a + b, 0) / LOOK, moved: 0 };
      [high, low, count, last, signal] = [bar.h, bar.l, 0, null, null];
    }
    if (signal && !open && day && s.minute < OUT - 5) {
      open = { date, ...signal, entry: bar.o, risk: rule.stop * day.usual, exit: null };
      trades.push(open);
    }
    signal = null;
    if (i >= closed) break;

    [high, low, count] = [Math.max(high, bar.h), Math.min(low, bar.l), count + 1];
    if (day) day.moved = (high - low) / day.usual;
    if (open) {
      const stop: number = open.entry - open.side * open.risk;
      if (open.side > 0 ? bar.l <= stop : bar.h >= stop) end(bar, open.side > 0 ? Math.min(bar.o, stop) : Math.max(bar.o, stop), "stop");
      else if (s.minute === OUT - 5) end(bar, bar.c, "fim do dia");
    }
    if (last && day?.calm && !open && (rule.within === null || day.moved < rule.within)) {
      const [from, to] = [Math.floor(last.c / rule.step), Math.floor(bar.c / rule.step)];
      if (from !== to) signal = { signalAt: bar.ts + BAR_MS, side: to > from ? 1 : -1, level: (to > from ? to : to + 1) * rule.step };
    }
    last = bar;
  }
  return { trades, day };
}
