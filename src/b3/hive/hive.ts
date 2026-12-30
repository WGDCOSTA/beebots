// The hive: what the bees of the mini index and the mini dollar remember, and what they tell each other after each session.
// The memory is made of measured things only, on the graph that the crypto bees use. The bees' notes are filled in from it.
// Then the AIs that have a key comment, one after the other, under the owner's daily ceiling. All of it is to be read: no
// bee, order or limit is touched from here. What they suggest testing goes out by ideas.ts alone.
import { DatabaseSync } from "node:sqlite";
import { BrainError } from "../../brains/llm.js";
import { KnowledgeGraph, nodeId } from "../../graph/graph.js";
import { b3Date, b3Time } from "../calendar.js";
import { beeName } from "../names.js";
import { BRAIN, reasonOf, WHO, type Who } from "../opinion/brains.js";
import type { Spent } from "../opinion/panel.js";
import { labelOf } from "../scalp/change.js";
import { stillWaits } from "../scalp/learn.js";
import { labelIdea, questionOf, strange, type Told, type Topic } from "./council.js";
import { ENOUGH, factsOf, SIGHTS, type Facts, type Past } from "./facts.js";
import type { Suggested } from "./ideas.js";
import { notesOf, type Note } from "./notes.js";

const MINUTE = 60_000;
const DAY = 86_400_000;
const LOOK = MINUTE;
/** A session with one of the two assets only is talked about after this. */
const PATIENCE = 30 * MINUTE;
/** An older session is not worth paying for. */
const FRESH = 5 * DAY;
const SHOWN = 20;
const LESSONS = 8;
const ROUNDS = [1, 2] as const;
/** Dollars a day, all the AIs together. Zero: they do not talk. It starts there. */
export const CEILINGS = [0, 0.25, 0.5, 1, 2] as const;

export interface Message extends Pick<Note, "id" | "from" | "to" | "text"> {
  kind: "medido" | "opiniao";
  /** An opinion's: numbers that are not in what it was given. */
  strange: string[];
  /** An opinion's: what it would test, and what became of it. "recusada": its motive has made-up numbers. */
  idea: { label: string; why: string; state: "espera" | "virou ideia" | "recusada" | "venceu" } | null;
}
export interface HiveView {
  facts: Facts;
  enough: number;
  /** The newest first. */
  talks: Array<{ date: string; messages: Message[] }>;
  lessons: Topic["lessons"];
  ai: {
    ceiling: number;
    ceilings: readonly number[];
    today: Spent;
    month: Spent;
    brains: Array<{ id: Who; label: string; on: boolean; error: string | null }>;
    speaking: Who | null;
    /** Of the newest session. "teto": the rest waits for tomorrow. */
    state: "sem-pregao" | "sem-chave" | "desligada" | "antigo" | "esperando" | "falando" | "teto" | "pronta";
  };
}

const TABLES = `CREATE TABLE IF NOT EXISTS talks (date TEXT NOT NULL, round INTEGER NOT NULL, brain TEXT NOT NULL, at INTEGER NOT NULL, usd REAL NOT NULL, held REAL NOT NULL, failed INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY (date, round, brain));
CREATE TABLE IF NOT EXISTS choices (name TEXT PRIMARY KEY, value REAL NOT NULL);
CREATE TABLE IF NOT EXISTS lost (at INTEGER NOT NULL, held REAL NOT NULL);`;
interface Row {
  date: string;
  round: 1 | 2;
  brain: Who;
  failed: number;
  body: string;
}
interface Body {
  to: Who | null;
  text: string;
  lesson: string | null;
  strange: string[];
  idea?: Suggested | null;
  model: string;
  error?: string;
}

interface Deps {
  path: string;
  /** Another one when there is something new to remember. */
  stamp(): string;
  past(): Past;
  key(w: Who): string | null;
  most(w: Who, t: Topic): number;
  ask(w: Who, key: string, t: Topic): Promise<Told>;
  now?: () => number;
  log(s: string): void;
}

export class Hive {
  readonly graph: KnowledgeGraph;
  private db: DatabaseSync;
  private now: () => number;
  private past: Past = { days: [], rules: [], retired: [], ideas: [], events: [], alerts: [] };
  private facts: Facts = factsOf(this.past);
  private notes = new Map<string, Note[]>();
  private stamp = "";
  private changedAt = 0;
  private lookAt = 0;
  private speaking: Who | null = null;
  private running: Promise<void> = Promise.resolve();
  private stopped = false;

