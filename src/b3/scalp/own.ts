// Twenty-two methods made here. The first six are from a search over about a million combinations of entry, filters and exit in the mini index of
// 2021-22, the full index of 2009-13 and the mini dollar of 2017-19. Of what was chosen there, these gained in the last part
// of the years too, which the search did not see; as a group, though, by no more than luck could give. They are candidates to
// watch, not proven. The numbers are the search's: changing them to fit a new month would undo what little they prove.
import { idea, type Want } from "./ideas.js";
import type { Look } from "./look.js";
import { COST, type Method } from "./sim.js";

const HOUR = 3_600_000;
const OPTIONS = { hold: Infinity, fromOld: true };

/** Mean range of up to ten sessions, once there are five. */
const range = (x: Look) => x.dayRange(5, 10);
/** A stop of `part` of a usual day, and targets that are multiples of it. */
function want(x: Look, part: number, near: number, far: number): Want | false {
  const risk = Math.max(4, Math.ceil((part * range(x)) / x.tick)) * x.tick;
  const c = x.at().c;
  return risk > 0 && { level: null, stop: c - risk, goal: c + near * risk, far: c + far * risk };
}

const fell = (x: Look) => !!x.yesterday && x.yesterday.c < x.yesterday.o;
const underYesterday = (x: Look) => !!x.yesterday && x.at().c < x.yesterday.c;
const narrow = (x: Look) => !!x.yesterday && x.yesterday.h - x.yesterday.l < 0.85 * range(x);
const morning = (x: Look) => x.clock < 11 * HOUR;
const midday = (x: Look) => x.clock >= 11 * HOUR && x.clock < 14 * HOUR;
const top = (x: Look) => {
  const [h, l] = [x.high(x.n), x.low(x.n)];
  return x.at().c > l + 0.75 * (h - l);
};
const wide = (x: Look) => !!x.yesterday && x.yesterday.h - x.yesterday.l > 1.1 * range(x);
const pointingDown = (x: Look) => x.ema(20) < x.ema(80) && x.at().c < x.ema(80);
/** Went under yesterday's low and has just closed back above it. */
const swept = (x: Look) => x.n > 1 && !!x.yesterday && x.low(x.n) < x.yesterday.l && x.at().c > x.yesterday.l && x.at(1).c <= x.yesterday.l;
const turnedUp = (x: Look, back = 0) => x.macd(back).line > x.macd(back).signal;

/** The points that lose this much with one contract. */
const pointsOf = (x: Look, reais: number) => reais / Object.values(COST).find((c) => c.tick === x.tick)!.point;
const sweptAfterFall = (x: Look) => swept(x) && fell(x) && x.ema(80) < x.ema(80, 6) && want(x, 0.2, 2, 4);

const overVwap = (x: Look) => x.at().c > x.at().vwap;
const rose = (x: Look) => x.at().c > x.today[0]!.o;
/** Climbs back to a quick average that is under a slow, falling one. The rules that ask for it buy: they bet that the fall is over. */
const climbedBack = (x: Look, quick: number, long: number) =>
  x.n > 1 && x.weighted(quick) < x.weighted(long) && x.weighted(long) < x.weighted(long, 1) &&
  x.at(1).h < x.weighted(quick, 1) && x.at().h >= x.weighted(quick) && x.at().c < x.weighted(long);

/** Went under the line that is this part of yesterday's range, times 1.1, below its close, and closed back over it. The day
 * must have opened between that line and the one above. */
const camarilla = (x: Look, part: number) => {
  const y = x.yesterday;
  if (!y) return false;
  const away = 1.1 * (y.h - y.l) * part;
  const [line, open] = [y.c - away, x.today[0]!.o];
  return open > line && open < y.c + away && x.at().l < line && x.at().c > line;
};
/** The low is beside the third line of the Camarilla. */
const nearThird = (x: Look) => !!x.yesterday && Math.abs(x.at().l - (x.yesterday.c - (1.1 * (x.yesterday.h - x.yesterday.l)) / 4)) < 0.06 * range(x);
const settled = (x: Look) => x.minutes >= 30 && x.n >= 5;
/** Was further than `k` deviations under the VWAP, and is back. */
const backToVwap = (x: Look, k: number) => settled(x) && x.at(1).c < x.at(1).vwap - k * x.spread(1) && x.at().c > x.at().vwap - k * x.spread();
/** Was further than `k` deviations over it, and gave them back. The rules that ask for it buy: they take it for a rest. */
const gaveBack = (x: Look, k: number) => settled(x) && x.at(1).c > x.at(1).vwap + k * x.spread(1) && x.at().c < x.at().vwap + k * x.spread();

