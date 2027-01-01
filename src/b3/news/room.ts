// The news bee: it reads the headlines and, when something grave happens, tells the others to go in no more for fifteen
// minutes. One outlet alone is only shown; it takes two, or one and a price that jumped. It guesses no direction, opens no
// trade and closes none: who is in keeps its stop. Headlines come minutes after the price, so this is a shelter and not an
// edge, and what the price did after each stop is written down to find out whether it was worth it.
import { DatabaseSync } from "node:sqlite";
import { b3Date, b3Time } from "../calendar.js";
import type { Notice } from "../phone.js";
import { FEEDS, parseFeed, type Feed, type Headline } from "./feeds.js";
import { FINNHUB, finnhubError, parseFinnhub } from "./finnhub.js";
import { topicOf, type Market, type Topic } from "./topics.js";

const MINUTE = 60_000;
const EVERY = 2 * MINUTE;
const TIMEOUT_MS = 15_000;
const MAX_BODY = 3 * 1024 * 1024;
/** How old the newest headline of a subject may be, and how far apart two outlets may tell it. */
const [FRESH, TOGETHER] = [20 * MINUTE, 30 * MINUTE];
/** Clocks differ a little. */
const AHEAD = 2 * MINUTE;
const PAUSE = 15 * MINUTE;
/** After the time to measure what the price did, for as long the price then still says it. */
const LATE = 5 * MINUTE;
const AGAIN = 60 * MINUTE;
const MOST = 4;
const KEEP = 24 * 60 * MINUTE;
const [SHOWN, LATEST] = [8, 6];
/** How much ten minutes must move: about 1 in 150 of them did in December 2026, in WIN and WDO. */
const JUMP: Record<Market, number> = { WIN: 0.005, WDO: 0.004, XAU: 0.005 };
const NAME: Record<Market, string> = { WIN: "mini índice", WDO: "mini dólar", XAU: "ouro" };
const MARKETS = Object.keys(JUMP) as Market[];

type Source = Pick<Headline, "outlet" | "title" | "link" | "at">;
export interface Alert {
  at: number;
  until: number;
  topic: string;
  name: string;
  markets: readonly Market[];
  why: string;
  sources: Source[];
  /** What each price did in the fifteen minutes after. Null: not yet. */
  after: Partial<Record<Market, number>> | null;
}
export interface RoomView {
  alert: Alert | null;
  /** Today's, newest first. */
  today: Alert[];
  /** The grave ones of the last day, and the newest of the others. */
  headlines: Array<Source & { topic: string }>;
  latest: Source[];
  /** The last time that anyone answered. */
  checkedAt: number | null;
  silent: string[];
  /** Null without a key. */
  finnhub: { error: string | null } | null;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS alerts (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, body TEXT NOT NULL, prices TEXT NOT NULL, after TEXT);
CREATE TABLE IF NOT EXISTS headlines (link TEXT PRIMARY KEY, seen INTEGER NOT NULL, at INTEGER, topic TEXT NOT NULL, outlet TEXT NOT NULL, title TEXT NOT NULL);
`;
type Kept = Omit<Alert, "after">;
interface Row {
  id: number;
  body: string;
  prices: string;
  after: string | null;
}

const alertOf = (r: Row): Alert => ({ ...(JSON.parse(r.body) as Kept), after: r.after === null ? null : (JSON.parse(r.after) as Alert["after"]) });

interface Deps {
  path: string;
  fetch: typeof fetch;
  /** Of Finnhub. Without it, only the public pages are read. */
  key(): string | null;
  /** Now, when it can be trusted. */
  price(m: Market): number | null;
  /** In the last ten minutes. */
  move(m: Market): number | null;
  tell(n: Notice): void;
  /** A fresh and grave headline, the first time that it is seen. */
  grave(h: Headline & { topic: Topic }): void;
  now?: () => number;
  log(s: string): void;
}

const pct = (x: number) => `${x < 0 ? "−" : "+"}${(100 * Math.abs(x)).toFixed(1).replace(".", ",")}%`;
const list = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} e ${a.at(-1)}`);

async function bodyOf(r: Response): Promise<string> {
  const text = new TextDecoder();
  let [out, size] = ["", 0];
  for await (const part of (r.body ?? []) as unknown as AsyncIterable<Uint8Array>) {
    if ((size += part.length) > MAX_BODY) throw new Error("resposta grande demais");
    out += text.decode(part, { stream: true });
  }
  return out;
}

