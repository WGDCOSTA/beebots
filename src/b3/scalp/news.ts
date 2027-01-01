// When the bees go in no more because a number is about to come out: from five minutes before to fifteen after, and an hour
// after the Fed, whose press conference starts half an hour later. The American dates of the year are written here; the IBGE
// publishes its own about two months ahead, so the night's command brings them. This does not touch the frozen rules: their
// signals are still found and written down, only not followed. In the old years it made no clear difference: it is a shelter
// from slippage, which the lab cannot see, and not a rule that was found to gain.
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tzOffsetMs } from "../../lab/gold/time.js";
import { b3Date, b3Time } from "../calendar.js";

const MINUTE = 60_000;
const DAY = 86_400_000;
const BEFORE = 5 * MINUTE;
const AFTER = 15 * MINUTE;
const AFTER_FED = 60 * MINUTE;

interface News {
  name: string;
  /** Null: after the close, at no fixed time, and without a pause. */
  at: number | null;
  date: string;
  after: number;
}
export interface NewsItem {
  name: string;
  at: number | null;
  pauses: boolean;
}
export interface NewsView {
  now: { name: string; until: number } | null;
  today: NewsItem[];
  /** The next one that pauses. */
  next: { name: string; at: number } | null;
  warning: string | null;
}

/** Checked on 2026-12-27. */
const YEAR = 2027;
/** 08:30 in New York. OMB, "Schedule of release dates for principal federal economic indicators for 2027". */
const JOBS = ["01-08", "02-05", "03-05", "04-02", "05-07", "06-04", "07-02", "08-06", "09-03", "10-08", "11-05", "12-03"];
const PRICES = ["01-13", "02-11", "03-10", "04-13", "05-12", "06-10", "07-14", "08-11", "09-14", "10-14", "11-10", "12-10"];
/** 14:00 in New York, the second day of each meeting. federalreserve.gov/monetarypolicy/fomccalendars.htm */
const FED = ["01-27", "03-17", "04-28", "06-09", "07-28", "09-15", "10-27", "11-17"];
/** After 18:30. dadosdemercado.com.br/calendario */
const COPOM = ["01-27", "03-17", "04-28", "06-16", "08-04", "09-22", "10-27", "12-08"];
const LAST = `${YEAR}-12-31`;
const WARN_DAYS = 15;

const NY = "America/New_York";
function newYork(date: string, hour: number, minute: number): number {
  const local = Date.parse(`${date}T00:00:00Z`) + (hour * 60 + minute) * MINUTE;
  // The clocks change at 2 in the morning of a Sunday, far from any of these.
  return local - tzOffsetMs(NY, local - tzOffsetMs(NY, local));
}
const each = (days: string[], name: string, at: (date: string) => number | null, after = AFTER): News[] =>
  days.map((d) => ({ name, date: `${YEAR}-${d}`, at: at(`${YEAR}-${d}`), after }));
const WRITTEN: readonly News[] = [
  ...each(JOBS, "Emprego dos EUA", (d) => newYork(d, 8, 30)),
  ...each(PRICES, "Inflação dos EUA", (d) => newYork(d, 8, 30)),
  ...each(FED, "Juros dos EUA (Fed)", (d) => newYork(d, 14, 0), AFTER_FED),
  ...each(COPOM, "Copom", () => null),
];

const IBGE = "https://servicodados.ibge.gov.br/api/v3/calendario/";
const TIMEOUT_MS = 30_000;
const AHEAD = 180 * DAY;
const OLD = 7 * DAY;
/** The three that move the market most. */
const TITLES: Record<string, string> = {
  "Índice Nacional de Preços ao Consumidor Amplo": "IPCA",
  "Índice Nacional de Preços ao Consumidor Amplo 15": "IPCA-15",
  "Sistema de Contas Nacionais Trimestrais": "PIB do Brasil",
};
interface Saved {
  checkedAt: number;
  items: Array<{ name: string; at: number }>;
}
const fileOf = (dir: string) => join(dir, "noticias.json");

