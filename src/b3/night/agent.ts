// The markets abroad, for the owner to see, and one bee in training that follows them: after a strong night of the S&P 500
// the mini dollar opens the other way, and tended to give part of it back until the close. Made-up money: no orders here.
// The night's diary knows only B3's candles, so this rule is not among the frozen ones and keeps its own account.
import { DEFAULTS, PAUSED, type Limits } from "../controls.js";
import { DatabaseSync } from "node:sqlite";
import { b3Date, sessionOn } from "../calendar.js";
import { askOkx } from "../okx.js";
import { lastSession } from "../scalp/download.js";
import { contractsFor, Follow, reaisAt, type Exit } from "../scalp/follow.js";
import { COST, EXIT_TICKS, flatAt, onTick } from "../scalp/sim.js";
import type { Deal } from "../fx-metrics.js";
import type { Bar } from "../types.js";
import { clockHere } from "../here.js";

const MINUTE = 60_000;
const CANDLE_MS = 5 * MINUTE;

/** SPY, the fund, stands for the S&P 500: OKX's contract on the index itself hardly trades. */
export const MARKETS = [
  { id: "sp500", instrument: "SPY-USDT-SWAP" },
  { id: "petroleo", instrument: "CL-USDT-SWAP" },
  { id: "ouro", instrument: "XAU-USDT-SWAP" },
  { id: "cobre", instrument: "XCU-USDT-SWAP" },
  // Funds of two emerging countries: OKX has none of them all.
  { id: "coreia", instrument: "EWY-USDT-SWAP" },
  { id: "taiwan", instrument: "EWT-USDT-SWAP" },
] as const;
type MarketId = (typeof MARKETS)[number]["id"];
const SP500 = MARKETS[0].instrument;

/**
 * How much the Ibovespa moved with each 1% of these, taken together: the 750 sessions up to 23 December 2026. The tie
 * changes over the years (docs/B3_ATIVOS.md), so they are worth measuring again once a year.
 */
const WEIGHTS = { sp500: 0.24, cobre: 0.09, coreia: 0.05, taiwan: 0.02 } as const;
/** Below this there is nothing to explain. */
const CALM = 0.004;
/** Shares of the move that abroad explains. */
const [MOST, LITTLE] = [0.5, 0.25];

export interface Cause {
  /** The mini index since the eve's close, and what abroad alone would have moved it. */
  index: number;
  expected: number;
  from: "fora" | "misto" | "daqui" | "calmo";
}

/** Whether a move of the mini index comes from abroad. It describes the day; it does not foresee it. */
export function explain(index: number, abroad: Record<keyof typeof WEIGHTS, number>): Cause {
  const expected = Object.entries(WEIGHTS).reduce((a, [id, w]) => a + w * abroad[id as keyof typeof WEIGHTS], 0);
  const share = expected / index;
  return { index, expected, from: Math.abs(index) < CALM ? "calmo" : share >= MOST ? "fora" : share >= LITTLE ? "misto" : "daqui" };
}

/** The stop, as a share of the dollar's usual day: the size that fits in the owner's R$ 500. */
export const STOP = 0.35;
/** A night is strong when it moved more than this many usual ones. */
const STRONG = 1;
const [LAST, NEED] = [20, 15];
/** In reais. Only the owner changes them. */
export const LIMITS = { risk: DEFAULTS.risk, contracts: DEFAULTS.contracts };
/** In risks. Drawn at random from its old trades, two years of them fall this much 1 time in 20. */
const FALL = 19;

/** Nobody should act on a signal older than this. */
const LATE_MS = MINUTE;
const EVERY_MS = 5_000;
const RETRY_MS = 15_000;
const STALE_MS = MINUTE;
const PAUSE_MS = 120;
/** A candle not there after this long never will be. */
const MISSING_MS = 10 * MINUTE;
/** After the close, for the last minutes to arrive. */
const SETTLED_MS = 2 * MINUTE;
/** A night across a longer stop is not one. */
const MAX_GAP_MS = 5 * 86_400_000;
const KEEP_MS = 60 * 86_400_000;
const SHOWN = 10;

const DOLLAR = "WDO";
const { tick: TICK } = COST[DOLLAR];