  constructor(private d: Deps) {
    this.now = d.now ?? Date.now;
    this.graph = new KnowledgeGraph(d.path, this.now);
    this.db = this.graph.raw;
    this.db.exec(TABLES);
  }

  /** Called every second; looks once a minute. */
  tick(): void {
    if (this.stopped || this.now() < this.lookAt) return;
    this.lookAt = this.now() + LOOK;
    try {
      const stamp = this.d.stamp();
      if (stamp !== this.stamp) {
        this.remember();
        this.stamp = stamp;
        this.changedAt = this.now();
      }
      this.talk();
    } catch (err) {
      this.d.log(`A colmeia falhou: ${String(err)}`);
    }
  }
  /** When the one that is speaking, and those after it, are done. */
  idle = (): Promise<void> => this.running;

  private remember(): void {
    this.past = this.d.past();
    this.facts = factsOf(this.past);
    const dates = [...new Set(this.past.days.map((d) => d.date))].slice(-SHOWN);
    this.notes = new Map(dates.map((date) => [date, notesOf(date, this.past)]));
    this.db.exec("BEGIN");
    try {
      this.write();
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  /** The measured part is written anew each time; what was said stays. */
  private write(): void {
    const { graph: g, facts, past } = this;
    this.db.exec("DELETE FROM g_edges WHERE rel IN ('traded', 'performs_on', 'tested', 'met')");
    const asset = { WIN: g.upsert("coin", "WIN", "Mini índice"), WDO: g.upsert("coin", "WDO", "Mini dólar") };
    const measured = { rehearsal: facts.rehearsal, until: facts.until };
    for (const b of facts.bees) {
      const node = g.upsert("bee", b.method, beeName(b.method), { phase: b.phase, asset: b.asset });
      if (!b.trades) continue;
      g.link(node, "traded", asset[b.asset], b.reais, { trades: b.trades, wins: b.won, points: b.points, ...measured });
      for (const s of SIGHTS) for (const side of ["yes", "no"] as const) {
        const t = b.sights[s.id][side];
        if (t.trades) g.link(node, "performs_on", g.upsert("regime", `${s.id}-${side}`, s[side]), t.reais, { trades: t.trades, wins: t.won, points: t.points, ...measured });
      }
    }
    for (const p of facts.patterns) g.link(g.upsert("pattern", p.kind, p.name), "performs_on", asset[p.asset], p.points / p.n, { n: p.n, won: p.won, ...measured });
    for (const p of facts.pairs) g.link(nodeId("bee", p.bees[0]), "met", nodeId("bee", p.bees[1]), p.same + p.opposite, { same: p.same, opposite: p.opposite, ...measured });
    for (const x of past.ideas) {
      const last = past.events.filter((e) => e.id === x.id).at(-1);
      const node = g.upsert("experiment", x.id, labelOf(x.change), { why: x.why, week: x.week, last: last?.what ?? null, passed: last?.passed ?? null, reasons: last?.reasons ?? [] });
      if (g.node(nodeId("bee", x.parent))) g.link(nodeId("bee", x.parent), "tested", node);
    }
    for (const topic of new Set(past.alerts.map((a) => a.topic))) {
      const all = past.alerts.filter((a) => a.topic === topic);
      for (const m of ["WIN", "WDO"] as const) {
        const moves = all.flatMap((a) => a.after?.[m] ?? []);
        if (moves.length) g.link(g.upsert("topic", topic, all[0]!.name), "performs_on", asset[m], moves.reduce((a, x) => a + x, 0) / moves.length, { n: moves.length });
      }
    }
    for (const [date, notes] of this.notes) for (const n of notes) {
      const node = g.upsert("message", n.id, n.text, { text: n.text, from: n.from, to: n.to, date, kind: "medido" });
      if (g.node(nodeId("bee", n.from))) g.link(nodeId("bee", n.from), "said", node);
      if (n.to) g.link(node, "to", nodeId("bee", n.to));
    }
  }

  private rows = (date: string): Row[] => this.db.prepare("SELECT date, round, brain, failed, body FROM talks WHERE date = ? ORDER BY at, rowid").all(date) as unknown as Row[];
  private newest = (): string | null => [...this.notes.keys()].at(-1) ?? null;
  private ceiling = (): number => (this.db.prepare("SELECT value FROM choices WHERE name = 'teto'").get() as { value: number } | undefined)?.value ?? 0;
  private midnight = (): number => b3Time(b3Date(this.now()), "00:00");
  /** What counts for the ceiling: of an answer that failed, the most that it may have cost. */
  private held(): number {
    const of = (table: "talks" | "lost") => (this.db.prepare(`SELECT COALESCE(SUM(held), 0) AS usd FROM ${table} WHERE at >= ?`).get(this.midnight()) as { usd: number }).usd;
    return of("talks") + of("lost");
  }

  private lessons(): Topic["lessons"] {
    return (this.db.prepare("SELECT date, round, brain, failed, body FROM talks WHERE failed = 0 ORDER BY date DESC, at DESC").all() as unknown as Row[]).flatMap((r) => {
      const { lesson } = JSON.parse(r.body) as Body;
      return lesson ? [{ date: r.date, brain: r.brain, text: lesson }] : [];
    }).slice(0, LESSONS);
  }

  /** Who speaks next about the newest session, or why nobody does. */
  private next(): { who: Who; key: string; topic: Topic; most: number } | Exclude<HiveView["ai"]["state"], "falando"> {
    const date = this.newest();
    if (!date) return "sem-pregao";
    const able = WHO.filter((w) => this.d.key(w));
    if (!able.length) return "sem-chave";
    const ceiling = this.ceiling();
    if (!ceiling) return "desligada";
    const rows = this.rows(date);
    // Another one opens the talk each day.
    const turn = Math.floor(Date.parse(date) / DAY) % able.length;
    const order = [...able.slice(turn), ...able.slice(0, turn)];
    const said = rows.filter((r) => !r.failed).map((r) => ({ brain: r.brain, ...(JSON.parse(r.body) as Body) }));
    for (const round of ROUNDS) for (const who of order) {
      if (rows.some((r) => r.round === round && r.brain === who)) continue;
      // Nobody answers alone, nor one that did not speak.
      if (round === 2 && (new Set(said.map((s) => s.brain)).size < 2 || !said.some((s) => s.brain === who))) continue;
      if (this.now() - b3Time(date, "18:30") > FRESH) return "antigo";
      const assets = new Set(this.past.days.filter((d) => d.date === date).map((d) => d.asset));
      if (assets.size < 2 && this.now() - this.changedAt < PATIENCE) return "esperando";
      const topic: Topic = { date, facts: this.facts, notes: this.notes.get(date)!, lessons: this.lessons(), said: said.map(({ brain, to, text, idea }) => ({ brain, to, text, idea: idea?.id ?? null })), round, open: this.open() };
      const most = this.d.most(who, topic);
      return this.held() + most > ceiling ? "teto" : { who, key: this.d.key(who)!, topic, most };
    }
    return "pronta";
  }

  /** What may be suggested today. */
  private open(): Topic["open"] {
    const exits = new Map(this.past.rules.map((r) => [r.method as string, r.target]));
    return {
      bees: this.facts.bees.filter((b) => b.trades >= ENOUGH && b.phase !== "aposentada" && !b.method.includes("~")).map((b) => ({ method: b.method, exit: exits.get(b.method)! })),
      tried: this.past.ideas.map((x) => x.id),
    };
  }
  private became(idea: Suggested, date: string): NonNullable<Message["idea"]>["state"] {
    if (idea.strange.length) return "recusada";
    if (this.past.ideas.some((x) => x.id === idea.id)) return "virou ideia";
    return stillWaits(date, this.newest() ?? date) ? "espera" : "venceu";
  }

  private talk(): void {
    if (this.speaking || this.stopped) return;
    this.running = this.go();
  }
  /** One after the other, until nobody else may speak. */
  private async go(): Promise<void> {
    try {
      for (let next = this.next(); typeof next !== "string" && !this.stopped; next = this.next()) {
        this.speaking = next.who;
        await this.hear(next);
        if (this.stopped) break;
      }
    } catch (err) {
      this.d.log(`A conversa das IAs não foi guardada: ${String(err)}`);
    }
    this.speaking = null;
  }

  private async hear({ who, key, topic, most }: { who: Who; key: string; topic: Topic; most: number }): Promise<void> {
    let body: Body;
    let [usd, held] = [0, 0];
    try {
      const told = await this.d.ask(who, key, topic);
      const given = questionOf(who, topic).user;
      const idea = told.idea && { ...told.idea, strange: strange(told.idea.why, given) };
      body = { to: told.to, text: told.text, lesson: told.lesson, idea, model: told.model, strange: strange(`${told.text} ${told.lesson ?? ""}`, given) };
      usd = held = told.usd;
    } catch (err) {
      const error = reasonOf(who, err);
      this.d.log(`A conversa das IAs falhou: ${error}`);
      body = { to: null, text: "", lesson: null, model: BRAIN[who].model, strange: [], error };
      // A refused request is free. Any other may have been answered and paid.
      held = err instanceof BrainError && err.status >= 400 && err.status < 500 && err.status !== 451 ? 0 : most;
    }
    if (this.stopped) return;
    this.db.prepare("INSERT INTO talks VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(topic.date, topic.round, who, this.now(), usd, held, body.error ? 1 : 0, JSON.stringify(body));
    if (body.error) return;
    const brain = this.graph.upsert("brain", who, BRAIN[who].label, { model: body.model });
    const message = this.graph.upsert("message", `${topic.date} ${who} ${topic.round}`, body.text, { text: body.text, from: who, to: body.to, date: topic.date, kind: "opiniao" });
    this.graph.link(brain, "said", message);
    if (body.to) this.graph.link(message, "to", nodeId("brain", body.to));
    if (body.lesson) this.graph.link(brain, "learned", this.graph.upsert("lesson", `${topic.date} ${who} ${topic.round}`, body.lesson, { text: body.lesson, author: who, date: topic.date }));
  }

  /** The owner's. False when it is none of those offered. */
  setCeiling(usd: unknown): boolean {
    if (!CEILINGS.some((c) => c === usd)) return false;
    this.db.prepare("INSERT INTO choices VALUES ('teto', ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value").run(usd as number);
    this.talk();
    return true;
  }
  /** Asks again those that failed about the newest session. What they may have cost stays counted. */
  retry(): void {
    const date = this.newest();
    if (!date || this.speaking) return;
    this.db.prepare("INSERT INTO lost SELECT at, held FROM talks WHERE date = ? AND failed = 1 AND held > 0").run(date);
    this.db.prepare("DELETE FROM talks WHERE date = ? AND failed = 1").run(date);
    this.talk();
  }

  /** Answers and about how many dollars, of one AI or of all. */
  spent(who?: Who): Record<"today" | "month", Spent> {
    const since = (at: number) => ({ ...(this.db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(usd), 0) AS usd FROM talks WHERE failed = 0 AND at >= ? AND (? IS NULL OR brain = ?)").get(at, who ?? null, who ?? null) as unknown as Spent) });
    return { today: since(this.midnight()), month: since(this.now() - 30 * DAY) };
  }

  view(): HiveView {
    const newest = this.newest();
    const failed = new Map((newest ? this.rows(newest) : []).filter((r) => r.failed).map((r) => [r.brain, (JSON.parse(r.body) as Body).error ?? null]));
    const next = this.speaking ? "falando" : this.next();
    return {
      facts: this.facts, enough: ENOUGH, lessons: this.lessons(),
      talks: [...this.notes].reverse().map(([date, notes]) => ({
        date,
        messages: [
          ...notes.map((n): Message => ({ ...n, kind: "medido", strange: [], idea: null })),
          ...this.rows(date).filter((r) => !r.failed).map((r): Message => {
            const { to, text, strange, idea } = JSON.parse(r.body) as Body;
            return { id: `${date} ${r.brain} ${r.round}`, from: r.brain, to, text, kind: "opiniao", strange, idea: idea ? { label: labelIdea(idea.id), why: idea.why, state: this.became(idea, date) } : null };
          }),
        ],
      })),
      ai: {
        ceiling: this.ceiling(), ceilings: CEILINGS, ...this.spent(), speaking: this.speaking, state: typeof next === "string" ? next : "falando",
        brains: WHO.map((id) => ({ id, label: BRAIN[id].label, on: this.d.key(id) !== null, error: failed.get(id) ?? null })),
      },
    };
  }

  stop(): void {
    this.stopped = true;
    this.graph.close();
  }
}
