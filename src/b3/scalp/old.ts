// Candles of past years, published by other people on Kaggle: a second look at what a month of trades suggests. They have
// gaps, only a few candle sizes and no order of the prices inside a candle, so they can reject but never approve.
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { b3Time } from "../calendar.js";
import type { Net } from "../daily/download.js";
import type { Bar } from "../types.js";
import { fromBars, type Day, type Minutes } from "./candles.js";
import type { Asset } from "./download.js";
import { unzip } from "./trades.js";

const KAGGLE = "https://www.kaggle.com/api/v1/datasets/download";
/** Licence CC BY-NC 4.0: for one's own study, not to be sold or copied into the project. */
const WIN = "rafaelgeder/mini-index-futures-win-dataset";
const WDO = "iltonornelas/wdonm5";
const CONTRACTS = ["Q21", "V21", "Z21", "G22", "J22", "M22", "Q22", "V22", "M23", "Q23", "V23"];
const FILES = [{ set: WDO, name: "WDONM5.csv" }, ...CONTRACTS.flatMap((c) => [2, 5].map((m) => ({ set: WIN, name: `WIN${c}_${m}M.csv` })))];
const TIMEOUT_MS = 120_000;
const PAUSE_MS = 500;
/** A session with less than this share of the usual candles is a half day or has a hole. */
const WHOLE = 0.7;

const folder = (dir: string) => join(dir, "antigos");
type Row = Bar & { date: string };

/** `2017.05.08 11:25,o,h,l,c,ticks,volume` or `16/02/2022 17:55;o;h;l;c;money;volume`. */
function parse(text: string): Row[] {
  const out: Row[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith("CANDLE;")) continue;
    const x = line.split(line.includes(";") ? ";" : ",");
    const t = /^(?:(\d{4})\.(\d\d)\.(\d\d)|(\d\d)\/(\d\d)\/(\d{4})) (\d\d:\d\d)$/.exec(x[0]!);
    const [o, h, l, c, , vol] = x.slice(1).map((v) => Number(v.replace(",", "."))) as [number, number, number, number, number, number];
    if (!t || x.length !== 7 || !(l > 0 && l <= Math.min(o, c) && h >= Math.max(o, c) && vol >= 0)) throw new Error("o conteúdo não é de candles");
    const date = t[1] ? `${t[1]}-${t[2]}-${t[3]}` : `${t[6]}-${t[5]}-${t[4]}`;
    out.push({ date, ts: b3Time(date, t[7]!), o, h, l, c, vol, trades: 0 });
  }
  if (!out.length) throw new Error("o arquivo veio vazio");
  return out.sort((a, b) => a.ts - b.ts);
}

export async function collectOld(d: Net & { dir: string }): Promise<{ saved: number; missing: string[] }> {
  mkdirSync(folder(d.dir), { recursive: true });
  const have = new Set(readdirSync(folder(d.dir)));
  const missing: string[] = [];
  let saved = 0;
  for (const { set, name } of FILES.filter((f) => !have.has(f.name))) {
    if (saved + missing.length) await d.sleep(PAUSE_MS);
    try {
      const r = await d.fetch(`${KAGGLE}/${set}/${name}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!r.ok) throw new Error(`resposta ${r.status}`);
      const body = Buffer.from(await r.arrayBuffer());
      const text = (body.subarray(0, 2).toString("latin1") === "PK" ? unzip(body) : body).toString("latin1");
      parse(text);
      const path = join(folder(d.dir), name);
      writeFileSync(`${path}.tmp`, text);
      renameSync(`${path}.tmp`, path);
      saved++;
      d.log(`${name}: guardado`);
    } catch (err) {
      missing.push(name);
      d.log(`${name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return { saved, missing };
}

/** The whole sessions of past years, oldest first. Empty without the files, or in a candle size that nobody published. */
export function oldDays(dir: string, asset: Asset, minutes: Minutes): Day[] {
  let names: string[];
  try {
    names = readdirSync(folder(dir));
  } catch {
    return [];
  }
  const mine = FILES.map((f) => f.name).filter((n) => names.includes(n) && n.startsWith(asset) && n.endsWith(asset === "WDO" ? `M${minutes}.csv` : `_${minutes}M.csv`));
  const days = new Map<string, { symbol: string; bars: Bar[] }>();
  for (const name of mine) {
    // The mini dollar's file joins all contracts in one series.
    const symbol = asset === "WDO" ? "WDO$N" : name.slice(0, 6);
    const own = new Map<string, Bar[]>();
    for (const { date, ...bar } of parse(readFileSync(join(folder(dir), name), "latin1"))) {
      const bars = own.get(date);
      if (!bars) own.set(date, [bar]);
      else if (bars[bars.length - 1]!.ts !== bar.ts) bars.push(bar);
    }
    for (const [date, bars] of own) if (bars.length > (days.get(date)?.bars.length ?? 0)) days.set(date, { symbol, bars });
  }
  const sizes = [...days.values()].map((x) => x.bars.length).sort((a, b) => a - b);
  const usual = sizes[Math.floor(sizes.length / 2)] ?? 0;
  return [...days]
    .filter(([, x]) => x.bars.length >= WHOLE * usual)
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([date, x]) => fromBars(x.symbol, date, x.bars, asset, minutes, minutes));
}
