// The pieces that the owner builds a strategy with. As in ideas.ts, each is written for buying only: selling is the same
// piece on the chart turned upside down. A piece only reads candles that have closed.
import { climateOf } from "../scalp/change.js";
import type { Look } from "../scalp/look.js";

export interface Knob {
  label: string;
  min: number;
  max: number;
  step: number;
  start: number;
}
export interface Block {
  id: string;
  /** What starts the trade, or what must also be true at that moment. */
  kind: "gatilho" | "filtro";
  name: string;
  /** With `#` where the number goes; `@` for 100 less it. The words must say what `is` checks, and no more. */
  buy: string;
  sell: string;
  knob: Knob | null;
  is(x: Look, n: number): boolean;
}

const candles = (min: number, max: number, start: number, step = 1): Knob => ({ label: "Candles", min, max, step, start });
const percent = (label: string, min: number, max: number, start: number): Knob => ({ label, min, max, step: 5, start });
const crossed = (now: number, before: number, line: number, lineBefore: number) => before <= lineBefore && now > line;
const usual = (x: Look) => x.dayRange(5, 10);
const dayOf = (x: Look) => x.high(x.n) - x.low(x.n);
/** Highest price of the session's first minutes, once they are over. */
function opening(x: Look, minutes: number): number {
  if (x.minutes <= minutes) return NaN;
  const end = x.s[x.first]!.ts + minutes * 60_000;
  return Math.max(...x.s.slice(x.first).filter((c) => c.ts < end).map((c) => c.h));
}

