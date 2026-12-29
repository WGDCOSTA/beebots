// The stock indexes of the world and what else moves Brazil's: price, changes, and when each exchange opens. The prices are
// the public ones of Yahoo's site, up to 20 minutes late, asked for only while someone looks at the page. The bee of the indices asks for its own (../indices).
import { hhmm, localParts, tzOffsetMs } from "../../lab/gold/time.js";
import { sessionOn } from "../calendar.js";
import { HOLIDAYS } from "./holidays.js";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export type Region = "americas" | "europa" | "asia" | "oriente" | "outros";
export interface Market {
  id: string;
  symbol: string;
  name: string;
  country: string;
  /** Two letters. */
  code: string;
  region: Region;
  tz: string;
  /** Normal hours, in the exchange's own time; two when it stops for lunch. Empty: trades almost all day. */
  hours: ReadonlyArray<readonly [string, string]>;
  /** Sunday to Thursday. */
  sunday?: boolean;
  /** Closes earlier on Fridays. */
  friday?: string;
  digits: number;
}
const NY = "America/New_York";
type Row = [id: string, symbol: string, name: string, country: string, code: string, tz: string, hours: string];
const rows = (region: Region, all: Row[]): Market[] =>
  all.map(([id, symbol, name, country, code, tz, hours]) => ({
    id, symbol, name, country, code, region, tz, digits: 0,
    hours: hours.replace("dom ", "").split(" ").filter(Boolean).map((x) => x.split("-") as [string, string]),
    ...(hours.startsWith("dom ") && { sunday: true }),
    ...(id === "ta35" && { friday: "13:50" }),
  }));

