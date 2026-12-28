// Forty-two more short-term methods, from Brazilian and foreign traders. As in setups.ts, each is written for buying only and
// selling is the same rule on the chart turned upside down. Where the author left a number out, the one here is our choice,
// fixed before any test: docs/B3_SCALPER.md says so.
import type { C } from "./candles.js";
import { Look, turned } from "./look.js";
import type { Method, Order } from "./sim.js";

export interface Want {
  /** null = at the market. Otherwise buys when the price rises to it. */
  level: number | null;
  stop: number;
  /** Price of the author's own target; without it, once and twice the risk. */
  goal?: number;
  /** Price of the long target; without it, twice the risk or `goal`. The stop then goes to the entry only there. */
  far?: number;
}
type Rule = (x: Look) => Want | null | false | undefined;
interface More {
  /** Candles seen before the first order. Averages of 80 need them. */
  warmup?: number;
  /** One trade a day. */
  once?: boolean;
  /** While true, an order that was not filled moves to each new candle. */
  roll?: (x: Look) => boolean;
  exit?: (x: Look) => boolean;
  hold?: number;
  fromOld?: boolean;
}
const ROLLS = 5;
/** More candles than any rule reads one by one. */
const LOOK_BACK = 30;

export function idea(id: string, name: string, rule: Rule, { warmup = 100, once = false, roll, exit, hold, fromOld }: More = {}): Method {
  return {
    id, name, warmup, hold, fromOld,
    start(past, tick) {
      const up = new Look(past, tick);
      const looks = [up, up.upsideDown()] as const;
      const rolling: Array<{ want: Want; age: number } | null> = [null, null];
      let wasFlat = true;
      let asked: Order | null = null;
      const ask = (k: 0 | 1, flat: boolean): Want | null => {
        const x = looks[k];
        const c = x.at();
        const open = rolling[k];
        rolling[k] = null;
        if (!flat || (once && x.trades) || (warmup && x.s.length < LOOK_BACK)) return null;
        const w = rule(x);
        if (w) {
          if (roll) rolling[k] = { want: w, age: 0 };
          return w;
        }
        if (!roll || !open || c.h >= open.want.level! || open.age + 1 >= ROLLS || !roll(x)) return null;
        rolling[k] = { want: { level: c.h + tick, stop: c.l - tick }, age: open.age + 1 };
        return rolling[k]!.want;
      };
      return {
        exit: exit && ((_c, side) => exit(looks[side > 0 ? 0 : 1])),
        next(c, _i, flat): Order | null {
          // An order that filled and ended inside one candle leaves no other trace.
          const filled = asked && (asked.level === null || (c.h >= asked.level && asked.side > 0) || (c.l <= asked.level && asked.side < 0));
          if ((wasFlat && !flat) || (flat && filled)) for (const x of looks) x.trades++;
          wasFlat = flat;
          looks[0].add(c);
          looks[1].add(turned(c));
          const [buy, sell] = [ask(0, flat), ask(1, flat)];
          const away = (w: Want, close: number) => (w.level === null ? 0 : Math.max(0, w.level - close));
          const side = buy && (!sell || away(buy, c.c) <= away(sell, -c.c)) ? 1 : -1;
          const w = side > 0 ? buy : sell;
          asked = null;
          if (!w) return null;
          const from = w.level ?? c.c * side;
          const risk = from - w.stop;
          const own = w.goal === undefined ? risk : w.goal - from;
          const long = w.far === undefined ? Math.max(own, 2 * risk) : w.far - from;
          if (!(risk > 0) || !(own > 0) || !Number.isFinite(risk + own)) return null;
          asked = { side, level: w.level === null ? null : w.level * side, stop: w.stop * side, target: { short: own, long }, breakeven: w.far === undefined ? risk : long, candles: 1 };
          return asked;
        },
      };
    },
  };
}

/** Buy above this candle, stop below it. */
const above = (x: Look): Want => ({ level: x.at().h + x.tick, stop: x.at().l - x.tick });
const green = (c: C) => c.c > c.o;
const crossed = (now: number, before: number, line: number, lineBefore = line) => before <= lineBefore && now > line;
const HOUR = 3_600_000;

