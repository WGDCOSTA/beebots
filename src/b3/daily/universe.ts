// The shares that were actually liquid at the time: chosen each month with the previous months only.
import { segments } from "./renames.js";
import type { DailyStore } from "./store.js";

export const LOOKBACK = 126;
export const SIZE = 100;
const MIN_PRESENCE = 0.95;

/** Month (YYYY-MM) → codes, most liquid first. `volumes` is R$ per session, zero when it did not trade. */
export function universe(volumes: ReadonlyMap<string, Float64Array>, sessions: string[], size = SIZE): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (let i = LOOKBACK; i < sessions.length; i++) {
    const month = sessions[i]!.slice(0, 7);
    if (month === sessions[i - 1]!.slice(0, 7)) continue;
    const ranked: Array<[string, number]> = [];
    for (const [ticker, v] of volumes) {
      const past = v.slice(i - LOOKBACK, i).sort();
      const absent = past.findIndex((x) => x > 0);
      if (absent >= 0 && absent <= LOOKBACK * (1 - MIN_PRESENCE)) ranked.push([ticker, past[LOOKBACK / 2]!]);
    }
    ranked.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    out.set(month, ranked.slice(0, size).map(([t]) => t));
  }
  return out;
}

export function linkedVolumes(store: DailyStore, sessions: string[]): Map<string, Float64Array> {
  const raw = store.volumes(sessions);
  const out = new Map<string, Float64Array>();
  for (const [key, parts] of segments([...raw.keys()])) {
    if (!parts.length) continue;
    const v = new Float64Array(sessions.length);
    for (const p of parts) raw.get(p.ticker)!.forEach((x, i) => x && sessions[i]! > p.after && sessions[i]! <= p.until && (v[i] = x));
    out.set(key, v);
  }
  return out;
}

/** The shares that were ever among the most liquid, under their newest codes. */
export function liquidKeys(store: DailyStore): Set<string> {
  const sessions = store.sessions();
  const keys = new Set([...universe(linkedVolumes(store, sessions), sessions).values()].flat());
  if (!keys.size) throw new Error("Ainda não há cotações suficientes. Rode primeiro: pnpm b3:lab baixar");
  return keys;
}

/** Every code, old ones included, of those shares. */
export function everLiquid(store: DailyStore): string[] {
  const parts = segments(store.tickers());
  return [...new Set([...liquidKeys(store)].flatMap((k) => parts.get(k)!.map((p) => p.ticker)))].sort();
}
