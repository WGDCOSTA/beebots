// The style of each broker as an aggressor, from the files that the nightly diary keeps of the last month. B3 names the
// broker, never the client: a broker is a crowd, not a person.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { b3Time } from "../calendar.js";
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
  /** Of its contracts, the share in each of the HOURS. */
  hours: number[];
  /** Pairs of five minutes in a row, and those in which it stayed on the same side. */
  again: { n: number; k: number };
  /** Of what it hit in a day, how much was left on one side; the mean of the days. */
  lean: number;
}
export interface BrokersView {
  sessions: number;
  last: string;
  /** The first of the hours, in Brasília. */
  from: number;
  /** In each hour of a session, on average: contracts that hit the market, and of those the share in big orders. */
  hours: Array<{ contracts: number; big: number }>;
  rows: BrokerRow[];
}

const NAMES: Record<number, string> = { 3: "XP", 8: "UBS", 39: "Ágora", 85: "BTG", 88: "CM Capital", 120: "Genial", 1618: "Ideal", 4090: "Toro" };
export const brokerName = (code: number) => NAMES[code] ?? `Corretora ${code}`;
const SESSIONS = 20;
const SHOWN = 12;
const [FROM, HOURS] = [9, 10];
const [HOUR, FIVE] = [3_600_000, 300_000];

interface Sum {
  hit: number;
  orders: number;
  big: number;
  net: number;
  hours: number[];
  bigs: number[];
  again: { n: number; k: number };
  lean: number;
}
const nothing = (): Sum => ({ hit: 0, orders: 0, big: 0, net: 0, hours: Array<number>(HOURS).fill(0), bigs: Array<number>(HOURS).fill(0), again: { n: 0, k: 0 }, lean: 0 });
const plus = (a: number[], b: number[]) => a.map((x, i) => x + b[i]!);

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
        const a = all.get(code) ?? nothing();
        all.set(code, {
          hit: a.hit + s.hit, orders: a.orders + s.orders, big: a.big + s.big, net: 0, hours: plus(a.hours, s.hours), bigs: plus(a.bigs, s.bigs),
          again: { n: a.again.n + s.again.n, k: a.again.k + s.again.k }, lean: a.lean + s.lean,
        });
      }
    const hit = [...all.values()].reduce((a, s) => a + s.hit, 0);
    const rows = [...all]
      .filter(([, s]) => s.hit > 0)
      .sort((a, b) => b[1].hit - a[1].hit)
      .slice(0, SHOWN)
      .map(([code, s]) => ({ code, name: brokerName(code), share: s.hit / hit, perOrder: s.hit / s.orders, big: s.big / s.hit, net: days[0]!.sums.get(code)?.net ?? 0, hours: s.hours.map((x) => x / s.hit), again: s.again, lean: s.lean / days.filter((d) => d.sums.has(code)).length }));
    const [contracts, big] = [...all.values()].reduce(([a, b], s) => [plus(a, s.hours), plus(b, s.bigs)], [nothing().hours, nothing().bigs]);
    return { sessions: days.length, last: days[0]!.date, from: FROM, hours: contracts.map((c, i) => ({ contracts: c / days.length, big: c ? big[i]! / c : 0 })), rows };
  }

  private async day(path: string): Promise<Map<number, Sum> | null> {
    const had = this.read.get(path);
    if (had !== undefined) return had;
    let out: Map<number, Sum> | null = null;
    try {
      const sums = new Map<number, Sum>();
      const flow = unpackFlow(await readFile(path));
      const midnight = b3Time(flow.date, "00:00");
      /** What each broker left on one side in each five minutes. */
      const fives = new Map<number, Map<number, number>>();
      for (const s of flow.steps) {
        const a = sums.get(s.broker) ?? nothing();
        sums.set(s.broker, a);
        a.hit += s.buyHit + s.sellHit;
        a.orders += s.orders;
        a.big += s.bigBuy + s.bigSell;
        a.net += s.buyHit - s.sellHit;
        const hour = Math.max(0, Math.min(HOURS - 1, Math.floor((s.at - midnight) / HOUR) - FROM));
        a.hours[hour]! += s.buyHit + s.sellHit;
        a.bigs[hour]! += s.bigBuy + s.bigSell;
        const five = Math.floor(s.at / FIVE);
        const mine = fives.get(s.broker) ?? new Map<number, number>();
        fives.set(s.broker, mine.set(five, (mine.get(five) ?? 0) + s.buyHit - s.sellHit));
      }
      for (const [code, a] of sums) {
        a.lean = a.hit ? Math.abs(a.net) / a.hit : 0;
        const mine = fives.get(code)!;
        for (const [five, net] of mine) {
          const next = mine.get(five + 1);
          if (!net || !next) continue;
          a.again.n++;
          if (net > 0 === next > 0) a.again.k++;
        }
      }
      out = sums;
    } catch {
      // The nightly diary tells of a broken file; here that day is only left out.
    }
    this.read.set(path, out);
    return out;
  }
}
