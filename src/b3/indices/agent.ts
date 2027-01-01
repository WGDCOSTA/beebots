// The bee of the American and international indices: one rule of daily candles over three of them, with made-up money, in the
// owner's reais. The prices are the public ones of Yahoo's futures, about ten minutes late, which matters little to trades
// that last days. It cannot send an order anywhere.
import { DatabaseSync } from "node:sqlite";
import { DEFAULTS, PAUSED, type Limits } from "../controls.js";
import type { Deal } from "../fx-metrics.js";
import { BAR_MS, sessionOf, type Bar } from "../gold/rules.js";
import { clockHere } from "../here.js";
import type { Notice } from "../phone.js";
import { INDICES, indexOf, YEARLY, type Index, type IndexId } from "./markets.js";
import { exitOf, leaveOf, nightsBetween, readingOf, RULE, signalOf, type DayBar, type IndexExit, type IndexRuleId, type Reading } from "./rules.js";

/** Minutes since 18:00 in New York: goes in from the reopening until the exchange there opens. In the tests any of these hours did as well. */
const UNTIL = 15.5 * 60;
const EVERY_MS = 5 * 60_000;
const RETRY_MS = 30_000;
const TIMEOUT_MS = 12_000;
const DAY_MS = 86_400_000;
/** Enough for the mean of 200. */
const DAYS_MS = 420 * DAY_MS;
/** Reaches the last session, over a long weekend. */
const LAST_MS = 6 * DAY_MS;
/** Yahoo keeps sixty days of the small candles. */
const BARS_MS = 57 * DAY_MS;
/** They come ten minutes late, and then wait for the next round. */
const STALE_MS = 30 * 60_000;
/** A holiday next to a weekend. */
const RATE_STALE_MS = 5 * DAY_MS;
const NEWS_MS = 6 * 3_600_000;
const LAST = 10;
const LINE = 60;
const OUT: Record<IndexExit["why"], string> = { stop: "no stop", "média": "na volta à média de 5 dias", prazo: "por tempo, depois de 10 dias" };
const [BRL, JPY] = ["USDBRL=X", "USDJPY=X"];

