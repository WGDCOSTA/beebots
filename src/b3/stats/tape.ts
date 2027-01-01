// The book and the tape as they come from the reader, kept in memory for the day only. The readings say what is in front
// of the owner, in words. readings.ts counts how often the price follows them: none of them is a signal.
import { b3Date } from "../calendar.js";
import type { Asset } from "../scalp/download.js";
import { BIG, SWEEP_TICKS } from "../scalp/flow.js";
import { assetOf, inAuction, rootOf, type Book, type Order, type TapeNews } from "../types.js";
import { brokerName } from "./brokers.js";
import { NOT_TOLD, notTold } from "./pressure.js";

export interface OrderView extends Omit<Order, "broker"> {
  id: number;
  broker: string | null;
}
/** Their limits below are part of what is being counted: changing one starts a new count (READING_RULES in store.ts). */
export const READINGS = {
  fila: "Fila mais pesada",
  parede: "Lote muito acima dos outros no book",
  ritmo: "Fita acelerada",
  lotes: "Lotes grandes de um lado só",
  varrida: "Uma ordem varreu o book",
} as const;
export interface Reading {
  id: keyof typeof READINGS;
  name: string;
  text: string;
  side: 1 | -1 | 0;
}
export interface TapeView {
  asset: Asset;
  /** Why the book and the tape cannot be trusted now. */
  gray: string | null;
  book: (Book & { spread: number; buy: number }) | null;
  auction: boolean;
  /** The tape is right, but who hit is not known. */
  note: string | null;
  /** The newest first. */
  orders: OrderView[];
  big: OrderView[];
  bigFrom: number;
  /** Contracts in the last minute, and in a usual one of the last ten. */
  pace: { minute: number; usual: number | null };
  readings: Reading[];
  /** Null when the source names no broker. */
  brokers: { since: number; rows: Array<{ code: number; name: string; buy: number; sell: number }> } | null;
}

const MINUTE = 60_000;
const STALE_MS = 5000;
const [SHOWN, BIG_SHOWN, BROKERS_SHOWN] = [40, 20, 8];
const NEAR = 5;
const RECENT = 5 * MINUTE;
const PACE = 10 * MINUTE;
const PACE_KNOWN = 3 * MINUTE;
const [HEAVY, WALL, HURRY, LEAD] = [0.65, 4, 2, 2];

interface State {
  symbol: string;
  day: string;
  heardAt: number;
  book: Book | null;
  since: number | null;
  all: { buy: number; sell: number };
  orders: OrderView[];
  big: OrderView[];
  sweeps: OrderView[];
  /** Contracts by second: bought, sold, all. */
  seconds: Map<number, [number, number, number]>;
  brokers: Map<number, { buy: number; sell: number }>;
}