/** What the live signals know of the mini dollar. */
export interface Dollar {
  symbol: string;
  /** Null when it cannot be trusted. */
  quote: { bid: number; ask: number } | null;
  /** Of each earlier session, oldest first: the log of its high over its low. */
  ranges: number[];
  /** Why its rules are quiet today. */
  note: string | null;
}

/** What the live signals know of the mini index. */
export interface Index {
  quote: Dollar["quote"];
  /** On the eve, in today's contract. */
  close: number | null;
}

interface Plan {
  /** Null after a calm night. */
  side: 1 | -1 | null;
  /** The night, in usual ones. */
  strength: number;
  /** A share of the entry price. */
  stop: number;
}

const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length;

/** From the S&P's move in the night, its earlier nights and the dollar's earlier days, all in logs. Null: too little past. */
export function decide(night: number, nights: number[], ranges: number[]): Plan | null {
  const [before, days] = [nights.slice(-LAST), ranges.slice(-LAST)];
  if (before.length < NEED || days.length < NEED) return null;
  const usual = Math.sqrt(mean(before.map((x) => x * x)));
  if (!(usual > 0)) return null;
  const strength = Math.abs(night) / usual;
  // Rounded, or a night equal to the usual one would be strong by a hair.
  return { side: strength > STRONG + 1e-9 ? (night > 0 ? 1 : -1) : null, strength, stop: STOP * mean(days) };
}

interface Decision {
  date: string;
  symbol: string;
  signalAt: number;
  side: 1 | -1;
  strength: number;
  entry: number | null;
  stop: number | null;
  contracts: number;
  skipped: string | null;
}
/** Of all its contracts. "sem dados": its end cannot be worked out, and it does not count. */
interface Result {
  at: number;
  price: number;
  why: Exit["why"] | "sem dados";
  reais: number;
}
export interface NightTradeView extends Decision {
  /** If the stop is hit, in reais with costs. */
  atStop: number;
  result: Result | null;
}
export interface NightView {
  markets: Array<{ id: MarketId; price: number | null; change: number | null }>;
  /** What the changes are counted from: the last close of the mini dollar before today. */
  since: number;
  /** Null without a trusted quote of the mini index and every price abroad. */
  cause: Cause | null;
  bee: {
    position: (NightTradeView & { now: number | null }) | null;
    waiting: string | null;
    retired: boolean;
    account: { balance: number; trades: number; wins: number; fall: number };
    last: NightTradeView[];
  };
  error: string | null;
}