interface Decision {
  market: IndexId;
  /** Whose close gave it. */
  signal: string;
  /** The session it goes in. */
  date: string;
  signalAt: number;
  side: 1 | -1;
  entry: number;
  risk: number;
  enteredAt: number;
  skipped: string | null;
  /** Contracts of one dollar, or one yen, a point. */
  lots: number;
  /** Reais for a point of one contract, when it went in. */
  point: number;
  /** In points, both ends. */
  cost: number;
}
/** "sem dados": its end cannot be worked out, and it does not count. `nights`: what they cost, in points. */
type Result = Omit<IndexExit, "why"> & { why: IndexExit["why"] | "sem dados"; reais: number; nights: number };
interface Row extends Decision {
  result: Result | null;
}
export interface IndexTradeView {
  market: IndexId;
  date: string;
  signalAt: number;
  side: 1 | -1;
  entry: number;
  stop: number;
  lots: number;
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
export interface IndexBeeView {
  rule: IndexRuleId;
  name: string;
  positions: Array<IndexTradeView & { now: number | null }>;
  retired: boolean;
  paused: boolean;
  account: Account;
  last: IndexTradeView[];
}
export interface IndexMarketView extends Pick<Index, "id" | "name" | "digits"> {
  price: number | null;
  at: number | null;
  /** From the last close, as a share. */
  change: number | null;
  /** Of the last closed session. */
  reading: Reading | null;
  /** Over the mean of 200 days: only purchases. Under it: only sales. */
  above: boolean | null;
  /** What the last close asks for: 1 to buy, -1 to sell. */
  next: 1 | 0 | -1;
  closes: number[];
}
export interface IndexView extends Account {
  bees: IndexBeeView[];
  markets: IndexMarketView[];
  /** Reais for a dollar. */
  rate: number | null;
  gray: string | null;
  error: string | null;
  today: number;
  room: number;
  since: number | null;
  limits: Pick<Limits, "risk" | "day">;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS decisions (market TEXT NOT NULL, signal TEXT NOT NULL, body TEXT NOT NULL, result TEXT, PRIMARY KEY (market, signal));
CREATE TABLE IF NOT EXISTS started (id INTEGER PRIMARY KEY CHECK (id = 1), at INTEGER NOT NULL);
`;
interface Deps {
  path: string;
  fetch: typeof fetch;
  limits?(): Limits;
  paused?(rule: IndexRuleId): boolean;
  /** The news that keeps it out at a time. */
  pause(at: number): { name: string } | null;
  tell(n: Notice): void;
  now?: () => number;
  log: (s: string) => void;
}
const fixed = (digits: number) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const priceText = (id: IndexId, x: number) => fixed(indexOf(id).digits).format(x);
const reaisText = (x: number) => `${x < 0 ? "−" : "+"}R$ ${fixed(0).format(Math.abs(x))}`;
const good = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;

const viewOf = ({ market, date, signalAt, side, entry, risk, lots, point, cost, skipped, result }: Row): IndexTradeView => ({ market, date, signalAt, side, entry, stop: entry - side * risk, lots, skipped, atStop: -(risk + cost) * point * lots, result });
const ended = (r: Row) => r.result !== null && r.result.why !== "sem dados";
const inOrder = (rows: Row[]) => rows.filter(ended).sort((a, b) => a.result!.at - b.result!.at);
const nightly = (d: Decision, to: string) => (nightsBetween(d.date, to) / 365) * (d.side > 0 ? YEARLY.buy : YEARLY.sell) * d.entry;

function accountOf(rows: Row[]): Account {
  const a = { balance: 0, trades: 0, wins: 0, fall: 0 };
  let peak = 0;
  for (const { result } of inOrder(rows)) {
    a.balance += result!.reais;
    a.trades++;
    if (result!.reais > 0) a.wins++;
    peak = Math.max(peak, a.balance);
    a.fall = Math.max(a.fall, peak - a.balance);
  }
  return a;
}
/** The worst fall of the rule, in risks, whatever the size of each trade. */
function fallOf(rows: Row[]): number {
  let [sum, peak, fall] = [0, 0, 0];
  for (const r of inOrder(rows)) {
    sum += (r.result!.gross - r.cost - r.result!.nights) / r.risk;
    peak = Math.max(peak, sum);
    fall = Math.max(fall, peak - sum);
  }
  return fall;
}

interface Yahoo {
  chart?: { result?: Array<{ meta?: Record<string, unknown>; timestamp?: number[]; indicators?: { quote?: Array<Record<"open" | "high" | "low" | "close", Array<number | null> | undefined>> } }> | null };
}
const dateNY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });

export class IndexAgent {
  private db: DatabaseSync;
  private now: () => number;
  private days = new Map<IndexId, DayBar[]>();
  private prices = new Map<string, { value: number; at: number }>();
  private error: string | null = null;
  private busy = false;
  private next = 0;
  /** Of the last round that worked. */
  private at: number | null = null;
  private stopped = false;

  constructor(private d: Deps) {
    this.db = new DatabaseSync(d.path);
    this.db.exec(`PRAGMA busy_timeout = 2000; PRAGMA journal_mode = WAL; ${SCHEMA}`);
    this.now = d.now ?? Date.now;
  }

  /** Called every second: asks for what is due, and never twice at once. */
  tick(): void {
    const now = this.now();
    // Closed, one round is enough.
    if (this.busy || now < this.next || (this.at !== null && !this.error && !sessionOf(now) && !sessionOf(this.at))) return;
    void this.refresh();
  }

  /** Brings the prices, closes what has ended and acts on what is new. */
  async refresh(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const got = await Promise.allSettled([...[BRL, JPY].map((s) => this.ask(s, "1d", 5 * DAY_MS)), ...INDICES.map((x) => this.bring(x))]);
      if (this.stopped) return;
      const failed = got.slice(2).find((r) => r.status === "rejected");
      if (failed) throw failed.reason;
      await this.act();
      this.error = null;
      this.at = this.now();
      this.next = this.at + EVERY_MS;
    } catch (err) {
      if (this.stopped) return;
      if (!this.error) this.d.log(`índices: ${err instanceof Error ? err.message : String(err)}`);
      this.error = "Sem a cotação dos índices: o Yahoo não respondeu. O programa tenta de novo sozinho.";
      this.next = this.now() + RETRY_MS;
    } finally {
      this.busy = false;
    }
  }

  /** The candles since some time ago, and the price of now on the side. */
  private async ask(symbol: string, interval: "1d" | "5m", back: number): Promise<Bar[]> {
    const now = this.now();
    const r = await this.d.fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${Math.floor((now - back) / 1000)}&period2=${Math.floor(now / 1000) + 60}&interval=${interval}`, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!r.ok) throw new Error(`o Yahoo respondeu ${r.status}`);
    const got = ((await r.json()) as Yahoo).chart?.result?.[0];
    const { regularMarketPrice: price, regularMarketTime: seconds } = got?.meta ?? {};
    if (!got || !good(price) || !good(seconds)) throw new Error(`o Yahoo mandou ${symbol} sem preço`);
    this.prices.set(symbol, { value: price, at: seconds * 1000 });
    const q = got.indicators?.quote?.[0];
    return (got.timestamp ?? []).flatMap((s, i) => {
      const [o, h, l, c] = [q?.open?.[i], q?.high?.[i], q?.low?.[i], q?.close?.[i]];
      return good(o) && good(h) && good(l) && good(c) ? [{ ts: s * 1000, o, h: Math.max(h, o, c), l: Math.min(l, o, c), c }] : [];
    });
  }

  /**
   * The closed sessions of an index. In the first hours of a session Yahoo writes it over the row of the day that has just
   * closed, so the last one is always made of its small candles.
   */
  private async bring({ id, symbol }: Index): Promise<void> {
    const running = sessionOf(this.now())?.date ?? "9999";
    const [rows, small] = [await this.ask(symbol, "1d", DAYS_MS), await this.ask(symbol, "5m", LAST_MS)];
    const byDate = new Map(rows.map(({ ts, ...b }) => [sessionOf(ts)?.date ?? dateNY.format(ts), b]));
    const days = [...byDate].map(([date, b]) => ({ date, ...b })).filter((d) => d.date < running && ![0, 6].includes(new Date(d.date).getUTCDay()));
    if (days.length < 200) throw new Error(`o Yahoo mandou só ${days.length} dias de ${symbol}`);
    const last = days.at(-1)!;
    const bars = small.filter((b) => sessionOf(b.ts)?.date === last.date);
    if (!bars.length) throw new Error(`o Yahoo não mandou os candles de ${symbol} em ${last.date}`);
    days[days.length - 1] = { date: last.date, o: bars[0]!.o, h: Math.max(...bars.map((b) => b.h)), l: Math.min(...bars.map((b) => b.l)), c: bars.at(-1)!.c };
    this.days.set(id, days);
  }

  private price(symbol: string, age = STALE_MS): { value: number; at: number } | null {
    const p = this.prices.get(symbol);
    return p && this.now() - p.at < age ? p : null;
  }
  /** Reais for one point of one contract. */
  private point(id: IndexId): number | null {
    const [usd, yen] = [this.price(BRL, RATE_STALE_MS), this.price(JPY, RATE_STALE_MS)];
    if (!usd) return null;
    return indexOf(id).currency === "USD" ? usd.value : yen && usd.value / yen.value;
  }

  private rows(): Row[] {
    const all = this.db.prepare("SELECT body, result FROM decisions ORDER BY signal, rowid").all() as Array<{ body: string; result: string | null }>;
    return all.map((r) => ({ ...(JSON.parse(r.body) as Decision), result: r.result ? (JSON.parse(r.result) as Result) : null }));
  }
  private since(): number | null {
    return (this.db.prepare("SELECT at FROM started").get() as { at: number } | undefined)?.at ?? null;
  }

  private async act(): Promise<void> {
    const now = this.now();
    this.db.prepare("INSERT OR IGNORE INTO started VALUES (1, ?)").run(now);
    // Exits first: they free the day's risk.
    for (const row of this.rows()) if (!row.result && !row.skipped) await this.settle(row, now);
    if (this.stopped) return;
    const session = sessionOf(now);
    if (!session) return;
    for (const x of INDICES) this.look(x, session, now);
  }

  private async settle(row: Row, now: number): Promise<void> {
    const back = now - row.enteredAt + DAY_MS;
    const bars = await this.ask(indexOf(row.market).symbol, "5m", Math.min(back, BARS_MS));
    if (this.stopped) return;
    const lost = back > BARS_MS && (bars[0]?.ts ?? now) > row.enteredAt;
    const exit = lost ? null : exitOf(row, bars.filter((b) => b.ts % BAR_MS === 0), leaveOf(row.signal, row.side, this.days.get(row.market)!));
    if (!exit && !lost) return;
    const nights = exit ? nightly(row, exit.date) : 0;
    const result: Result = exit ? { ...exit, nights, reais: (exit.gross - row.cost - nights) * row.point * row.lots } : { at: row.signalAt, price: row.entry, gross: 0, why: "sem dados", date: row.date, nights: 0, reais: 0 };
    this.db.prepare("UPDATE decisions SET result = ? WHERE market = ? AND signal = ? AND result IS NULL").run(JSON.stringify(result), row.market, row.signal);
    // After a time switched off it is no news.
    if (exit && now - exit.at < NEWS_MS) this.d.tell({ title: `${indexOf(row.market).name} fechou · ${reaisText(result.reais)}`, message: `${RULE.name}: saída ${OUT[exit.why]}, a ${priceText(row.market, exit.price)}. Dinheiro fictício.` });
  }

  private look(x: Index, session: { date: string; minute: number }, now: number): void {
    const reading = readingOf(this.days.get(x.id)!);
    const signal = reading && signalOf(reading);
    // Only the last session before this one counts: a hole in the prices is not a signal of today.
    if (!signal || signal.date !== lastBefore(session.date, this.days)) return;
    if (this.db.prepare("SELECT 1 FROM decisions WHERE market = ? AND signal = ?").get(x.id, signal.date)) return;
    if (this.rows().some((r) => r.market === x.id && !r.result && !r.skipped)) return;
    const signalAt = now - (now % 60_000) - session.minute * 60_000;
    const late = session.minute >= UNTIL;
    if (late && signalAt < this.since()!) return;
    const [price, point, news] = [this.price(x.symbol), this.point(x.id), this.d.pause(now)];
    // For a trade of days, an hour of waiting costs nothing.
    if (!late && (!price || !point || news)) return;
    const entry = price?.value ?? reading.close;
    const base = { market: x.id, signal: signal.date, date: session.date, signalAt, side: signal.side, entry, risk: signal.risk, enteredAt: price?.at ?? now, point: point ?? 0, cost: x.cost * entry };
    const lots = this.size(base, late);
    const d: Decision = { ...base, lots: typeof lots === "string" ? 0 : lots, skipped: typeof lots === "string" ? lots : null };
    this.db.prepare("INSERT INTO decisions (market, signal, body) VALUES (?, ?, ?)").run(x.id, signal.date, JSON.stringify(d));
    if (d.skipped) return;
    const v = viewOf({ ...d, result: null });
    this.d.tell({
      title: `${v.side > 0 ? "▲ COMPRA" : "▼ VENDA"} · ${x.name} · índices`,
      urgent: true,
      message: [
        RULE.name,
        `Entrada a mercado, perto de ${priceText(x.id, v.entry)}`,
        `Stop ${priceText(x.id, v.stop)}: ${reaisText(v.atStop)} com ${fixed(2).format(v.lots)} contrato de 1 ${x.currency === "USD" ? "dólar" : "iene"} por ponto`,
        "Sem alvo: costuma durar de 2 a 6 dias, no máximo 10",
        `Visto às ${clockHere(now)}. A abelha entrou com dinheiro fictício. Regra promissora, ainda sem prova ao vivo.`,
      ].join("\n"),
    });
  }

  private limits = () => ({ risk: DEFAULTS.risk, day: DEFAULTS.day, ...this.d.limits?.() });

  /** In contracts, or why it stays out. */
  private size(d: Omit<Decision, "lots" | "skipped">, late: boolean): number | string {
    if (late) return "atrasado";
    if (this.retired()) return "regra aposentada";
    if (this.d.paused?.(RULE.id)) return PAUSED;
    const each = (d.risk + d.cost) * d.point;
    const lots = Math.floor((100 * this.limits().risk) / each) / 100;
    if (!(lots > 0)) return "stop grande demais para o limite";
    return lots * each > this.room(d.date) ? "limite de perda do dia" : lots;
  }
  private retired = () => fallOf(this.rows()) > RULE.fall;
  private today(date: string | null): number {
    return this.rows().reduce((sum, r) => sum + (r.result && r.result.date === date ? r.result.reais : 0), 0);
  }
  /** What can still be lost today, with every open position at its stop. */
  private room(date: string | null): number {
    const risk = this.rows().reduce((sum, r) => sum + (r.skipped || r.result ? 0 : -viewOf(r).atStop), 0);
    return Math.max(0, this.limits().day + this.today(date) - risk);
  }
  /** What an open trade would give now, in reais with costs. */
  private floating(r: Row): number | null {
    const session = sessionOf(this.now());
    const price = session && this.price(indexOf(r.market).symbol);
    return price ? (r.side * (price.value - r.entry) - r.cost - nightly(r, session.date)) * r.point * r.lots : null;
  }

  /** Every decision so far, for the owner's panel. */
  deals(): Deal[] {
    return this.rows().map((r): Deal => {
      const v = viewOf(r);
      return { bee: RULE.id, market: r.market, signalAt: v.signalAt, side: v.side, entry: v.entry, stop: v.stop, lots: r.lots, cost: (r.cost + (r.result?.nights ?? 0)) * r.point * r.lots, atStop: v.atStop, skipped: r.skipped, now: r.skipped || r.result ? null : this.floating(r), result: r.result && { at: r.result.at, price: r.result.price, why: r.result.why, reais: r.result.reais, counts: ended(r) } };
    });
  }
  /** Where its prices come from, and how old they are. */
  feeds() {
    return { rateAt: this.prices.get(BRL)?.at ?? null, news: this.d.pause(this.now())?.name ?? null, markets: INDICES.map(({ id, symbol }) => ({ id, priceAt: this.prices.get(symbol)?.at ?? null, day: this.days.get(id)?.at(-1)?.date ?? null, days: this.days.get(id)?.length ?? 0 })) };
  }

  view(): IndexView {
    const session = sessionOf(this.now());
    const rows = this.rows();
    const date = session?.date ?? null;
    const priced = INDICES.some((x) => this.price(x.symbol) !== null);
    return {
      ...accountOf(rows),
      bees: [{ rule: RULE.id, name: RULE.name, positions: rows.filter((r) => !r.skipped && !r.result).map((r) => ({ ...viewOf(r), now: this.floating(r) })), retired: fallOf(rows) > RULE.fall, paused: this.d.paused?.(RULE.id) ?? false, account: accountOf(rows), last: rows.filter((r) => r.skipped || r.result).slice(-LAST).reverse().map(viewOf) }],
      markets: INDICES.map(({ id, name, digits, symbol }): IndexMarketView => {
        const [days, p] = [this.days.get(id) ?? [], this.prices.get(symbol)];
        const reading = readingOf(days);
        return { id, name, digits, price: p?.value ?? null, at: p?.at ?? null, change: p && days.length ? p.value / (session ? days.at(-1)! : (days.at(-2) ?? days.at(-1)!)).c - 1 : null, reading, above: reading && reading.close > reading.mean200, next: (reading && signalOf(reading)?.side) ?? 0, closes: days.slice(-LINE).map((d) => d.c) };
      }),
      rate: this.price(BRL, RATE_STALE_MS)?.value ?? null,
      gray: !session ? "Índices fechados agora. Os futuros funcionam de domingo à noite até sexta, com uma pausa na virada do dia de Nova York." : priced ? null : "Sem cotação dos índices agora.",
      error: this.error,
      today: this.today(date),
      room: this.room(date),
      since: this.since(),
      limits: this.limits(),
    };
  }

  stop(): void {
    this.stopped = true;
    this.db.close();
  }
}

/** The last session of any of the indices before `date`: a holiday has none. */
function lastBefore(date: string, days: ReadonlyMap<IndexId, DayBar[]>): string | null {
  const last = [...days.values()].map((d) => d.at(-1)?.date ?? "").sort().at(-1);
  return last && last < date && nightsBetween(last, date) <= 5 ? last : null;
}
