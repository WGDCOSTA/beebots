// The time where this computer is, for the texts that the engine writes. The market's rules stay in Brasília's time.
import { B3_TZ } from "./types.js";

/** B3_FUSO: for the tests, which must not hang on the computer they run on. */
const HERE = process.env.B3_FUSO ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
const clockIn = (timeZone: string) => new Intl.DateTimeFormat("pt-BR", { timeZone, hour: "2-digit", minute: "2-digit" });
const [here, brasilia] = [clockIn(HERE), clockIn(B3_TZ)];

export const clockHere = (ts: number): string => here.format(ts);
/** "14:05 (11:05 em Brasília)", or only "11:05" where that is the same. */
export function bothClocks(ts: number): string {
  const [a, b] = [here.format(ts), brasilia.format(ts)];
  return a === b ? a : `${a} (${b} em Brasília)`;
}
/** 14h, or 14:30 where the hours do not match. */
export const hourAt = (ts: number): string => here.format(ts).replace(/^0(?=\d)/, "").replace(/:00$/, "h");
