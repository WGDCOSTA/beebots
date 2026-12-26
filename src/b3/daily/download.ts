// Brings the COTAHIST files and the CDI rate. B3's site sometimes answers with a web page, or cuts the file, under the
// name of the ZIP and with status 200, so nothing is trusted until it has been read to its last line.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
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
const nextDay = (iso: string) => new Date(Date.parse(iso) + 86_400_000).toISOString().slice(0, 10);

function weekdaysAfter(last: string, today: string): string[] {
  const out: string[] = [];
  for (let d = nextDay(last); d <= today; d = nextDay(d)) if (new Date(d).getUTCDay() % 6 !== 0) out.push(d);
  return out;
}

export async function update(store: DailyStore, d: UpdateDeps): Promise<void> {
  mkdirSync(d.dir, { recursive: true });

  async function withFile<T>(name: string, use: (path: string) => Promise<T>): Promise<T> {
    const path = join(d.dir, `${name}.parte`);
    try {
      const res = await d.fetch(`${FILES}/${name}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error(`status ${res.status}`);
      writeFileSync(path, Buffer.from(await res.arrayBuffer()));
      return await use(path);
    } finally {
      rmSync(path, { force: true });
    }
  }

  async function year(y: number): Promise<void> {
    for (let i = 1; ; i++) {
      try {
        d.log(`Baixando ${y}...`);
        const n = await withFile(`COTAHIST_A${y}.ZIP`, (p) => store.replaceYear(y, readZip(p), y < thisYear));
        d.log(`${y}: ${n.toLocaleString("pt-BR")} registros.`);
        return;
      } catch (err) {
        d.log(`${y}: ${(err as Error).message}`);
        if (i === TRIES) throw new Error(`A B3 não entregou o arquivo de ${y}; tente mais tarde. Os anos já baixados estão guardados.`);
        await d.sleep(WAIT_MS * i);
      }
    }
  }

  const thisYear = Number(d.today.slice(0, 4));
  for (let y = FIRST_YEAR; y < thisYear; y++) if (!store.years().get(y)?.complete) await year(y);

  const missing = () => weekdaysAfter(store.sessions().at(-1) ?? `${thisYear - 1}-12-31`, d.today);
  if (!store.years().has(thisYear) || missing().length > MAX_DAILY) await year(thisYear);
  for (const day of missing()) {
    try {
      const rows = await withFile(`COTAHIST_D${br(day).replaceAll("/", "")}.ZIP`, async (p) => {
        const out: DailyRow[] = [];
        for await (const r of readZip(p)) if (r.date === day) out.push(r);
        return out;
      });
      store.upsertDay(rows);
      d.log(`${br(day)}: ${rows.length} registros.`);
    } catch {
      d.log(`${br(day)}: sem arquivo (feriado, ou a B3 ainda não publicou).`);
    }
    await d.sleep(PAUSE_MS);
  }

  await cdi(store, d);
}

/** The Central Bank answers at most ten years at a time. */
async function cdi(store: DailyStore, d: UpdateDeps): Promise<void> {
  const last = [...store.cdi().keys()].at(-1);
  for (let from = last ? nextDay(last) : `${FIRST_YEAR}-01-01`; from <= d.today; ) {
    const decade = `${Number(from.slice(0, 4)) + 9}-12-31`;
    const to = decade < d.today ? decade : d.today;
    const res = await d.fetch(`${CDI}?formato=json&dataInicial=${br(from)}&dataFinal=${br(to)}`, { signal: AbortSignal.timeout(60_000) });
    const body: unknown = await res.json().catch(() => null);
    if (Array.isArray(body)) {
      store.putCdi(body.map((r: { data: string; valor: string }) => ({ date: r.data.split("/").reverse().join("-"), rate: Number(r.valor) / 100 })));
    } else if (!last) throw new Error("O Banco Central não entregou o CDI; tente mais tarde.");
    from = nextDay(to);
  }
}
