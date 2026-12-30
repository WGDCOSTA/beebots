// What the first page counts and sorts.
import { leftOf } from "./b3Places.js";
import { dayHere, HERE, shifted } from "./b3Time.js";

interface Turn {
  open: boolean;
  at: number | null;
  off: string | null;
}
export type Turns = Record<"WIN" | "WDO", Turn>;

const DAY = 86_400_000;
/** "12h", "21h25" */
const hourAt = (ts: number, tz: string) => {
  const [h, m] = new Date(shifted(ts, tz)).toISOString().slice(11, 16).split(":");
  return `${Number(h)}h${m === "00" ? "" : m}`;
};
function dayText(ts: number, now: number, tz: string): string {
  const [day, today] = [dayHere(ts, tz), dayHere(now, tz)];
  if (day === today) return "hoje";
  const start = Date.parse(`${day}T00:00:00Z`);
  if (start - Date.parse(`${today}T00:00:00Z`) === DAY) return "amanhã";
  const week = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "long" }).format(start).replace("-feira", "");
  return `${week}, ${day.slice(8)}/${day.slice(5, 7)},`;
}

export function turnText({ WIN, WDO }: Turns, now: number, tz: string = HERE): { label: string; value: string; under: string } {
  if (WIN.open && WIN.at !== null)
    return { label: "B3 fecha em", value: leftOf(WIN.at, now), under: `mini índice às ${hourAt(WIN.at, tz)}${WDO.at === null ? "" : `, mini dólar às ${hourAt(WDO.at, tz)}`}` };
  if (WDO.open && WDO.at !== null) return { label: "Mini dólar fecha em", value: leftOf(WDO.at, now), under: `às ${hourAt(WDO.at, tz)}; o mini índice já fechou` };
  const why = WIN.off ? `. Hoje: ${WIN.off}` : "";
  if (WIN.at === null) return { label: "B3 abre em", value: "—", under: `horário ainda não cadastrado${why}` };
  return { label: "B3 abre em", value: leftOf(WIN.at, now), under: `${dayText(WIN.at, now, tz)} às ${hourAt(WIN.at, tz)}${why}` };
}

/** Who is in a trade, then who traded today, then the others, each group in its own order. */
export function activeFirst<T extends { position: object | null; today: { trades: number }; retired?: object | null }>(bees: T[]): T[] {
  const rank = (b: T) => (b.position ? 0 : b.today.trades ? 1 : b.retired ? 3 : 2);
  return [...bees].sort((a, b) => rank(a) - rank(b));
}
