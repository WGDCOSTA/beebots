// The style of each broker as an aggressor, from the files that the nightly diary keeps of the last month. B3 names the
// broker, never the client: a broker is a crowd, not a person.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Asset } from "../scalp/download.js";
import { unpackFlow } from "../scalp/flow.js";

export interface BrokerRow {
  code: number;
  name: string;
  /** Of all contracts that hit the market. */
  share: number;
  /** Contracts in each order. */
  perOrder: number;
  /** Of its contracts, the share in big orders. */
  big: number;
  /** Bought less sold in the last session. */
  net: number;
}
export interface BrokersView {
  sessions: number;
  last: string;
  rows: BrokerRow[];
}

const NAMES: Record<number, string> = { 3: "XP", 8: "UBS", 39: "Ágora", 85: "BTG", 88: "CM Capital", 120: "Genial", 1618: "Ideal", 4090: "Toro" };
export const brokerName = (code: number) => NAMES[code] ?? `Corretora ${code}`;
const SESSIONS = 20;
const SHOWN = 12;

interface Sum {
  hit: number;
  orders: number;
  big: number;
  net: number;
}

export class Brokers {
  /** A day never changes once written. */
  private read = new Map<string, Map<number, Sum> | null>();

  constructor(private dir: string) {}

  /** Null before the first night. One file at a time, so that the live data is not kept waiting. */
  async of(asset: Asset): Promise<BrokersView | null> {
    const folder = join(this.dir, "agressao");
    const names = await readdir(folder).catch(() => [] as string[]);
    const files = names.flatMap((name) => {
      const m = /^(WIN|WDO)\w+_(\d{4}-\d{2}-\d{2})\.gz$/.exec(name);
      return m?.[1] === asset ? [{ name, date: m[2]! }] : [];
    });
    const days: Array<{ date: string; sums: Map<number, Sum> }> = [];
    for (const { name, date } of files.sort((a, b) => b.date.localeCompare(a.date)).slice(0, SESSIONS)) {
      const sums = await this.day(join(folder, name));
      if (sums) days.push({ date, sums });
    }
    if (!days.length) return null;
    const all = new Map<number, Sum>();
    for (const { sums } of days)
      for (const [code, s] of sums) {
        const a = all.get(code) ?? { hit: 0, orders: 0, big: 0, net: 0 };
        all.set(code, { hit: a.hit + s.hit, orders: a.orders + s.orders, big: a.big + s.big, net: 0 });
      }
    const hit = [...all.values()].reduce((a, s) => a + s.hit, 0);
    const rows = [...all]
      .filter(([, s]) => s.hit > 0)
      .sort((a, b) => b[1].hit - a[1].hit)
      .slice(0, SHOWN)
      .map(([code, s]) => ({ code, name: brokerName(code), share: s.hit / hit, perOrder: s.hit / s.orders, big: s.big / s.hit, net: days[0]!.sums.get(code)?.net ?? 0 }));
    return { sessions: days.length, last: days[0]!.date, rows };
  }

  private async day(path: string): Promise<Map<number, Sum> | null> {
    const had = this.read.get(path);
    if (had !== undefined) return had;
    let out: Map<number, Sum> | null = null;
    try {
      const sums = new Map<number, Sum>();
      for (const s of unpackFlow(await readFile(path)).steps) {
        const a = sums.get(s.broker) ?? { hit: 0, orders: 0, big: 0, net: 0 };
        sums.set(s.broker, a);
        a.hit += s.buyHit + s.sellHit;
        a.orders += s.orders;
        a.big += s.bigBuy + s.bigSell;
        a.net += s.buyHit - s.sellHit;
      }
      out = sums;
    } catch {
      // The nightly diary tells of a broken file; here that day is only left out.
    }
    this.read.set(path, out);
    return out;
  }
}
