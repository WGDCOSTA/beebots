// Door between a data reader and the engine. The reader is replaceable (MetaTrader 5 or ProfitDLL); this message format is the contract.
// Bad data is dropped item by item and logged; a repeated message changes nothing.
import { z } from "zod";
import { b3Date } from "./calendar.js";
import type { B3Store } from "./store.js";
import { ASSETS, assetOf, inAuction, rootOf, ROOTS, type Bar, type Hit, type Quote, type Root, type TapeNews } from "./types.js";

const FUTURE_SLACK_MS = 5000;
/** The most a PC clock may be off before the page stops trusting it; up to then its quotes must still get through. */
export const MAX_SKEW_MS = 30_000;
const REJECT_LOG_EVERY_MS = 60_000;
const MINUTE = 60_000;
/** What one message of aggression adds up. */
export const HIT_MS = 10_000;
const EPS = 1e-9;

const num = z.number().finite();
const ts = z.number().int().nonnegative();
const symbol = z.string().min(1).max(20);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const InstrumentMsg = z.object({
  symbol,
  pointValue: num,
  tickSize: num,
  lot: num,
  expiresAt: ts.nullable(),
  limitLow: num.nullable(),
  limitHigh: num.nullable(),
});
const QuoteMsg = z.object({ symbol, ts, bid: num, ask: num, last: num, volume: num });
const BarMsg = z.object({ ts, o: num, h: num, l: num, c: num, vol: num, trades: num });
const contracts = num.nonnegative();
const HitMsg = z.object({ ts, buy: contracts, sell: contracts, other: contracts, price: num });
const LevelMsg = z.tuple([num, contracts, contracts.nullable()]);
const BookMsg = z.object({ bids: z.array(LevelMsg).max(50), asks: z.array(LevelMsg).max(50) });
const OrderMsg = z.object({
  ts,
  side: z.union([z.literal(1), z.literal(-1), z.literal(0)]),
  quantity: num.positive(),
  from: num,
  to: num,
  trades: z.number().int().positive(),
  broker: z.number().int().positive().nullable(),
});
/** `mt5` is the state of whatever source the reader uses; the name dates from the first one. */
const StatusMsg = z.object({ mt5: z.enum(["ok", "not_running", "not_connected"]), clockSkewMs: num.nullable(), version: z.string().max(40), source: z.enum(["mt5", "profit"]).optional() });

const envelope = { v: z.literal(1), reader: z.string().min(1).max(64), seq: z.number().int().positive(), sentAt: ts };

export const Message = z.discriminatedUnion("type", [
  z.object({
    ...envelope,
    type: z.literal("instruments"),
    data: z.array(InstrumentMsg).max(100),
    active: z.object({ date, symbols: z.record(z.enum(ROOTS as [Root, ...Root[]]), symbol) }).optional(),
  }),
  z.object({ ...envelope, type: z.literal("quotes"), data: z.array(QuoteMsg).max(50) }),
  z.object({ ...envelope, type: z.literal("bars_m1"), data: z.object({ symbol, bars: z.array(BarMsg).max(5000) }) }),
  z.object({ ...envelope, type: z.literal("aggression"), data: z.object({ symbol, steps: z.array(HitMsg).max(5000) }) }),
  z.object({ ...envelope, type: z.literal("tape"), data: z.object({ symbol, ts, book: BookMsg.nullable(), orders: z.array(OrderMsg).max(2000) }) }),
  z.object({ ...envelope, type: z.literal("status"), data: StatusMsg }),
]);
export type Message = z.infer<typeof Message>;
export type ReaderStatus = z.infer<typeof StatusMsg>;

export interface Accepted {
  duplicate: boolean;
  quotes: Quote[];
  status: ReaderStatus | null;
  /** The book and the orders of one contract: shown, never stored. Only the readings made of them are. */
  tape: TapeNews | null;
  rejected: number;
}

export interface ReaderState {
  active: Partial<Record<Root, string>>;
  lastBar: Record<string, number>;
  /** The last ten seconds of aggression stored today, by contract. */
  lastHit: Record<string, number>;
}

const same = (a: number, b: number) => Math.abs(a - b) <= EPS;

export class Ingest {
  private loggedAt = new Map<string, number>();

  constructor(
    private store: B3Store,
    private now: () => number = Date.now,
  ) {}

  /** Throws ZodError on a malformed message. Data and sequence number are saved together or not at all. */
  accept(raw: unknown): Accepted {
    const m = Message.parse(raw);
    const out: Accepted = { duplicate: false, quotes: [], status: null, tape: null, rejected: 0 };
    if (m.seq <= this.store.lastSeq(m.reader)) return { ...out, duplicate: true };
    const now = this.now();
    const reject = (kind: string, sym: string, reason: string) => {
      out.rejected++;
      this.store.reject({ ts: now, kind, symbol: sym, reason });
    };
    this.store.transaction(() => {
      if (m.type === "instruments") this.instruments(m, now, reject);
      else if (m.type === "quotes") {
        for (const q of m.data) {
          const why = this.badQuote(q, now);
          if (why) this.rejectOnce(out, "quote", q.symbol, why, now);
          else out.quotes.push(q);
        }
      } else if (m.type === "bars_m1") {
        const good: Bar[] = [];
        for (const b of m.data.bars) {
          const why = this.badBar(m.data.symbol, b, now);
          if (why) reject("bar", m.data.symbol, why);
          else good.push(b);
        }
        this.store.upsertBars(m.data.symbol, good);
      } else if (m.type === "aggression") {
        const good: Hit[] = [];
        for (const h of m.data.steps) {
          const why = this.badHit(m.data.symbol, h, now);
          if (why) reject("aggression", m.data.symbol, why);
          else good.push(h);
        }
        this.store.addHits(m.data.symbol, good);
      } else if (m.type === "tape") out.tape = this.tape(m.data, out, now);
      else out.status = m.data;
      this.store.setSeq(m.reader, m.seq);
    });
    return out;
  }

