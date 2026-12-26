// The market as strategies and the simulator see it: every share aligned to the exchange's sessions.
import type { Day } from "./adjust.js";
import { universe } from "./universe.js";

export interface Paper {
  ticker: string;
  days: Day[];
  /** Session → position in `days`, or −1 when it did not trade. */
  row: Int32Array;
}

export interface Ctx {
  sessions: string[];
  papers: Map<string, Paper>;
  /** Month → codes, most liquid first. */
  uni: Map<string, string[]>;
  /** R$ 1.00 kept at the interbank rate since the first session. */
  cdi: Float64Array;
  /** Equal-weight basket of the month's universe, before costs. */
  index: Float64Array;
}

/** Return on that day for whoever held it the session before; 0 across an unexplained event. */
export const dayReturn = (days: Day[], j: number): number => {
  if (j === 0 || days[j]!.brk) return 0;
  return (days[j]!.close * days[j]!.adj) / (days[j - 1]!.close * days[j - 1]!.adj) - 1;
};

export function context(series: ReadonlyMap<string, Day[]>, sessions: string[], rates: ReadonlyMap<string, number>): Ctx {
  const at = new Map(sessions.map((d, i) => [d, i]));
  const papers = new Map<string, Paper>();
  const volumes = new Map<string, Float64Array>();
  for (const [ticker, all] of series) {
    const days = all.filter((d) => at.has(d.date));
    if (!days.length) continue;
    const row = new Int32Array(sessions.length).fill(-1);
    const volume = new Float64Array(sessions.length);
    days.forEach((d, j) => {
      row[at.get(d.date)!] = j;
      volume[at.get(d.date)!] = d.volume;
    });
    papers.set(ticker, { ticker, days, row });
    volumes.set(ticker, volume);
  }
  const uni = universe(volumes, sessions);

  const cdi = new Float64Array(sessions.length).fill(1);
  const index = new Float64Array(sessions.length).fill(1);
  const dates = [...rates.keys()].sort();
  let k = dates.findIndex((d) => d >= (sessions[0] ?? ""));
  if (k < 0) k = dates.length;
  for (let i = 1; i < sessions.length; i++) {
    let growth = 1;
    for (; k < dates.length && dates[k]! < sessions[i]!; k++) growth *= 1 + rates.get(dates[k]!)!;
    cdi[i] = cdi[i - 1]! * growth;

    const members = uni.get(sessions[i]!.slice(0, 7)) ?? [];
    let sum = 0;
    for (const t of members) {
      const p = papers.get(t)!;
      const j = p.row[i]!;
      if (j > 0) sum += dayReturn(p.days, j);
    }
    index[i] = index[i - 1]! * (1 + (members.length ? sum / members.length : 0));
  }
  return { sessions, papers, uni, cdi, index };
}
