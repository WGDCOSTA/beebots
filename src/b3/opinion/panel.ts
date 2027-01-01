// "Analisar": the four AIs get the same data at the same time, none sees the others, and each says where it thinks the price
// goes in the next thirty minutes. Every answer is kept and compared with the price. No bee reads them and no order comes
// from here. What counts as being right was fixed before the first answer, and is judged once.
import { DatabaseSync } from "node:sqlite";
import type { BrainError } from "../../brains/llm.js";
import { b3Date, b3Time } from "../calendar.js";
import type { Limits } from "../controls.js";
import type { Frame, Market } from "../indicators/past.js";
import type { Notice } from "../phone.js";
import { BRAIN, reasonOf, VERSION, WHO, type Said, type Who } from "./brains.js";
import { FAR, SignalBook, TICK, type SignalScore, type Suggestion } from "./signals.js";

const MINUTE = 60_000;
const AHEAD = 30 * MINUTE;
/** After the time to measure, for as long the price still says it. */
const LATE = 5 * MINUTE;
/** Each one asks up to four AIs. */
export const DAILY = 12;
const LATEST = 10;
const MONTH = 30 * 86_400_000;
export interface Spent {
  n: number;
  usd: number;
}
/** A second try of a stuck answer included. */
const DEADLINE_MS = 120_000;
/** Of the first fifty with a side: 34 right come by luck less than once in twenty, counting the four and their majority. */
export const NEEDS = { opinions: 50, hits: 34 };

type Side = 1 | 0 | -1;
export interface Question {
  market: Market;
  minutes: Frame;
  price: number;
  /** To go in and out, in points. */
  cost: number;
  /** Of the session. Null for gold. */
  closesAt: number | null;
  picture: object;
}
export interface Opinion {
  brain: Who;
  at: number;
  /** Null when it failed, with the reason in `error`. */
  side: Side | null;
  why: string;
  against: string;
  flip: number | null;
  model: string;
  /** When it was ready. */
  price: number | null;
  /** What the price did in the thirty minutes after. Null: there was no price then. Missing: not yet. */
  after?: number | null;
  error?: string;
  /** Signals it gave that made no sense, or came too near the close. */
  dropped: number;
}
export interface Asked {
  id: number;
  at: number;
  market: Market;
  minutes: Frame;
  price: number;
  /** Of the price. */
  cost: number;
  opinions: Opinion[];
  /** The side of more than half of those that answered. */
  tally: Side;
  usd: number;
}
export interface Score {
  id: Who | "maioria";
  /** With a side, half an hour or more apart, whose price moved. */
  n: number;
  /** Among the first ones, up to the number that the verdict needs. */
  hits: number;
  /** On average, how much the price went to that side after the cost, over all of them. */
  net: number;
  /** Times that it saw no edge. */
  none: number;
  verdict: "paga" | "nao-paga" | "acaso" | null;
}
export interface PanelView {
  brains: Array<{ id: Who; label: string; vendor: string; model: string; on: boolean; error: string | null }>;
  /** Of the analysis being made, who has not answered yet. */
  waiting: Who[];
  left: number;
  daily: number;
  /** The newest first. */
  latest: Asked[];
  score: Score[];
  needs: typeof NEEDS;
  /** Those of `latest`, and the older ones still running. */
  signals: Suggestion[];
  signalScore: SignalScore[];
}

export function tallyOf(sides: readonly Side[]): Side {
  if (sides.length < 2) return 0;
  const most = ([1, -1] as const).find((s) => sides.filter((x) => x === s).length * 2 > sides.length);
  return most ?? 0;
}

const TABLES = `CREATE TABLE IF NOT EXISTS asks (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, version INTEGER NOT NULL, market TEXT NOT NULL, minutes INTEGER NOT NULL, price REAL NOT NULL, cost REAL NOT NULL, picture TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS opinions (ask INTEGER NOT NULL, brain TEXT NOT NULL, at INTEGER NOT NULL, side INTEGER, price REAL, usd REAL NOT NULL, body TEXT NOT NULL, measured INTEGER NOT NULL, after REAL, PRIMARY KEY (ask, brain));`;
interface AskRow {
  id: number;
  at: number;
  market: Market;
  minutes: Frame;
  price: number;
  cost: number;
}
interface OpinionRow {
  ask: number;
  brain: Who;
  at: number;
  side: Side | null;
  price: number | null;
  usd: number;
  body: string;
  measured: number;
  after: number | null;
}

interface Deps {
  path: string;
  key(w: Who): string | null;
  price(m: Market): number | null;
  ask(w: Who, key: string, prompt: string): Promise<Said>;
  check(w: Who, key: string): Promise<BrainError | null>;
  now?: () => number;
  limits?(): Limits;
  /** To the phone. */
  tell(n: Notice): void;
  log(s: string): void;
}

export class Panel {
  private db: DatabaseSync;
  private now: () => number;
  private errors: Partial<Record<Who, string>> = {};
  private waiting = new Set<Who>();
  private running: Promise<unknown> = Promise.resolve();
  private stopped = false;
  private asks: Asked[] = [];
  private book: SignalBook;

