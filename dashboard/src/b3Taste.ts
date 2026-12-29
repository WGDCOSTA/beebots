import { defaults, IDS, specOf, type Id } from "../../src/b3/indicators/calc.js";

/** What the owner picked, kept in this browser. */
export interface Taste {
  /** Left out of the votes, the marks and the cards. */
  off: Id[];
  /** Drawn over the prices, three at the most. */
  over: Id[];
  settings: Partial<Record<Id, number[]>>;
}
export const FACTORY: Taste = { off: [], over: ["medias", "vwap"], settings: {} };
export const MOST = 3;

/** Whatever is no longer known, or was changed by hand, is dropped. */
export function tasteIn(text: string | null): Taste {
  let raw: Partial<Taste> | null = null;
  try {
    raw = JSON.parse(text ?? "null") as Partial<Taste> | null;
  } catch {
    // Not ours.
  }
  if (!raw || typeof raw !== "object") return FACTORY;
  const { off, over, settings } = raw;
  const known = (x: unknown) => (Array.isArray(x) ? IDS.filter((id) => x.includes(id)) : []);
  const good = IDS.flatMap((id) => {
    const mine: unknown = settings && typeof settings === "object" ? settings[id] : null;
    const { params } = specOf(id);
    const fits = Array.isArray(mine) && params.length > 0 && mine.length === params.length && params.every((p, i) => Number.isInteger(mine[i]) && mine[i] >= p.min && mine[i] <= p.max);
    return fits && defaults(id).some((v, i) => v !== mine[i]) ? [[id, mine as number[]] as const] : [];
  });
  return { off: known(off), over: (Array.isArray(over) ? [...new Set(over)] : FACTORY.over).filter((id) => IDS.includes(id) && specOf(id).over).slice(0, MOST), settings: Object.fromEntries(good) };
}
