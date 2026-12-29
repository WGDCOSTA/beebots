// The forex team: two bees that follow their rules over ten pairs, with made-up money, in the owner's reais. The candles come
// from Yahoo and the spread of the moment from Swissquote, both public and without an account. It cannot send an order anywhere.
import { DEFAULTS, PAUSED, type Limits } from "../controls.js";
import { DatabaseSync } from "node:sqlite";
import type { Deal } from "../fx-metrics.js";
import { BAR_MS, sessionOf, type Bar } from "../gold/rules.js";
import { clockHere, hourAt } from "../here.js";
import type { Notice } from "../phone.js";
import { costOf, PAIRS, pairOf, reaisOfPip, sizeOf, SLIPPAGE, type AccountKind, type PairId, type Rates } from "./pairs.js";
import { exitOf, inHours, play, readingOf, ruleOf, RULES, type ForexExit, type ForexRuleId, type ForexTrade } from "./rules.js";

/** In reais. Agents never change them. In the old years four trades together lost less, and gained as much, as any number. */
export const LIMITS = { risk: DEFAULTS.risk, day: DEFAULTS.day };
/** The kind of account the owner has. */
const ACCOUNT: AccountKind = "comum";
/** Nobody should act on a signal older than this. */
const LATE_MS = 3 * 60_000;
/** Yahoo keeps sixty days of these candles. */
const HISTORY_MS = 57 * 86_400_000;
/** Candles asked for again: the last ones may have come with holes. */
const AGAIN_MS = 3 * 3_600_000;
const SETTLE_MS = 4_000;
const RETRY_MS = 20_000;
const QUOTES_MS = 60_000;
/** Longer than the wait between two rounds. */
const STALE_MS = 7 * 60_000;
const QUOTE_STALE_MS = 2 * 60_000;
/** A holiday next to a weekend. */
const RATE_STALE_MS = 5 * 86_400_000;
const LOST_MS = 4 * 86_400_000;
const TIMEOUT_MS = 12_000;
const AT_ONCE = 5;
/** A spread this many times the usual one is not worth paying. */
const TOO_WIDE = 2;
const NEWS_MS = 3_600_000;
const LAST = 10;
const BRL = "USDBRL";

interface Decision {
  rule: ForexRuleId;
  pair: PairId;
  trade: ForexTrade;
  seenAt: number;
  skipped: string | null;
  lots: number;
  /** One pip of 0.01 lot when it went in, in reais. */
  pip: number;
  /** In pips, both ends. */
  cost: number;
  /** In pips, of the moment. */
  spread: number | null;
}
/** "sem dados": its end cannot be worked out, and it does not count. */
type Result = Omit<ForexExit, "why"> & { why: ForexExit["why"] | "sem dados"; reais: number };
interface Row extends Decision {
  result: Result | null;
}

