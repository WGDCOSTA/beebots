// What the learning remembers, in the diary's own file and by its rule: an idea and its motive go in before its test, each
// thing that happened to it goes in once, and nothing is changed or taken out. Every idea tried stays counted.
import { DatabaseSync } from "node:sqlite";
import type { Minutes } from "./candles.js";
import type { Change } from "./change.js";
import { keep, type DiaryDay, type Entry } from "./diary-store.js";
import type { Asset } from "./download.js";
import type { Rule } from "./frozen.js";
import type { Target } from "./sim.js";

/** Another version starts from nothing: for when the rules of learning, or what a parent decides, change. */
export const LEARNING = 1;

export interface Idea {
  /** Its recipe too: see change.ts. */
  id: string;
  parent: string;
  change: Change;
  asset: Asset;
  minutes: Minutes;
  target: Target;
  /** Why it was worth testing, written before the test. */
  why: string;
  /** Monday of the week it was born in. */
  week: string;
  /** The AIs that suggested it in the hive's talk, and when. Not there when the weekly search found it. */
  from?: { by: string[]; date: string };
  /** The last session known then. Only the ones after it can prove anything. */
  seen: string;
}
export interface Happened {
  id: string;
  /** In order: tested on the past; judged on new days; went into the team; left for good; a verdict at so many sessions. */
  what: "triagem" | "estagio" | "titular" | "saida" | `veredito${number}`;
  /** The last session known when it happened. */
  date: string;
  passed: boolean;
  reasons: string[];
  /** Reais: the fall that retires it, set when it goes into the team. */
  fall?: number;
  numbers?: Record<string, number>;
}
/** What an idea did in one new session. */
export interface Session {
  date: string;
  entries: Entry[];
  /** What each random version made with the same trades. Empty without trades. */
  chance: number[];
}

export const LEARN_SCHEMA = `
CREATE TABLE IF NOT EXISTS learn_ideas (version INTEGER NOT NULL, id TEXT NOT NULL, written TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (version, id));
CREATE TABLE IF NOT EXISTS learn_events (version INTEGER NOT NULL, id TEXT NOT NULL, what TEXT NOT NULL, written TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (version, id, what));
CREATE TABLE IF NOT EXISTS learn_days (version INTEGER NOT NULL, id TEXT NOT NULL, date TEXT NOT NULL, written TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (version, id, date));
CREATE TABLE IF NOT EXISTS learn_weeks (version INTEGER NOT NULL, week TEXT NOT NULL, written TEXT NOT NULL, PRIMARY KEY (version, week));
${["learn_ideas", "learn_events", "learn_days", "learn_weeks"].map(keep).join("\n")}
`;
type Table = "learn_ideas" | "learn_events" | "learn_days";

export class LearnStore {
  private db: DatabaseSync;
  constructor(path: string, { readOnly = false } = {}) {
    this.db = new DatabaseSync(path, { readOnly });
    this.db.exec("PRAGMA busy_timeout = 5000;");
    if (!readOnly) this.db.exec(`PRAGMA journal_mode = WAL; ${LEARN_SCHEMA}`);
  }

  private read<T>(table: Table, id?: string): T[] {
    const rows = this.db.prepare(`SELECT body FROM ${table} WHERE version = ? AND (? IS NULL OR id = ?) ORDER BY rowid`).all(LEARNING, id ?? null, id ?? null) as Array<{ body: string }>;
    return rows.map((r) => JSON.parse(r.body) as T);
  }

  /** False when it was already tried: the first one stays. */
  add(idea: Idea, now: string): boolean {
    return this.db.prepare("INSERT OR IGNORE INTO learn_ideas VALUES (?, ?, ?, ?)").run(LEARNING, idea.id, now, JSON.stringify(idea)).changes > 0;
  }
  ideas = () => this.read<Idea>("learn_ideas");

  note(e: Happened, now: string): void {
    this.db.prepare("INSERT INTO learn_events VALUES (?, ?, ?, ?, ?)").run(LEARNING, e.id, e.what, now, JSON.stringify(e));
  }
  events = () => this.read<Happened>("learn_events");

  play(id: string, s: Session, now: string): void {
    this.db.prepare("INSERT OR IGNORE INTO learn_days VALUES (?, ?, ?, ?, ?)").run(LEARNING, id, s.date, now, JSON.stringify(s));
  }
  /** In the order of the calendar. */
  sessions = (id: string) => this.read<Session>("learn_days", id).sort((a, b) => (a.date < b.date ? -1 : 1));

  /** Another one as soon as something more was written. */
  stamp = (): string => JSON.stringify(this.db.prepare("SELECT (SELECT COUNT(*) FROM learn_events WHERE version = ?) AS events, (SELECT COUNT(*) FROM learn_days WHERE version = ?) AS days").get(LEARNING, LEARNING));

  week(monday: string, now: string): void {
    this.db.prepare("INSERT OR IGNORE INTO learn_weeks VALUES (?, ?, ?)").run(LEARNING, monday, now);
  }
  lastWeek(): string | null {
    return (this.db.prepare("SELECT max(week) AS week FROM learn_weeks WHERE version = ?").get(LEARNING) as { week: string | null }).week;
  }

  /** The ones that went into the team, in or out of it now, each with the last session before it did. */
  team(): Array<{ rule: Rule; after: string }> {
    const ideas = new Map(this.ideas().map((x) => [x.id, x]));
    return this.events().flatMap((e) => {
      const x = e.what === "titular" ? ideas.get(e.id) : undefined;
      return x ? [{ rule: { method: x.id, asset: x.asset, minutes: x.minutes, target: x.target, fall: e.fall!, watch: false }, after: e.date }] : [];
    });
  }

  /** The diary with what they did since they went into the team. */
  joined(days: DiaryDay[]): DiaryDay[] {
    const own = this.team().map(({ rule, after }) => ({ asset: rule.asset, after, byDate: new Map(this.sessions(rule.method).map((s) => [s.date, s.entries])) }));
    if (!own.length) return days;
    return days.map((d) => ({ ...d, entries: [...d.entries, ...own.flatMap((o) => (o.asset === d.asset && d.date > o.after ? (o.byDate.get(d.date) ?? []) : []))].sort((a, b) => a.signalAt - b.signalAt) }));
  }

  close(): void {
    this.db.close();
  }
}