const n = (x: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(x);
const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
const crossed = (b: Book) => inAuction({ bid: b.bids[0]?.[0] ?? 0, ask: b.asks[0]?.[0] ?? 0 });

export class Tape {
  private states = new Map<Asset, State>();
  private id = 0;

  constructor(private now: () => number = Date.now) {}

  apply(t: TapeNews, receivedAt: number): void {
    const asset = rootOf(t.symbol) as Asset;
    const day = b3Date(receivedAt);
    let s = this.states.get(asset);
    if (s?.symbol !== t.symbol || s.day !== day) {
      s = { symbol: t.symbol, day, heardAt: 0, book: null, since: null, all: { buy: 0, sell: 0 }, orders: [], big: [], sweeps: [], seconds: new Map(), brokers: new Map() };
      this.states.set(asset, s);
    }
    s.heardAt = receivedAt;
    s.book = t.book;
    const sweep = SWEEP_TICKS * assetOf(asset).tickSize;
    for (const o of t.orders) {
      s.since ??= o.ts;
      const v = { ...o, id: ++this.id, broker: o.broker === null ? null : brokerName(o.broker) };
      s.orders.unshift(v);
      if (o.quantity >= BIG[asset]) s.big.unshift(v);
      if (o.side && Math.abs(o.to - o.from) >= sweep) s.sweeps.unshift(v);
      const second = o.ts - (o.ts % 1000);
      const x = s.seconds.get(second) ?? [0, 0, 0];
      s.seconds.set(second, x);
      x[2] += o.quantity;
      if (!o.side) continue;
      x[o.side > 0 ? 0 : 1] += o.quantity;
      s.all[o.side > 0 ? "buy" : "sell"] += o.quantity;
      if (o.broker === null) continue;
      const b = s.brokers.get(o.broker) ?? { buy: 0, sell: 0 };
      s.brokers.set(o.broker, b);
      b[o.side > 0 ? "buy" : "sell"] += o.quantity;
    }
    s.orders.length = Math.min(s.orders.length, SHOWN);
    s.big = s.big.filter((o, i) => i < BIG_SHOWN || o.ts > receivedAt - RECENT);
    s.sweeps = s.sweeps.filter((o) => o.ts > receivedAt - RECENT);
    for (const at of s.seconds.keys()) if (at < receivedAt - PACE - MINUTE) s.seconds.delete(at);
  }

  /** `gray`: why the live data as a whole cannot be trusted, if so. */
  view(asset: Asset, symbol: string | null, gray: string | null): TapeView {
    const now = this.now();
    const s = this.states.get(asset);
    const empty = { asset, book: null, auction: false, note: null, orders: [], big: [], bigFrom: BIG[asset], pace: { minute: 0, usual: null }, readings: [], brokers: null };
    if (!s || s.symbol !== symbol || s.day !== b3Date(now)) return { ...empty, gray: gray ?? "Esperando o book e a fita do leitor" };
    const why = gray ?? (now - s.heardAt > STALE_MS ? "Book e fita parados" : null);
    const blind = notTold(s.all);
    const plain = (xs: OrderView[]) => (blind ? xs.map((o) => ({ ...o, side: 0 as const })) : xs);
    const rows = blind ? [] : [...s.brokers].map(([code, x]) => ({ code, name: brokerName(code), ...x }));
    const seen = {
      ...empty,
      gray: why,
      note: blind ? NOT_TOLD : null,
      orders: plain(s.orders),
      big: plain(s.big.slice(0, BIG_SHOWN)),
      brokers: rows.length ? { since: s.since!, rows: rows.sort((a, b) => Math.abs(b.buy - b.sell) - Math.abs(a.buy - a.sell)).slice(0, BROKERS_SHOWN) } : null,
    };
    // What was true some seconds ago says nothing about now.
    if (why) return seen;
    const pace = this.pace(s, now);
    const auction = s.book !== null && crossed(s.book);
    const book = s.book && !auction ? this.ladder(s.book) : null;
    return { ...seen, auction, book, pace, readings: this.readings(asset, s, book, pace, now).filter((r) => !blind || r.id === "fila" || r.id === "parede") };
  }

  private ladder(b: Book): NonNullable<TapeView["book"]> {
    const near = (side: Book["bids"]) => sum(side.slice(0, NEAR), (l) => l[1]);
    const [buy, sell] = [near(b.bids), near(b.asks)];
    return { ...b, spread: b.asks[0]![0] - b.bids[0]![0], buy: buy / (buy + sell) };
  }

  private pace(s: State, now: number): TapeView["pace"] {
    const last = [...s.seconds].filter(([at]) => at > now - PACE);
    const known = s.since === null ? 0 : Math.min(PACE, now - s.since);
    return {
      minute: sum(last.filter(([at]) => at > now - MINUTE), ([, x]) => x[2]),
      usual: known >= PACE_KNOWN ? Math.round(sum(last, ([, x]) => x[2]) / Math.round(known / MINUTE)) : null,
    };
  }

  private readings(asset: Asset, s: State, book: TapeView["book"], pace: TapeView["pace"], now: number): Reading[] {
    const out: Reading[] = [];
    if (book) {
      const heavy = Math.max(book.buy, 1 - book.buy);
      if (heavy >= HEAVY) {
        const up = book.buy > 0.5;
        out.push({ id: "fila", name: READINGS.fila, side: up ? 1 : -1, text: `${n(100 * heavy)}% dos contratos parados nos ${NEAR} melhores preços estão na ${up ? "compra" : "venda"}. Oferta parada pode ser cancelada a qualquer momento.` });
      }
      for (const [levels, side] of [[book.bids, 1], [book.asks, -1]] as const) {
        const top = levels.reduce((a, l) => (l[1] > a[1] ? l : a), levels[0]!);
        if (levels.length >= NEAR && top[1] >= WALL * median(levels.map((l) => l[1])))
          out.push({ id: "parede", name: READINGS.parede, side, text: `${n(top[1])} contratos de ${side > 0 ? "compra" : "venda"} parados em ${n(top[0])}.` });
      }
    }
    if (pace.usual && pace.minute >= HURRY * pace.usual) {
      const minute = [...s.seconds].filter(([at]) => at > now - MINUTE);
      const lead = Math.sign(sum(minute, ([, x]) => x[0] - x[1])) as 1 | -1 | 0;
      out.push({ id: "ritmo", name: READINGS.ritmo, side: lead, text: `${n(pace.minute)} contratos no último minuto; o comum nos últimos 10 é ${n(pace.usual)}.` });
    }
    const big = s.big.filter((o) => o.ts > now - RECENT);
    const [bought, sold] = [1, -1].map((side) => sum(big.filter((o) => o.side === side), (o) => o.quantity)) as [number, number];
    if (big.length >= 3 && Math.max(bought, sold) >= LEAD * Math.min(bought, sold) && bought !== sold)
      out.push({ id: "lotes", name: READINGS.lotes, side: bought > sold ? 1 : -1, text: `Em 5 minutos, ordens de ${BIG[asset]} contratos ou mais: ${n(bought)} comprados e ${n(sold)} vendidos.` });
    const swept = s.sweeps.find((o) => o.ts > now - MINUTE);
    if (swept)
      out.push({ id: "varrida", name: READINGS.varrida, side: swept.side, text: `${n(swept.quantity)} contratos ${swept.side > 0 ? "comprados" : "vendidos"} de ${n(swept.from)} até ${n(swept.to)}.` });
    return out;
  }
}