const PULLBACKS: Method[] = [
  idea("9.3", "Setup 9.3 (Larry Williams)", (x) => x.rising(9) && x.at(1).c < x.at(2).c && x.at().c < x.at(2).c && above(x), { roll: (x) => x.rising(9) }),
  idea("9.4", "Setup 9.4 (Larry Williams)", (x) => x.rising(9) && !x.rising(9, 1) && x.rising(9, 2) && x.at().l > x.at(1).l && above(x), { roll: (x) => x.rising(9) }),
  idea("pfr", "PFR, fechamento de reversão (Stormer)", (x) => x.at().l < x.at(1).l && x.at().l < x.at(2).l && x.at().c > x.at(1).c && x.rising(8) && x.rising(80) && above(x)),
  idea("123", "123 de compra e venda (Stormer)", (x) => {
    const [a, b, c] = [x.at(2), x.at(1), x.at()];
    return b.l < a.l && b.l < c.l && a.l > x.ema(8, 2) && b.l > x.ema(8, 1) && c.l > x.ema(8) && x.ema(8) > x.ema(80) && { level: c.h + x.tick, stop: b.l - x.tick };
  }),
  idea("inside-bar", "Inside bar a favor da tendência", (x) => x.at().h < x.at(1).h && x.at().l > x.at(1).l && x.rising(8) && x.rising(80) && above(x)),
  idea("barra-ignorada", "Barra ignorada", (x) => [1, 2, 3].every((i) => green(x.at(i))) && x.at().c < x.at().o && x.rising(8) && x.rising(80) && above(x)),
  idea("landry", "Recuo de Dave Landry", (x) => x.at().l < x.at(1).l && x.at().l < x.at(2).l && x.at().c > x.mean(21) && x.mean(21) > x.mean(21, 1) && above(x)),
  idea("violacao", "Violação à média (Stormer)", (x) => [1, 2, 3].every((i) => x.at(i).l > x.ema(8, i)) && x.at().l < x.ema(8) && x.rising(80) && above(x)),
  idea("onda", "Setup da Onda (Stormer e Palex)", (x) => {
    const up = x.mean(21) > x.mean(21, 1);
    return up && [0, 1, 2].some((i) => x.at(i).l <= x.mean(21, i)) && x.rising(9) && !x.rising(9, 1) && above(x);
  }, { roll: (x) => x.mean(21) > x.mean(21, 1) }),
  idea("cpr", "Recuo ao pivô central (Frank Ochoa)", (x) => {
    const y = x.yesterday;
    if (!y) return null;
    const [p, middle] = [(y.h + y.l + y.c) / 3, (y.h + y.l) / 2];
    const top = Math.max(middle, 2 * p - middle);
    const bottom = Math.min(middle, 2 * p - middle);
    return x.at(1).l > top && x.at().l <= top && x.at().c > top && { level: null, stop: Math.min(bottom, x.at().l) - x.tick };
  }),
  idea("fvg", "Fair Value Gap (ICT)", (x) => {
    // The gap left by three candles, visited for the first time.
    for (let i = 1; i <= 10; i++) {
      const [old, now] = [x.at(i + 2), x.at(i)];
      if (now.l - old.h < 0.1 * x.atr(14, i)) continue;
      return x.at().l <= now.l && x.low(i, 0) === x.at().l && (i === 1 || x.low(i - 1, 1) > now.l) && x.at().c > old.h && { level: null, stop: old.l - x.tick };
    }
    return null;
  }),
];

const band = (x: Look, k: number, back = 0) => x.mean(20, back) + k * x.deviation(20, back);
const keltner = (x: Look, k: number, back = 0) => x.ema(20, back) + k * x.atr(20, back);