interface Deps {
  path: string;
  fetch: typeof fetch;
  dollar(): Dollar;
  index(): Index;
  bars(symbol: string, from: number, to: number): Bar[];
  /** What the owner chose on the panel. */
  limits?(): Limits;
  paused?(): boolean;
  /** The news that keeps everyone out at a time. */
  pause(at: number): { name: string } | null;
  now?: () => number;
  log(s: string): void;
  sleep?: (ms: number) => Promise<void>;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS points (instrument TEXT NOT NULL, at INTEGER NOT NULL, price REAL, PRIMARY KEY (instrument, at));
CREATE TABLE IF NOT EXISTS decisions (date TEXT PRIMARY KEY, body TEXT NOT NULL, result TEXT);
`;

const closeOf = (date: string): number | null => {
  const s = sessionOn("wdo", date);
  return s.status === "open" ? s.closeMs : null;
};
const signalOf = (date: string): number | null => {
  const s = sessionOn("wdo", date);
  return s.status === "open" ? s.openMs + CANDLE_MS : null;
};

/** The end of the session before `date` and the first candle of `date`: what lies between is its night. */
function nightOf(date: string): { from: number; to: number } | null {
  const [from, to] = [closeOf(lastSession(date)), signalOf(date)];
  return from !== null && to !== null && to - from <= MAX_GAP_MS ? { from, to } : null;
}
function nightsBefore(date: string): Array<{ from: number; to: number }> {
  const out: Array<{ from: number; to: number }> = [];
  for (let [d, i] = [lastSession(date), 0]; i < LAST; [d, i] = [lastSession(d), i + 1]) {
    const n = nightOf(d);
    if (n) out.unshift(n);
  }
  return out;
}

/** The bee of this agent, on the panels. */
export const NIGHT = "noite-sp500";
const lossOf = (d: Decision) => (d.entry === null || d.stop === null ? 0 : d.contracts * reaisAt(DOLLAR, d.side, d.entry, d.stop - d.side * EXIT_TICKS * TICK));

export class NightAgent {
  private db: DatabaseSync;
  private now: () => number;
  private sleep: (ms: number) => Promise<void>;
  private prices = new Map<MarketId, { value: number; at: number }>();
  private held: { d: Decision; quotes: Follow; minutes: Follow; next: number; closeMs: number } | null = null;
  private error: string | null = null;
  private broken = false;
  private busy = false;
  private stopped = false;
  private next = 0;

  constructor(private d: Deps) {
    this.db = new DatabaseSync(d.path);
    this.db.exec(`PRAGMA busy_timeout = 2000; PRAGMA journal_mode = WAL; ${SCHEMA}`);
    this.now = d.now ?? Date.now;
    this.sleep = d.sleep ?? ((ms) => new Promise((ok) => setTimeout(ok, ms)));
  }

  /** Every second. True when the bee went in, came out or refused. Never throws. */
  tick(): boolean {
    if (!this.busy && this.now() >= this.next) void this.refresh();
    try {
      const changed = this.follow();
      const news = this.enter() || changed;
      this.broken = false;
      return news;
    } catch (err) {
      if (!this.broken) this.d.log(`mercados de fora: ${err instanceof Error ? err.message : String(err)}`);
      this.broken = true;
      return false;
    }
  }

  /** The prices now, and the earlier ones still missing. */
  async refresh(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const failed = await this.bringPrices();
      await this.bringPoints(failed);
      if (failed.size) throw new Error(`a OKX não respondeu sobre ${[...failed].join(", ")}`);
      this.error = null;
      const [now, signal] = [this.now(), signalOf(b3Date(this.now()))];
      this.next = signal !== null && signal > now ? Math.min(now + EVERY_MS, signal + 1000) : now + EVERY_MS;
    } catch (err) {
      if (this.stopped) return;
      if (!this.error) this.d.log(`mercados de fora: ${err instanceof Error ? err.message : String(err)}`);
      this.error = "Faltam preços de fora: a OKX não respondeu a tudo. O programa tenta de novo sozinho.";
      this.next = this.now() + RETRY_MS;
    } finally {
      this.busy = false;
    }
  }

  /** The markets that did not answer. The bee needs only the S&P, so another one missing does not stop the rest. */
  private async bringPrices(): Promise<Set<string>> {
    const failed = new Set<string>();
    await Promise.all(
      MARKETS.map(async ({ id, instrument }) => {
        try {
          const t = (await askOkx<{ last: string; ts: string }>(this.d.fetch, `ticker?instId=${instrument}`))[0];
          if (t && Number(t.last) > 0) this.prices.set(id, { value: Number(t.last), at: Number(t.ts) });
        } catch (err) {
          if (instrument === SP500) throw err;
          failed.add(instrument);
        }
      }),
    );
    return failed;
  }

  /** One request for each price that matters: where a five-minute candle closed at a time. */
  private async bringPoints(failed: Set<string>): Promise<void> {
    const now = this.now();
    const today = b3Date(now);
    const wanted: Array<[string, number]> = MARKETS.map((m) => [m.instrument, closeOf(lastSession(today))!]);
    const tonight = nightOf(today);
    if (tonight) wanted.push([SP500, tonight.to]);
    // The newest first: the panel and the signal need them before the averages do.
    for (const n of nightsBefore(today).reverse()) wanted.push([SP500, n.to], [SP500, n.from]);
    for (const [instrument, at] of wanted) {
      if (this.stopped) return;
      if (failed.has(instrument) || at === null || at > now || this.point(instrument, at) !== undefined) continue;
      const r = (await askOkx<string[]>(this.d.fetch, `history-candles?instId=${instrument}&bar=5m&limit=1&after=${at}`))[0];
      if (this.stopped) return;
      const price = r && Number(r[0]) === at - CANDLE_MS && r[8] === "1" && Number(r[4]) > 0 ? Number(r[4]) : null;
      if (price !== null || now - at > MISSING_MS) this.db.prepare("INSERT OR IGNORE INTO points VALUES (?, ?, ?)").run(instrument, at, price);
      await this.sleep(PAUSE_MS);
    }
    if (!this.stopped) this.db.prepare("DELETE FROM points WHERE at < ?").run(now - KEEP_MS);
  }

  /** Undefined: not asked for yet. Null: there is none. */
  private point(instrument: string, at: number): number | null | undefined {
    return (this.db.prepare("SELECT price FROM points WHERE instrument = ? AND at = ?").get(instrument, at) as { price: number | null } | undefined)?.price;
  }
  private move({ from, to }: { from: number; to: number }): number | null {
    const [a, b] = [this.point(SP500, from), this.point(SP500, to)];
    return a && b ? Math.log(b / a) : null;
  }

  private plan(date: string, ranges: number[]): Plan | null {
    const tonight = nightOf(date);
    const night = tonight && this.move(tonight);
    return night === null ? null : decide(night, nightsBefore(date).flatMap((n) => this.move(n) ?? []), ranges);
  }

  private rows(): Array<Decision & { result: Result | null }> {
    const all = this.db.prepare("SELECT body, result FROM decisions ORDER BY date").all() as Array<{ body: string; result: string | null }>;
    return all.map((r) => ({ ...(JSON.parse(r.body) as Decision), result: r.result ? (JSON.parse(r.result) as Result) : null }));
  }

  /** At the first candle of the session, and only then. */
  private enter(): boolean {
    const now = this.now();
    const date = b3Date(now);
    const [signalAt, closeMs] = [signalOf(date), closeOf(date)];
    if (signalAt === null || closeMs === null || now < signalAt || now >= closeMs || this.db.prepare("SELECT 1 FROM decisions WHERE date = ?").get(date)) return false;
    const dollar = this.d.dollar();
    const late = now - signalAt > LATE_MS;
    const quiet = dollar.note !== null || dollar.ranges.length < NEED;
    // The size of the stop does not matter to know that it stayed out.
    const plan = this.plan(date, quiet && late ? new Array<number>(NEED).fill(1) : dollar.ranges);
    if (!plan || plan.side === null) return false;
    const { side, strength } = plan;
    const news = this.d.pause(now);
    const why = this.retired() ? "regra aposentada" : this.d.paused?.() ? PAUSED : news ? `notícia: ${news.name}` : quiet ? "faltam dados do mini dólar" : !dollar.quote ? "sem cotação do mini dólar" : late ? "atrasado" : null;
    // Data or a quote may still come inside the minute.
    if ((quiet || !dollar.quote) && !late && !news) return false;
    const entry = why === null ? (side > 0 ? dollar.quote!.ask : dollar.quote!.bid) : null;
    const stop = entry === null ? null : onTick(entry - side * plan.stop * entry, TICK);
    const limits = { ...LIMITS, ...this.d.limits?.() };
    const contracts = entry === null ? 0 : Math.min(limits.contracts, Math.max(1, contractsFor(DOLLAR, (entry - stop!) * side, limits.risk)));
    const d: Decision = { date, symbol: dollar.symbol, signalAt, side, strength, entry, stop, contracts, skipped: why };
    this.db.prepare("INSERT INTO decisions (date, body) VALUES (?, ?)").run(date, JSON.stringify(d));
    return true;
  }

  private follow(): boolean {
    const row = this.rows().find((r) => !r.skipped && !r.result);
    if (!row) {
      this.held = null;
      return false;
    }
    const { symbol, signalAt, side, entry, stop, date } = row;
    if (this.held?.d.date !== date) {
      const closeMs = closeOf(date) ?? signalAt;
      const make = () => new Follow({ asset: DOLLAR, side, entry: entry!, stop: stop!, target: null, breakeven: null, leave: { at: flatAt(closeMs), why: "fechamento" } });
      this.held = { d: row, quotes: make(), minutes: make(), next: signalAt, closeMs };
    }
    const h = this.held!;
    const now = this.now();
    const bars = this.d.bars(symbol, signalAt, h.closeMs);
    let exit: Exit | null = null;
    // The minutes first: they saw what happened while nobody was watching the quotes.
    for (const b of bars) {
      if (b.ts < h.next) continue;
      h.next = b.ts + MINUTE;
      if ((exit = h.minutes.bar(b))) break;
    }
    const over = now >= h.closeMs + SETTLED_MS;
    const quote = over ? null : this.d.dollar().quote;
    if (!exit && quote) exit = h.quotes.quote(quote.bid, quote.ask, now);
    if (!exit && over && bars.length) exit = h.minutes.last(bars.at(-1)!);
    if (!exit && !over) return false;
    const result: Result = exit ? { ...exit, reais: exit.reais * row.contracts } : { at: h.closeMs, price: 0, why: "sem dados", reais: 0 };
    this.db.prepare("UPDATE decisions SET result = ? WHERE date = ? AND result IS NULL").run(JSON.stringify(result), date);
    this.held = null;
    return true;
  }

  private ended = () => this.rows().filter((r) => r.result && r.result.why !== "sem dados");

  private retired(): boolean {
    let [sum, peak, fall] = [0, 0, 0];
    for (const r of this.ended()) {
      sum += r.result!.reais / -lossOf(r);
      peak = Math.max(peak, sum);
      fall = Math.max(fall, peak - sum);
    }
    return fall > FALL;
  }

  /** Every decision, for the owner's panel. */
  deals(): Deal[] {
    const quote = this.d.dollar().quote;
    return this.rows().map((r): Deal => ({
      bee: NIGHT, market: DOLLAR, signalAt: r.signalAt, side: r.side, entry: r.entry, stop: r.stop ?? r.entry ?? 0, lots: r.contracts, cost: 2 * COST[DOLLAR].fee * r.contracts, atStop: r.skipped ? 0 : lossOf(r), skipped: r.skipped,
      now: r.skipped || r.result || !quote ? null : r.contracts * reaisAt(DOLLAR, r.side, r.entry!, r.side > 0 ? quote.bid : quote.ask),
      result: r.result && { at: r.result.at, price: r.result.price, why: r.result.why, reais: r.result.reais, counts: r.result.why !== "sem dados" },
    }));
  }

  view(): NightView {
    const now = this.now();
    const date = b3Date(now);
    const since = closeOf(lastSession(date))!;
    const rows = this.rows();
    const views = rows.map((r): NightTradeView => ({ ...r, atStop: lossOf(r) }));
    const open = views.find((r) => !r.skipped && !r.result);
    const quote = open && this.d.dollar().quote;
    const account = { balance: 0, trades: 0, wins: 0, fall: 0 };
    let peak = 0;
    for (const { result } of this.ended()) {
      account.balance += result!.reais;
      account.trades++;
      if (result!.reais > 0) account.wins++;
      peak = Math.max(peak, account.balance);
      account.fall = Math.max(account.fall, peak - account.balance);
    }
    const markets = MARKETS.map(({ id, instrument }) => {
      const p = this.prices.get(id);
      const price = p && now - p.at < STALE_MS ? p.value : null;
      const base = this.point(instrument, since);
      return { id, price, change: price !== null && base ? price / base - 1 : null };
    });
    return {
      markets,
      since,
      cause: this.cause(new Map(markets.map((m) => [m.id, m.change]))),
      bee: {
        position: open ? { ...open, now: quote ? open.contracts * reaisAt(DOLLAR, open.side, open.entry!, open.side > 0 ? quote.bid : quote.ask) : null } : null,
        waiting: open ? null : this.waiting(date, now, rows.some((r) => r.date === date)),
        retired: this.retired(),
        account,
        last: views.slice(-SHOWN).reverse(),
      },
      error: this.error,
    };
  }

  private cause(changes: Map<MarketId, number | null>): Cause | null {
    const { quote, close } = this.d.index();
    const [sp500, cobre, coreia, taiwan] = [changes.get("sp500"), changes.get("cobre"), changes.get("coreia"), changes.get("taiwan")];
    if (!quote || !close || sp500 == null || cobre == null || coreia == null || taiwan == null) return null;
    return explain((quote.bid + quote.ask) / 2 / close - 1, { sp500, cobre, coreia, taiwan });
  }

  private waiting(date: string, now: number, decided: boolean): string | null {
    if (this.d.paused?.()) return PAUSED;
    const [signalAt, closeMs] = [signalOf(date), closeOf(date)];
    if (signalAt === null || closeMs === null) return "sem pregão hoje";
    if (now < signalAt) return `decide às ${clockHere(signalAt)}`;
    if (decided || now >= closeMs) return "volta no próximo pregão";
    const plan = this.plan(date, new Array<number>(NEED).fill(1));
    return !plan ? "faltam preços do S&P 500" : plan.side === null ? "noite calma no S&P 500" : "esperando a cotação do mini dólar";
  }

  stop(): void {
    this.stopped = true;
    this.db.close();
  }
}
