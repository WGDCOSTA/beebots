// The owner's workshop, in a file of its own: each strategy as it was saved, when it was followed, and what the tests said.
// A saved recipe never changes: an edit is a new version, so that a result always belongs to the numbers that made it.
import { DatabaseSync } from "node:sqlite";
import type { Recipe } from "./recipe.js";
import type { Trial } from "./trial.js";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS strategies (n INTEGER PRIMARY KEY AUTOINCREMENT, root INTEGER NOT NULL, version INTEGER NOT NULL, recipe TEXT NOT NULL, created_at INTEGER NOT NULL, archived_at INTEGER, follow_from TEXT, follow_until TEXT, UNIQUE (root, version));
CREATE TABLE IF NOT EXISTS trials (n INTEGER PRIMARY KEY AUTOINCREMENT, root INTEGER, recipe TEXT NOT NULL, at INTEGER NOT NULL, body TEXT NOT NULL);
CREATE TRIGGER IF NOT EXISTS strategies_same BEFORE UPDATE OF root, version, recipe, created_at ON strategies BEGIN SELECT RAISE(ABORT, 'a saved strategy does not change'); END;
`;
export interface Strategy {
  id: string;
  /** The first version's number: all the versions share it. */
  root: number;
  version: number;
  recipe: Recipe;
  createdAt: number;
  archived: boolean;
  /** First and last sessions in which it was followed. */
  from: string | null;
  until: string | null;
}
interface Row {
  n: number;
  root: number;
  version: number;
  recipe: string;
  created_at: number;
  archived_at: number | null;
  follow_from: string | null;
  follow_until: string | null;
}
const PREFIX = "minha-";
export const isOwn = (method: string): boolean => method.startsWith(PREFIX);
const numberOf = (id: string) => (/^minha-\d{1,9}$/.test(id) ? Number(id.slice(PREFIX.length)) : -1);
const read = (r: Row): Strategy => ({ id: PREFIX + r.n, root: r.root, version: r.version, recipe: JSON.parse(r.recipe) as Recipe, createdAt: r.created_at, archived: r.archived_at !== null, from: r.follow_from, until: r.follow_until });
/** The numbers alone: the name does not make another strategy. */
const keyOf = ({ name: _, ...r }: Recipe) => JSON.stringify(r);

export class WorkshopStore {
  private db: DatabaseSync;
  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA busy_timeout = 2000; PRAGMA journal_mode = WAL; ${SCHEMA}`);
  }

  all = (): Strategy[] => (this.db.prepare("SELECT * FROM strategies ORDER BY n").all() as unknown as Row[]).map(read);
  get = (id: string): Strategy | null => {
    const row = this.db.prepare("SELECT * FROM strategies WHERE n = ?").get(numberOf(id)) as unknown as Row | undefined;
    return row ? read(row) : null;
  };

  /** `root`: of the strategy that this one is an edit of. */
  add(recipe: Recipe, root: number | null, at: number): Strategy {
    const next = (this.db.prepare("SELECT COALESCE(MAX(n), 0) + 1 AS n FROM strategies").get() as { n: number }).n;
    const version = root === null ? 1 : (this.db.prepare("SELECT COALESCE(MAX(version), 0) + 1 AS v FROM strategies WHERE root = ?").get(root) as { v: number }).v;
    this.db.prepare("INSERT INTO strategies (n, root, version, recipe, created_at) VALUES (?, ?, ?, ?, ?)").run(next, root ?? next, version, JSON.stringify(recipe), at);
    return this.get(PREFIX + next)!;
  }
  archive(id: string, at: number | null): void {
    this.db.prepare("UPDATE strategies SET archived_at = ? WHERE n = ?").run(at, numberOf(id));
  }
  follow(id: string, from: string | null, until: string | null): void {
    this.db.prepare("UPDATE strategies SET follow_from = ?, follow_until = ? WHERE n = ?").run(from, until, numberOf(id));
  }

  keep(recipe: Recipe, root: number | null, trial: Trial, at: number): void {
    this.db.prepare("INSERT INTO trials (root, recipe, at, body) VALUES (?, ?, ?, ?)").run(root, keyOf(recipe), at, JSON.stringify(trial));
  }
  /** The newest test of these exact numbers. */
  trial(recipe: Recipe): { at: number; trial: Trial } | null {
    const row = this.db.prepare("SELECT at, body FROM trials WHERE recipe = ? ORDER BY n DESC LIMIT 1").get(keyOf(recipe)) as { at: number; body: string } | undefined;
    return row ? { at: row.at, trial: JSON.parse(row.body) as Trial } : null;
  }
  /** Different strategies tested so far. The more there were, the easier it is for one to look good by luck. */
  attempts = (): number => (this.db.prepare("SELECT COUNT(DISTINCT recipe) AS n FROM trials").get() as { n: number }).n;

  close(): void {
    this.db.close();
  }
}
