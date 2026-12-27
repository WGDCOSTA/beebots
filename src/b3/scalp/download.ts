// Collects every trade of the mini index and the mini dollar. B3 serves about the last month only, so a day that is not
// brought in time is lost. Its site often refuses requests: one at a time, slowly, and waiting longer after each refusal.
import { mkdirSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { b3Date, b3Time } from "../calendar.js";
import { CLOSED } from "../calendar-data.js";
import type { Net } from "../daily/download.js";
import { HeaderOnly, pack, readTrades } from "./trades.js";

export type Asset = "WIN" | "WDO";
export const ASSETS: readonly Asset[] = ["WIN", "WDO"];

const URL = "https://arquivos.b3.com.br/rapinegocios/tickercsv";
const PAUSE_MS = 8_000;
const WAITS_MS = [30_000, 60_000, 120_000];
const TIMEOUT_MS = 180_000;
/** Sessions in a row without a file, in both assets, that mark the end of what B3 keeps. */
const END = 3;
/** ...and never look further back than this. */
const MAX_DAYS = 45;
/** Before this time the file of the day could still be growing, and a saved day is never asked again. */
const READY = "21:00";
const MONTHS = "FGHJKMNQUVXZ";

const move = (date: string, n: number) => new Date(Date.parse(date) + n * 86_400_000).toISOString().slice(0, 10);
const isSession = (date: string) => ![0, 6].includes(new Date(date).getUTCDay()) && !CLOSED.some((c) => c.date === date);
const session = (date: string, step: 1 | -1): string => {
  let d = date;
  while (!isSession(d)) d = move(d, step);
  return d;
};

/** The last session in which a contract trades. The mini dollar expires on the month's first session, without trading. */
function lastTrading(asset: Asset, year: number, month: number): string {
  const first = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
  // 1 January is a holiday in every year, also in those the calendar does not list.
  if (asset === "WDO") return session(move(month ? session(first, 1) : first, -1), -1);
  let d = move(first, 11);
  while (new Date(d).getUTCDay() !== 3) d = move(d, 1);
  return session(d, 1);
}

/** The nearest contract that still trades after this date. */
export function contractOn(asset: Asset, date: string): string {
  let [year, month] = [Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1];
  while ((asset === "WIN" && month % 2 === 0) || lastTrading(asset, year, month) <= date) {
    month++;
    if (month === 12) [year, month] = [year + 1, 0];
  }
  return `${asset}${MONTHS[month]}${String(year % 100).padStart(2, "0")}`;
}

const folder = (dir: string) => join(dir, "negocios");

/** The saved days, oldest first. */
export function days(dir: string, asset: Asset): Array<{ date: string; symbol: string; path: string }> {
  let names: string[];
  try {
    names = readdirSync(folder(dir));
  } catch {
    return [];
  }
  return names
    .map((n) => /^([A-Z]{4}\d{2})_(\d{4}-\d{2}-\d{2})\.gz$/.exec(n))
    .filter((m) => m?.[1]!.startsWith(asset))
    .map((m) => ({ date: m![2]!, symbol: m![1]!, path: join(folder(dir), m![0]) }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

type Answer = "saved" | "none" | "pending";

export async function collect(d: Net & { dir: string; now: number }): Promise<{ saved: number; pending: string[] }> {
  mkdirSync(folder(d.dir), { recursive: true });
  let asked = false;

  const ask = async (symbol: string, date: string): Promise<Answer> => {
    for (let n = 0; ; n++) {
      if (asked && !n) await d.sleep(PAUSE_MS);
      asked = true;
      let why: string;
      let zip = false;
      try {
        const r = await d.fetch(`${URL}/${symbol}/${date}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
        const body = Buffer.from(await r.arrayBuffer());
        if (r.status === 404 || (r.ok && !body.length)) return "none";
        if (!r.ok) throw new Error(`resposta ${r.status}`);
        zip = body.subarray(0, 2).toString("latin1") === "PK";
        const path = join(folder(d.dir), `${symbol}_${date}.gz`);
        const packed = pack(await readTrades(body, symbol, date));
        writeFileSync(`${path}.tmp`, packed);
        renameSync(`${path}.tmp`, path);
        return "saved";
      } catch (err) {
        if (err instanceof HeaderOnly) return "pending";
        why = err instanceof Error ? err.message : String(err);
      }
      const wait = WAITS_MS[n];
      if (!wait && zip) {
        // B3 did answer: stopping here every night would let the older days expire.
        d.log(`${symbol} ${date}: ${why} Deixei para depois.`);
        return "pending";
      }
      if (!wait) throw new Error(`A B3 recusou ${symbol} de ${date} (${why}); tente mais tarde. O que já veio está guardado.`);
      d.log(`${symbol} ${date}: ${why}. Nova tentativa em ${wait / 1000} s.`);
      await d.sleep(wait);
    }
  };

  const have = new Set(ASSETS.flatMap((a) => days(d.dir, a)).map((x) => `${x.symbol} ${x.date}`));
  const pending: string[] = [];
  let saved = 0;
  let empty = 0;
  const today = b3Date(d.now);
  const ready = d.now >= b3Time(today, READY);
  if (!ready && isSession(today)) d.log("Os negócios de hoje só ficam completos à noite. Rode de novo depois das 21h.");
  for (let date = session(ready ? today : move(today, -1), -1); empty < END && date > move(today, -MAX_DAYS); date = session(move(date, -1), -1)) {
    let found = false;
    for (const asset of ASSETS) {
      const symbol = contractOn(asset, date);
      const key = `${symbol} ${date}`;
      const answer = have.has(key) ? "saved" : await ask(symbol, date);
      if (answer !== "none") found = true;
      if (answer === "pending") pending.push(key);
      if (answer === "saved" && !have.has(key)) {
        saved++;
        d.log(`${key}: guardado`);
      }
    }
    empty = found ? 0 : empty + 1;
  }
  return { saved, pending };
}
