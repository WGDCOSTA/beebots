// Collects every trade of the mini index and the mini dollar. B3 serves about the last month only, so a day that is not
// brought in time is lost. Its site often refuses requests: one at a time, slowly, and waiting longer after each refusal.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { b3Date, b3Time, sessionOn } from "../calendar.js";
import { CLOSED } from "../calendar-data.js";
import type { Net } from "../daily/download.js";
import { FlowBuilder, packFlow, unpackFlow, type Flow } from "./flow.js";
import { HeaderOnly, pack, readTrades, unpack, type Ticks } from "./trades.js";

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

export const nextSession = (date: string): string => session(move(date, 1), 1);
export const lastSession = (date: string): string => session(move(date, -1), -1);
/** The last session whose file B3 has finished. */
export function lastReady(now: number): string {
  const today = b3Date(now);
  return now >= b3Time(today, READY) ? session(today, -1) : lastSession(today);
}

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
/** What each broker did, beside the trades. */
const flowFile = (dir: string, symbol: string, date: string) => join(dir, "agressao", `${symbol}_${date}.gz`);
/** The contract that comes next, on the last session before a change: apart, because it is not the one to trade that day. */
const nextFile = (dir: string, symbol: string, date: string) => join(dir, "emendas", `${symbol}_${date}.gz`);

/** Who hit the market on a saved day, or null when it was not kept. */
export function flowOf(dir: string, symbol: string, date: string): Flow | null {
  const path = flowFile(dir, symbol, date);
  return existsSync(path) ? unpackFlow(readFileSync(path)) : null;
}

/** How many of the day's trades came before the session closed. */
function inSession(t: Ticks, asset: Asset): number {
  const s = sessionOn(asset === "WIN" ? "win" : "wdo", t.date);
  let n = t.ts.length;
  while (n > 1 && s.status === "open" && t.ts[n - 1]! >= s.closeMs) n--;
  return n;
}

/** The end of the day, for comparing two contracts. */
const END_MS = 10 * 60_000;

/** On the first session of a contract: how much higher it was than the one it replaced, at the last close of that one. The
 * middle of the last minutes, trade by trade: a single stray trade at the end would move every average.
 * Null when the contract did not change, or when one of the two prices is missing. */
export function gapBefore(dir: string, asset: Asset, date: string): number | null {
  const eve = lastSession(date);
  const [old, now] = [contractOn(asset, eve), contractOn(asset, date)];
  const [from, to] = [join(folder(dir), `${old}_${eve}.gz`), nextFile(dir, now, eve)];
  if (old === now || !existsSync(from) || !existsSync(to)) return null;
  const [a, b] = [unpack(readFileSync(from)), unpack(readFileSync(to))];
  const [ends, last] = [inSession(a, asset), inSession(b, asset) - 1];
  const apart: number[] = [];
  for (let i = last, j = ends - 1; i >= 0 && b.ts[i]! >= b.ts[last]! - END_MS; i--) {
    while (j >= 0 && a.ts[j]! > b.ts[i]!) j--;
    if (j >= 0) apart.push(b.price[i]! - a.price[j]!);
  }
  return apart.length ? apart.sort((x, y) => x - y)[apart.length >> 1]! : null;
}

function write(path: string, body: Buffer): void {
  writeFileSync(`${path}.tmp`, body);
  renameSync(`${path}.tmp`, path);
}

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
  for (const name of ["negocios", "agressao", "emendas"]) mkdirSync(join(d.dir, name), { recursive: true });
  let asked = false;

  const ask = async (symbol: string, date: string, save: (zip: Buffer) => Promise<void>): Promise<Answer> => {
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
        await save(body);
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
  /** B3 no longer has a day whose trades are here: the ones before it are gone too. */
  let gone = false;
  let saved = 0;
  let empty = 0;
  const today = b3Date(d.now);
  if (d.now < b3Time(today, READY) && isSession(today)) d.log("Os negócios de hoje só ficam completos à noite. Rode de novo depois das 21h de Brasília.");
  for (let date = lastReady(d.now); empty < END && date > move(today, -MAX_DAYS); date = lastSession(date)) {
    let found = false;
    for (const asset of ASSETS) {
      const symbol = contractOn(asset, date);
      const key = `${symbol} ${date}`;
      const kept = have.has(key);
      if (!kept || (!gone && !existsSync(flowFile(d.dir, symbol, date)))) {
        const answer = await ask(symbol, date, async (zip) => {
          const flow = new FlowBuilder(symbol, date, asset);
          const trades = await readTrades(zip, symbol, date, flow);
          write(flowFile(d.dir, symbol, date), packFlow(flow.end()));
          if (!kept) write(join(folder(d.dir), `${symbol}_${date}.gz`), pack(trades));
        });
        if (answer === "pending") pending.push(key);
        if (answer === "saved") {
          if (!kept) saved++;
          d.log(`${key}: ${kept ? "agressão por corretora guardada" : "guardado"}`);
        }
        if (answer === "none" && kept) {
          gone = true;
          d.log(`${key}: a B3 não tem mais este dia. Ele fica sem a agressão por corretora, e os anteriores também.`);
        }
        if (answer === "none" && !kept) continue;
      }
      found = true;
      const next = contractOn(asset, nextSession(date));
      if (next === symbol || gone || existsSync(nextFile(d.dir, next, date))) continue;
      const answer = await ask(next, date, async (zip) => write(nextFile(d.dir, next, date), pack(await readTrades(zip, next, date))));
      if (answer === "saved") d.log(`${next} ${date}: guardado para emendar os contratos`);
      if (answer === "pending") pending.push(`${next} ${date}`);
    }
    empty = found ? 0 : empty + 1;
  }
  return { saved, pending };
}
