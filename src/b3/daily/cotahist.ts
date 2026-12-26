// B3's official daily quote files (COTAHIST): fixed-width text inside a ZIP. The whole-market files of recent years do
// not fit in one JavaScript string and are not sorted by date, so this reads line by line and promises no order.
import { readFileSync } from "node:fs";
import { Readable } from "node:stream";
import { createInflateRaw } from "node:zlib";

export interface DailyRow {
  /** YYYY-MM-DD */
  date: string;
  ticker: string;
  /** The company's trading name on that day; it changes over the years. */
  name: string;
  /** ON, PN, PNA, UNT... */
  cls: string;
  /** Corporate-event mark, such as EB (ex-bonus) or EDJ (ex-dividend and interest); it lingers for some days. */
  mark: string;
  isin: string;
  /** Goes up by one at every corporate event. */
  dist: number;
  open: number;
  high: number;
  low: number;
  close: number;
  /** R$ traded in the day. */
  volume: number;
}

const SHARE = /^BR.{4}(ACN|CDA|UNT)/;

/** Cash-market shares and units, in round lots, whatever their trading status. Null for everything else. */
export function parseLine(line: string): DailyRow | null {
  if (!line.startsWith("01") || line.slice(24, 27) !== "010") return null;
  const isin = line.slice(230, 242);
  if (!SHARE.test(isin)) return null;
  const per = Number(line.slice(210, 217)) || 1;
  const price = (from: number) => Number(line.slice(from, from + 13)) / 100 / per;
  return {
    date: `${line.slice(2, 6)}-${line.slice(6, 8)}-${line.slice(8, 10)}`,
    ticker: line.slice(12, 24).trim(),
    name: line.slice(27, 39).trim(),
    cls: line.slice(39, 43).trim(),
    mark: /^\*?(E[A-Z]*)\s*$/.exec(line.slice(43, 47))?.[1] ?? "",
    isin,
    dist: Number(line.slice(242, 245)),
    open: price(56),
    high: price(69),
    low: price(82),
    close: price(108),
    volume: Number(line.slice(170, 188)) / 100,
  };
}

const incomplete = (why: string) => new Error(`Arquivo da B3 incompleto: ${why}.`);

/** The compressed bytes of the archive's only entry. */
function entry(zip: Buffer): Buffer {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (zip.subarray(0, 2).toString("latin1") !== "PK" || end < 0 || end + 22 > zip.length) throw incomplete("não é um ZIP inteiro");
  try {
    const dir = zip.readUInt32LE(end + 16);
    const size = zip.readUInt32LE(dir + 20);
    const local = zip.readUInt32LE(dir + 42);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    if (start + size > dir) throw new RangeError();
    return zip.subarray(start, start + size);
  } catch {
    throw incomplete("índice do ZIP inválido");
  }
}

/** Rejects if the file is cut short, after yielding what came before: write the rows in a transaction. */
export async function* readZip(path: string): AsyncGenerator<DailyRow> {
  const inflate = createInflateRaw();
  Readable.from([entry(readFileSync(path))]).pipe(inflate);
  let rest = "";
  let lines = 0;
  let promised = -1;
  const take = (line: string): DailyRow | null => {
    if (!line) return null;
    lines++;
    if (line.startsWith("99")) promised = Number(line.slice(31, 42));
    return parseLine(line);
  };
  try {
    for await (const chunk of inflate) {
      const parts = (rest + (chunk as Buffer).toString("latin1")).split(/\r?\n/);
      rest = parts.pop()!;
      for (const l of parts) {
        const row = take(l);
        if (row) yield row;
      }
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code?.startsWith("Z_")) throw incomplete("dados corrompidos");
    throw err;
  }
  const row = take(rest.replace(/\r$/, ""));
  if (row) yield row;
  // Until 2024 the total includes the header and the trailer; since 2025 it does not.
  if (promised < 0 || (promised !== lines && promised !== lines - 2)) throw incomplete(`${lines} linhas de ${promised < 0 ? "um total desconhecido" : promised}`);
}