export const BLOCKS: readonly Block[] = [
  { id: "cruza-medias", kind: "gatilho", name: "Cruzamento de médias", buy: "A média de # cruza para cima da média de 21.", sell: "A média de # cruza para baixo da média de 21.", knob: candles(3, 20, 9), is: (x, n) => x.n > 1 && crossed(x.ema(n), x.ema(n, 1), x.ema(21), x.ema(21, 1)) },
  { id: "cruza-vwap", kind: "gatilho", name: "Cruza a VWAP", buy: "O preço fecha acima da VWAP, vindo de baixo.", sell: "O preço fecha abaixo da VWAP, vindo de cima.", knob: null, is: (x) => x.n > 1 && crossed(x.at().c, x.at(1).c, x.at().vwap, x.at(1).vwap) },
  { id: "rompe-maxima", kind: "gatilho", name: "Rompimento", buy: "Fecha acima da máxima dos últimos # candles.", sell: "Fecha abaixo da mínima dos últimos # candles.", knob: candles(5, 60, 20), is: (x, n) => x.n > 1 && x.at().c > x.high(n, 1) && x.at(1).c <= x.high(n, 2) },
  { id: "rompe-abertura", kind: "gatilho", name: "Rompe a abertura", buy: "Fecha acima da máxima dos primeiros # minutos do pregão.", sell: "Fecha abaixo da mínima dos primeiros # minutos do pregão.", knob: { label: "Minutos", min: 5, max: 60, step: 5, start: 15 }, is: (x, n) => x.at().c > opening(x, n) && x.at(1).c <= opening(x, n) },
  { id: "recuo-media", kind: "gatilho", name: "Recuo à média", buy: "O preço encosta na média de #, que sobe, e fecha acima dela.", sell: "O preço encosta na média de #, que cai, e fecha abaixo dela.", knob: candles(9, 80, 21), is: (x, n) => x.rising(n) && x.at().l <= x.ema(n) && x.at().c > x.ema(n) },
  { id: "volta-vwap", kind: "gatilho", name: "Volta à VWAP", buy: "Estava a mais de # desvios abaixo da VWAP e começa a voltar.", sell: "Estava a mais de # desvios acima da VWAP e começa a voltar.", knob: { label: "Desvios", min: 0.5, max: 3, step: 0.5, start: 2 }, is: (x, n) => x.minutes >= 30 && x.n >= 5 && x.at(1).c < x.at(1).vwap - n * x.spread(1) && x.at().c > x.at().vwap - n * x.spread() },
  { id: "ifr-volta", kind: "gatilho", name: "IFR volta do extremo", buy: "O IFR de 14 estava abaixo de # e volta para cima.", sell: "O IFR de 14 estava acima de @ e volta para baixo.", knob: { label: "Nível", min: 10, max: 50, step: 5, start: 30 }, is: (x, n) => x.n > 1 && crossed(x.rsi(14), x.rsi(14, 1), n, n) },
  { id: "estocastico-volta", kind: "gatilho", name: "Estocástico volta", buy: "O estocástico de 14 estava abaixo de # e volta para cima.", sell: "O estocástico de 14 estava acima de @ e volta para baixo.", knob: { label: "Nível", min: 5, max: 50, step: 5, start: 20 }, is: (x, n) => x.n > 1 && crossed(x.stochastic(14), x.stochastic(14, 1), n, n) },
  { id: "macd-vira", kind: "gatilho", name: "MACD vira", buy: "O MACD (12, 26, 9) cruza para cima do sinal.", sell: "O MACD (12, 26, 9) cruza para baixo do sinal.", knob: null, is: (x) => x.n > 1 && crossed(x.macd().line, x.macd(1).line, x.macd().signal, x.macd(1).signal) },
  { id: "engolfo", kind: "gatilho", name: "Engolfo", buy: "Depois de um candle de baixa, este fecha acima da máxima dele.", sell: "Depois de um candle de alta, este fecha abaixo da mínima dele.", knob: null, is: (x) => x.n > 1 && x.at(1).c < x.at(1).o && x.at().c > x.at(1).h },
  { id: "varrida-ontem", kind: "gatilho", name: "Varrida de ontem", buy: "O preço furou a mínima de ontem e fecha de volta acima dela.", sell: "O preço furou a máxima de ontem e fecha de volta abaixo dela.", knob: null, is: (x) => x.n > 1 && !!x.yesterday && x.low(x.n) < x.yesterday.l && x.at().c > x.yesterday.l && x.at(1).c <= x.yesterday.l },
  { id: "sequencia", kind: "gatilho", name: "Sequência contra", buy: "# candles seguidos de baixa: compra o recuo.", sell: "# candles seguidos de alta: vende o repique.", knob: candles(2, 6, 3), is: (x, n) => x.n > n && Array.from({ length: n }, (_, i) => x.at(i)).every((c) => c.c < c.o) && x.at(n).c >= x.at(n).o },

  { id: "acima-media", kind: "filtro", name: "Do lado da média", buy: "Preço acima da média de #.", sell: "Preço abaixo da média de #.", knob: candles(9, 200, 80), is: (x, n) => x.at().c > x.ema(n) },
  { id: "abaixo-media", kind: "filtro", name: "Contra a média", buy: "Preço abaixo da média de #.", sell: "Preço acima da média de #.", knob: candles(9, 200, 80), is: (x, n) => x.at().c < x.ema(n) },
  { id: "media-subindo", kind: "filtro", name: "Média inclinada", buy: "A média de # sobe.", sell: "A média de # cai.", knob: candles(9, 200, 21), is: (x, n) => x.rising(n) },
  { id: "acima-vwap", kind: "filtro", name: "Do lado da VWAP", buy: "Preço acima da VWAP.", sell: "Preço abaixo da VWAP.", knob: null, is: (x) => x.at().c > x.at().vwap },
  { id: "dia-a-favor", kind: "filtro", name: "Dia a favor", buy: "O dia sobe desde a abertura.", sell: "O dia cai desde a abertura.", knob: null, is: (x) => x.at().c > x.s[x.first]!.o },
  { id: "ontem-a-favor", kind: "filtro", name: "Ontem a favor", buy: "Ontem subiu.", sell: "Ontem caiu.", knob: null, is: (x) => !!x.yesterday && x.yesterday.c > x.yesterday.o },
  { id: "ontem-contra", kind: "filtro", name: "Ontem contra", buy: "Ontem caiu.", sell: "Ontem subiu.", knob: null, is: (x) => !!x.yesterday && x.yesterday.c < x.yesterday.o },
  { id: "ontem-estreito", kind: "filtro", name: "Ontem estreito", buy: "Ontem andou menos de #% de um dia comum.", sell: "Ontem andou menos de #% de um dia comum.", knob: percent("% do dia comum", 40, 100, 85), is: (x, n) => !!x.yesterday && x.yesterday.h - x.yesterday.l < (n / 100) * usual(x) },
  { id: "ontem-largo", kind: "filtro", name: "Ontem largo", buy: "Ontem andou mais de #% de um dia comum.", sell: "Ontem andou mais de #% de um dia comum.", knob: percent("% do dia comum", 100, 200, 110), is: (x, n) => !!x.yesterday && x.yesterday.h - x.yesterday.l > (n / 100) * usual(x) },
  { id: "dia-curto", kind: "filtro", name: "Dia ainda curto", buy: "Hoje andou menos de #% de um dia comum.", sell: "Hoje andou menos de #% de um dia comum.", knob: percent("% do dia comum", 20, 100, 60), is: (x, n) => dayOf(x) < (n / 100) * usual(x) },
  { id: "perto-do-topo", kind: "filtro", name: "Perto da ponta do dia", buy: "Preço nos #% mais altos do dia.", sell: "Preço nos #% mais baixos do dia.", knob: percent("% do dia", 5, 50, 25), is: (x, n) => x.at().c > x.high(x.n) - (n / 100) * dayOf(x) },
  { id: "tendencia-forte", kind: "filtro", name: "Tendência com força", buy: "O ADX de 14 passa de #, para qualquer lado.", sell: "O ADX de 14 passa de #, para qualquer lado.", knob: { label: "ADX", min: 10, max: 50, step: 1, start: 20 }, is: (x, n) => x.adx(14).adx > n },
  { id: "volume-alto", kind: "filtro", name: "Volume alto", buy: "Volume maior que # vezes a média de 20 candles.", sell: "Volume maior que # vezes a média de 20 candles.", knob: { label: "Vezes", min: 1, max: 4, step: 0.1, start: 1.5 }, is: (x, n) => x.at().vol > n * x.mean(20, 0, (c) => c.vol) },
  { id: "ifr-baixo", kind: "filtro", name: "IFR esticado contra", buy: "O IFR de 14 está abaixo de #.", sell: "O IFR de 14 está acima de @.", knob: { label: "Nível", min: 10, max: 60, step: 5, start: 40 }, is: (x, n) => x.rsi(14) < n },
  { id: "agitado", kind: "filtro", name: "Mercado agitado", buy: "Os candles estão maiores que o normal.", sell: "Os candles estão maiores que o normal.", knob: null, is: (x) => climateOf(x).includes("agitado") },
  { id: "calmo", kind: "filtro", name: "Mercado calmo", buy: "Os candles estão menores que o normal.", sell: "Os candles estão menores que o normal.", knob: null, is: (x) => climateOf(x).includes("calmo") },
];

export const blockOf = (id: string): Block | undefined => BLOCKS.find((b) => b.id === id);
const br = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");
/** What a piece says, with its number in it. */
export const saysOf = (b: Block, side: "buy" | "sell", n: number | null): string => b[side].replace("#", br(n ?? 0)).replace("@", br(100 - (n ?? 0)));
