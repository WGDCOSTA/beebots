// When does each B3 market trade? Answers only from dated rules; a date without one is "unknown", never a guess.
import { hhmm, localParts, tzOffsetMs } from "../lab/gold/time.js";
import { CLOSED, HOURS, LATE_OPEN } from "./calendar-data.js";
import { B3_TZ, type Kind } from "./types.js";

export type SessionDay =
  | { status: "open"; date: string; openMs: number; closeMs: number }
  | { status: "closed"; date: string; reason: string }
  | { status: "unknown"; date: string };
export type Phase = "before" | "open" | "after" | "closed" | "unknown";

const DAY = 86_400_000;
const WARN_DAYS = 15;

/** The Brasilia calendar day of `ts`, as YYYY-MM-DD. */
export const b3Date = (ts: number): string => new Date(localParts(ts, B3_TZ).dayStart).toISOString().slice(0, 10);

/** A wall-clock time in Brasilia as UTC ms. */
export function b3Time(date: string, time: string): number {
  const local = Date.parse(`${date}T00:00:00Z`) + hhmm(time) * 60_000;
  // No daylight saving in Brazil since 2019; older dates near a change are resolved by the second look.
  const guess = local - tzOffsetMs(B3_TZ, local);
  return local - tzOffsetMs(B3_TZ, guess);
}

export function sessionOn(kind: Kind, date: string): SessionDay {
  const holiday = CLOSED.find((c) => c.date === date);
  if (holiday) return { status: "closed", date, reason: holiday.reason };
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  if (dow === 0 || dow === 6) return { status: "closed", date, reason: "Fim de semana" };
  const rule = HOURS.find((h) => date >= h.from && date <= h.to);
  if (!rule) return { status: "unknown", date };
  const { open, close } = rule.hours[kind];
  const late = LATE_OPEN.find((l) => l.date === date);
  return { status: "open", date, openMs: b3Time(date, late?.open ?? open), closeMs: b3Time(date, close) };
}

export function phaseAt(kind: Kind, now: number): Phase {
  const s = sessionOn(kind, b3Date(now));
  if (s.status !== "open") return s.status;
  if (now < s.openMs) return "before";
  return now < s.closeMs ? "open" : "after";
}

export interface Turn {
  open: boolean;
  /** When it closes, or when the next session opens; null when there is no rule for that day. */
  at: number | null;
  /** Why today has no session. */
  off: string | null;
}
const FAR = 15;
export function turnAhead(kind: Kind, now: number): Turn {
  const today = b3Date(now);
  let off: string | null = null;
  for (let i = 0; i <= FAR; i++) {
    const day = sessionOn(kind, new Date(Date.parse(`${today}T00:00:00Z`) + i * DAY).toISOString().slice(0, 10));
    if (day.status === "unknown") break;
    if (day.status === "closed") {
      if (!i) off = day.reason;
      continue;
    }
    if (now < day.openMs) return { open: false, at: day.openMs, off };
    if (now < day.closeMs) return { open: true, at: day.closeMs, off };
  }
  return { open: false, at: null, off };
}

export function calendarWarnings(now: number): string[] {
  const last = HOURS.reduce((m, h) => (h.to > m ? h.to : m), "");
  const daysLeft = Math.round((Date.parse(`${last}T00:00:00Z`) - Date.parse(`${b3Date(now)}T00:00:00Z`)) / DAY);
  if (daysLeft > WARN_DAYS) return [];
  const br = last.split("-").reverse().join("/");
  return [daysLeft >= 0 ? `Os horários da B3 cadastrados valem só até ${br}. Atualize o programa.` : `Sem horários da B3 cadastrados depois de ${br}. Atualize o programa.`];
}
