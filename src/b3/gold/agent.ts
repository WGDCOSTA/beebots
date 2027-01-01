// The gold specialist: follows its two rules with made-up money, in the owner's reais. It reads the public prices of OKX's
// gold contract, which needs no account and follows spot gold within a few dollars. It cannot send an order anywhere.
import { DatabaseSync } from "node:sqlite";
import { DEFAULTS, PAUSED, type Limits } from "../controls.js";
import type { Candle } from "../indicators/calc.js";
import type { Deal } from "../fx-metrics.js";
import { askOkx } from "../okx.js";
import { BAR_MS, COST, play, RULES, sessionOf, type Bar, type Exit, type GoldDay, type GoldTrade, type RuleId } from "./rules.js";

/** In reais. Only the owner changes them. */
export const LIMITS = { risk: DEFAULTS.risk, day: DEFAULTS.day };
/** Nobody should act on a signal older than this. */
const LATE_MS = 60_000;
const GOLD = "XAU-USDT-SWAP";
const PAGE = 300;
const HISTORY_MS = 50 * 86_400_000;
const PAUSE_MS = 150;
/** After a candle closes, for it to be there to read. */
const SETTLE_MS = 2_000;
const RETRY_MS = 15_000;
const PRICE_MS = 5_000;
/** Silver is only for the margin in the calculator. */
const SILVER = "XAG-USDT-SWAP";
const SILVER_MS = 60_000;
const SILVER_STALE_MS = 5 * 60_000;
/** One-minute candles are only asked for while somebody looks at them. */
const MINUTES_MS = 10_000;
const STALE_MS = 60_000;
const RATE_MS = 10 * 60_000;
const RATE_STALE_MS = 86_400_000;
const LAST = 10;

interface Decision {
  rule: RuleId;
  trade: Omit<GoldTrade, "exit">;
  seenAt: number;
  skipped: string | null;
  /** Troy ounces: a hundredth of a standard lot each. */
  ounces: number;
  /** Reais a dollar when it went in. */
  rate: number;
}
/** "sem dados": the program was off for so long that its end cannot be worked out. It does not count. */
type Result = Omit<Exit, "why"> & { why: Exit["why"] | "sem dados"; reais: number };
interface Row extends Decision {
  result: Result | null;
}