const REVERSALS: Method[] = [
  idea("ifr2", "IFR2 (Larry Connors)", (x) => x.rsi(2) < 10 && x.at().c > x.ema(80) && { level: null, stop: x.at().c - 2 * x.atr(), goal: x.high(2) }),
  idea("max-min", "Médias de máximas e mínimas (Larry Williams)", (x) => {
    const [low, high] = [x.mean(3, 1, (c) => c.l), x.mean(3, 1, (c) => c.h)];
    return x.mean(21) > x.mean(21, 1) && x.at().l <= low && { level: null, stop: x.at().c - 1.5 * x.atr(), goal: high };
  }),
  idea("bollinger", "Bollinger: fechou fora, fechou dentro", (x) => x.at(1).c < band(x, -2, 1) && x.at().c > band(x, -2) && { level: null, stop: x.low(3) - x.tick, goal: x.mean(20) }),
  idea("keltner-k1", "K1, volta ao canal de Keltner", (x) => x.at().l < keltner(x, -2.2) && x.at().c > keltner(x, -2.2) && { level: null, stop: x.at().l - x.tick, goal: x.ema(20) }),
  idea("vwap-2dp", "Volta à VWAP em 2 desvios", (x) => {
    const [now, before] = [x.at(), x.at(1)];
    if (x.minutes < 30 || x.n < 5) return null;
    return before.c < before.vwap - 2 * x.spread(1) && now.c > now.vwap - 2 * x.spread() && { level: null, stop: Math.min(now.l, now.vwap - 3 * x.spread()) - x.tick, goal: now.vwap };
  }, { warmup: 0 }),
  idea("gauss", "Distância do fechamento de ontem (Gauss)", (x) => {
    const y = x.yesterday;
    const reach = 0.5 * x.dayRange();
    return y && x.at().c <= y.c - reach && x.at().c > y.c - 1.5 * reach && { level: null, stop: x.at().c - reach, goal: y.c - reach / 2 };
  }, { once: true }),
  idea("cohen", "Príncipe de Nova York (Rodrigo Cohen)", (x) => {
    const slow = (x.stochastic(10) + x.stochastic(10, 1) + x.stochastic(10, 2)) / 3;
    const size = Math.abs(x.at().c);
    // 100 points of target and 250 of stop, when the index was near 165 thousand.
    return green(x.at()) && slow < 20 && { level: null, stop: x.at().c - size * 0.0015, goal: x.at().c + size * 0.0006 };
  }),
  idea("dt-trap", "DT Trap (Stormer)", (x) => {
    const y = x.yesterday;
    return y && x.at().l < y.l && x.today.slice(0, -1).every((c) => c.l >= y.l) && above(x);
  }, { once: true }),
  idea("varrida", "Varrida da mínima de ontem (Raschke)", (x) => {
    const y = x.yesterday;
    if (!y || x.minutes > 90 || x.n < 2) return null;
    return x.at().c > y.l && x.at(1).c <= y.l && x.today[0]!.o > y.l && { level: null, stop: x.low(Math.min(4, x.n)) - x.tick };
  }, { once: true }),
  idea("falso-rompimento", "Rompimento falso da faixa (Al Brooks)", (x) => {
    for (let i = 1; i <= 6; i++) {
      const [low, high] = [x.low(12, i + 1), x.high(12, i + 1)];
      if (x.at(i).c >= low || high - low > 4 * x.atr()) continue;
      return x.at().c > low && x.at(1).c <= low && { level: null, stop: x.low(i + 1) - x.tick, goal: (low + high) / 2 };
    }
    return null;
  }),
  idea("camarilla", "Volta da Camarilla (Nick Scott)", (x) => {
    const y = x.yesterday;
    if (!y) return null;
    const [r, open] = [1.1 * (y.h - y.l), x.today[0]!.o];
    const l3 = y.c - r / 4;
    return open > l3 && open < y.c + r / 4 && x.at().l < l3 && x.at().c > l3 && { level: null, stop: Math.min(y.c - r / 2, x.at().l) - x.tick, goal: y.c };
  }),
  idea("oops", "Oops (Larry Williams)", (x) => {
    const y = x.yesterday;
    if (!y || x.today[0]!.o >= y.l || x.today.some((c) => c.h >= y.l + x.tick)) return null;
    return { level: y.l + x.tick, stop: Math.min(...x.today.map((c) => c.l)) - x.tick };
  }, { once: true }),
  idea("fecha-gap", "Fechamento do gap", (x) => {
    const y = x.yesterday;
    if (!y || x.minutes > 90) return null;
    const gap = (y.c - x.today[0]!.o) / Math.abs(y.c);
    const low = Math.min(...x.today.map((c) => c.l));
    return gap > 0.001 && gap < 0.005 && x.minutes >= 5 && x.at().c > x.today[0]!.o && x.at().c < y.c && { level: null, stop: low - x.tick, goal: y.c };
  }, { once: true }),
];

