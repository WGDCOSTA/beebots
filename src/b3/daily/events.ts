// Dividends, splits and bonuses. B3 publishes them on its listed-companies pages, for delisted companies too, by the
// trading name of each period. Yahoo fills in only the splits and bonuses missing from B3's list.
import type { DailyStore } from "./store.js";
import type { Net } from "./download.js";

export type CashKind = "DIVIDENDO" | "JCP" | "RENDIMENTO";

export interface CashEvent {
  cls: string;
  /** Last session with the right to it. */
  lastDay: string;
  kind: CashKind;
  /** R$ per share, before tax. */
  value: number;
  priorClose: number | null;
}

export interface SplitEvent {
  /** From B3, the last session with the old shares; from Yahoo or by hand, the first with the new ones. */
  day: string;
  /** New shares per old one. */
  factor: number;
  source: "b3" | "yahoo" | "manual";
}

const B3 = "https://sistemaswebb3-listados.b3.com.br/listedCompaniesProxy/CompanyCall";
const YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart";
/** At 0.7 s B3 started refusing after about a hundred questions. */
const PAUSE_MS = 2_000;
const WAITS_MS = [30_000, 120_000];
const REFRESH_DAYS = 7;
const TRADING_DAYS = 30;

export const tradingName = (name: string) => name.replace(/[./]/g, "").replace(/\s+/g, " ").trim();
const number = (s: string) => Number(s.replaceAll(".", "").replace(",", "."));
const iso = (br: string) => `${br.slice(6, 10)}-${br.slice(3, 5)}-${br.slice(0, 2)}`;
const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

/** B3 writes splits and bonuses as the percentage of new shares, and reverse splits as the multiplier. */
export function factorOf(label: string, value: number): number | null {
  if (!(value > 0)) return null;
  if (label === "DESDOBRAMENTO" || label === "BONIFICACAO") return 1 + value / 100;
  return label === "GRUPAMENTO" ? value : null;
}

export function yahooFactor(ratio: string): number | null {
  const [a, b] = ratio.split(":").map(Number);
  return a! > 0 && b! > 0 ? a! / b! : null;
}

interface CashPage {
  page?: { totalPages?: number };
  results?: Array<{ typeStock: string; valueCash: string; corporateAction: string; lastDatePriorEx: string; quotedPerShares: string; closingPricePriorExDate: string | null }>;
}
interface Supplement {
  stockDividends?: Array<{ label: string; factor: string; lastDatePrior: string; isinCode: string }>;
}

/** `last` is the newest session of what is being asked about. */
const isDue = (last: string, when: string | null, today: string) =>
  when === null || (daysBetween(last, today) <= TRADING_DAYS && daysBetween(when, today) >= REFRESH_DAYS);

/** What was never asked, or was asked over a week ago about a share that still trades. */
export function dueEvents(store: DailyStore, tickers: string[], today: string): { names: string[]; codes: string[] } {
  const names = new Map<string, string>();
  const codes = new Map<string, string>();
  const newest = (m: Map<string, string>, key: string, last: string) => void ((m.get(key) ?? "") < last && m.set(key, last));
  for (const n of store.names(tickers)) {
    newest(names, tradingName(n.name), n.last);
    newest(codes, n.ticker.slice(0, 4), n.last);
  }
  const due = (kind: string, m: Map<string, string>) => [...m].filter(([k, last]) => isDue(last, store.askedAt(kind, k), today)).map(([k]) => k);
  return { names: due("cash", names), codes: due("splits", codes) };
}

