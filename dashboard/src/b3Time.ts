// The time where the owner is, taken from this computer. The market's own hours are Brasília's, and the pages show them in both.

export const BRASILIA = "America/Sao_Paulo";
export const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone || BRASILIA;

const partsIn = new Map<string, Intl.DateTimeFormat>();
/** The time in `tz`, written as if it were UTC: for a chart that knows no zones. */
export function shifted(ts: number, tz: string): number {
  if (!partsIn.has(tz)) partsIn.set(tz, new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }));
  const p = Object.fromEntries(partsIn.get(tz)!.formatToParts(ts).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year!, p.month! - 1, p.day, p.hour, p.minute, p.second) + (((ts % 1000) + 1000) % 1000);
}
/** YYYY-MM-DD */
export const dayHere = (ts: number, tz: string = HERE): string => new Date(shifted(ts, tz)).toISOString().slice(0, 10);

/** "09:00" of Brasília's today, as the clock here shows it. */
export function hourHere(time: string, now: number = Date.now(), tz: string = HERE): string {
  const [h, m] = time.split(":").map(Number);
  const wall = Date.parse(`${dayHere(now, BRASILIA)}T00:00:00Z`) + (h! * 60 + (m ?? 0)) * 60_000;
  // No daylight saving in Brazil since 2019.
  const ts = wall - (shifted(now, BRASILIA) - now);
  return new Date(shifted(ts, tz)).toISOString().slice(11, 16);
}

/** "Irlanda", "Brasília", or the city of the zone. */
export function nameOf(tz: string): string {
  if (tz === BRASILIA) return "Brasília";
  const said = new Intl.DateTimeFormat("pt-BR", { timeZone: tz, timeZoneName: "longGeneric" }).formatToParts(0).find((x) => x.type === "timeZoneName")?.value ?? "";
  return /^Horário:? (?!d[aeo]s? )(\p{Lu}[\p{L} ]+)$/u.exec(said)?.[1] ?? tz.split("/").at(-1)!.replaceAll("_", " ");
}
export const PLACE = nameOf(HERE);