/** Normal hours, compared with the ones Yahoo gives on 2026-12-28. Mexico follows New York's clock. */
export const MARKETS: readonly Market[] = [
  ...rows("americas", [
    ["ibovespa", "^BVSP", "Ibovespa", "Brasil", "BR", "America/Sao_Paulo", "10:00-18:00"],
    ["sp500", "^GSPC", "S&P 500", "Estados Unidos", "US", NY, "09:30-16:00"],
    ["nasdaq", "^IXIC", "Nasdaq", "Estados Unidos", "US", NY, "09:30-16:00"],
    ["dow", "^DJI", "Dow Jones", "Estados Unidos", "US", NY, "09:30-16:00"],
    ["russell", "^RUT", "Russell 2000", "Estados Unidos", "US", NY, "09:30-16:00"],
    ["tsx", "^GSPTSE", "TSX", "Canadá", "CA", "America/Toronto", "09:30-16:00"],
    ["ipc", "^MXX", "IPC", "México", "MX", NY, "09:30-16:00"],
  ]),
  ...rows("europa", [
    ["stoxx50", "^STOXX50E", "Euro Stoxx 50", "Zona do euro", "EU", "Europe/Berlin", "09:00-17:30"],
    ["ftse", "^FTSE", "FTSE 100", "Reino Unido", "GB", "Europe/London", "08:00-16:30"],
    ["dax", "^GDAXI", "DAX", "Alemanha", "DE", "Europe/Berlin", "09:00-17:30"],
    ["cac", "^FCHI", "CAC 40", "França", "FR", "Europe/Paris", "09:00-17:30"],
    ["mib", "FTSEMIB.MI", "FTSE MIB", "Itália", "IT", "Europe/Rome", "09:00-17:30"],
    ["ibex", "^IBEX", "IBEX 35", "Espanha", "ES", "Europe/Madrid", "09:00-17:30"],
    ["smi", "^SSMI", "SMI", "Suíça", "CH", "Europe/Zurich", "09:00-17:30"],
    ["aex", "^AEX", "AEX", "Holanda", "NL", "Europe/Amsterdam", "09:00-17:30"],
    ["bel20", "^BFX", "BEL 20", "Bélgica", "BE", "Europe/Brussels", "09:00-17:30"],
    ["psi", "PSI20.LS", "PSI", "Portugal", "PT", "Europe/Lisbon", "08:00-16:30"],
    ["iseq", "^ISEQ", "ISEQ", "Irlanda", "IE", "Europe/Dublin", "08:00-16:30"],
    ["atx", "^ATX", "ATX", "Áustria", "AT", "Europe/Vienna", "09:00-17:30"],
    ["omxs30", "^OMX", "OMX 30", "Suécia", "SE", "Europe/Stockholm", "09:00-17:30"],
    ["omxc25", "^OMXC25", "OMX 25", "Dinamarca", "DK", "Europe/Copenhagen", "09:00-17:00"],
    ["omxh25", "^OMXH25", "OMX Helsinki", "Finlândia", "FI", "Europe/Helsinki", "10:00-18:30"],
    ["obx", "OBX.OL", "OBX", "Noruega", "NO", "Europe/Oslo", "09:00-16:20"],
    ["wig20", "WIG20.WA", "WIG20", "Polônia", "PL", "Europe/Warsaw", "09:00-17:00"],
    ["atenas", "GD.AT", "Atenas Geral", "Grécia", "GR", "Europe/Athens", "10:15-17:20"],
    ["bist", "XU100.IS", "BIST 100", "Turquia", "TR", "Europe/Istanbul", "10:00-18:00"],
  ]),
  ...rows("asia", [
    ["nikkei", "^N225", "Nikkei 225", "Japão", "JP", "Asia/Tokyo", "09:00-11:30 12:30-15:30"],
    ["xangai", "000001.SS", "Xangai", "China", "CN", "Asia/Shanghai", "09:30-11:30 13:00-15:00"],
    ["shenzhen", "399001.SZ", "Shenzhen", "China", "CN", "Asia/Shanghai", "09:30-11:30 13:00-15:00"],
    ["hangseng", "^HSI", "Hang Seng", "Hong Kong", "HK", "Asia/Hong_Kong", "09:30-12:00 13:00-16:00"],
    ["kospi", "^KS11", "KOSPI", "Coreia do Sul", "KR", "Asia/Seoul", "09:00-15:30"],
    ["taiex", "^TWII", "TAIEX", "Taiwan", "TW", "Asia/Taipei", "09:00-13:30"],
    ["nifty", "^NSEI", "Nifty 50", "Índia", "IN", "Asia/Kolkata", "09:15-15:30"],
    ["sensex", "^BSESN", "Sensex", "Índia", "IN", "Asia/Kolkata", "09:15-15:30"],
    ["sti", "^STI", "STI", "Singapura", "SG", "Asia/Singapore", "09:00-12:00 13:00-17:00"],
    ["jci", "^JKSE", "IDX Composite", "Indonésia", "ID", "Asia/Jakarta", "09:00-12:00 13:30-16:00"],
    ["klci", "^KLSE", "KLCI", "Malásia", "MY", "Asia/Kuala_Lumpur", "09:00-12:30 14:30-17:00"],
    ["set", "^SET.BK", "SET", "Tailândia", "TH", "Asia/Bangkok", "10:00-12:30 14:00-16:30"],
    ["vnindex", "^VNINDEX.VN", "VN-Index", "Vietnã", "VN", "Asia/Bangkok", "09:00-11:30 13:00-15:00"],
    ["psei", "PSEI.PS", "PSEi", "Filipinas", "PH", "Asia/Manila", "09:30-12:00 13:00-15:00"],
    ["asx", "^AXJO", "ASX 200", "Austrália", "AU", "Australia/Sydney", "10:00-16:00"],
    ["nzx", "^NZ50", "NZX 50", "Nova Zelândia", "NZ", "Pacific/Auckland", "10:00-16:45"],
  ]),
  ...rows("oriente", [
    ["ta35", "TA35.TA", "TA-35", "Israel", "IL", "Asia/Jerusalem", "10:00-17:25"],
    ["tasi", "^TASI.SR", "Tadawul", "Arábia Saudita", "SA", "Asia/Riyadh", "dom 10:00-15:00"],
    ["egx30", "^CASE30", "EGX 30", "Egito", "EG", "Africa/Cairo", "dom 10:00-14:30"],
    ["jse", "^J203.JO", "JSE", "África do Sul", "ZA", "Africa/Johannesburg", "09:00-17:00"],
  ]),
  ...rows("outros", [
    ["dolar", "BRL=X", "Dólar em reais", "Câmbio", "R$", NY, ""],
    ["dxy", "DX-Y.NYB", "Dólar no mundo (DXY)", "Câmbio", "US$", NY, ""],
    ["vix", "^VIX", "VIX, o medo do S&P", "Volatilidade", "VIX", NY, ""],
    ["brent", "BZ=F", "Petróleo Brent", "Futuro, em dólares", "OIL", NY, ""],
    ["wti", "CL=F", "Petróleo WTI", "Futuro, em dólares", "OIL", NY, ""],
    ["ouro", "GC=F", "Ouro", "Futuro, em dólares", "AU", NY, ""],
    ["cobre", "HG=F", "Cobre", "Futuro, em dólares", "CU", NY, ""],
    ["bitcoin", "BTC-USD", "Bitcoin", "Em dólares", "BTC", NY, ""],
  ]).map((m) => ({ ...m, digits: m.id === "bitcoin" ? 0 : m.id === "dolar" || m.id === "cobre" ? 4 : 2 })),
];