  constructor(private d: Deps) {
    this.db = new DatabaseSync(d.path);
    this.db.exec(`PRAGMA busy_timeout = 2000; PRAGMA journal_mode = WAL; ${TABLES}`);
    this.now = d.now ?? Date.now;
    this.book = new SignalBook({ db: this.db, price: d.price, now: this.now, tell: d.tell, limits: d.limits });
    this.read();
  }

  priceOf = (m: Market): number | null => this.d.price(m);

  /** Why nobody can be asked now, or null. */
  refusal(market: Market): string | null {
    if (this.waiting.size) return "Já há uma análise em andamento.";
    if (!WHO.some((w) => this.d.key(w))) return "Nenhuma IA tem chave. Coloque ao menos uma na aba Dados.";
    if (!this.left()) return `O limite de ${DAILY} análises por dia acabou. Ele volta amanhã.`;
    if (this.d.price(market) === null) return "Sem cotação ao vivo deste ativo: não haveria como conferir o parecer depois.";
    return null;
  }

  /** Does not wait for the answers. Why it did not start, or null. */
  start(q: Question): string | null {
    const no = this.refusal(q.market);
    if (no) return no;
    const id = Number(this.db.prepare("INSERT INTO asks (at, version, market, minutes, price, cost, picture) VALUES (?, ?, ?, ?, ?, ?, ?)").run(this.now(), VERSION, q.market, q.minutes, q.price, q.cost / q.price, JSON.stringify(q.picture)).lastInsertRowid);
    const prompt = JSON.stringify(q.picture);
    this.read();
    const asked = WHO.flatMap((w) => {
      const key = this.d.key(w);
      return key ? [[w, key] as const] : [];
    });
    for (const [w] of asked) this.waiting.add(w);
    this.running = Promise.all(asked.map(([w, key]) => this.one(id, q, w, key, prompt)));
    return null;
  }
  /** When the answers under way have all come. */
  idle = (): Promise<unknown> => this.running;