export interface ForexTradeView {
  pair: PairId;
  date: string;
  signalAt: number;
  side: 1 | -1;
  entry: number;
  stop: number;
  /** In pips. */
  risk: number;
  lots: number;
  cost: number;
  spread: number | null;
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
export interface ForexBeeView {
  rule: ForexRuleId;
  name: string;
  positions: Array<ForexTradeView & { now: number | null }>;
  retired: boolean;
  paused: boolean;
  account: Account;
  last: ForexTradeView[];
}
export interface ForexPairView {
  id: PairId;
  price: number | null;
  /** Of the moment, in pips. */
  spread: number | null;
  usualSpread: number;
  /** The usual range of a day, in pips. */
  usual: number | null;
  /** By rule. 1 or -1: as far as it needs to go in, above or below. */
  stretch: Partial<Record<ForexRuleId, number>>;
}
export interface ForexView extends Account {
  bees: ForexBeeView[];
  pairs: ForexPairView[];
  rates: Rates;
  /** Whether the bees can go in now, and when that changes. */
  window: { on: boolean; at: number };
  gray: string | null;
  error: string | null;
  today: number;
  room: number;
  since: number | null;
  limits: typeof LIMITS;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS bars (pair TEXT NOT NULL, ts INTEGER NOT NULL, o REAL NOT NULL, h REAL NOT NULL, l REAL NOT NULL, c REAL NOT NULL, PRIMARY KEY (pair, ts)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS decisions (rule TEXT NOT NULL, pair TEXT NOT NULL, signal_at INTEGER NOT NULL, body TEXT NOT NULL, result TEXT, PRIMARY KEY (rule, pair, signal_at));
CREATE TABLE IF NOT EXISTS started (id INTEGER PRIMARY KEY CHECK (id = 1), at INTEGER NOT NULL);
`;

interface Deps {
  path: string;
  fetch: typeof fetch;
  /** What the owner chose on the panel. */
  limits?(): Limits;
  paused?(rule: ForexRuleId): boolean;
  /** The news that keeps it out at a time. */
  pause(at: number): { name: string } | null;
  tell(n: Notice): void;
  now?: () => number;
  log: (s: string) => void;
}

const fixed = (digits: number) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const [one, two, whole] = [fixed(1), fixed(2), fixed(0)];
const priceText = (pair: PairId, x: number) => fixed(pair.endsWith("JPY") ? 3 : 5).format(x);
const reaisText = (x: number) => `${x < 0 ? "−" : "+"}R$ ${whole.format(Math.abs(x))}`;

const viewOf = ({ pair, trade: t, lots, pip, cost, spread, skipped, result }: Row): ForexTradeView => {
  const risk = t.risk / pairOf(pair).pip;
  return { pair, date: t.date, signalAt: t.signalAt, side: t.side, entry: t.entry, stop: t.entry - t.side * t.risk, risk, lots, cost, spread, skipped, atStop: -(risk + cost) * pip * lots * 100, result };
};
const reaisOf = (d: Decision, gross: number) => (gross / pairOf(d.pair).pip - d.cost) * d.pip * d.lots * 100;
const ended = (r: Row) => r.result !== null && r.result.why !== "sem dados";
const inOrder = (rows: Row[]) => rows.filter(ended).sort((a, b) => a.result!.at - b.result!.at);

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
/** The worst fall of a rule, in risks, whatever the size of each trade. */
function fallOf(rows: Row[]): number {
  let [sum, peak, fall] = [0, 0, 0];
  for (const r of inOrder(rows)) {
    sum += (r.result!.gross - r.cost * pairOf(r.pair).pip) / r.trade.risk;
    peak = Math.max(peak, sum);
    fall = Math.max(fall, peak - sum);
  }
  return fall;
}

const good = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;
interface Yahoo {
  chart?: { result?: Array<{ meta?: Record<string, unknown>; timestamp?: number[]; indicators?: { quote?: Array<Record<"open" | "high" | "low" | "close", Array<number | null> | undefined>> } }> | null };
}
type Swissquote = Array<{ ts?: number; spreadProfilePrices?: Array<{ spreadProfile?: string; bid?: number; ask?: number }> }>;

export class ForexAgent {
  private db: DatabaseSync;
  private now: () => number;
  private prices = new Map<string, { value: number; at: number }>();
  private spreads = new Map<PairId, { value: number; at: number }>();
  private readings = new Map<PairId, { date: string; usual: number; stretch: ForexPairView["stretch"] }>();
  private error: string | null = null;
  private busy = false;
  private asking = false;
  private nextBars = 0;
  private nextQuotes = 0;
  private stopped = false;
  private turn: { on: boolean; at: number } | null = null;

  constructor(private d: Deps) {
    this.db = new DatabaseSync(d.path);
    this.db.exec(`PRAGMA busy_timeout = 2000; PRAGMA journal_mode = WAL; ${SCHEMA}`);
    this.now = d.now ?? Date.now;
  }

  /** Called every second: asks for what is due, and never twice at once. */
  tick(): void {
    const now = this.now();
    // The last candle of the day ends after the market does. Closed, one round is enough for the sizes in reais.
    if (!sessionOf(now) && !sessionOf(now - 10 * 60_000) && this.prices.has(BRL)) return;
    if (!this.busy && now >= this.nextBars) void this.refresh();
    if (!this.asking && now >= this.nextQuotes) void this.quotes();
  }

  /** Brings the candles, plays the rules over them and acts on what is new. */
  async refresh(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const jobs = [BRL, ...PAIRS.map((p) => p.id)];
      const failures: unknown[] = [];
      for (let i = 0; i < jobs.length; i += AT_ONCE)
        await Promise.all(
          jobs.slice(i, i + AT_ONCE).map((s) =>
            this.bring(s).catch((err: unknown) => {
              failures.push(err);
            }),
          ),
        );
      if (this.stopped) return;
      if (failures.length === jobs.length) throw failures[0];
      await this.act();
      this.error = null;
      this.nextBars = (Math.floor(this.now() / BAR_MS) + 1) * BAR_MS + SETTLE_MS;
    } catch (err) {
      if (this.stopped) return;
      if (!this.error) this.d.log(`forex: ${err instanceof Error ? err.message : String(err)}`);
      this.error = "Sem a cotação das moedas: o Yahoo não respondeu. O programa tenta de novo sozinho.";
      this.nextBars = this.now() + RETRY_MS;
    } finally {
      this.busy = false;
    }
  }

  /** The spreads of the moment, for the page. */
  async quotes(): Promise<void> {
    if (this.asking) return;
    this.asking = true;
    try {
      for (const { id } of PAIRS) {
        if (this.stopped) return;
        await this.askSpread(id);
      }
    } finally {
      this.nextQuotes = this.now() + QUOTES_MS;
      this.asking = false;
    }
  }

  private async askSpread(id: PairId): Promise<void> {
    try {
      const r = await this.d.fetch(`https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/${id.slice(0, 3)}/${id.slice(3)}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!r.ok) return;
      const servers = (await r.json()) as Swissquote;
      const latest = [...servers].sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0))[0];
      // The offers to big clients are no guide to what a small one pays.
      const offers = latest?.spreadProfilePrices ?? [];
      const offer = offers.find((p) => p.spreadProfile === "standard") ?? offers.find((p) => p.spreadProfile === "premium");
      if (good(latest?.ts) && good(offer?.bid) && good(offer?.ask) && offer.ask >= offer.bid) this.spreads.set(id, { value: Math.round((100 * (offer.ask - offer.bid)) / pairOf(id).pip) / 100, at: latest.ts });
    } catch {
      // The usual spread stands in.
    }
  }
  private spread(id: PairId): number | null {
    const s = this.spreads.get(id);
    return s && this.now() - s.at < QUOTE_STALE_MS ? s.value : null;
  }

  /** The closed candles since the last one here, and the price now. */
  private async bring(symbol: string): Promise<void> {
    const now = this.now();
    const pair = symbol === BRL ? null : symbol;
    const { last } = this.db.prepare("SELECT max(ts) AS last FROM bars WHERE pair = ?").get(symbol) as { last: number | null };
    const from = pair ? Math.max(now - HISTORY_MS, (last ?? 0) - AGAIN_MS) : now - 86_400_000;
    const r = await this.d.fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}=X?period1=${Math.floor(from / 1000)}&period2=${Math.floor(now / 1000) + 60}&interval=5m`, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!r.ok) throw new Error(`o Yahoo respondeu ${r.status}`);
    const got = ((await r.json()) as Yahoo).chart?.result?.[0];
    const { regularMarketPrice: price, regularMarketTime: seconds } = got?.meta ?? {};
    if (!got || !good(price) || !good(seconds)) throw new Error(`o Yahoo mandou ${symbol} sem preço`);
    if (this.stopped) return;
    const q = got.indicators?.quote?.[0];
    const add = this.db.prepare("INSERT OR REPLACE INTO bars VALUES (?, ?, ?, ?, ?, ?)");
    let bars = 0;
    this.db.exec("BEGIN");
    try {
      if (pair)
        for (const [i, s] of (got.timestamp ?? []).entries()) {
          const [ts, o, h, l, c] = [s * 1000, q?.open?.[i], q?.high?.[i], q?.low?.[i], q?.close?.[i]];
          bars++;
          // The one that is forming has the time of its last price, and holes come empty.
          if (ts % BAR_MS || ts + BAR_MS > now || !good(o) || !good(h) || !good(l) || !good(c) || !sessionOf(ts)) continue;
          add.run(symbol, ts, o, Math.max(h, o, c), Math.min(l, o, c), c);
        }
      this.db.prepare("DELETE FROM bars WHERE pair = ? AND ts < ?").run(symbol, now - HISTORY_MS);
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
    if (!pair || bars) this.prices.set(symbol, { value: price, at: seconds * 1000 });
  }

  private barsOf(pair: PairId): Bar[] {
    return this.db.prepare("SELECT ts, o, h, l, c FROM bars WHERE pair = ? ORDER BY ts").all(pair) as unknown as Bar[];
  }
  private price(symbol: string, age = STALE_MS): number | null {
    const p = this.prices.get(symbol);
    return p && this.now() - p.at < age ? p.value : null;
  }
  private rates(): Rates {
    const usd = this.price(BRL, RATE_STALE_MS);
    if (!usd) return {};
    const per = (id: PairId, turned: boolean) => {
      const p = this.price(id, RATE_STALE_MS);
      return p === null ? undefined : turned ? usd / p : usd * p;
    };
    return { USD: usd, JPY: per("USDJPY", true), CAD: per("USDCAD", true), CHF: per("USDCHF", true), GBP: per("GBPUSD", false), EUR: per("EURUSD", false), AUD: per("AUDUSD", false), NZD: per("NZDUSD", false) };
  }

  private rows(rule?: ForexRuleId): Row[] {
    const all = this.db.prepare("SELECT body, result FROM decisions WHERE ?1 IS NULL OR rule = ?1 ORDER BY signal_at, rowid").all(rule ?? null) as Array<{ body: string; result: string | null }>;
    return all.map((r) => ({ ...(JSON.parse(r.body) as Decision), result: r.result ? (JSON.parse(r.result) as Result) : null }));
  }
  private since(): number | null {
    return (this.db.prepare("SELECT at FROM started").get() as { at: number } | undefined)?.at ?? null;
  }

  private async act(): Promise<void> {
    const now = this.now();
    this.db.prepare("INSERT OR IGNORE INTO started VALUES (1, ?)").run(now);
    const since = this.since()!;
    const bars = new Map(PAIRS.map((p) => [p.id, this.barsOf(p.id)]));
    // Exits first: they free the day's risk.
    for (const row of this.rows()) if (!row.result && !row.skipped) this.settle(row, bars.get(row.pair)!, now);
    for (const { id: pair } of PAIRS) {
      const mine = bars.get(pair)!;
      const stretch: ForexPairView["stretch"] = {};
      for (const { id: rule } of RULES) {
        const r = readingOf(mine, rule);
        if (!r) continue;
        stretch[rule] = r.stretch;
        this.readings.set(pair, { date: r.date, usual: r.usual, stretch });
      }
      for (const { id: rule } of RULES) {
        const held = this.rows(rule).some((r) => r.pair === pair && !r.result && !r.skipped);
        for (const { date, signalAt, side, entry, risk } of play(mine, rule).trades) {
          const trade = { date, signalAt, side, entry, risk };
          if (held || trade.signalAt < since || this.db.prepare("SELECT 1 FROM decisions WHERE rule = ? AND pair = ? AND signal_at = ?").get(rule, pair, trade.signalAt)) continue;
          if (now - trade.signalAt <= LATE_MS) await this.askSpread(pair);
          if (this.stopped) return;
          this.decide(rule, pair, trade);
        }
      }
    }
  }

  private settle(row: Row, bars: Bar[], now: number): void {
    const { trade, rule, pair } = row;
    const exit = exitOf(trade, bars);
    if (!exit && now - trade.signalAt < LOST_MS) return;
    const result: Result = exit ? { ...exit, reais: reaisOf(row, exit.gross) } : { at: trade.signalAt, price: trade.entry, gross: 0, why: "sem dados", reais: 0 };
    this.db.prepare("UPDATE decisions SET result = ? WHERE rule = ? AND pair = ? AND signal_at = ? AND result IS NULL").run(JSON.stringify(result), rule, pair, trade.signalAt);
    // After a time switched off it is no news.
    if (exit && now - exit.at < NEWS_MS) this.d.tell({ title: `${pair} fechou · ${reaisText(result.reais)}`, message: `${ruleOf(rule).name}: saída no ${exit.why}, a ${priceText(pair, exit.price)}. Dinheiro fictício.` });
  }

  private decide(rule: ForexRuleId, pair: PairId, found: ForexTrade): void {
    const now = this.now();
    // Who follows it pays the price of now, not that of the candle.
    const price = this.price(pair);
    const trade = now - found.signalAt <= LATE_MS && price !== null ? { ...found, entry: price } : found;
    const spread = this.spread(pair);
    const usual = pairOf(pair).spread[ACCOUNT];
    const cost = Math.max(costOf(pair, ACCOUNT), spread === null ? 0 : spread + SLIPPAGE);
    const pip = reaisOfPip(pair, this.rates());
    const lots = this.size(rule, pair, trade, { now, spread, usual, cost, pip });
    const d: Decision = { rule, pair, trade, seenAt: now, skipped: typeof lots === "string" ? lots : null, lots: typeof lots === "string" ? 0 : lots, pip: pip ?? 0, cost, spread };
    this.db.prepare("INSERT INTO decisions (rule, pair, signal_at, body) VALUES (?, ?, ?, ?)").run(rule, pair, trade.signalAt, JSON.stringify(d));
    if (d.skipped) return;
    const v = viewOf({ ...d, result: null });
    this.d.tell({
      title: `${v.side > 0 ? "▲ COMPRA" : "▼ VENDA"} · ${pair} · forex`,
      urgent: true,
      message: [
        ruleOf(rule).name,
        `Entrada a mercado, perto de ${priceText(pair, v.entry)}`,
        `Stop ${priceText(pair, v.stop)}: ${one.format(v.risk)} pips, ${reaisText(v.atStop)} com ${two.format(v.lots)} lote`,
        `Sem alvo: sai às ${hourAt(leaveAt(trade.signalAt))}`,
        `Sinal das ${clockHere(v.signalAt)}. A abelha entrou com dinheiro fictício. Nos testes de 2019 a 2026 esta regra não ganhou: só acompanhe.`,
      ].join("\n"),
    });
  }

  private limits = () => ({ ...LIMITS, ...this.d.limits?.() });

  /** In lots, or why it stays out. */
  private size(rule: ForexRuleId, pair: PairId, t: ForexTrade, q: { now: number; spread: number | null; usual: number; cost: number; pip: number | null }): number | string {
    if (q.now - t.signalAt > LATE_MS) return "atrasado";
    if (this.retired(rule)) return "regra aposentada";
    if (this.d.paused?.(rule)) return PAUSED;
    const news = this.d.pause(q.now);
    if (news) return `notícia: ${news.name}`;
    if (q.pip === null) return "sem cotação do real";
    if (q.spread !== null && q.spread > TOO_WIDE * q.usual) return `spread largo demais: ${one.format(q.spread)} pips`;
    const plan = sizeOf({ stop: t.risk / pairOf(pair).pip, cost: q.cost, pip: q.pip, risk: this.limits().risk });
    if (!plan) return "stop grande demais para o limite";
    return plan.loss > this.room(t.date) ? "limite de perda do dia" : plan.lots;
  }

  private retired(rule: ForexRuleId): boolean {
    return fallOf(this.rows(rule)) > ruleOf(rule).fall;
  }
  private today(date: string | null): number {
    return this.rows().reduce((sum, r) => sum + (r.result && r.trade.date === date ? r.result.reais : 0), 0);
  }
  /** What can still be lost today, with every open position at its stop. */
  private room(date: string | null): number {
    const risk = this.rows().reduce((sum, r) => sum + (r.skipped || r.result ? 0 : -viewOf(r).atStop), 0);
    return Math.max(0, this.limits().day + this.today(date) - risk);
  }

  private window(now: number): { on: boolean; at: number } {
    if (this.turn && now < this.turn.at) return this.turn;
    const can = (ts: number) => {
      const s = sessionOf(ts);
      return s !== null && inHours(s.minute);
    };
    const on = can(now);
    let at = (Math.floor(now / BAR_MS) + 1) * BAR_MS;
    while (can(at) === on) at += BAR_MS;
    return (this.turn = { on, at });
  }

  /** What an open trade would give now, in reais with costs. */
  private floating(r: Row): number | null {
    const price = sessionOf(this.now()) ? this.price(r.pair) : null;
    return price === null ? null : reaisOf(r, r.trade.side * (price - r.trade.entry));
  }

  /** Every decision so far, for the owner's panel. */
  deals(): Deal[] {
    return this.rows().map((r): Deal => {
      const v = viewOf(r);
      return { bee: r.rule, market: r.pair, signalAt: v.signalAt, side: v.side, entry: v.entry, stop: v.stop, lots: r.lots, cost: r.cost * r.pip * r.lots * 100, atStop: v.atStop, skipped: r.skipped, now: r.skipped || r.result ? null : this.floating(r), result: r.result && { at: r.result.at, price: r.result.price, why: r.result.why, reais: r.result.reais, counts: ended(r) } };
    });
  }
  /** Where its prices come from, and how old they are. */
  feeds() {
    const bars = new Map((this.db.prepare("SELECT pair, max(ts) AS last, count(*) AS n FROM bars GROUP BY pair").all() as Array<{ pair: string; last: number; n: number }>).map((b) => [b.pair, b]));
    return { rateAt: this.prices.get(BRL)?.at ?? null, news: this.d.pause(this.now())?.name ?? null, pairs: PAIRS.map(({ id }) => ({ id, priceAt: this.prices.get(id)?.at ?? null, spreadAt: this.spreads.get(id)?.at ?? null, barAt: bars.get(id)?.last ?? null, bars: bars.get(id)?.n ?? 0 })) };
  }

  view(): ForexView {
    const now = this.now();
    const session = sessionOf(now);
    const rows = this.rows();
    const date = session?.date ?? null;
    const priced = session !== null && PAIRS.some((p) => this.price(p.id) !== null);
    return {
      ...accountOf(rows),
      bees: RULES.map(({ id, name, fall }): ForexBeeView => {
        const mine = rows.filter((r) => r.rule === id);
        return {
          rule: id,
          name,
          positions: mine
            .filter((r) => !r.skipped && !r.result)
            .map((r) => ({ ...viewOf(r), now: this.floating(r) })),
          retired: fallOf(mine) > fall,
          paused: this.d.paused?.(id) ?? false,
          account: accountOf(mine),
          last: mine.slice(-LAST).reverse().map(viewOf),
        };
      }),
      pairs: PAIRS.map(({ id, pip, spread }): ForexPairView => {
        const r = this.readings.get(id);
        return { id, price: session ? this.price(id) : null, spread: session ? this.spread(id) : null, usualSpread: spread[ACCOUNT], usual: r ? r.usual / pip : null, stretch: r && r.date === date ? r.stretch : {} };
      }),
      rates: this.rates(),
      window: this.window(now),
      gray: !session ? "Forex fechado agora. Funciona de domingo à noite até sexta, com uma pausa na virada do dia de Nova York." : priced ? null : "Sem cotação das moedas agora.",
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

/** 16:45 in New York of the session of `ts`. */
function leaveAt(ts: number): number {
  let at = ts;
  while ((sessionOf(at)?.minute ?? Infinity) < 23 * 60 - 15) at += BAR_MS;
  return at;
}