const first = (x: Look, minutes: number) => x.today.filter((c) => c.end <= x.today[0]!.ts + minutes * 60_000);
const top = (c: C[]) => Math.max(...c.map((k) => k.h));
const bottom = (c: C[]) => Math.min(...c.map((k) => k.l));
const busy = (x: Look, n = 5) => x.at().vol > x.mean(n, 1, (c) => c.vol);

/** Supertrend, 3 times the range of 10 candles: the line, and which side it is on. */
function supertrend(x: Look): { line: number; up: boolean; before: boolean } {
  const middle = (i: number) => (x.s[i]!.h + x.s[i]!.l) / 2;
  x.atr(10);
  const atr = x.series("atr10", () => NaN);
  const low = x.series("st-low", (i, b) => (b === undefined || x.s[i - 1]!.c < b ? middle(i) - 3 * atr[i]! : Math.max(b, middle(i) - 3 * atr[i]!)));
  const high = x.series("st-high", (i, b) => (b === undefined || x.s[i - 1]!.c > b ? middle(i) + 3 * atr[i]! : Math.min(b, middle(i) + 3 * atr[i]!)));
  const side = x.series("st-side", (i, b) => (b === undefined ? 1 : x.s[i]!.c > high[i - 1]! ? 1 : x.s[i]!.c < low[i - 1]! ? -1 : b));
  const n = side.length - 1;
  return { line: low[n]!, up: side[n] === 1, before: side[n - 1] === 1 };
}

