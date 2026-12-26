// B3 trading rules, by date. Every rule says where it came from and when it was checked. Dates outside HOURS have no
// rule on purpose: B3 changes its hours when US daylight saving changes and announces them a few weeks ahead.
import type { Kind } from "./types.js";

export interface HoursRule {
  from: string;
  /** Inclusive. */
  to: string;
  hours: Record<Kind, { open: string; close: string }>;
  source: string;
  checkedOn: string;
}

export const HOURS: readonly HoursRule[] = [
  {
    from: "2026-11-03",
    to: "2027-03-12",
    hours: {
      win: { open: "09:00", close: "18:25" },
      wdo: { open: "09:00", close: "18:30" },
      stock: { open: "10:00", close: "17:55" },
    },
    source: "Press coverage of the B3 hours valid from 2026-11-03; confirm on the B3 trading-hours page",
    checkedOn: "2026-12-26",
  },
];

const B3_2026 = { source: "B3 notice of 2026-12-02 (Christmas and New Year)", checkedOn: "2026-12-26" };
const B3_2027 = { source: "B3 circular 057/2026-VNC (2027 holidays)", checkedOn: "2026-12-26" };

export interface ClosedRule {
  date: string;
  reason: string;
  source: string;
  checkedOn: string;
}

export const CLOSED: readonly ClosedRule[] = [
  { date: "2026-12-24", reason: "Véspera de Natal", ...B3_2026 },
  { date: "2026-12-25", reason: "Natal", ...B3_2026 },
  { date: "2026-12-31", reason: "Véspera de Ano-Novo", ...B3_2026 },
  { date: "2027-01-01", reason: "Ano-Novo", ...B3_2027 },
  { date: "2027-02-08", reason: "Carnaval", ...B3_2027 },
  { date: "2027-02-09", reason: "Carnaval", ...B3_2027 },
  { date: "2027-03-26", reason: "Sexta-feira Santa", ...B3_2027 },
  { date: "2027-04-21", reason: "Tiradentes", ...B3_2027 },
  { date: "2027-05-27", reason: "Corpus Christi", ...B3_2027 },
  { date: "2027-09-07", reason: "Independência", ...B3_2027 },
  { date: "2027-10-12", reason: "Nossa Senhora Aparecida", ...B3_2027 },
  { date: "2027-11-02", reason: "Finados", ...B3_2027 },
  { date: "2027-11-15", reason: "Proclamação da República", ...B3_2027 },
  { date: "2027-12-24", reason: "Véspera de Natal", ...B3_2027 },
  { date: "2027-12-31", reason: "Véspera de Ano-Novo", ...B3_2027 },
];

export const LATE_OPEN: ReadonlyArray<{ date: string; open: string; reason: string; source: string; checkedOn: string }> = [
  { date: "2027-02-10", open: "13:00", reason: "Quarta-feira de Cinzas", ...B3_2027 },
];
