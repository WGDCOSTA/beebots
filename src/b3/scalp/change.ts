// A rule born from another: the same one with a single piece changed. The whole recipe is in its id, `parent~code`, so the
// lab, the night and the live screen build the same rule from the name alone, and nothing about it can change later.
import type { C } from "./candles.js";
import { Look } from "./look.js";
import { METHODS } from "./setups.js";
import { PROFITS, type Method, type Order, type Step, type Target } from "./sim.js";

export const CLIMATES = ["agitado", "calmo", "tendencia", "lateral"] as const;
export type Climate = (typeof CLIMATES)[number];
export type Change =
  /** Of the close that decides, in Brasília: from `from`, before `until`. */
  | { piece: "horario"; from: number; until: number }
  | { piece: "mercado"; kind: Climate }
  /** The stop's distance, times this. The target stays where it was. */
  | { piece: "stop"; times: number }
  | { piece: "saida"; target: Target };

const EXITS: readonly Target[] = ["curto", "longo", "surf", ...PROFITS.map((p) => `lucro${p}` as const)];
const CLIMATE: Record<Climate, string> = { agitado: "agitado", calmo: "calmo", tendencia: "em tendência", lateral: "de lado" };
const br = (x: number) => String(x).replace(".", ",");

export const WINDOWS = [[9, 11], [11, 14], [14, 18], [9, 14], [11, 18]] as const;
/** Every change that an idea may have, whoever has it. */
export const MENU: readonly Change[] = [
  ...WINDOWS.map(([from, until]): Change => ({ piece: "horario", from, until })), ...CLIMATES.map((kind): Change => ({ piece: "mercado", kind })),
  ...[0.5, 0.75, 1.5, 2].map((times): Change => ({ piece: "stop", times })), ...(["curto", "longo", "surf", "lucro20", "lucro30", "lucro50"] as const).map((target): Change => ({ piece: "saida", target })),
];

export const codeOf = (c: Change): string => (c.piece === "horario" ? `h${c.from}-${c.until}` : c.piece === "mercado" ? `m${c.kind}` : c.piece === "stop" ? `s${c.times}` : `t${c.target}`);
export const childId = (parent: string, c: Change): string => `${parent}~${codeOf(c)}`;

export function labelOf(c: Change): string {
  if (c.piece === "horario") return `só das ${c.from}h às ${c.until}h de Brasília`;
  if (c.piece === "mercado") return `só com mercado ${CLIMATE[c.kind]}`;
  if (c.piece === "stop") return `stop ${br(c.times)} ${c.times >= 2 ? "vezes" : "vez"}`;
  return `saída ${c.target === "surf" ? "Surf" : c.target === "curto" ? "no alvo curto" : c.target === "longo" ? "no alvo longo" : `com lucro de R$ ${c.target.slice("lucro".length)}`}`;
}

function changeOf(code: string): Change | null {
  const rest = code.slice(1);
  if (code[0] === "h") {
    const [, from, until] = /^(\d{1,2})-(\d{1,2})$/.exec(rest) ?? [];
    return from && Number(from) < Number(until) ? { piece: "horario", from: Number(from), until: Number(until) } : null;
  }
  if (code[0] === "m") {
    const kind = CLIMATES.find((k) => k === rest);
    return kind ? { piece: "mercado", kind } : null;
  }
  if (code[0] === "s") return /^\d(\.\d+)?$/.test(rest) && Number(rest) > 0 ? { piece: "stop", times: Number(rest) } : null;
  const target = code[0] === "t" ? EXITS.find((t) => t === rest) : undefined;
  return target ? { piece: "saida", target } : null;
}

/** Null when it was not born from another. */
export function parentOf(id: string): { parent: string; change: Change } | null {
  const [parent, code, ...more] = id.split("~");
  const change = code && !more.length ? changeOf(code) : null;
  return change ? { parent: parent!, change } : null;
}

/** Candles that the usual size is measured on. */
const USUAL = 100;
/** Above it the last candles went nowhere. */
const SIDEWAYS = 50;
/** What the market is like at the last closed candle: restless or calm, and going somewhere or not. Empty without enough candles. */
export function climateOf(x: Look): Climate[] {
  if (x.s.length < USUAL) return [];
  return [x.atr(14) >= x.mean(USUAL, 0, (c) => c.h - c.l) ? "agitado" : "calmo", x.choppiness(14) < SIDEWAYS ? "tendencia" : "lateral"];
}

/** The same at the close `at`, on the candles that a rule reads: what an idea "only in this market" would have seen there. */
export function climateAt(at: number, day: C[], past: C[], tick: number): Climate[] {
  const look = new Look(past, tick);
  for (const c of day) if (c.end <= at) look.add(c);
  return climateOf(look);
}

const hourOf = (ts: number) => ((ts - 3 * 3_600_000) % 86_400_000) / 3_600_000;

function farther(o: Order, c: C, times: number): Order {
  const from = o.level ?? c.c;
  return { ...o, stop: from + (o.stop - from) * times };
}

function changed(m: Method, id: string, change: Change): Method {
  return {
    ...m, id, name: `${m.name}, ${labelOf(change)}`,
    start(past, tick): Step {
      const step = m.start(past, tick);
      const look = change.piece === "mercado" ? new Look(past, tick) : null;
      const allowed = (c: C) => (change.piece === "horario" ? hourOf(c.end) >= change.from && hourOf(c.end) < change.until : change.piece !== "mercado" || climateOf(look!).includes(change.kind));
      return {
        exit: step.exit && ((c, side) => step.exit!(c, side)),
        // The parent counts a chance as used even when this one refuses it: once a day stays once a day.
        next(c, i, flat) {
          look?.add(c);
          const said = step.next(c, i, flat);
          if (said === null || !allowed(c)) return null;
          return said && change.piece === "stop" ? farther(said, c, change.times) : said;
        },
      };
    },
  };
}

const known = new Map<string, Method>(METHODS.map((m) => [m.id, m]));
/** One that is not in the code: a strategy of the owner's. It cannot take the place of one that is. */
export function teach(m: Method): void {
  if (METHODS.some((x) => x.id === m.id) || m.id.includes("~")) throw new Error(`Este nome já é de uma regra: ${m.id}`);
  known.set(m.id, m);
}
/** By id, born from another or not. Throws when nobody knows it. */
export function methodOf(id: string): Method {
  const m = known.get(id);
  if (m) return m;
  const born = parentOf(id);
  const parent = born && known.get(born.parent);
  if (!parent) throw new Error(`Regra desconhecida: ${id}`);
  const child = changed(parent, id, born.change);
  known.set(id, child);
  return child;
}
