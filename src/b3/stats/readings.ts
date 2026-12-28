// Keeps each reading of the book and the tape with what the price did 1, 5, 15 and 30 minutes later, and counts how often
// it went the way the reading pointed. It only watches: no signal and no bee uses it.
import { b3Date } from "../calendar.js";
import type { Asset } from "../scalp/download.js";
import { AFTER } from "../scalp/reactions.js";
import { roundTrip } from "../scalp/sim.js";
import type { B3Store, ReadingRow } from "../store.js";
import { LUCK, type After, type Odd } from "./odds.js";
import { READINGS, type Reading } from "./tape.js";

const MINUTE = 60_000;
/** The price is taken this long after the reading: the move that made it must not count, and nobody acts sooner. */
const REACT_MS = 2000;
/** A price later than this is not the price of that moment. */
const LATE_MS = 10_000;
/** Away for less than this, it is the same reading that flickers. */
const AWAY_MS = MINUTE;
const ENOUGH_SESSIONS = 20;
const ENOUGH_CASES = 30;

interface Episode {
  since: number;
  seenAt: number;
  kept: boolean;
}

export class Readings {
  private episodes = new Map<string, Episode>();
  /** Those with some price still to come. */
  private open: ReadingRow[];

  constructor(
    private store: B3Store,
    private now: () => number = Date.now,
  ) {
    this.open = store.readingsSince(now() - AFTER.at(-1)! * MINUTE - LATE_MS);
  }

  /** Once a second. `price`: the middle of the quote, null when it cannot be trusted. */
  tick(asset: Asset, symbol: string, price: number | null, seen: Reading[]): void {
    const now = this.now();
    this.follow(asset, symbol, price, now);
    for (const r of seen) {
      if (!r.side) continue;
      const key = `${asset} ${symbol} ${r.id} ${r.side}`;
      let e = this.episodes.get(key);
      if (!e || now - e.seenAt > AWAY_MS) this.episodes.set(key, (e = { since: now, seenAt: now, kept: false }));
      e.seenAt = now;
      const waited = now - e.since;
      if (e.kept || price === null || waited < REACT_MS || waited > LATE_MS) continue;
      e.kept = true;
      const row: ReadingRow = { asset, symbol, date: b3Date(now), id: r.id, side: r.side, at: now, price, text: r.text, after: { 1: null, 5: null, 15: null, 30: null } };
      if (this.store.addReading(row)) this.open.push(row);
    }
  }

  private follow(asset: Asset, symbol: string, price: number | null, now: number): void {
    this.open = this.open.filter((r) => now <= r.at + AFTER.at(-1)! * MINUTE + LATE_MS);
    if (price === null) return;
    for (const r of this.open) {
      if (r.asset !== asset || r.symbol !== symbol) continue;
      for (const m of AFTER) {
        const late = now - (r.at + m * MINUTE);
        if (r.after[m] !== null || late < 0 || late > LATE_MS) continue;
        r.after[m] = r.side * (price - r.price);
        this.store.setReadingAfter(r, m);
      }
    }
  }

  odds(asset: Asset): ReadingOdds {
    return readingOdds(this.store.readings(asset), asset);
  }
}

export interface ReadingOdds {
  sessions: number;
  /** Sessions before anything is concluded. */
  enough: number;
  since: string | null;
  cost: number;
  rows: Array<{ kind: Reading["id"]; name: string; bet: "a favor"; n: number; after: Record<After, Odd | null> }>;
}

/** `rows`: the oldest first. */
export function readingOdds(rows: ReadingRow[], asset: Asset): ReadingOdds {
  const sessions = new Set(rows.map((r) => r.date)).size;
  return {
    sessions,
    enough: ENOUGH_SESSIONS,
    since: rows[0]?.date ?? null,
    cost: roundTrip(asset),
    rows: (Object.keys(READINGS) as Array<Reading["id"]>).map((kind) => {
      const mine = rows.filter((r) => r.id === kind);
      const after = Object.fromEntries(AFTER.map((m) => [m, count(mine, m, sessions)])) as Record<After, Odd | null>;
      return { kind, name: READINGS[kind], bet: "a favor", n: mine.length, after };
    }),
  };
}

function count(rows: ReadingRow[], m: After, sessions: number): Odd | null {
  let free = -Infinity;
  let [cases, points] = [0, 0];
  const days = new Map<string, { n: number; k: number }>();
  for (const r of rows) {
    const x = r.after[m];
    // While one case runs, another would count the same move of the price again.
    if (x === null || r.at < free) continue;
    free = r.at + m * MINUTE;
    cases++;
    points += x;
    if (!x) continue;
    const d = days.get(r.date) ?? { n: 0, k: 0 };
    days.set(r.date, d);
    d.n++;
    if (x > 0) d.k++;
  }
  const all = [...days.values()];
  const n = all.reduce((a, d) => a + d.n, 0);
  if (!n) return null;
  const share = all.reduce((a, d) => a + d.k, 0) / n;
  // The cases of one day tend to go together: the wider of what luck gives to loose cases and to whole days.
  const luck = (LUCK / 2) * Math.max(1 / Math.sqrt(n), Math.sqrt(all.reduce((a, d) => a + (2 * d.k - d.n) ** 2, 0)) / n);
  return { n, share, points: points / cases, luck, beyondLuck: sessions >= ENOUGH_SESSIONS && n >= ENOUGH_CASES && Math.abs(share - 0.5) >= luck };
}