// ---- When it opens

const dateIn = (tz: string, ts: number) => new Date(localParts(ts, tz).dayStart).toISOString().slice(0, 10);
function timeIn(tz: string, date: string, time: string): number {
  const local = Date.parse(`${date}T00:00:00Z`) + hhmm(time) * MINUTE;
  return local - tzOffsetMs(tz, local - tzOffsetMs(tz, local));
}

export type Hours = Array<[number, number]>;
interface Special {
  /** Announced by the exchange. */
  sure: boolean;
  /** A shorter day. None: closed. */
  open?: string;
  close?: string;
}
const SPECIAL = new Map(
  Object.entries(HOLIDAYS).flatMap(([id, days]) =>
    days.split(" ").map((x): [string, Special] => {
      const [date, , maybe, open, close] = /^([\d-]{8})((\?)|@(?:([\d:]{5})-)?([\d:]{5})?)?$/.exec(x)!.slice(1);
      return [`${id} 20${date}`, { sure: !maybe, ...(open && { open }), ...(close && { close }) }];
    }),
  ),
);

/** A day of the week when it opens. */
function isUsual(m: Market, date: string): boolean {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return m.sunday ? day <= 4 : day > 0 && day < 6;
}
function isHoliday(m: Market, date: string, last: number | null): boolean {
  if (!isUsual(m, date)) return false;
  if (m.id === "ibovespa") return sessionOn("stock", date).status === "closed";
  const s = SPECIAL.get(`${m.id} ${date}`);
  if (!s || s.open || s.close) return false;
  // One that was only expected did not happen if there is a price of that day.
  return s.sure || last === null || dateIn(m.tz, last) !== date;
}

/** The sessions of the day that `now` is in, there. Empty when it does not open. `last`: when the last price is from. */
export function hoursOf(m: Market, now: number, last: number | null = null): Hours {
  const date = dateIn(m.tz, now);
  if (m.id === "ibovespa") {
    const s = sessionOn("stock", date);
    if (s.status !== "unknown") return s.status === "open" ? [[s.openMs, s.closeMs]] : [];
  }
  if (!isUsual(m, date) || isHoliday(m, date, last)) return [];
  const s = SPECIAL.get(`${m.id} ${date}`);
  const from = s?.open ?? "00:00";
  const isFriday = new Date(`${date}T00:00:00Z`).getUTCDay() === 5;
  const until = s?.close ?? (isFriday ? m.friday : undefined) ?? "24:00";
  return m.hours.flatMap(([a, b]) => {
    const [open, close] = [a > from ? a : from, b > until ? until : b];
    return open < close ? [[timeIn(m.tz, date, open), timeIn(m.tz, date, close)] as [number, number]] : [];
  });
}