  private async one(ask: number, { market, cost, closesAt }: Question, w: Who, key: string, prompt: string): Promise<void> {
    let said: Said | null = null;
    let error: string | undefined;
    let timer: NodeJS.Timeout | undefined;
    try {
      const late = new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error("late")), DEADLINE_MS)));
      said = await Promise.race([this.d.ask(w, key, prompt), late]);
      delete this.errors[w];
    } catch (err) {
      error = this.errors[w] = reasonOf(w, err);
      this.d.log(`O parecer falhou: ${error}`);
    }
    clearTimeout(timer);
    this.waiting.delete(w);
    if (this.stopped) return;
    try {
      const price = said && this.d.price(market);
      const side = said && ({ alta: 1, queda: -1, sem_vantagem: 0 } as const)[said.side];
      // Without a price now nobody could follow them.
      const dropped = !said ? 0 : price === null ? said.signals.length : this.book.propose({ ask, brain: w, market, price: price!, cost, closesAt }, said.signals);
      const body = { dropped, why: said?.why ?? "", against: said?.against ?? "", flip: said && side && price ? flipOf(said.flip, side, price, TICK[market]) : null, model: said?.model ?? BRAIN[w].model, ...(error && { error }) };
      // Without a price now there is nothing to compare with later.
      this.db.prepare("INSERT INTO opinions (ask, brain, at, side, price, usd, body, measured) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(ask, w, this.now(), side, price, said?.usd ?? 0, JSON.stringify(body), price === null ? 1 : 0);
      this.read();
    } catch (err) {
      this.d.log(`O parecer não foi guardado: ${String(err)}`);
    }
  }

  /** Called every second. */
  tick(): void {
    try {
      this.book.tick();
    } catch (err) {
      this.d.log(`O acompanhamento dos sinais das IAs falhou: ${String(err)}`);
    }
    this.measure();
  }
  accept = (id: number, yes: boolean): string | null => this.book.accept(id, yes);
  followed = (): Suggestion[] => this.book.followed();
  ran = (w: Who) => this.book.ran(w);
  signals = () => ({ ...this.book.counts(), score: this.book.score() });
  /** Answers and about how many dollars, today and in the last thirty days. One that failed has no known cost. */
  spent(w: Who): Record<"today" | "month", Spent> {
    const since = (at: number) => ({ ...(this.db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(usd), 0) AS usd FROM opinions WHERE brain = ? AND at >= ?").get(w, at) as unknown as Spent) });
    return { today: since(b3Time(b3Date(this.now()), "00:00")), month: since(this.now() - MONTH) };
  }

  private measure(): void {
    const now = this.now();
    if (!this.asks.some((a) => a.opinions.some((o) => o.after === undefined && o.at <= now - AHEAD))) return;
    try {
      const due = this.db.prepare("SELECT o.ask, o.brain, o.at, o.price, a.market FROM opinions o JOIN asks a ON a.id = o.ask WHERE o.measured = 0 AND o.at <= ?").all(now - AHEAD) as unknown as Array<OpinionRow & { market: Market }>;
      for (const o of due) {
        const price = now <= o.at + AHEAD + LATE ? this.d.price(o.market) : null;
        this.db.prepare("UPDATE opinions SET measured = 1, after = ? WHERE ask = ? AND brain = ?").run(price === null ? null : price / o.price! - 1, o.ask, o.brain);
      }
      this.read();
    } catch (err) {
      this.d.log(`A conferência dos pareceres falhou: ${String(err)}`);
    }
  }

  /** Oldest first. There are at most twelve a day. */
  private read(): void {
    const asks = this.db.prepare("SELECT id, at, market, minutes, price, cost FROM asks WHERE version = ? ORDER BY at, id").all(VERSION) as unknown as AskRow[];
    const by = new Map<number, OpinionRow[]>();
    for (const o of this.db.prepare("SELECT o.* FROM opinions o JOIN asks a ON a.id = o.ask WHERE a.version = ?").all(VERSION) as unknown as OpinionRow[]) by.set(o.ask, [...(by.get(o.ask) ?? []), o]);
    this.asks = asks.map(({ id, at, market, minutes, price, cost }) => {
      const rows = (by.get(id) ?? []).sort((a, b) => WHO.indexOf(a.brain) - WHO.indexOf(b.brain));
      const opinions = rows.map((o): Opinion => ({ ...(JSON.parse(o.body) as Pick<Opinion, "why" | "against" | "flip" | "model" | "error" | "dropped">), brain: o.brain, at: o.at, side: o.side, price: o.price, ...(o.measured ? { after: o.after } : {}) }));
      return { id, at, market, minutes, price, cost, opinions, tally: tallyOf(opinions.flatMap((o) => (o.side === null ? [] : [o.side]))), usd: rows.reduce((a, o) => a + o.usd, 0) };
    });
  }

  private left(): number {
    const today = b3Date(this.now());
    return Math.max(0, DAILY - this.asks.filter((a) => b3Date(a.at) === today).length);
  }

  /** Tries a key that was just saved. */
  async recheck(w: Who): Promise<void> {
    const key = this.d.key(w);
    const failed = key && (await this.d.check(w, key));
    if (failed) this.errors[w] = reasonOf(w, failed);
    else delete this.errors[w];
  }
  errorOf = (w: Who): string | null => (this.d.key(w) ? (this.errors[w] ?? null) : null);

  private scoreOf(id: Score["id"]): Score {
    const gains: Array<{ right: boolean; net: number }> = [];
    let [last, none] = [-Infinity, 0];
    for (const a of this.asks) {
      // The majority exists once the last one has answered, at the price of that moment.
      const o = id === "maioria" ? a.opinions.filter((x) => x.side !== null).reduce<Opinion | undefined>((x, y) => (x && x.at > y.at ? x : y), undefined) : a.opinions.find((x) => x.brain === id);
      const side = id === "maioria" ? a.tally : o?.side;
      if (!o || o.side === null || (id === "maioria" && a.opinions.filter((x) => x.side !== null).length < 2)) continue;
      if (!side) none++;
      // The markets move together: two answers over the same minutes, even of two of them, are one case.
      if (!side || !o.after || o.at - last < AHEAD) continue;
      last = o.at;
      gains.push({ right: side * o.after > 0, net: side * o.after - a.cost });
    }
    const first = gains.slice(0, NEEDS.opinions);
    const [hits, mean] = [first.filter((g) => g.right).length, (xs: typeof gains) => (xs.length ? xs.reduce((s, g) => s + g.net, 0) / xs.length : 0)];
    return { id, n: gains.length, hits, net: mean(gains), none, verdict: first.length < NEEDS.opinions ? null : hits < NEEDS.hits ? "acaso" : mean(first) > 0 ? "paga" : "nao-paga" };
  }

  view(): PanelView {
    const latest = this.asks.slice(-LATEST).reverse();
    return {
      brains: WHO.map((id) => ({ id, label: BRAIN[id].label, vendor: BRAIN[id].vendor, model: BRAIN[id].model, on: this.d.key(id) !== null, error: this.errorOf(id) })),
      waiting: [...this.waiting], left: this.left(), daily: DAILY, latest,
      score: [...WHO, "maioria" as const].map((id) => this.scoreOf(id)), needs: NEEDS,
      signals: this.book.all().filter((x) => !x.end || latest.some((a) => a.id === x.ask)), signalScore: this.book.score(),
    };
  }

  stop(): void {
    this.stopped = true;
    this.db.close();
  }
}

/** On the side where it would prove the AI wrong, and at a price that exists. */
function flipOf(flip: number | null, side: 1 | -1, price: number, tick: number): number | null {
  if (flip === null || (price - flip) * side <= 0 || Math.abs(flip / price - 1) > FAR) return null;
  return Number((Math.round(flip / tick) * tick).toFixed(2));
}
