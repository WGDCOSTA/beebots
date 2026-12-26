// Brings the COTAHIST files and the CDI rate. B3's site sometimes answers with a web page, or cuts the file, under the
// name of the ZIP and with status 200, so nothing is trusted until it has been read to its last line.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CLOSED } from "../calendar-data.js";
import { readZip, type DailyRow } from "./cotahist.js";
import type { DailyStore } from "./store.js";

export const FIRST_YEAR = 2009;
const FILES = "https://bvmf.bmfbovespa.com.br/InstDados/SerHist";
const CDI = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados";
const TRIES = 3;
const WAIT_MS = 10_000;
const TIMEOUT_MS = 300_000;
const PAUSE_MS = 700;
/** With more missing days than this, the whole year's file is quicker. */
const MAX_DAILY = 10;
/** Weekdays without a session are asked again for this long, in case B3 published them late. */
const LATE_DAYS = 30;
const MAX_CDI_LAG_DAYS = 10;

export interface Net {
  fetch: typeof fetch;
  sleep(ms: number): Promise<void>;
  log(s: string): void;
}

export interface UpdateDeps extends Net {
  dir: string;
  /** YYYY-MM-DD */
  today: string;
}

const br = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const plusDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);

/** B3 answers 404 for a file it does not have; its refusals are other pages. */
class NoFile extends Error {}

export async function update(store: DailyStore, d: UpdateDeps): Promise<void> {
  mkdirSync(d.dir, { recursive: true });

  async function withFile<T>(name: string, use: (path: string) => Promise<T>): Promise<T> {
    const path = join(d.dir, `${name}.parte`);
    try {
      const res = await d.fetch(`${FILES}/${name}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (res.status === 404) throw new NoFile("a B3 ainda não tem este arquivo");
      if (!res.ok) throw new Error(`status ${res.status}`);
      writeFileSync(path, Buffer.from(await res.arrayBuffer()));
      return await use(path);
    } finally {
      rmSync(path, { force: true });
    }
  }

  /** False if B3 does not have the file, which only a day or a new year may lack. */
  async function insist(what: string, mayLack: boolean, get: () => Promise<number>): Promise<boolean> {
    for (let i = 1; ; i++) {
      try {
        d.log(`${what}: ${(await get()).toLocaleString("pt-BR")} registros.`);
        return true;
      } catch (err) {
        if (mayLack && err instanceof NoFile) return false;
        d.log(`${what}: ${(err as Error).message}`);
        if (i === TRIES) throw new Error(`A B3 não entregou o arquivo de ${what}; tente mais tarde. O que já foi baixado está guardado.`);
        await d.sleep(WAIT_MS * i);
      }
    }
  }

  const thisYear = Number(d.today.slice(0, 4));
  const year = (y: number) => {
    d.log(`Baixando ${y}...`);
    return insist(String(y), y === thisYear, () => withFile(`COTAHIST_A${y}.ZIP`, (p) => store.replaceYear(y, readZip(p), y < thisYear)));
  };
  for (let y = FIRST_YEAR; y < thisYear; y++) if (!store.years().get(y)?.complete) await year(y);

  const missing = () => {
    const have = new Set(store.sessions());
    const recent = plusDays(d.today, -LATE_DAYS);
    const newest = [...have].at(-1) ?? `${thisYear - 1}-12-31`;
    const out: string[] = [];
    for (let day = plusDays(newest < recent ? newest : recent, 1); day <= d.today; day = plusDays(day, 1))
      if (new Date(day).getUTCDay() % 6 !== 0 && !have.has(day) && !CLOSED.some((c) => c.date === day)) out.push(day);
    return out;
  };
  if (missing().length > MAX_DAILY) await year(thisYear);
  for (const day of missing()) {
    const found = await insist(br(day), true, () =>
      withFile(`COTAHIST_D${br(day).replaceAll("/", "")}.ZIP`, async (p) => {
        const rows: DailyRow[] = [];
        for await (const r of readZip(p)) if (r.date === day) rows.push(r);
        store.upsertDay(rows);
        return rows.length;
      }),
    );
    if (!found) d.log(`${br(day)}: sem arquivo (feriado, ou a B3 ainda não publicou).`);
    await d.sleep(PAUSE_MS);
  }

  await cdi(store, d);
}

/** The Central Bank answers at most ten years at a time. An answer that is not a list may only mean that there is nothing new. */
async function cdi(store: DailyStore, d: UpdateDeps): Promise<void> {
  const newest = () => [...store.cdi().keys()].at(-1);
  const last = newest();
  for (let from = last ? plusDays(last, 1) : `${FIRST_YEAR}-01-01`; from <= d.today; ) {
    const decade = `${Number(from.slice(0, 4)) + 9}-12-31`;
    const to = decade < d.today ? decade : d.today;
    const body: unknown = await d
      .fetch(`${CDI}?formato=json&dataInicial=${br(from)}&dataFinal=${br(to)}`, { signal: AbortSignal.timeout(60_000) })
      .then((r) => r.json())
      .catch(() => null);
    if (!Array.isArray(body)) break; // going on would leave a hole
    store.putCdi(body.map((r: { data: string; valor: string }) => ({ date: r.data.split("/").reverse().join("-"), rate: Number(r.valor) / 100 })));
    from = plusDays(to, 1);
  }
  const session = store.sessions().at(-1);
  if (session && (newest() ?? "") < plusDays(session, -MAX_CDI_LAG_DAYS)) throw new Error("O Banco Central não entregou o CDI completo; tente mais tarde. As cotações já estão guardadas.");
}
