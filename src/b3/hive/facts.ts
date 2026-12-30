// What the hive remembers of the mini index and the mini dollar: only things that were measured, added up from the diary,
// the ideas and the news stops. Nothing here is an opinion, and no bee reads it.
import type { Alert } from "../news/room.js";
import type { Climate } from "../scalp/change.js";
import { KIND } from "../scalp/diary.js";
import type { DiaryDay, Entry } from "../scalp/diary-store.js";
import type { Asset } from "../scalp/download.js";
import type { Rule } from "../scalp/frozen.js";
import type { Happened, Idea } from "../scalp/learn-store.js";
import { KINDS, type Kind } from "../scalp/reactions.js";

/** Fewer trades than this say nothing yet. */
export const ENOUGH = 30;
/** Two entries closer than this are one conversation. */
export const NEAR = 30 * 60_000;
const NOON = 12;

export interface Past {
  /** In the order of the calendar. */
  days: DiaryDay[];
  /** The frozen ones and those that learned their way in. */
  rules: readonly Rule[];
  retired: string[];
  ideas: Idea[];
  events: Happened[];
  alerts: Alert[];
}

/** What a trade may have had with it. `is` null: not known. */
export const SIGHTS = [
  { id: "agressores", yes: "com os agressores a favor", no: "com os agressores contra", is: (e: Entry) => signOf(e.markers["saldo5"], 0) },
  { id: "volume", yes: "com volume acima do comum", no: "com volume abaixo do comum", is: (e: Entry) => signOf(e.markers["volume-hora"], 1) },
  { id: "agitado", yes: "com o mercado agitado", no: "com o mercado calmo", is: (e: Entry) => among(e.climate, "agitado", "calmo") },
  { id: "tendencia", yes: "com o mercado em tendência", no: "com o mercado de lado", is: (e: Entry) => among(e.climate, "tendencia", "lateral") },
  { id: "hora", yes: "até o meio-dia de Brasília", no: "depois do meio-dia de Brasília", is: (e: Entry) => hourOf(e.signalAt) < NOON },
] as const;
export type SightId = (typeof SIGHTS)[number]["id"];
const among = (all: Climate[] | undefined, yes: Climate, no: Climate): boolean | null => (all?.includes(yes) ? true : all?.includes(no) ? false : null);
const signOf = (x: number | null | undefined, middle: number): boolean | null => (x === null || x === undefined || x === middle ? null : x > middle);
const hourOf = (ts: number) => ((ts - 3 * 3_600_000) % 86_400_000) / 3_600_000;

export interface Tally {
  trades: number;
  won: number;
  points: number;
  /** With one contract, fees paid. */
  reais: number;
}
export interface BeeFact extends Tally {
  method: string;
  asset: Asset;
  phase: "time" | "treino" | "aposentada";
  sights: Record<SightId, { yes: Tally; no: Tally }>;
}
export interface PatternFact {
  kind: Kind;
  name: string;
  asset: Asset;
  /** Those whose price fifteen minutes later is known. */
  n: number;
  won: number;
  points: number;
}
export interface PairFact {
  asset: Asset;
  bees: [string, string];
  same: number;
  opposite: number;
}
export interface Facts {
  /** Only days from before the ones that count: a rehearsal. */
  rehearsal: boolean;
  until: string | null;
  sessions: Record<Asset, number>;
  bees: BeeFact[];
  patterns: PatternFact[];
  pairs: PairFact[];
}

const none = (): Tally => ({ trades: 0, won: 0, points: 0, reais: 0 });
const add = (t: Tally, { trade }: Entry): void => {
  t.trades++;
  if (trade.reais > 0) t.won++;
  t.points += trade.points;
  t.reais += trade.reais;
};

/** The entries of a session that came close together, each with the nearest before it of another bee. */
export function meetings(entries: readonly Entry[]): Array<{ first: Entry; then: Entry; same: boolean }> {
  const inOrder = [...entries].sort((a, b) => a.signalAt - b.signalAt);
  return inOrder.flatMap((then, i) => {
    const first = inOrder.slice(0, i).reverse().find((e) => e.method !== then.method);
    return first && then.signalAt - first.signalAt <= NEAR ? [{ first, then, same: first.trade.side === then.trade.side }] : [];
  });
}

/** What was known at the end of the session `until`: never what came after it. */
export function factsOf(p: Pick<Past, "days" | "rules" | "retired">, until = "9999"): Facts {
  const known = p.days.filter((d) => d.date <= until && d.state === "ok");
  const counted = known.filter((d) => !d.example);
  const days = counted.length ? counted : known;
  const bees = new Map(p.rules.map((r): [string, BeeFact] => [r.method, {
    method: r.method, asset: r.asset, phase: r.out || p.retired.includes(r.method) ? "aposentada" : r.watch ? "treino" : "time", ...none(),
    sights: Object.fromEntries(SIGHTS.map((s) => [s.id, { yes: none(), no: none() }])) as BeeFact["sights"],
  }]));
  const [patterns, pairs] = [new Map<string, PatternFact>(), new Map<string, PairFact>()];
  for (const d of days) {
    for (const e of d.entries) {
      const b = bees.get(e.method);
      if (!b) continue;
      add(b, e);
      for (const s of SIGHTS) {
        const is = s.is(e);
        if (is !== null) add(b.sights[s.id][is ? "yes" : "no"], e);
      }
    }
    for (const r of d.reactions ?? []) {
      const points = r.after[15];
      if (points === null) continue;
      const id = `${d.asset} ${r.kind}`;
      const f = patterns.get(id) ?? { kind: r.kind, name: KIND[r.kind][0], asset: d.asset, n: 0, won: 0, points: 0 };
      patterns.set(id, { ...f, n: f.n + 1, won: f.won + (points > 0 ? 1 : 0), points: f.points + points });
    }
    for (const { first, then, same } of meetings(d.entries)) {
      const two = [first.method, then.method].sort() as [string, string];
      const f = pairs.get(two.join(" ")) ?? { asset: d.asset, bees: two, same: 0, opposite: 0 };
      f[same ? "same" : "opposite"]++;
      pairs.set(two.join(" "), f);
    }
  }
  const sessions = (a: Asset) => days.filter((d) => d.asset === a).length;
  return {
    rehearsal: known.length > 0 && !counted.length, until: days.at(-1)?.date ?? null, sessions: { WIN: sessions("WIN"), WDO: sessions("WDO") },
    bees: [...bees.values()],
    patterns: [...patterns.values()].sort((a, b) => (a.asset === b.asset ? KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) : a.asset === "WIN" ? -1 : 1)),
    pairs: [...pairs.values()].sort((a, b) => b.same + b.opposite - a.same - a.opposite),
  };
}