export class Newsroom {
  private db: DatabaseSync;
  private now: () => number;
  private seen = new Map<string, Headline & { topic: Topic | null; seen: number }>();
  private tags = new Map<string, string>();
  private silent = new Set<string>();
  private finnhub: { error: string | null } | null = null;
  private checkedAt: number | null = null;
  private next = 0;
  private busy: Promise<void> | null = null;
  private stopped = false;
  private alerts: Alert[] = [];

  constructor(private d: Deps) {
    this.db = new DatabaseSync(d.path);
    this.db.exec(`PRAGMA busy_timeout = 2000; PRAGMA journal_mode = WAL; ${SCHEMA}`);
    this.now = d.now ?? Date.now;
    this.read();
  }

  /** Called every second. */
  tick(): void {
    if (this.now() >= this.next) void this.refresh();
    try {
      this.measure();
      this.judge();
    } catch (err) {
      this.d.log(`As notícias falharam: ${String(err)}`);
    }
  }

  /** Reads now, after the reading under way, if any. */
  async recheck(): Promise<void> {
    await this.busy;
    await this.refresh();
  }

  async refresh(): Promise<void> {
    if (this.busy || this.stopped) return;
    this.busy = this.readAll();
    await this.busy;
  }

  private async readAll(): Promise<void> {
    this.next = this.now() + EVERY;
    try {
      const [more, ...got] = await Promise.all([this.askFinnhub(), ...FEEDS.map((f) => this.ask(f))]);
      if (this.stopped) return;
      this.silent = new Set(FEEDS.filter((f, i) => !got[i] && !FEEDS.some((x, j) => x.outlet === f.outlet && got[j])).map((f) => f.outlet));
      if (more || got.some(Boolean)) this.checkedAt = this.now();
      for (const h of [more, ...got].flatMap((x) => x ?? [])) this.take(h);
      for (const [link, h] of this.seen) if (this.now() - h.seen > KEEP) this.seen.delete(link);
      this.judge();
    } catch (err) {
      this.d.log(`As notícias falharam: ${String(err)}`);
    } finally {
      this.busy = null;
    }
  }