  /** What a (re)started reader needs to continue: today's contracts and the last minute stored for each asset. */
  state(day: string): ReaderState {
    const active = this.store.active(day);
    const symbols = new Set([...Object.values(active), ...ASSETS.filter((a) => a.kind === "stock").map((a) => a.root)]);
    const lastBar: Record<string, number> = {};
    for (const s of symbols) {
      const last = this.store.lastBarTs(s);
      if (last !== null) lastBar[s] = last;
    }
    const lastHit: Record<string, number> = {};
    for (const s of Object.values(active)) {
      const last = this.store.lastHitTs(s);
      if (last !== null && b3Date(last) === day) lastHit[s] = last;
    }
    return { active, lastBar, lastHit };
  }

  /** What comes every second, if bad, is logged at most once a minute. */
  private rejectOnce(out: Accepted, kind: string, sym: string, reason: string, now: number) {
    out.rejected++;
    const key = `${kind} ${sym} ${reason}`;
    const at = this.loggedAt.get(key);
    if (at !== undefined && now >= at && now - at < REJECT_LOG_EVERY_MS) return;
    this.loggedAt.set(key, now);
    this.store.reject({ ts: now, kind, symbol: sym, reason });
  }

  private instruments(m: Extract<Message, { type: "instruments" }>, now: number, reject: (kind: string, sym: string, reason: string) => void) {
    for (const i of m.data) {
      const root = rootOf(i.symbol);
      const spec = root && assetOf(root);
      if (!spec || !same(i.pointValue, spec.pointValue) || !same(i.tickSize, spec.tickSize) || !same(i.lot, spec.lot)) {
        reject("instrument", i.symbol, "spec_mismatch");
        continue;
      }
      this.store.upsertInstrument({ ...i, root: spec.root, kind: spec.kind }, now);
    }
    for (const [root, sym] of Object.entries(m.active?.symbols ?? {}) as Array<[Root, string]>) {
      if (rootOf(sym) !== root || !this.store.instrument(sym)) reject("active", sym, "unknown_symbol");
      else this.store.setActive(m.active!.date, root, sym);
    }
  }

  private outside(sym: { limitLow: number | null; limitHigh: number | null }, low: number, high: number): boolean {
    return (sym.limitLow !== null && sym.limitLow > 0 && low < sym.limitLow) || (sym.limitHigh !== null && sym.limitHigh > 0 && high > sym.limitHigh);
  }

  private badQuote(q: Quote, now: number): string | null {
    const i = this.store.instrument(q.symbol);
    if (!i) return "unknown_symbol";
    // A contract may be in auction before its first trade of the day: no last price yet, and no normal book.
    if (q.last < 0 || (q.last === 0 && !inAuction(q))) return "bad_price";
    if (q.ts > now + MAX_SKEW_MS) return "future";
    if (q.last === 0) return null;
    return this.outside(i, q.last, q.last) ? "out_of_limits" : null;
  }

  private tape(t: TapeNews, out: Accepted, now: number): TapeNews | null {
    const i = this.store.instrument(t.symbol);
    const reject = (reason: string) => this.rejectOnce(out, "tape", t.symbol, reason, now);
    if (!i || i.kind === "stock" || t.ts > now + MAX_SKEW_MS) {
      reject(i && i.kind !== "stock" ? "future" : "unknown_symbol");
      return null;
    }
    const badPrice = (p: number) => (p <= 0 || !same(p / i.tickSize, Math.round(p / i.tickSize)) ? "bad_price" : this.outside(i, p, p) ? "out_of_limits" : null);
    const fault = (o: TapeNews["orders"][number]) => (o.ts > now + MAX_SKEW_MS ? "future" : (badPrice(o.from) ?? badPrice(o.to)));
    const orders = t.orders.filter((o) => {
      const why = fault(o);
      if (why) reject(why);
      return !why;
    });
    // One wrong price and the whole ladder is in doubt. A crossed one is only an auction.
    const wrong = [...(t.book?.bids ?? []), ...(t.book?.asks ?? [])].map(([p]) => badPrice(p)).find((why) => why);
    if (wrong) reject(wrong);
    return { ...t, book: wrong ? null : t.book, orders };
  }

  private badHit(sym: string, h: Hit, now: number): string | null {
    const i = this.store.instrument(sym);
    if (!i || i.kind === "stock") return "unknown_symbol";
    if (h.price <= 0) return "bad_price";
    if (h.ts % HIT_MS !== 0) return "misaligned";
    if (h.ts + HIT_MS > now + FUTURE_SLACK_MS) return "future";
    return b3Date(h.ts) === b3Date(now) && this.outside(i, h.price, h.price) ? "out_of_limits" : null;
  }

  private badBar(sym: string, b: Bar, now: number): string | null {
    const i = this.store.instrument(sym);
    if (!i) return "unknown_symbol";
    if (Math.min(b.o, b.h, b.l, b.c) <= 0 || b.h < Math.max(b.o, b.c, b.l) || b.l > Math.min(b.o, b.c) || b.vol < 0 || b.trades < 0) return "bad_bar";
    if (b.ts % MINUTE !== 0) return "misaligned";
    if (b.ts + MINUTE > now + FUTURE_SLACK_MS) return "future";
    // MT5 only knows today's limits, so only today's bars can be judged by them.
    return b3Date(b.ts) === b3Date(now) && this.outside(i, b.l, b.h) ? "out_of_limits" : null;
  }
}