/** Brings the IBGE's dates. Throws, and keeps the ones already here, if the answer is not what it should be. */
export async function refreshNews(d: { dir: string; fetch: typeof fetch; now: number }): Promise<number> {
  const american = (ts: number) => b3Date(ts).replace(/(\d+)-(\d+)-(\d+)/, "$2-$3-$1");
  const r = await d.fetch(`${IBGE}?qtd=500&de=${american(d.now)}&ate=${american(d.now + AHEAD)}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!r.ok) throw new Error(`O calendário do IBGE respondeu ${r.status}.`);
  const { items } = (await r.json()) as { items?: Array<{ titulo?: unknown; data_divulgacao?: unknown }> };
  const found = (Array.isArray(items) ? items : []).flatMap((x) => {
    const name = TITLES[String(x.titulo).trim()];
    if (!name) return [];
    // In UTC: 12:00 is 09:00 in Brasília.
    const [, day, month, year, time] = /^(\d\d)\/(\d\d)\/(\d{4}) (\d\d:\d\d:\d\d)$/.exec(String(x.data_divulgacao)) ?? [];
    const at = Date.parse(`${year}-${month}-${day}T${time}Z`);
    if (Number.isNaN(at)) throw new Error("O calendário do IBGE veio em um formato desconhecido.");
    return [{ name, at }];
  });
  if (!found.length) throw new Error("O calendário do IBGE veio sem as datas do IPCA.");
  const saved: Saved = { checkedAt: d.now, items: found };
  writeFileSync(`${fileOf(d.dir)}.tmp`, JSON.stringify(saved));
  renameSync(`${fileOf(d.dir)}.tmp`, fileOf(d.dir));
  return found.length;
}

export class Agenda {
  private saved: Saved | null = null;
  private seen = "";
  private all: readonly News[] = WRITTEN;

  constructor(private dir: string) {}

  /** The news that keeps the bees out at `now`. */
  pause(now: number): { name: string; until: number } | null {
    const on = this.news().filter((n) => n.at !== null && now >= n.at - BEFORE && now < n.at + n.after).sort((a, b) => b.at! + b.after - a.at! - a.after)[0];
    return on ? { name: on.name, until: on.at! + on.after } : null;
  }

  view(now: number): NewsView {
    const today = b3Date(now);
    const sorted = [...this.news()].sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
    const next = sorted.find((n) => n.at !== null && n.at > now);
    return {
      now: this.pause(now),
      today: sorted.filter((n) => n.date === today).map(({ name, at }) => ({ name, at, pauses: at !== null })),
      next: next ? { name: next.name, at: next.at! } : null,
      warning: this.warning(now),
    };
  }

  private warning(now: number): string | null {
    if (!this.saved || now - this.saved.checkedAt > OLD) return "As datas do IPCA e do PIB faltam ou estão velhas, e as abelhas podem não parar nelas. Rode pnpm b3:scalp diario.";
    return b3Time(LAST, "00:00") - now < WARN_DAYS * DAY ? `As datas de notícias dos EUA valem só até ${LAST.split("-").reverse().join("/")}. Atualize o programa.` : null;
  }

  /** Read again when the file changes. One that cannot be read counts as missing. */
  private news(): readonly News[] {
    const file = fileOf(this.dir);
    try {
      const { mtimeMs, size } = existsSync(file) ? statSync(file) : { mtimeMs: 0, size: 0 };
      const stamp = `${mtimeMs} ${size}`;
      if (stamp === this.seen) return this.all;
      this.seen = stamp;
      this.saved = size ? (JSON.parse(readFileSync(file, "utf8")) as Saved) : null;
      this.all = [...WRITTEN, ...(this.saved?.items ?? []).map((x) => ({ ...x, date: b3Date(x.at), after: AFTER }))];
    } catch {
      this.saved = null;
      this.all = WRITTEN;
    }
    return this.all;
  }
}