const BREAKOUTS: Method[] = [
  idea("elefante", "Barra elefante (Oliver Velez)", (x) => {
    const c = x.at();
    return c.h - c.l > 1.3 * x.mean(20, 1, (k) => k.h - k.l) && c.c - c.o > 0.7 * (c.h - c.l) && c.l <= x.mean(21) + x.atr() && c.c > x.mean(21) && above(x);
  }),
  idea("rompe-vwap", "Rompimento da VWAP", (x) => {
    if (x.n < 13) return null;
    for (let i = 1; i <= 12; i++) if (x.at(i).c >= x.at(i).vwap) return null;
    return x.at().c > x.at().vwap && busy(x) && { level: null, stop: x.at().l - x.tick };
  }, { warmup: 0 }),
  idea("primeiros-5", "Rompimento dos primeiros 5 minutos", (x) => {
    const r = first(x, 5);
    return x.minutes > 5 && x.minutes <= 90 && x.at().c > top(r) && x.at(1).c <= top(r) && busy(x) && { level: null, stop: bottom(r) - x.tick };
  }, { warmup: 0, once: true }),
  idea("direcao-5", "Direção dos primeiros 5 minutos (Zarattini)", (x) => {
    const r = first(x, 5);
    const last = x.minutes <= 5 && x.minutes + (x.at().end - x.at().ts) / 60_000 > 5;
    return last && x.at().c > r[0]!.o && { level: null, stop: bottom(r) - x.tick };
  }, { warmup: 0, once: true }),
  idea("gap-a-favor", "A favor do gap", (x) => {
    const y = x.yesterday;
    if (!y || (x.today[0]!.o - y.c) / Math.abs(y.c) < 0.003 || x.minutes < 5 || x.minutes > 90) return null;
    const r = first(x, 5);
    return x.today.every((c) => c.end <= r[r.length - 1]!.end || c.h < top(r) + x.tick) && { level: top(r) + x.tick, stop: bottom(r) - x.tick };
  }, { once: true }),
  idea("rompe-ontem", "Rompimento da máxima de ontem", (x) => {
    const y = x.yesterday;
    return y && x.n > 1 && crossed(x.at().c, x.at(1).c, y.h) && x.adx().adx > 20 && { level: null, stop: x.at().l - x.tick };
  }, { once: true }),
  idea("caixote", "Rompimento de caixote", (x) => {
    const [high, low] = [x.high(12, 1), x.low(12, 1)];
    return high - low <= 2.5 * x.atr(14, 1) && x.at().c > high && busy(x) && { level: null, stop: (high + low) / 2, goal: x.at().c + high - low };
  }),
  idea("agulhada", "Agulhada do Didi", (x) => {
    const gap = (n: number, i: number) => x.mean(n, i) - x.mean(8, i);
    if (!(gap(3, 0) > 0 && gap(20, 0) < 0 && (gap(3, 1) <= 0 || gap(20, 1) >= 0))) return null;
    const needle = [1, 2, 3].some((i) => gap(3, i) <= 0) && [1, 2, 3].some((i) => gap(20, i) >= 0);
    const width = (i: number) => x.deviation(8, i);
    return needle && width(0) > width(1) && x.adx(8).adx > x.adx(8, 1).adx && { level: null, stop: x.low(3) - x.tick };
  }),
  idea("area-de-ruido", "Área de ruído com VWAP (Zarattini)", (x) => {
    const edge = noise(x);
    return edge !== null && x.at().c > Math.max(edge, x.at().vwap) && { level: null, stop: Math.max(edge, x.at().vwap) - 0.5 * x.atr() };
  }, { warmup: 0, exit: (x) => { const e = noise(x); return e !== null && x.at().c < Math.max(e, x.at().vwap); } }),
  idea("media-9-vwap", "Primeiro cruzamento da média de 9 com a VWAP", (x) => {
    if (x.minutes < 15 || x.n < 2) return null;
    const side = (i: number) => Math.sign(x.ema(9, i) - x.at(i).vwap);
    const from = x.today.findIndex((c) => c.end >= x.today[0]!.ts + 15 * 60_000);
    // Only the first change of side of the day counts, whichever side it is.
    for (let i = 1; i < x.n - 1 - from; i++) if (side(i) !== side(i + 1)) return null;
    return side(0) > 0 && side(1) <= 0 && { level: null, stop: x.at().c - 1.5 * x.atr() };
  }, { once: true }),
  idea("squeeze", "TTM Squeeze (John Carter)", (x) => {
    const tight = (i: number) => 2 * x.deviation(20, i) < 1.5 * x.atr(20, i);
    if (tight(0) || ![1, 2, 3, 4, 5].every(tight)) return null;
    const push = (i: number) => x.at(i).c - ((x.high(20, i) + x.low(20, i)) / 2 + x.mean(20, i)) / 2;
    return push(0) > 0 && push(0) > push(1) && { level: null, stop: x.low(6) - x.tick };
  }),
  idea("supertrend", "SuperTrend", (x) => {
    const t = supertrend(x);
    return t.up && !t.before && { level: null, stop: Math.min(t.line, x.at().l) - x.tick };
  }),
  idea("tendencia-abertura", "Tendência desde a abertura (Al Brooks)", (x) => {
    if (x.minutes > 30 || x.n < 2) return null;
    const strong = (c: C) => c.c - c.o > 0.6 * (c.h - c.l) && c.c >= c.h - 0.2 * (c.h - c.l);
    return strong(x.at()) && strong(x.at(1)) && x.at().c > x.at(1).h && { level: x.at().h + x.tick, stop: x.at(1).l - x.tick };
  }, { warmup: 0, once: true }),
  idea("primeira-hora", "Rompimento da primeira hora", (x) => {
    const r = first(x, 60);
    return x.minutes > 60 && x.at().c > top(r) && x.at(1).c <= top(r) && { level: null, stop: (top(r) + bottom(r)) / 2 };
  }, { warmup: 0, once: true }),
  idea("meio-dia", "Posição no dia às 13 h de Brasília", (x) => {
    if (x.clock !== 13 * HOUR) return null;
    const [h, l] = [top(x.today), bottom(x.today)];
    return x.at().c >= h - 0.1 * (h - l) && { level: null, stop: (h + l) / 2 };
  }, { warmup: 0, once: true }),
  idea("volatilidade", "Rompimento por volatilidade (Larry Williams)", (x) => {
    const y = x.yesterday;
    if (!y) return null;
    const open = x.today[0]!.o;
    const reach = 0.5 * (y.h - y.l);
    return top(x.today) < open + reach && { level: Math.ceil((open + reach) / x.tick) * x.tick, stop: open + reach / 2 };
  }, { once: true }),
];

