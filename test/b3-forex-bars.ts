// Candles for the tests of the forex team.
import { BAR_MS, sessionOf, type Bar } from "../src/b3/gold/rules.js";

/** 18:00 in New York, winter. */
export const OPEN = Date.parse("2027-01-10T23:00:00Z");
/** Days that swing 100 pips around 1.1, slowly; the eve swings `eve`. */
export function past(eve = 0.012, usual = 0.01): Bar[] {
  const out: Bar[] = [];
  const last = sessionOf(OPEN - 3 * 86_400_000)!.date;
  for (let ts = OPEN - 37 * 86_400_000; ts < OPEN; ts += BAR_MS) {
    const s = sessionOf(ts);
    if (!s) continue;
    const c = 1.1 + ((s.date === last ? eve : usual) / 2) * Math.sin((2 * Math.PI * s.minute) / 1380);
    out.push({ ts, o: c, h: c, l: c, c });
  }
  return out;
}
/** Flat until `at` minutes after the open, then a jump that stays. */
export function night(jump: number, at = 90, minutes = 480): Bar[] {
  const out: Bar[] = [];
  for (let m = 0; m < minutes; m += 5) {
    const c = 1.1 + (m >= at ? jump : 0);
    const o = out.at(-1)?.c ?? 1.1;
    out.push({ ts: OPEN + m * 60_000, o, h: Math.max(o, c), l: Math.min(o, c), c });
  }
  return out;
}
