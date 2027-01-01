// The owner, Claude, and the contrary of Claude, on one scoreboard. The owner writes down their own trades; Claude's are the
// signals of the program that went in and ended, and the ones given in a conversation, written down by hand. The contrary
// takes the same entries with the sides swapped, and pays the costs too. Nothing here is traded or read by any bee.
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { b3Date, sessionOn } from "./calendar.js";
import type { Asset } from "./scalp/download.js";
import { FROZEN } from "./scalp/frozen.js";
import { COST, roundTrip } from "./scalp/sim.js";

/** The verdict comes once, on the first fifty of each: the mean has to beat zero by more than luck does once in twenty, for the three. */
export const ENOUGH = 50;
const SURE = 2.13;
const SHOWN = 100;
/** Farther than this is a slip of the hand. */
const FAR = 0.1;
const PRICES: Record<Asset, [number, number]> = { WIN: [20_000, 1_000_000], WDO: [1_000, 20_000] };

export const STANCES = ["a favor", "contra", "sozinho"] as const;
export type Stance = (typeof STANCES)[number];
export type Player = "voce" | "claude" | "contrario";

export interface Signal {
  asset: Asset;
  /** When it went in. */
  at: number;
  side: 1 | -1;
  entry: number;
  exit: number;
}
export interface Line extends Signal {
  /** Null: from the program itself, that nobody typed. */
  id: number | null;
  who: "voce" | "claude";
  contracts: number;
  /** What the owner did about Claude's signal. */
  stance: Stance | null;
  points: number;
  /** With one contract, costs paid. */
  net: number;
  /** With all the contracts. */
  gross: number;
  /** From before the count starts. */
  rehearsal: boolean;
}
export interface Tally {
  n: number;
  won: number;
  /** With one contract, costs paid. */
  net: number;
}
export interface DuelView {
  /** Only trades from before the count: they leave when the first one that counts comes. */
  rehearsal: boolean;
  from: string;
  needs: number;
  players: Array<Tally & { id: Player; verdict: "paga" | "sem-prova" | null }>;
  stances: Array<Tally & { stance: Stance }>;
  /** The newest first. */
  lines: Line[];
  /** How many the owner took out after writing. */
  gone: number;
}

const NEW = z.object({
  who: z.enum(["voce", "claude"]), asset: z.enum(["WIN", "WDO"]), side: z.union([z.literal(1), z.literal(-1)]),
  contracts: z.number().int().min(1).max(999), entry: z.number().finite(), exit: z.number().finite(), at: z.number().int(), stance: z.enum(STANCES).nullable(),
});

/** Given in a conversation before the page existed. It was a loss, and stays. */
const TOLD: readonly Signal[] = [{ asset: "WIN", at: Date.parse("2026-12-30T13:15:00Z"), side: 1, entry: 171_030, exit: 170_700 }];

const TABLE = "CREATE TABLE IF NOT EXISTS trades (id INTEGER PRIMARY KEY, written INTEGER NOT NULL, who TEXT NOT NULL, asset TEXT NOT NULL, side INTEGER NOT NULL, contracts INTEGER NOT NULL, entry REAL NOT NULL, exit REAL NOT NULL, at INTEGER NOT NULL, stance TEXT, gone INTEGER)";
type Row = Signal & Pick<Line, "who" | "contracts" | "stance"> & { id: number };

/** The owner's prices already hold the slippage; those of a signal do not. */
const costOf = (who: Player, asset: Asset) => (who === "voce" ? 2 * COST[asset].fee : roundTrip(asset) * COST[asset].point);
const netOf = (who: Player, s: Signal) => (s.exit - s.entry) * s.side * (who === "contrario" ? -1 : 1) * COST[s.asset].point - costOf(who, s.asset);
const tally = (nets: number[]): Tally => ({ n: nets.length, won: nets.filter((x) => x > 0).length, net: nets.reduce((a, x) => a + x, 0) });

