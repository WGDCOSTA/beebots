// The two rules of the forex team, over five-minute candles. One idea in two sizes: in the quiet of the New York night, a
// price that has stretched too far gives part of it back. They came out of some 8 million tests chosen on 2008 to
// 2018, read with the clock of the summers an hour wrong. Read right, they gain in 2008-18 and make nothing from 2019 to 2026,
// so they stay only to be watched. docs/B3_FOREX.md has the numbers. Pure: the same candles always give the same trades.
import { BAR_MS, sessionOf, type Bar } from "../gold/rules.js";

export type ForexRuleId = "elastico-20h" | "elastico-4h";
interface ForexRule {
  id: ForexRuleId;
  name: string;
  /** Candles it looks back on. */
  look: number;
  /** How far is too far: standard deviations from the mean, or usual moves of that length. */
  limit: number;
  /** Of the usual range of a day. */
  stop: number;
  /** Only after a day that moved more than the median of the last twenty. */
  agitated: boolean;
  /** In risks. A fall of the balance that 250 trades drawn from 2008 to 2026 pass once or twice in a hundred. */
  fall: number;
}
export const RULES: readonly ForexRule[] = [
  { id: "elastico-20h", name: "Volta do esticão de 20 horas, após dia agitado", look: 240, limit: 3, stop: 0.35, agitated: true, fall: 57 },
  { id: "elastico-4h", name: "Volta do esticão de 4 horas", look: 48, limit: 2.5, stop: 0.6, agitated: false, fall: 45 },
];
export const ruleOf = (id: ForexRuleId): ForexRule => RULES.find((r) => r.id === id)!;

/** Minutes since 18:00 in New York: entries from 19:00 to 2:00, out at 16:45. */
const [FROM, UNTIL] = [60, 8 * 60];
const LAST_BAR = 23 * 60 - 20;
const LOOK_DAYS = 20;
/** Fewer candles than this is a holiday or a hole, and does not count as a day. */
const FULL = 100;
/** Candles in a day, for the usual move of a part of it. */
const DAY_BARS = 276;

export interface ForexTrade {
  date: string;
  /** The close of the candle that gave it. */
  signalAt: number;
  side: 1 | -1;
  entry: number;
  /** From the entry to the stop, in price. */
  risk: number;
}
export interface ForexExit {
  /** The close of the candle that ended it. */
  at: number;
  price: number;
  /** In price, before costs. */
  gross: number;
  why: "stop" | "fim do dia";
}
export interface Reading {
  date: string;
  /** Minutes since 18:00 in New York. */
  minute: number;
  /** The mean range of the last twenty days, in price. */
  usual: number;
  agitated: boolean;
  /** 1: the price is as far above as the rule needs. -1: as far below. */
  stretch: number;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return (s[(s.length - 1) >> 1]! + s[s.length >> 1]!) / 2;
};

/** The reading at each candle, null while there is too little past. */
function* readings(bars: readonly Bar[], rule: ForexRule): Generator<[Bar, Reading | null]> {
  const ranges: number[] = [];
  const closes: number[] = [];
  let date = "";
  let [high, low, count] = [0, 0, 0];
  let [sum, squares] = [0, 0];
  let day: Pick<Reading, "usual" | "agitated"> | null = null;
  let first = true;
  for (const bar of bars) {
    const s = sessionOf(bar.ts);
    if (!s) continue;
    if (s.date !== date) {
      // The first day may have begun before the data did.
      if (count >= FULL && !first) ranges.push(high - low);
      first = date === "";
      const recent = ranges.slice(-LOOK_DAYS);
      day = recent.length < LOOK_DAYS ? null : { usual: recent.reduce((a, b) => a + b, 0) / LOOK_DAYS, agitated: recent.at(-1)! >= median(recent) };
      [date, high, low, count] = [s.date, bar.h, bar.l, 0];
    }
    [high, low, count] = [Math.max(high, bar.h), Math.min(low, bar.l), count + 1];
    // Around the first close, or the squares would eat the digits that matter.
    const x = bar.c - (closes[0] ?? bar.c);
    const gone = closes.length >= rule.look ? closes[closes.length - rule.look]! : null;
    closes.push(bar.c);
    sum += x;
    squares += x * x;
    if (gone !== null) {
      const y = gone - closes[0]!;
      sum -= y;
      squares -= y * y;
    }
    if (!day || gone === null) {
      yield [bar, null];
      continue;
    }
    const n = rule.look;
    const spread = Math.sqrt(Math.max(0, (squares - (sum * sum) / n) / (n - 1)));
    const far = rule.id === "elastico-20h" ? (spread > 1e-9 ? (x - sum / n) / spread : 0) : (bar.c - gone) / (day.usual * Math.sqrt(n / DAY_BARS));
    yield [bar, { date, minute: s.minute, ...day, stretch: far / rule.limit }];
  }
}

/** How stretched the price is at the last candle. */
export function readingOf(bars: readonly Bar[], id: ForexRuleId): Reading | null {
  let last: Reading | null = null;
  for (const [, r] of readings(bars, ruleOf(id))) last = r;
  return last;
}

/** Whether a candle that began `minute` minutes after 18:00 in New York can give a signal. */
export const inHours = (minute: number): boolean => minute >= FROM && minute < UNTIL;

/** Every trade over closed candles, one at a time. The entry is the close of the signal: the next price is about the same. */
export function play(bars: readonly Bar[], id: ForexRuleId): { trades: Array<ForexTrade & { exit: ForexExit | null }> } {
  const rule = ruleOf(id);
  const trades: Array<ForexTrade & { exit: ForexExit | null }> = [];
  let before: Reading | null = null;
  let free = 0;
  let i = -1;
  for (const [bar, r] of readings(bars, rule)) {
    while (bars[++i] !== bar);
    const was = before;
    before = r;
    if (!r || !was || was.date !== r.date || bar.ts + BAR_MS < free || !inHours(r.minute) || (rule.agitated && !r.agitated)) continue;
    if (!(Math.abs(r.stretch) > 1) || was.stretch * Math.sign(r.stretch) > 1) continue;
    const trade: ForexTrade = { date: r.date, signalAt: bar.ts + BAR_MS, side: r.stretch > 0 ? -1 : 1, entry: bar.c, risk: rule.stop * r.usual };
    const exit = exitOf(trade, bars, i + 1);
    trades.push({ ...trade, exit });
    free = exit ? exit.at : Infinity;
  }
  return { trades };
}

/** Where a trade ended, or null while it is open. */
export function exitOf(t: ForexTrade, bars: readonly Bar[], from = 0): ForexExit | null {
  const stop = t.entry - t.side * t.risk;
  const end = (bar: Bar, price: number, why: ForexExit["why"]): ForexExit => ({ at: bar.ts + BAR_MS, price, gross: t.side * (price - t.entry), why });
  let last: Bar | null = null;
  for (let i = from; i < bars.length; i++) {
    const bar = bars[i]!;
    if (bar.ts < t.signalAt) continue;
    const s = sessionOf(bar.ts);
    if (!s) continue;
    // Past the time to leave, or in another day: the price before is the last there was.
    if (last && (s.date !== t.date || s.minute > LAST_BAR)) return end(last, last.c, "fim do dia");
    if (t.side > 0 ? bar.l <= stop : bar.h >= stop) return end(bar, t.side > 0 ? Math.min(bar.o, stop) : Math.max(bar.o, stop), "stop");
    if (s.minute >= LAST_BAR) return end(bar, bar.c, "fim do dia");
    last = bar;
  }
  return null;
}