export interface GoldTradeView {
  date: string;
  signalAt: number;
  side: 1 | -1;
  entry: number;
  stop: number;
  ounces: number;
  rate: number;
  skipped: string | null;
  /** If the stop is hit, in reais with costs. */
  atStop: number;
  result: Result | null;
}
interface Account {
  balance: number;
  trades: number;
  wins: number;
  fall: number;
}
export interface GoldBeeView {
  rule: RuleId;
  name: string;
  position: (GoldTradeView & { now: number | null }) | null;
  /** Why it is not looking for a trade now. */
  waiting: string | null;
  retired: boolean;
  account: Account;
  last: GoldTradeView[];
}
export interface GoldView extends Account {
  bees: GoldBeeView[];
  price: number | null;
  /** The price of silver, for the calculator. */
  silver: number | null;
  rate: number | null;
  day: GoldDay | null;
  /** Why there is no live price. */
  gray: string | null;
  error: string | null;
  today: number;
  room: number;
  since: number | null;
  limits: typeof LIMITS;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS bars (ts INTEGER PRIMARY KEY, o REAL NOT NULL, h REAL NOT NULL, l REAL NOT NULL, c REAL NOT NULL);
CREATE TABLE IF NOT EXISTS decisions (rule TEXT NOT NULL, signal_at INTEGER NOT NULL, body TEXT NOT NULL, result TEXT, PRIMARY KEY (rule, signal_at));
CREATE TABLE IF NOT EXISTS started (id INTEGER PRIMARY KEY CHECK (id = 1), at INTEGER NOT NULL);
`;

interface Deps {
  path: string;
  fetch: typeof fetch;
  /** What the owner chose on the panel. */
  limits?(): Limits;
  paused?(rule: RuleId): boolean;
  /** The news that keeps it out at a time. */
  pause(at: number): { name: string } | null;
  now?: () => number;
  log: (s: string) => void;
  sleep?: (ms: number) => Promise<void>;
}

const viewOf = ({ trade: t, ounces, rate, skipped, result }: Row): GoldTradeView => ({
  date: t.date,
  signalAt: t.signalAt,
  side: t.side,
  entry: t.entry,
  stop: t.entry - t.side * t.risk,
  ounces,
  rate,
  skipped,
  atStop: -(t.risk + COST) * ounces * rate,
  result,
});

function accountOf(rows: Row[]): Account {
  const a = { balance: 0, trades: 0, wins: 0, fall: 0 };
  let peak = 0;
  for (const { result } of rows.filter(ended).sort((x, y) => x.result!.at - y.result!.at)) {
    a.balance += result!.reais;
    a.trades++;
    if (result!.reais > 0) a.wins++;
    peak = Math.max(peak, a.balance);
    a.fall = Math.max(a.fall, peak - a.balance);
  }
  return a;
}

const ended = (r: Row) => r.result !== null && r.result.why !== "sem dados";

/** The worst fall of a rule, in risks, whatever the size of each trade. */
function fallOf(rows: Row[]): number {
  let [sum, peak, fall] = [0, 0, 0];
  for (const r of rows) {
    if (!ended(r)) continue;
    sum += (r.result!.gross - COST) / r.trade.risk;
    peak = Math.max(peak, sum);
    fall = Math.max(fall, peak - sum);
  }
  return fall;
}

export class GoldAgent {
  private db: DatabaseSync;
  private now: () => number;
  private sleep: (ms: number) => Promise<void>;
  private price: { value: number; at: number } | null = null;
  private silver: { value: number | null; at: number } | null = null;
  private rate: { value: number; at: number } | null = null;
  private days = new Map<RuleId, GoldDay | null>();
  private error: string | null = null;
  private busy = false;
  private nextBars = 0;
  private nextPrice = 0;
  private stopped = false;
  private minutes: { at: number; got: Promise<Candle[]> } | null = null;

  constructor(private d: Deps) {
    this.db = new DatabaseSync(d.path);
    this.db.exec(`PRAGMA busy_timeout = 2000; PRAGMA journal_mode = WAL; ${SCHEMA}`);
    this.now = d.now ?? Date.now;
    this.sleep = d.sleep ?? ((ms) => new Promise((ok) => setTimeout(ok, ms)));
  }

  /** Called every second: asks for what is due, and never twice at once. */
  tick(): void {
    const now = this.now();
    if (this.busy || now < Math.min(this.nextBars, this.nextPrice)) return;
    // The last candle of the day ends after the market does.
    if (!sessionOf(now) && !sessionOf(now - 10 * 60_000)) return;
    void (now >= this.nextBars ? this.refresh() : this.quote());
  }

  /** Brings the candles, plays the rules over them and acts on what is new. */
  async refresh(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.bringRate();
      const forming = await this.bringBars();
      await this.bringPrice();
      await this.bringSilver();
      if (this.stopped) return;
      this.act(forming);
      this.error = null;
      const now = this.now();
      // Without the candle that is forming there is no entry yet.
      this.nextBars = forming ? Math.floor(now / BAR_MS) * BAR_MS + BAR_MS + SETTLE_MS : now + SETTLE_MS;
    } catch (err) {
      this.failed(err);
      this.nextBars = this.now() + RETRY_MS;
    } finally {
      this.busy = false;
    }
  }

  private async quote(): Promise<void> {
    this.busy = true;
    try {
      await this.bringPrice();
      await this.bringSilver();
    } catch {
      // The candles, or an old price, will tell.
    } finally {
      this.nextPrice = this.now() + PRICE_MS;
      this.busy = false;
    }
  }

  private failed(err: unknown): void {
    if (this.stopped) return;
    if (!this.error) this.d.log(`ouro: ${err instanceof Error ? err.message : String(err)}`);
    this.error = "Sem a cotação do ouro: a OKX não respondeu. O programa tenta de novo sozinho.";
  }

  private async bringRate(): Promise<void> {
    if (this.rate && this.now() - this.rate.at < RATE_MS) return;
    try {
      const value = Number((await askOkx<{ idxPx: string }>(this.d.fetch, "index-tickers?instId=USDT-BRL"))[0]?.idxPx);
      if (value > 0) this.rate = { value, at: this.now() };
    } catch {
      // The last one is good for a day.
    }
  }
  private dollar(): number | null {
    return this.rate && this.now() - this.rate.at < RATE_STALE_MS ? this.rate.value : null;
  }

  private async bringPrice(): Promise<void> {
    const t = (await askOkx<{ last: string; ts: string }>(this.d.fetch, `ticker?instId=${GOLD}`))[0];
    if (t && Number(t.last) > 0) this.price = { value: Number(t.last), at: Number(t.ts) };
    this.nextPrice = this.now() + PRICE_MS;
  }

  private async bringSilver(): Promise<void> {
    if (this.silver && this.now() - this.silver.at < SILVER_MS) return;
    this.silver = { value: null, at: this.now() };
    try {
      const last = Number((await askOkx<{ last: string }>(this.d.fetch, `ticker?instId=${SILVER}`))[0]?.last);
      if (last > 0) this.silver.value = last;
    } catch {
      // The calculator goes without the margin.
    }
  }

  /** Stores the closed candles since the last one here, all or none. Returns the one still forming. */
  private async bringBars(): Promise<Bar | null> {
    const { last } = this.db.prepare("SELECT max(ts) AS last FROM bars").get() as { last: number | null };
    const from = Math.max(last ?? 0, this.now() - HISTORY_MS);
    const got: Bar[] = [];
    let forming: Bar | null = null;
    for (let before: number | null = null; ; ) {
      const rows: string[][] = await askOkx<string[]>(this.d.fetch, before === null ? `candles?instId=${GOLD}&bar=5m&limit=${PAGE}` : `history-candles?instId=${GOLD}&bar=5m&limit=${PAGE}&after=${before}`);
      for (const r of rows) {
        const [ts, o, h, l, c] = r.slice(0, 5).map(Number) as [number, number, number, number, number];
        if (![ts, o, h, l, c].every((x) => x > 0)) throw new Error("a OKX mandou um candle inválido");
        if (r[8] === "1") got.push({ ts, o, h, l, c });
        else forming = { ts, o, h, l, c };
      }
      const oldest = Number(rows.at(-1)?.[0]);
      if (!rows.length || oldest <= from) break;
      before = oldest;
      await this.sleep(PAUSE_MS);
      if (this.stopped) return null;
    }
    const add = this.db.prepare("INSERT OR IGNORE INTO bars VALUES (?, ?, ?, ?, ?)");
    this.db.exec("BEGIN");
    try {
      for (const b of got) if (sessionOf(b.ts)) add.run(b.ts, b.o, b.h, b.l, b.c);
      this.db.prepare("DELETE FROM bars WHERE ts < ?").run(this.now() - HISTORY_MS);
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
    return forming;
  }

  private rows(rule?: RuleId): Row[] {
    const all = this.db.prepare("SELECT body, result FROM decisions WHERE ?1 IS NULL OR rule = ?1 ORDER BY signal_at, rule").all(rule ?? null) as Array<{ body: string; result: string | null }>;
    return all.map((r) => ({ ...(JSON.parse(r.body) as Decision), result: r.result ? (JSON.parse(r.result) as Result) : null }));
  }
  private since(): number | null {
    return (this.db.prepare("SELECT at FROM started").get() as { at: number } | undefined)?.at ?? null;
  }

  private act(forming: Bar | null): void {
    const now = this.now();
    this.db.prepare("INSERT OR IGNORE INTO started VALUES (1, ?)").run(now);
    const since = this.since()!;
    const bars = this.db.prepare("SELECT ts, o, h, l, c FROM bars ORDER BY ts").all() as unknown as Bar[];
    const all = forming ? [...bars, forming] : bars;
    const played = RULES.map((r) => ({ rule: r.id, ...play(all, r.id, bars.length) }));
    // Exits first: they free the day's risk.
    for (const p of played) {
      this.days.set(p.rule, p.day);
      for (const row of this.rows(p.rule)) {
        if (row.result || row.skipped) continue;
        const { signalAt, date, entry } = row.trade;
        const found = p.trades.find((t) => t.signalAt === signalAt);
        const lost = !found && p.day && p.day.date !== date;
        if (!found?.exit && !lost) continue;
        const result: Result = found?.exit ? { ...found.exit, reais: (found.exit.gross - COST) * row.ounces * row.rate } : { at: signalAt, price: entry, gross: 0, why: "sem dados", reais: 0 };
        this.db.prepare("UPDATE decisions SET result = ? WHERE rule = ? AND signal_at = ? AND result IS NULL").run(JSON.stringify(result), p.rule, row.trade.signalAt);
      }
    }
    for (const p of played)
      for (const { date, signalAt, side, level, entry, risk } of p.trades) {
        const trade = { date, signalAt, side, level, entry, risk };
        if (trade.signalAt < since || this.db.prepare("SELECT 1 FROM decisions WHERE rule = ? AND signal_at = ?").get(p.rule, trade.signalAt)) continue;
        const size = this.size(p.rule, trade, now);
        const d: Decision = { rule: p.rule, trade, seenAt: now, skipped: typeof size === "string" ? size : null, ounces: typeof size === "string" ? 0 : size, rate: this.dollar() ?? 0 };
        this.db.prepare("INSERT INTO decisions (rule, signal_at, body) VALUES (?, ?, ?)").run(p.rule, trade.signalAt, JSON.stringify(d));
      }
  }

  private limits = () => ({ ...LIMITS, ...this.d.limits?.() });

  /** Whole ounces, or why it stays out. */
  private size(rule: RuleId, t: Omit<GoldTrade, "exit">, now: number): number | string {
    if (now - t.signalAt > LATE_MS) return "atrasado";
    if (this.retired(rule)) return "regra aposentada";
    if (this.d.paused?.(rule)) return PAUSED;
    const news = this.d.pause(now);
    if (news) return `notícia: ${news.name}`;
    const rate = this.dollar();
    if (rate === null) return "sem cotação do dólar";
    const loss = (t.risk + COST) * rate;
    const ounces = Math.floor(this.limits().risk / loss);
    if (!ounces) return "stop grande demais para o limite";
    return ounces * loss > this.room(t.date) ? "limite de perda do dia" : ounces;
  }

  private retired(rule: RuleId): boolean {
    return fallOf(this.rows(rule)) > RULES.find((r) => r.id === rule)!.fall;
  }
  private today(date: string | null): number {
    return this.rows().reduce((sum, r) => sum + (r.result && r.trade.date === date ? r.result.reais : 0), 0);
  }
  /** What can still be lost today, with every open position at its stop. */
  private room(date: string | null): number {
    const risk = this.rows().reduce((sum, r) => sum + (r.skipped || r.result ? 0 : -viewOf(r).atStop), 0);
    return Math.max(0, this.limits().day + this.today(date) - risk);
  }

  /** For the page of indicators: the stored candles, or the last few hours in minutes. OKX's volume is not the market's. */
  async candles(minutes: 1 | 5): Promise<Candle[]> {
    if (minutes === 5) return (this.db.prepare("SELECT ts, o, h, l, c FROM bars ORDER BY ts").all() as unknown as Bar[]).map((b) => ({ ...b, vol: 0 }));
    const now = this.now();
    if (!this.minutes || now - this.minutes.at >= MINUTES_MS) {
      const got = askOkx<string[]>(this.d.fetch, `candles?instId=${GOLD}&bar=1m&limit=${PAGE}`).then((rows) =>
        rows.flatMap((r) => {
          const [ts, o, h, l, c] = r.slice(0, 5).map(Number) as [number, number, number, number, number];
          return r[8] === "1" && sessionOf(ts) ? [{ ts, o, h, l, c, vol: 0 }] : [];
        }).reverse(),
      );
      const asked = (this.minutes = { at: now, got });
      got.catch(() => {
        if (this.minutes === asked) this.minutes = null;
      });
    }
    return this.minutes.got;
  }

  private fresh(): number | null {
    return this.price && this.now() - this.price.at < STALE_MS ? this.price.value : null;
  }
  /** What an open trade would give now, in reais with costs. */
  private floating(r: Row): number | null {
    const price = sessionOf(this.now()) ? this.fresh() : null;
    return price === null ? null : (r.trade.side * (price - r.trade.entry) - COST) * r.ounces * r.rate;
  }

  /** Every decision so far, for the owner's panel. */
  deals(): Deal[] {
    return this.rows().map((r): Deal => {
      const v = viewOf(r);
      return { bee: r.rule, market: "XAUUSD", signalAt: v.signalAt, side: v.side, entry: v.entry, stop: v.stop, lots: r.ounces / 100, cost: COST * r.ounces * r.rate, atStop: v.atStop, skipped: r.skipped, now: r.skipped || r.result ? null : this.floating(r), result: r.result && { at: r.result.at, price: r.result.price, why: r.result.why, reais: r.result.reais, counts: ended(r) } };
    });
  }
  /** Where its prices come from, and how old they are. */
  feeds() {
    const { last, n } = this.db.prepare("SELECT max(ts) AS last, count(*) AS n FROM bars").get() as { last: number | null; n: number };
    return { priceAt: this.price?.at ?? null, rateAt: this.rate?.at ?? null, barAt: last, bars: n, news: this.d.pause(this.now())?.name ?? null };
  }

  view(): GoldView {
    const now = this.now();
    const session = sessionOf(now);
    const fresh = this.fresh();
    const gray = !session ? "Ouro fechado agora. Funciona de domingo à noite até sexta, com uma hora de pausa por dia." : fresh === null ? "Sem cotação do ouro agora." : null;
    const news = this.d.pause(now);
    const rows = this.rows();
    const bees = RULES.map((r): GoldBeeView => {
      const mine = rows.filter((x) => x.rule === r.id);
      const held = mine.find((x) => !x.skipped && !x.result);
      const day = this.days.get(r.id);
      const retired = fallOf(mine) > r.fall;
      const waiting = held || retired ? null : this.d.paused?.(r.id) ? PAUSED : !session || !day || day.date !== session.date ? null : !day.calm ? "ontem foi agitado, e a regra só entra depois de dia calmo" : r.within !== null && day.moved >= r.within ? "o dia já andou metade do normal" : news ? `notícia: ${news.name}` : null;
      return {
        rule: r.id,
        name: r.name,
        position: held ? { ...viewOf(held), now: this.floating(held) } : null,
        waiting,
        retired,
        account: accountOf(mine),
        last: mine.slice(-LAST).reverse().map(viewOf),
      };
    });
    const day = this.days.get(RULES[0]!.id) ?? null;
    const date = session?.date ?? null;
    return { ...accountOf(rows), bees, price: gray ? null : fresh, silver: this.silver && now - this.silver.at < SILVER_STALE_MS ? this.silver.value : null, rate: this.dollar(), day: day && day.date === date ? day : null, gray, error: this.error, today: this.today(date), room: this.room(date), since: this.since(), limits: this.limits() };
  }

  stop(): void {
    this.stopped = true;
    this.db.close();
  }
}