export interface DayOff {
  /** There. */
  date: string;
  sure: boolean;
  /** Of a shorter day; null when it does not open. */
  hours: [number, number] | null;
}
/** The days off and the shorter ones of the next `days`, from today. */
export function daysOff(m: Market, now: number, days: number): DayOff[] {
  return Array.from({ length: days + 1 }, (_, i) => now + i * DAY).flatMap((ts): DayOff[] => {
    const date = dateIn(m.tz, ts);
    const s = SPECIAL.get(`${m.id} ${date}`);
    if (isHoliday(m, date, null)) return [{ date, sure: s?.sure ?? true, hours: null }];
    const hours = s ? hoursOf(m, ts) : [];
    return hours.length ? [{ date, sure: s!.sure, hours: [hours[0]![0], hours.at(-1)![1]] }] : [];
  });
}

export interface PhaseView {
  /** "parada": it should be open, but there are no new prices, as in a holiday that the lists do not have. */
  state: "aberta" | "almoco" | "fechada" | "feriado" | "parada";
  /** When that changes. */
  until: number | null;
}
/** Prices come up to 20 minutes late. */
const QUIET = 60 * MINUTE;
/** Longer than any holiday. */
const AHEAD = 20;
const SOON = 30;

export function phaseOf(m: Market, now: number, last: number | null): PhaseView {
  const today = hoursOf(m, now, last);
  const later = (): number | null => {
    for (let i = 1; i <= AHEAD; i++) {
      const next = hoursOf(m, now + i * DAY)[0];
      if (next) return next[0];
    }
    return null;
  };
  for (const [i, [open, close]] of today.entries()) {
    if (now < open) return { state: i ? "almoco" : "fechada", until: open };
    if (now < close) return last !== null && now - Math.max(last, open) > QUIET ? { state: "parada", until: later() } : { state: "aberta", until: close };
  }
  return { state: isHoliday(m, dateIn(m.tz, now), last) ? "feriado" : "fechada", until: later() };
}

/** From the opening to the close of the session under way, or of the next one. `idle`: today's is not happening. */
export function sessionNear(m: Market, now: number, idle: boolean, last: number | null = null): [number, number] | null {
  for (let i = idle ? 1 : 0; i <= AHEAD; i++) {
    const day = hoursOf(m, now + i * DAY, last);
    if (day.length && day.at(-1)![1] > now) return [day[0]![0], day.at(-1)![1]];
  }
  return null;
}

// ---- How much it moved

export interface Changes {
  day: number | null;
  /** The session before this one. */
  before: number | null;
  /** Since the last close of the week, the month and the year before. */
  week: number | null;
  month: number | null;
  year: number | null;
}
/** `bars`: closes by date, oldest first. `date`: the session that `price` is from. */
export function changesOf(bars: Array<{ date: string; c: number }>, date: string, price: number): Changes {
  const past = bars.filter((b) => b.date < date);
  const since = (from: string) => {
    const c = past.findLast((b) => b.date < from)?.c;
    return c ? price / c - 1 : null;
  };
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  const [a, b] = [past.at(-1)?.c, past.at(-2)?.c];
  return { day: a ? price / a - 1 : null, before: a && b ? a / b - 1 : null, week: since(day.toISOString().slice(0, 10)), month: since(`${date.slice(0, 7)}-01`), year: since(`${date.slice(0, 4)}-01-01`) };
}

// ---- The prices

const URL_OF = (symbol: string, now: number) =>
  `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${Math.floor((now - 400 * DAY) / 1000)}&period2=${Math.floor(now / 1000)}&interval=1d`;
const TIMEOUT_MS = 12_000;
const AT_ONCE = 6;
const STALE = 3 * MINUTE;
const LINE = 30;

interface Answer {
  chart?: { result?: Array<{ meta?: Record<string, unknown>; timestamp?: number[]; indicators?: { quote?: Array<{ close?: Array<number | null> }> } }> | null };
}
interface Price extends Changes {
  price: number;
  at: number;
  high: number | null;
  low: number | null;
  /** The last closes and the price now. */
  line: number[];
}
const good = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;