/** At each half hour: how far from the opening the price usually is by now. Five earlier sessions at least. */
function noise(x: Look): number | null {
  if (x.at().end % (HOUR / 2) !== 0 || x.minutes < 30) return null;
  const moves = x.days.slice(-14).flatMap((d) => (d.half.has(x.clock) ? [Math.abs(d.half.get(x.clock)! / d.o - 1)] : []));
  if (moves.length < 5) return null;
  const usual = moves.reduce((a, m) => a + m, 0) / moves.length;
  const from = Math.max(x.today[0]!.o, x.yesterday!.c);
  return from + Math.abs(from) * usual;
}

/** One vote for each family of measures, never one for each measure: many say the same. */
export function votes(x: Look): { regime: "tendência" | "lateral" | "indefinido"; count: number } {
  const c = x.at();
  const [adx, chop] = [x.adx().adx, x.choppiness()];
  const score = (x.at().c - x.mean(20)) / x.deviation(20);
  const macd = x.macd();
  const regime = adx > 25 && chop < 50 ? "tendência" : adx < 20 && chop > 50 ? "lateral" : "indefinido";
  const middle = x.yesterday ? (x.yesterday.h + x.yesterday.l) / 2 : NaN;
  const pressure = x.mean(20, 0, (k) => (k.h > k.l ? ((2 * k.c - k.h - k.l) / (k.h - k.l)) * k.vol : 0));
  const list =
    regime === "tendência"
      ? [x.ema(9) > x.ema(21) && x.rising(21), macd.line > macd.signal && x.rsi(14) > 50, x.deviation(20) > x.deviation(20, 3), pressure > 0 && c.c > c.vwap, c.c > middle && c.c >= x.high(20) - x.atr(), score > 0 && score < 2]
      : [c.c > x.ema(80), x.rsi(2) < 10, c.l < band(x, -2), c.c < c.vwap - x.spread(), c.l <= x.low(20), score < -1.5];
  return { regime, count: list.filter(Boolean).length };
}
const confluence = idea("confluencia", "Confluência de 4 famílias", (x) => {
  const v = votes(x);
  if (v.regime === "indefinido" || v.count < 4) return null;
  const before = x.series("votos", () => 0);
  const n = before.length - 1;
  before[n] = 1;
  return before[n - 1] !== 1 && { level: null, stop: x.at().c - 1.5 * x.atr(), goal: v.regime === "lateral" ? x.mean(20) : undefined };
});

/** From a video of the channel Arthur 777: made for the mini index, candles of one minute, 50 points against 200. */
const crossing = idea("medias-5-10", "Médias de 5 e 10 contra o candle (Arthur 777)", (x) => {
  const c = x.at();
  if (x.clock - (c.end - c.ts) > 11.5 * 3_600_000) return null;
  const over = x.mean(5) > x.mean(10) && x.mean(5, 1) <= x.mean(10, 1);
  // The last candle closed over both, and this one came back to them: between the two, or under.
  const back = x.at(1).c > x.mean(10, 1) && c.c <= x.mean(5);
  return over && back && { level: c.h, stop: c.h - 40 * x.tick, goal: c.h + 10 * x.tick };
}, { hold: Infinity });

export const IDEAS: Method[] = [...PULLBACKS, ...REVERSALS, ...BREAKOUTS, confluence, crossing];