/** Asks about these codes only what is missing or a week old. Safe to interrupt: each answer is kept as it arrives. */
export async function updateEvents(store: DailyStore, tickers: string[], d: Net & { today: string }): Promise<{ asked: number; left: number }> {
  let asked = 0;

  async function ask<T>(url: string): Promise<T> {
    for (let i = 0; ; i++) {
      asked++;
      const body = await d
        .fetch(url, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20_000) })
        .then(async (r) => {
          const text = await r.text();
          // An empty reply means that B3 has nothing under that name. A refusal is a web page.
          return r.ok ? (JSON.parse(text || "{}") as T) : null;
        })
        .catch(() => null);
      if (body !== null) {
        await d.sleep(PAUSE_MS);
        return body;
      }
      if (i === WAITS_MS.length) throw new Error("A B3 recusou as consultas de proventos; tente mais tarde. O que já veio está guardado.");
      d.log("A B3 recusou a consulta. Aguardando...");
      await d.sleep(WAITS_MS[i]!);
    }
  }
  const b3 = <T>(method: string, params: object) => ask<T>(`${B3}/${method}/${encodeURIComponent(Buffer.from(JSON.stringify(params)).toString("base64"))}`);

  const { names: dueNames, codes: dueCodes } = dueEvents(store, tickers, d.today);
  for (const [i, name] of dueNames.entries()) {
    if (i % 20 === 0) d.log(`Dividendos: ${i} de ${dueNames.length} empresas.`);
    const rows: CashEvent[] = [];
    for (let page = 1, pages = 1; page <= pages; page++) {
      const r = await b3<CashPage>("GetListedCashDividends", { language: "pt-br", pageNumber: page, pageSize: 100, tradingName: name });
      pages = r.page?.totalPages ?? 0;
      for (const x of r.results ?? []) {
        const per = Number(x.quotedPerShares) || 1;
        const prior = x.closingPricePriorExDate ? number(x.closingPricePriorExDate) / per : 0;
        rows.push({
          cls: x.typeStock,
          lastDay: iso(x.lastDatePriorEx),
          kind: x.corporateAction === "JRS CAP PROPRIO" ? "JCP" : x.corporateAction === "RENDIMENTO" ? "RENDIMENTO" : "DIVIDENDO",
          value: number(x.valueCash) / per,
          priorClose: prior > 0 ? prior : null,
        });
      }
    }
    store.putCash(name, rows, d.today);
  }

  for (const [i, code] of dueCodes.entries()) {
    if (i % 20 === 0) d.log(`Desdobramentos: ${i} de ${dueCodes.length} empresas.`);
    const r = await b3<Supplement[] | Supplement>("GetListedSupplementCompany", { issuingCompany: code, language: "pt-br" });
    const list = (Array.isArray(r) ? r[0]?.stockDividends : r.stockDividends) ?? [];
    store.putSplits(
      "b3",
      code,
      list.flatMap((x) => {
        const factor = factorOf(x.label, number(x.factor));
        return factor === null ? [] : [{ day: iso(x.lastDatePrior), factor, isin: x.isinCode }];
      }),
      d.today,
    );
  }

  let left = 0;
  for (const ticker of tickers) {
    const known = new Set(store.splits(ticker).map((s) => s.day));
    const unexplained = store.marks(ticker).filter((m) => /[BG]/.test(m.mark) && !known.has(m.previous));
    if (!unexplained.length || !isDue(unexplained.at(-1)!.date, store.askedAt("yahoo", ticker), d.today)) continue;
    asked++;
    const splits = await d
      .fetch(`${YAHOO}/${ticker}.SA?period1=1230768000&period2=${Math.floor(Date.parse(d.today) / 1000) + 86_400}&interval=3mo&events=split`, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20_000) })
      .then(async (r) => {
        if (r.status === 404) return []; // delisted: Yahoo does not know it
        const body = (await r.json()) as { chart: { result: Array<{ events?: { splits?: Record<string, { date: number; splitRatio: string }> } }> } };
        return Object.values(body.chart.result[0]!.events?.splits ?? {});
      })
      .catch(() => null);
    if (splits === null) left++;
    else {
      store.putSplits(
        "yahoo",
        ticker,
        splits.flatMap((s) => {
          const factor = yahooFactor(s.splitRatio);
          return factor === null ? [] : [{ day: new Date(s.date * 1000).toISOString().slice(0, 10), factor, isin: "" }];
        }),
        d.today,
      );
    }
    await d.sleep(PAUSE_MS);
  }
  if (left) d.log(`O Yahoo não respondeu sobre ${left} ações. Rode de novo mais tarde.`);
  return { asked, left };
}
