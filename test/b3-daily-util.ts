import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import type { DailyRow } from "../src/b3/daily/cotahist.js";

export interface LineParts {
  date: string;
  ticker: string;
  bdi: string;
  market: string;
  name: string;
  spec: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  factor: number;
  isin: string;
  dist: number;
}

const num = (x: number, len: number) => String(Math.round(x * 100)).padStart(len, "0");

/** One 245-character COTAHIST record. */
export function line(p: Partial<LineParts> = {}): string {
  const f: LineParts = { date: "20240416", ticker: "BBAS3", bdi: "02", market: "010", name: "BRASIL", spec: "ON  EB  NM", open: 27.91, high: 28, low: 27.5, close: 27.6, volume: 1_000_000, factor: 1, isin: "BRBBASACNOR3", dist: 325, ...p };
  const out = Array<string>(245).fill(" ");
  const put = (at: number, s: string) => [...s].forEach((c, i) => (out[at + i] = c));
  put(0, "01");
  put(2, f.date);
  put(10, f.bdi);
  put(12, f.ticker);
  put(24, f.market);
  put(27, f.name);
  put(39, f.spec);
  put(56, num(f.open, 13));
  put(69, num(f.high, 13));
  put(82, num(f.low, 13));
  put(95, num(f.close, 13));
  put(108, num(f.close, 13));
  put(170, num(f.volume, 18));
  put(210, String(f.factor).padStart(7, "0"));
  put(230, f.isin);
  put(242, String(f.dist).padStart(3, "0"));
  return out.join("");
}

export function text(lines: string[], total = lines.length + 2): string {
  const trailer = `99COTAHIST.2024BOVESPA 20241230${String(total).padStart(11, "0")}`.padEnd(245);
  return ["00COTAHIST.2024BOVESPA 20241230".padEnd(245), ...lines, trailer].join("\r\n") + "\r\n";
}

export function zip(content: string): Buffer {
  const raw = deflateRawSync(Buffer.from(content, "latin1"));
  const name = Buffer.from("COTAHIST.TXT");
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(raw.length, 18);
  local.writeUInt16LE(name.length, 26);
  const dir = Buffer.alloc(46);
  dir.writeUInt32LE(0x02014b50, 0);
  dir.writeUInt16LE(8, 10);
  dir.writeUInt32LE(raw.length, 20);
  dir.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(dir.length + name.length, 12);
  end.writeUInt32LE(local.length + name.length + raw.length, 16);
  return Buffer.concat([local, name, raw, dir, name, end]);
}

export function file(bytes: Buffer | string): string {
  const path = join(mkdtempSync(join(tmpdir(), "b3-daily-")), "x.zip");
  writeFileSync(path, bytes);
  return path;
}

export async function all<T>(it: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const x of it) out.push(x);
  return out;
}

export const row = (p: Partial<DailyRow> = {}): DailyRow => {
  const close = p.close ?? 10;
  return { date: "2024-01-02", ticker: "AAAA3", name: "AAAA", cls: "ON", mark: "", isin: "BRAAAAACNOR1", dist: 100, open: close, high: close, low: close, close, volume: 1e8, ...p };
};

/** Weekdays from 2009-01-01 on. */
export const weekdays = (n: number): string[] => {
  const out: string[] = [];
  for (let t = Date.UTC(2009, 0, 1); out.length < n; t += 86_400_000) if (new Date(t).getUTCDay() % 6) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
};

export const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** A paper that opens where it closed the day before. */
export const paper = (ticker: string, dates: string[], closes: number[], o: Partial<DailyRow> = {}): DailyRow[] =>
  closes.map((close, i) => {
    const open = closes[i - 1] ?? close;
    return row({ ticker, date: dates[i]!, open, close, high: Math.max(open, close), low: Math.min(open, close), ...o });
  });
