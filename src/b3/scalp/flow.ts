// Who hit the market, broker by broker. B3 names both brokers of a trade but not which one took the other's price; this
// works it out. A broker gathers thousands of clients: what shows here is the group, never a person.
import { gunzipSync, gzipSync } from "node:zlib";
import type { Asset } from "./download.js";
import { COST } from "./sim.js";
import type { Listener, Raw } from "./trades.js";

export const STEP_MS = 10_000;
/** Contracts from which one order counts as big. */
export const BIG: Record<Asset, number> = { WIN: 100, WDO: 20 };
export const SWEEP_TICKS = 6;

/** One broker in one step, in contracts. Hit: took the price that waited on the other side. Rest: was the one waiting. */
export interface Step {
  at: number;
  broker: number;
  buyHit: number;
  sellHit: number;
  buyRest: number;
  sellRest: number;
  orders: number;
  bigBuy: number;
  bigSell: number;
}
/** One order that ran through several prices. */
export interface Sweep {
  ts: number;
  broker: number;
  side: 1 | -1;
  q: number;
  from: number;
  to: number;
}
export interface Flow {
  symbol: string;
  date: string;
  /** Share of the volume whose aggressor is clear; the rest follows the last price change. */
  sure: number;
  steps: Step[];
  sweeps: Sweep[];
}

/** The length of the run of equal brokers that each trade belongs to. */
function runs(trades: Raw[], broker: (r: Raw) => number): number[] {
  const out: number[] = [];
  for (let i = 0; i < trades.length; ) {
    let j = i;
    while (j < trades.length && broker(trades[j]!) === broker(trades[i]!)) j++;
    for (const n = j - i; i < j; i++) out.push(n);
  }
  return out;
}

export class FlowBuilder implements Listener {
  private steps = new Map<number, Map<number, Step>>();
  private sweeps: Sweep[] = [];
  private same: Raw[] = [];
  private price = NaN;
  private direction: 1 | -1 | 0 = 0;
  private volume = 0;
  private clear = 0;

  constructor(private symbol: string, private date: string, private asset: Asset) {}

  begin(): void {
    this.steps.clear();
    this.sweeps = [];
    this.same = [];
    this.price = NaN;
    this.direction = 0;
    this.volume = this.clear = 0;
  }

  trade(r: Raw): void {
    if (this.same.length && this.same[0]!.ts !== r.ts) this.settle();
    this.same.push(r);
  }

  /** Trades of the same millisecond: one order against many leaves its broker repeated on one side. */
  private settle(): void {
    const t = this.same;
    this.same = [];
    const [buyers, sellers] = [runs(t, (r) => r.buyer), runs(t, (r) => r.seller)];
    let order: Sweep | null = null;
    t.forEach((r, i) => {
      if (r.price > this.price) this.direction = 1;
      else if (r.price < this.price) this.direction = -1;
      this.price = r.price;
      const lead = buyers[i]! - sellers[i]!;
      this.volume += r.q;
      if (lead) this.clear += r.q;
      const side = lead ? (Math.sign(lead) as 1 | -1) : this.direction;
      if (!side) return;
      const [hit, rest] = side > 0 ? [r.buyer, r.seller] : [r.seller, r.buyer];
      const [mine, other] = [this.step(r.ts, hit), this.step(r.ts, rest)];
      if (side > 0) {
        mine.buyHit += r.q;
        other.sellRest += r.q;
      } else {
        mine.sellHit += r.q;
        other.buyRest += r.q;
      }
      if (order && order.broker === hit && order.side === side) {
        order.q += r.q;
        order.to = r.price;
      } else {
        this.close(order);
        order = { ts: r.ts, broker: hit, side, q: r.q, from: r.price, to: r.price };
      }
    });
    this.close(order);
  }

  private close(o: Sweep | null): void {
    if (!o) return;
    const s = this.step(o.ts, o.broker);
    s.orders++;
    if (o.q >= BIG[this.asset]) s[o.side > 0 ? "bigBuy" : "bigSell"] += o.q;
    if ((o.to - o.from) * o.side >= SWEEP_TICKS * COST[this.asset].tick) this.sweeps.push(o);
  }

  private step(ts: number, broker: number): Step {
    const at = Math.floor(ts / STEP_MS) * STEP_MS;
    let brokers = this.steps.get(at);
    if (!brokers) this.steps.set(at, (brokers = new Map()));
    let s = brokers.get(broker);
    if (!s) brokers.set(broker, (s = { at, broker, buyHit: 0, sellHit: 0, buyRest: 0, sellRest: 0, orders: 0, bigBuy: 0, bigSell: 0 }));
    return s;
  }

  end(): Flow {
    if (this.same.length) this.settle();
    const steps = [...this.steps.values()].flatMap((x) => [...x.values()]).sort((a, b) => a.at - b.at || a.broker - b.broker);
    return { symbol: this.symbol, date: this.date, sure: this.volume ? this.clear / this.volume : 0, steps, sweeps: this.sweeps.sort((a, b) => a.ts - b.ts) };
  }
}

const COLUMNS = ["at", "broker", "buyHit", "sellHit", "buyRest", "sellRest", "orders", "bigBuy", "bigSell"] as const;

/** Our own file: a JSON line with the sweeps, then one column for each number of a step. */
export function packFlow({ steps, ...rest }: Flow): Buffer {
  const head = Buffer.from(`${JSON.stringify({ ...rest, n: steps.length })}\n`);
  return gzipSync(Buffer.concat([head, ...COLUMNS.map((k) => Buffer.from(Float64Array.from(steps, (s) => s[k]).buffer))]), { level: 6 });
}

export function unpackFlow(b: Buffer): Flow {
  const raw = gunzipSync(b);
  const from = raw.indexOf(10) + 1;
  const { n, ...rest } = JSON.parse(raw.subarray(0, from).toString()) as Omit<Flow, "steps"> & { n: number };
  if (raw.length !== from + n * 8 * COLUMNS.length) throw new Error(`Arquivo de agressão guardado com defeito: ${rest.symbol} de ${rest.date}.`);
  // Copied, because a Float64Array must start at a multiple of 8.
  const all = new Float64Array(new Uint8Array(raw.subarray(from)).buffer);
  const steps = Array.from({ length: n }, (_, i) => Object.fromEntries(COLUMNS.map((k, c) => [k, all[c * n + i]!])) as unknown as Step);
  return { ...rest, steps };
}
