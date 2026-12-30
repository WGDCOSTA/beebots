// The only thing that leaves the talk: what an AI suggested testing. The weekly search reads it, takes two at the most, and
// tests them as it tests its own. Nothing else that learns or trades reads the hive.
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { BRAIN, type Who } from "../opinion/brains.js";
import type { Suggestion } from "../scalp/learn.js";

/** What an AI suggested: one of the bees with a single piece changed. Its id is the recipe. */
export interface Suggested {
  id: string;
  why: string;
  /** Numbers of the motive that are not in what the AI was given: with any, nobody tests it. */
  strange: string[];
}

/** In the order they were said. A motive with made-up numbers does not count. */
export function suggestionsOf(path: string): Suggestion[] {
  if (!existsSync(path)) return [];
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    db.exec("PRAGMA busy_timeout = 5000;");
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'talks'").get()) return [];
    const rows = db.prepare("SELECT date, brain, body FROM talks WHERE failed = 0 ORDER BY at, rowid").all() as Array<{ date: string; brain: Who; body: string }>;
    return rows.flatMap(({ date, brain, body }) => {
      const { idea } = JSON.parse(body) as { idea?: Suggested | null };
      return idea && !idea.strange.length ? [{ id: idea.id, why: idea.why, by: BRAIN[brain].label, date }] : [];
    });
  } finally {
    db.close();
  }
}
