// The same share under another code. Without this list, a rename would look like a company leaving the exchange.
import type { DailyRow } from "./cotahist.js";
import type { DailyStore } from "./store.js";

/** [old code, new code, last session of the old one]. Each was checked: next session, same class, price within 10%. */
export const RENAMES: ReadonlyArray<readonly [from: string, to: string, last: string]> = [
  ["ITAU3", "ITUB3", "2009-05-19"],
  ["ITAU4", "ITUB4", "2009-05-19"],
  ["VCPA3", "FIBR3", "2009-11-17"],
  ["PRGA3", "BRFS3", "2009-12-09"],
  ["VNET3", "CIEL3", "2009-12-17"],
  ["MARI3", "AMAR3", "2010-06-25"],
  ["ACGU3", "TERI3", "2010-08-12"],
  ["ABNB3", "VLID3", "2010-11-09"],
  ["INPR3", "VIVR3", "2011-05-04"],
  ["TCSL3", "TIMP3", "2011-08-02"],
  ["TLPP3", "VIVT3", "2011-10-05"],
  ["TLPP4", "VIVT4", "2011-10-05"],
  ["ECOD3", "VAGR3", "2011-10-11"],
  ["DROG3", "RADL3", "2011-12-16"],
  ["BRTO3", "OIBR3", "2012-04-05"],
  ["BRTO4", "OIBR4", "2012-04-05"],
  ["TRNA11", "TAEE11", "2012-05-25"],
  ["OHLB3", "ARTR3", "2012-12-21"],
  ["MPXE3", "ENEV3", "2013-10-21"],
  ["LLXL3", "PRML3", "2014-04-03"],
  ["BPNM4", "BPAN4", "2014-08-04"],
  ["IMCH3", "MEAL3", "2015-03-30"],
  ["HRTP3", "PRIO3", "2015-06-25"],
  ["ABRE3", "SEDU3", "2015-07-27"],
  ["TBLE3", "EGIE3", "2016-07-20"],
  ["VAGR3", "TESA3", "2016-11-04"],
  ["RUMO3", "RAIL3", "2017-03-10"],
  ["PARC3", "WIZS3", "2017-05-02"],
  ["SMLE3", "SMLS3", "2017-10-20"],
  ["BVMF3", "B3SA3", "2018-03-23"],
  ["BRIN3", "APER3", "2018-12-21"],
  ["QGEP3", "ENAT3", "2019-04-23"],
  ["ESTC3", "YDUQ3", "2019-07-22"],
  ["KROT3", "COGN3", "2019-10-10"],
  ["FJTA4", "TASA4", "2019-11-11"],
  ["NATU3", "NTCO3", "2019-12-17"],
  ["TIMP3", "TIMS3", "2020-10-09"],
  ["CNTO3", "SBFG3", "2021-03-30"],
  ["BTOW3", "AMER3", "2021-07-16"],
  ["VVAR3", "VIIA3", "2021-08-13"],
  ["DTEX3", "DXCO3", "2021-08-18"],
  ["BRDT3", "VBBR3", "2021-10-21"],
  ["BBRK3", "NEXP3", "2022-05-17"],
  ["BKBR3", "ZAMP3", "2022-10-25"],
  ["WIZS3", "WIZC3", "2023-02-08"],
  ["VIIA3", "BHIA3", "2023-09-19"],
  ["ALSO3", "ALOS3", "2023-10-24"],
  ["MEGA3", "SRNA3", "2023-12-01"],
  ["ARZZ3", "AZZA3", "2024-07-31"],
  ["RRRP3", "BRAV3", "2024-09-06"],
  ["TRPL4", "ISAE4", "2024-11-14"],
  ["BRIT3", "BRST3", "2024-12-04"],
  ["CCRO3", "MOTV3", "2025-04-30"],
  ["MBLY3", "TOKY3", "2025-06-02"],
  ["NTCO3", "NATU3", "2025-07-01"],
  ["MRFG3", "MBRF3", "2025-09-22"],
  ["EMBR3", "EMBJ3", "2025-10-31"],
  ["ELET3", "AXIA3", "2025-11-07"],
  ["ELET6", "AXIA6", "2025-11-07"],
  ["GUAR3", "RIAA3", "2026-02-04"],
  ["ODPV3", "SAUD3", "2026-05-04"],
];

export interface Segment {
  ticker: string;
  /** Exclusive. */
  after: string;
  /** Inclusive. */
  until: string;
}

/** Which stretches of which codes make up each share, under its newest code. */
export function segments(tickers: string[]): Map<string, Segment[]> {
  const out = new Map<string, Segment[]>(tickers.map((t) => [t, [{ ticker: t, after: "", until: "9999" }]]));
  for (const [from, to, last] of RENAMES) {
    const past = out.get(from);
    if (!past || !tickers.includes(to)) continue;
    const old = past.map((s) => ({ ...s }));
    old.at(-1)!.until = last;
    // A code given up can come back later (NATU3, in 2025): what follows is a new stretch.
    if (tickers.includes(from) && RENAMES.some(([, again, when]) => again === from && when > last)) out.set(from, []);
    else out.delete(from);
    out.set(to, [...old, { ticker: to, after: last, until: "9999" }]);
  }
  return out;
}

export function linkedRows(store: DailyStore, only?: ReadonlySet<string>): Map<string, DailyRow[]> {
  const out = new Map<string, DailyRow[]>();
  for (const [key, parts] of segments(store.tickers())) {
    if (only && !only.has(key)) continue;
    const rows = parts.flatMap((p) => store.series(p.ticker).filter((r) => r.date > p.after && r.date <= p.until));
    if (rows.length) out.set(key, rows);
  }
  return out;
}

/** Shares that vanish just before a similar one appears. For a person to judge: some are coincidences. */
export function renameCandidates(store: DailyStore): Array<{ from: string; to: string; last: string; ratio: number }> {
  const left = new Set(RENAMES.map(([from]) => from));
  const arrived = new Set(RENAMES.map(([, to]) => to));
  const at = new Map(store.sessions().map((d, i) => [d, i]));
  const ends = store.tickers().map((t) => {
    const s = store.series(t);
    return { t, first: s[0]!, last: s.at(-1)! };
  });
  const starts = new Map<number, typeof ends>();
  for (const e of ends) starts.set(at.get(e.first.date)!, [...(starts.get(at.get(e.first.date)!) ?? []), e]);
  return ends.flatMap((e) =>
    [1, 2, 3]
      .flatMap((gap) => starts.get(at.get(e.last.date)! + gap) ?? [])
      .map((n) => ({ from: e.t, to: n.t, last: e.last.date, ratio: n.first.open / e.last.close }))
      .filter((c) => c.from.slice(4) === c.to.slice(4) && c.ratio > 0.8 && c.ratio < 1.25 && !left.has(c.from) && !arrived.has(c.to)),
  );
}