export function verdictOf(nets: readonly number[]): "paga" | "sem-prova" | null {
  if (nets.length < ENOUGH) return null;
  const first = nets.slice(0, ENOUGH);
  const mean = first.reduce((a, x) => a + x, 0) / ENOUGH;
  const spread = Math.sqrt(first.reduce((a, x) => a + (x - mean) ** 2, 0) / (ENOUGH - 1));
  return mean > (SURE * spread) / Math.sqrt(ENOUGH) ? "paga" : "sem-prova";
}

export class Duel {
  private db: DatabaseSync;
  private now: () => number;

  /** `signals`: Claude's of the program, that went in and ended. */
  constructor(private d: { path: string; signals(): Signal[]; now?: () => number }) {
    this.now = d.now ?? Date.now;
    this.db = new DatabaseSync(d.path);
    this.db.exec(`PRAGMA busy_timeout = 2000; PRAGMA journal_mode = WAL; ${TABLE}`);
  }

  /** Why it cannot be, or null. */
  add(body: unknown): string | null {
    const read = NEW.safeParse(body);
    if (!read.success) return "Confira os campos: falta algum, ou há um valor que não é número.";
    const t = read.data;
    const [low, high] = PRICES[t.asset];
    if ([t.entry, t.exit].some((x) => x < low || x > high) || Math.abs(t.exit / t.entry - 1) > FAR) return "Confira os preços: um deles está muito longe do normal deste ativo.";
    const { tick } = COST[t.asset];
    if (t.who === "claude" && [t.entry, t.exit].some((x) => x % tick)) return `Os preços de um sinal são múltiplos de ${tick === 5 ? "5" : "0,5"}.`;
    if (t.at > this.now()) return "A hora da entrada ainda não chegou.";
    if (sessionOn(t.asset === "WIN" ? "win" : "wdo", b3Date(t.at)).status === "closed") return "Não houve pregão nesse dia.";
    this.db.prepare("INSERT INTO trades (written, who, asset, side, contracts, entry, exit, at, stance) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(this.now(), t.who, t.asset, t.side, t.who === "claude" ? 1 : t.contracts, t.entry, t.exit, t.at, t.who === "claude" ? null : (t.stance ?? "sozinho"));
    return null;
  }
  /** It leaves the count, but how many left is shown. */
  remove = (id: unknown): boolean => typeof id === "number" && this.db.prepare("UPDATE trades SET gone = ? WHERE id = ? AND gone IS NULL").run(this.now(), id).changes === 1;

  view(): DuelView {
    const typed = this.db.prepare("SELECT id, who, asset, side, contracts, entry, exit, at, stance FROM trades WHERE gone IS NULL").all() as unknown as Row[];
    const own = [...TOLD, ...this.d.signals()].map((s) => ({ ...s, id: null, who: "claude" as const, contracts: 1, stance: null }));
    const lines = [...typed, ...own].sort((a, b) => a.at - b.at).map((s): Line => {
      const points = (s.exit - s.entry) * s.side;
      return { ...s, points, net: netOf(s.who, s), gross: points * COST[s.asset].point * s.contracts, rehearsal: b3Date(s.at) < FROZEN.from };
    });
    const real = lines.filter((x) => !x.rehearsal);
    const counted = real.length ? real : lines;
    const of = (who: Line["who"]) => counted.filter((x) => x.who === who);
    return {
      rehearsal: !real.length, from: FROZEN.from, needs: ENOUGH,
      players: (["voce", "claude", "contrario"] as const).map((id) => {
        const nets = of(id === "voce" ? "voce" : "claude").map((x) => netOf(id, x));
        return { id, ...tally(nets), verdict: real.length ? verdictOf(nets) : null };
      }),
      stances: STANCES.map((stance) => ({ stance, ...tally(of("voce").filter((x) => x.stance === stance).map((x) => x.net)) })),
      lines: lines.reverse().slice(0, SHOWN),
      gone: (this.db.prepare("SELECT COUNT(*) AS n FROM trades WHERE gone IS NOT NULL").get() as { n: number }).n,
    };
  }

  stop = (): void => this.db.close();
}