function priceOf(a: Answer): Price | null {
  const r = a.chart?.result?.[0];
  const { regularMarketPrice: price, regularMarketTime: seconds, exchangeTimezoneName: tz, fiftyTwoWeekHigh: high, fiftyTwoWeekLow: low, regularMarketChangePercent: said } = r?.meta ?? {};
  if (!r || !good(price) || !good(seconds) || typeof tz !== "string") return null;
  const closes = r.indicators?.quote?.[0]?.close ?? [];
  const byDate = new Map((r.timestamp ?? []).flatMap((t, i) => (good(closes[i]) ? [[dateIn(tz, t * 1000), closes[i]]] : [])));
  const bars = [...byDate].map(([date, c]) => ({ date, c }));
  const date = dateIn(tz, seconds * 1000);
  const changes = changesOf(bars, date, price);
  // Some exchanges come without the earlier days: only the change of the day is known.
  const day = changes.day ?? (typeof said === "number" && Number.isFinite(said) ? said / 100 : null);
  return { price, at: seconds * 1000, high: good(high) ? high : null, low: good(low) ? low : null, ...changes, day, line: [...bars.filter((b) => b.date < date).map((b) => b.c).slice(-(LINE - 1)), price] };
}

export type MarketView = Pick<Market, "id" | "name" | "country" | "code" | "region" | "digits"> & { [K in keyof Omit<Price, "line">]: Price[K] | null } & { line: number[]; hours: Hours; phase: PhaseView | null; session: [number, number] | null; off: DayOff[] };
export interface WorldView {
  now: number;
  /** Midnight of today and of tomorrow where the owner is: the ends of the bar of hours. */
  day: number;
  end: number;
  markets: MarketView[];
}
const NOTHING = { price: null, at: null, high: null, low: null, day: null, before: null, week: null, month: null, year: null, line: [] };

/** The hours that fall in the owner's day: half the world opens on the day before or after. */
function hoursToday(m: Market, day: number, end: number, last: number | null): Hours {
  const all = [-1, 0, 1].flatMap((i) => hoursOf(m, day + DAY / 2 + i * DAY, last));
  return all.filter(([a, b], i) => b > day && a < end && all.findIndex((x) => x[0] === a) === i).map(([a, b]) => [Math.max(a, day), Math.min(b, end)]);
}
const BRASILIA = "America/Sao_Paulo";
function known(tz: string): boolean {
  try {
    return !!new Intl.DateTimeFormat("pt-BR", { timeZone: tz });
  } catch {
    return false;
  }
}

export class World {
  private prices = new Map<string, Price>();
  private asked = -Infinity;
  private asking: Promise<void> | null = null;
  private now: () => number;
  constructor(private d: { fetch: typeof fetch; now?: () => number }) {
    this.now = d.now ?? Date.now;
  }

  private async bring(): Promise<void> {
    const left = [...MARKETS];
    const one = async () => {
      for (let m = left.shift(); m; m = left.shift()) {
        try {
          const r = await this.d.fetch(URL_OF(m.symbol, this.now()), { signal: AbortSignal.timeout(TIMEOUT_MS) });
          const p = r.ok ? priceOf((await r.json()) as Answer) : null;
          if (p) this.prices.set(m.id, p);
        } catch {
          // The last price stays, with its time beside it.
        }
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, one));
  }

  /** `tz`: where the owner is. */
  async view(tz = BRASILIA): Promise<WorldView> {
    if (this.now() - this.asked > STALE && !this.asking) {
      this.asked = this.now();
      this.asking = this.bring().finally(() => (this.asking = null));
    }
    await this.asking;
    const now = this.now();
    const zone = known(tz) ? tz : BRASILIA;
    const today = dateIn(zone, now);
    const start = timeIn(zone, today, "00:00");
    const end = timeIn(zone, new Date(Date.parse(`${today}T00:00:00Z`) + DAY).toISOString().slice(0, 10), "00:00");
    return {
      now, day: start, end,
      markets: MARKETS.map((m) => {
        const p = this.prices.get(m.id);
        const phase = m.hours.length ? phaseOf(m, now, p?.at ?? null) : null;
        return { id: m.id, name: m.name, country: m.country, code: m.code, region: m.region, digits: m.digits, ...(p ?? NOTHING), hours: hoursToday(m, start, end, p?.at ?? null), phase, session: phase && sessionNear(m, now, phase.state === "parada", p?.at ?? null), off: m.hours.length ? daysOff(m, now, SOON) : [] };
      }),
    };
  }
}