  /** Null when it did not answer; empty when nothing changed. */
  private async ask(f: Feed): Promise<Headline[] | null> {
    try {
      const tag = this.tags.get(f.id);
      const r = await this.d.fetch(f.url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: tag ? { "if-none-match": tag } : {} });
      if (r.status === 304) return [];
      if (!r.ok) return null;
      const got = parseFeed(await bodyOf(r), f);
      const now = r.headers.get("etag");
      if (now) this.tags.set(f.id, now);
      else this.tags.delete(f.id);
      return got;
    } catch {
      return null;
    }
  }

  private async askFinnhub(): Promise<Headline[] | null> {
    const key = this.d.key();
    if (!key) {
      this.finnhub = null;
      return null;
    }
    try {
      const r = await this.d.fetch(FINNHUB, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "x-finnhub-token": key }, redirect: "error" });
      this.finnhub = { error: r.ok ? null : finnhubError(r.status) };
      return r.ok ? parseFinnhub(JSON.parse(await bodyOf(r))) : null;
    } catch (err) {
      const error = "A Finnhub não respondeu.";
      if (this.finnhub?.error !== error) this.d.log(`${error} ${String(err)} ${String((err as Error).cause ?? "")}`);
      this.finnhub = { error };
      return null;
    }
  }

  private take(h: Headline): void {
    const old = this.seen.get(h.link);
    if (old) return void (old.seen = this.now());
    const topic = topicOf(h.title);
    this.seen.set(h.link, { ...h, topic, seen: this.now() });
    if (!topic) return;
    this.db.prepare("INSERT OR IGNORE INTO headlines VALUES (?, ?, ?, ?, ?, ?)").run(h.link, this.now(), h.at, topic.id, h.outlet, h.title);
    if (h.at !== null && h.at > this.now() - FRESH && h.at <= this.now() + AHEAD) this.d.grave({ ...h, topic });
  }

  /** The first time in a day that a subject has two outlets behind it, or that the price jumps with one. */
  private judge(): void {
    const now = this.now();
    const groups = new Map<string, { topic: Topic; news: Array<Headline & { at: number }> }>();
    for (const h of this.seen.values()) {
      if (!h.topic || h.at === null || h.at > now + AHEAD || h.at <= now - TOGETHER) continue;
      const g = groups.get(h.topic.id) ?? { topic: h.topic, news: [] };
      g.news.push({ outlet: h.outlet, title: h.title, link: h.link, at: h.at });
      groups.set(h.topic.id, g);
    }
    for (const { topic, news } of groups.values()) {
      const today = this.today();
      if (today.length >= MOST) return;
      news.sort((a, b) => a.at - b.at);
      if (news.at(-1)!.at <= now - FRESH) continue;
      const last = today.find((a) => a.topic === topic.id);
      if (last && now - last.at < AGAIN) continue;
      const sources = news.filter((h, i) => news.findIndex((x) => x.outlet === h.outlet) === i).slice(0, 4);
      const jumped = topic.markets.find((m) => Math.abs(this.d.move(m) ?? 0) >= JUMP[m]);
      if (!jumped && (last || sources.length < 2)) continue;
      const who = sources.length > 1 ? `${list(sources.map((s) => s.outlet))} deram a notícia` : "Uma fonte";
      this.alarm({
        at: now, until: now + PAUSE, topic: topic.id, name: topic.name, markets: topic.markets, sources,
        why: jumped ? `${who}, e o ${NAME[jumped]} andou ${pct(this.d.move(jumped)!)} em 10 minutos.` : `${who}.`,
      });
    }
  }

  private alarm(a: Kept): void {
    const prices = Object.fromEntries(MARKETS.flatMap((m) => { const p = this.d.price(m); return p === null ? [] : [[m, p]]; }));
    this.db.prepare("INSERT INTO alerts (at, body, prices) VALUES (?, ?, ?)").run(a.at, JSON.stringify(a), JSON.stringify(prices));
    this.read();
    const date = b3Date(a.at);
    const day = new Date(`${date}T12:00:00Z`).getUTCDay();
    if (day === 0 || day === 6 || a.at < b3Time(date, "08:00") || a.at > b3Time(date, "18:30")) return;
    this.d.tell({ title: `Notícia: ${a.name}`, message: `${a.sources.map((s) => `${s.title} (${s.outlet})`).join("\n")}\nAs abelhas não entram no ${list(a.markets.map((m) => NAME[m]))} por 15 minutos.`, urgent: true });
  }

  private measure(): void {
    const now = this.now();
    if (!this.alerts.some((a) => a.after === null && now >= a.until)) return;
    for (const r of this.rows().filter((x) => x.after === null)) {
      const { until } = JSON.parse(r.body) as Kept;
      if (now < until) continue;
      const before = JSON.parse(r.prices) as Partial<Record<Market, number>>;
      const after: Partial<Record<Market, number>> = {};
      for (const m of MARKETS) {
        const [a, b] = [before[m], now <= until + LATE ? this.d.price(m) : null];
        if (a && b !== null) after[m] = b / a - 1;
      }
      this.db.prepare("UPDATE alerts SET after = ? WHERE id = ? AND after IS NULL").run(JSON.stringify(after), r.id);
    }
    this.read();
  }

  /** The last few are enough: the ones of today are among them. */
  private rows = () => this.db.prepare("SELECT id, body, prices, after FROM alerts ORDER BY at DESC, id DESC LIMIT 20").all() as unknown as Row[];
  private read(): void {
    this.alerts = this.rows().map(alertOf);
  }
  /** All of them, the oldest first. */
  past(): Alert[] {
    const rows = this.db.prepare("SELECT id, body, prices, after FROM alerts ORDER BY at, id").all() as unknown as Row[];
    return rows.map(alertOf);
  }
  private today(): Alert[] {
    const date = b3Date(this.now());
    return this.alerts.filter((a) => b3Date(a.at) === date);
  }

  /** What keeps the bees of a market out at a time. */
  pause(at: number, market: Market): { name: string; until: number } | null {
    const a = this.alerts.find((x) => at >= x.at && at < x.until && x.markets.includes(market));
    return a ? { name: a.name, until: a.until } : null;
  }

  view(): RoomView {
    const now = this.now();
    const news = [...this.seen.values()].filter((h) => h.at === null || (h.at <= now + AHEAD && h.at > now - KEEP)).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
    const source = ({ outlet, title, link, at }: Headline): Source => ({ outlet, title, link, at });
    return {
      alert: this.alerts.find((a) => now >= a.at && now < a.until) ?? null,
      today: this.today(),
      headlines: news.flatMap((h) => (h.topic ? [{ ...source(h), topic: h.topic.name }] : [])).slice(0, SHOWN),
      latest: news.filter((h) => !h.topic && h.at !== null).slice(0, LATEST).map(source),
      checkedAt: this.checkedAt,
      silent: [...this.silent],
      finnhub: this.d.key() ? this.finnhub : null,
    };
  }

  stop(): void {
    this.stopped = true;
    this.db.close();
  }
}
