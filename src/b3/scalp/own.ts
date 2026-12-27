// Six methods made here, from a search over about a million combinations of entry, filters and exit in the mini index of
// 2021-22, the full index of 2009-13 and the mini dollar of 2017-19. Of what was chosen there, these gained in the last part
// of the years too, which the search did not see; as a group, though, by no more than luck could give. They are candidates to
// watch, not proven. The numbers are the search's: changing them to fit a new month would undo what little they prove.
import { idea, type Want } from "./ideas.js";
import type { Look } from "./look.js";
import type { Method } from "./sim.js";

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
/** Went under yesterday's low and has just closed back above it. */
const swept = (x: Look) => x.n > 1 && !!x.yesterday && x.low(x.n) < x.yesterday.l && x.at().c > x.yesterday.l && x.at(1).c <= x.yesterday.l;
const turnedUp = (x: Look, back = 0) => x.macd(back).line > x.macd(back).signal;

export const OWN: Method[] = [
  // Mini index.
  idea("recuo-dia-estreito", "Recuo à média de 21 após dia estreito (nosso)", (x) =>
    narrow(x) && midday(x) && turnedUp(x) && x.at().l <= x.ema(21) && x.at().c > x.ema(9) && x.rising(21) && want(x, 0.2, 4, Infinity), OPTIONS),
  idea("varrida-queda", "Varrida de ontem após dia de queda (nosso)", (x) => swept(x) && fell(x) && x.ema(80) < x.ema(80, 6) && want(x, 0.2, 2, 4), OPTIONS),
  idea("engolfo-manha", "Engolfo da manhã em dia curto (nosso)", (x) =>
    morning(x) && underYesterday(x) && x.n > 1 && x.high(x.n) - x.low(x.n) < 0.6 * range(x) && x.at(1).c < x.at(1).o && x.at().c > x.at(1).h && want(x, 0.35, 1, 4), OPTIONS),
  // Mini dollar.
  idea("varrida-abaixo", "Varrida de ontem com o dia subindo (nosso)", (x) => swept(x) && underYesterday(x) && x.at().c > x.today[0]!.o && want(x, 0.35, 2, 4), OPTIONS),
  idea("ifr2-topo", "IFR2 perto do topo do dia (nosso)", (x) => fell(x) && top(x) && x.rsi(2) < 10 && want(x, 0.35, 2, 4), OPTIONS),
  idea("macd-manha", "MACD da manhã após dia estreito (nosso)", (x) => narrow(x) && morning(x) && top(x) && x.n > 1 && turnedUp(x) && !turnedUp(x, 1) && want(x, 0.35, 2, 4), OPTIONS),
];