const QUICK = [6, 19, 9] as const;
const QUICKEST = [3, 10, 16] as const;

export const OWN: Method[] = [
  // Mini index.
  idea("recuo-dia-estreito", "Recuo à média de 21 após dia estreito (nosso)", (x) =>
    narrow(x) && midday(x) && turnedUp(x) && x.at().l <= x.ema(21) && x.at().c > x.ema(9) && x.rising(21) && want(x, 0.2, 4, Infinity), OPTIONS),
  idea("varrida-queda", "Varrida de ontem após dia de queda (nosso)", sweptAfterFall, OPTIONS),
  idea("engolfo-manha", "Engolfo da manhã em dia curto (nosso)", (x) =>
    morning(x) && underYesterday(x) && x.n > 1 && x.high(x.n) - x.low(x.n) < 0.6 * range(x) && x.at(1).c < x.at(1).o && x.at().c > x.at(1).h && want(x, 0.35, 1, 4), OPTIONS),
  // Mini dollar.
  idea("varrida-abaixo", "Varrida de ontem com o dia subindo (nosso)", (x) => swept(x) && underYesterday(x) && x.at().c > x.today[0]!.o && want(x, 0.35, 2, 4), OPTIONS),
  idea("ifr2-topo", "IFR2 perto do topo do dia (nosso)", (x) => fell(x) && top(x) && x.rsi(2) < 10 && want(x, 0.35, 2, 4), OPTIONS),
  idea("macd-manha", "MACD da manhã após dia estreito (nosso)", (x) => narrow(x) && morning(x) && top(x) && x.n > 1 && turnedUp(x) && !turnedUp(x, 1) && want(x, 0.35, 2, 4), OPTIONS),

  // From a second search, over 22 million combinations of averages and indicators in every usual setting, each one judged
  // together with its neighbours. One per idea: the best placed that also gained, with twice the costs, in the years kept
  // apart. As a group those years gave no proof either, and December 2026 lost. Only watched.
  idea("di-meio-dia", "DI vira ao meio-dia após dia estreito (nosso)", (x) =>
    narrow(x) && midday(x) && x.n > 1 && x.adx(21).ahead > 0 && x.adx(21, 1).ahead <= 0 && want(x, 0.25, 2, Infinity), OPTIONS),
  idea("vwap-contra", "Contra a perda da VWAP após dia largo (nosso)", (x) =>
    wide(x) && underYesterday(x) && x.n > 1 && x.ema(5) < x.at().vwap && x.ema(5, 1) >= x.at(1).vwap && want(x, 0.25, 2, 4), OPTIONS),
  idea("macd-topo", "MACD rápido no topo com médias caindo (nosso)", (x) => {
    const up = (back: number) => x.macd(back, QUICK).line > x.macd(back, QUICK).signal;
    return pointingDown(x) && top(x) && x.n > 1 && up(0) && !up(1) && want(x, 0.4, 2, 4);
  }, OPTIONS),
  idea("di-contra", "Contra a virada do DI acima da VWAP (nosso)", (x) =>
    pointingDown(x) && x.at().c > x.at().vwap && x.n > 1 && x.adx(8).ahead < 0 && x.adx(8, 1).ahead >= 0 && want(x, 0.4, 2, Infinity), OPTIONS),

  // The owner accepts losses of R$ 500 to 2.000. Of ten rules and six wider stops tried on the years they came from, this one
  // gained most over the rule's own stop: it may well be luck. Same entry and targets as varrida-queda. Only watched.
  idea("varrida-queda-larga", "Varrida após queda, stop de R$ 1.000 (nosso)", (x) => {
    const w = sweptAfterFall(x);
    return w && { ...w, stop: x.at().c - pointsOf(x, 1000) };
  }, OPTIONS),

  // For more trades a day: the same 22 million, asking now for a trade at least every three sessions, at other moments than the
  // rules above. Sixteen were frozen before the years kept apart were opened. These six gained there: the mini dollar's three
  // with twice the costs too, as had been asked; the mini index's three only with the usual costs. Only watched.
  idea("ifr3-topo", "IFR3 recua no topo após dia estreito (nosso)", (x) => narrow(x) && x.n > 1 && top(x) && x.rsi(3) < 95 && x.rsi(3, 1) >= 95 && want(x, 0.15, 2, 4), OPTIONS),
  idea("repique-21", "Repique na média de 21 ao meio-dia (nosso)", (x) => narrow(x) && midday(x) && climbedBack(x, 21, 50) && want(x, 0.15, 2, Infinity), OPTIONS),
  idea("macd-contra", "Contra a virada do MACD (nosso)", (x) => {
    if (!underYesterday(x) || !overVwap(x) || x.n < 2) return false;
    const [now, before] = [x.macd(0, QUICKEST), x.macd(1, QUICKEST)];
    return now.line > 0 && now.line < now.signal && before.line >= before.signal && want(x, 0.4, 2, Infinity);
  }, OPTIONS),
  idea("repique-200", "Repique abaixo da média de 200 (nosso)", (x) => overVwap(x) && rose(x) && climbedBack(x, 9, 200) && want(x, 0.4, 2, Infinity), OPTIONS),
  idea("minima-contra", "Contra a perda da mínima de 6 (nosso)", (x) =>
    rose(x) && pointingDown(x) && x.at().c < x.low(6, 1) && x.at(1).c >= x.low(6, 2) && want(x, 0.4, 2, Infinity), OPTIONS),
  idea("macd-vwap", "MACD vira acima da VWAP (nosso)", (x) => pointingDown(x) && overVwap(x) && x.n > 1 && turnedUp(x) && !turnedUp(x, 1) && want(x, 0.25, 2, Infinity), OPTIONS),

  // The Camarilla and the return to the VWAP, made again: 8.7 million combinations of level, side, up to three of 54 filters
  // and 16 exits for each market and candle. As their authors wrote them, both lose in the old years. Of 24 frozen, nine
  // gained in the years kept apart with twice the costs; in shuffled markets, five did. Four of the nine were left out:
  // two did not gain in the mini index of 2021 to 2023, and two repeated another's idea. Only watched.
  idea("camarilla-vwap", "Camarilla com volta à VWAP (nosso)", (x) => backToVwap(x, 1) && nearThird(x) && x.macd().line < x.macd().signal && want(x, 0.25, 2, 4), OPTIONS),
  idea("vwap-aperto", "Recuo do segundo desvio em mercado apertado (nosso)", (x) =>
    gaveBack(x, 2) && 2 * x.deviation(20) < 1.5 * x.atr(20) && x.ema(80) > x.ema(80, 6) && top(x) && want(x, 0.15, 2, Infinity), OPTIONS),
  idea("camarilla-volume", "Camarilla curta com volume (nosso)", (x) => fell(x) && camarilla(x, 0.15) && x.adx(14).ahead < 0 && x.at().vol > 1.5 * x.mean(20, 0, (c) => c.vol) && want(x, 0.4, 2, 4), OPTIONS),
  idea("vwap-topo", "Recuo acima da VWAP após dia de queda (nosso)", (x) => fell(x) && gaveBack(x, 1) && overVwap(x) && top(x) && want(x, 0.4, 2, 4), OPTIONS),
  idea("vwap-macd", "Recuo do desvio da VWAP com MACD (nosso)", (x) => gaveBack(x, 1.5) && turnedUp(x) && rose(x) && pointingDown(x) && want(x, 0.4, 2, Infinity), OPTIONS),
];
