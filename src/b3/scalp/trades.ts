// Reads the file with every trade of a contract in one session, as B3 publishes it, and keeps only what a chart needs.
import { Readable } from "node:stream";
import { crc32, createInflateRaw, gunzipSync, gzipSync, inflateRawSync } from "node:zlib";
import { b3Time } from "../calendar.js";

/** One entry per price change, and one more at the start of each minute; vol sums the contracts until the next entry. */
export interface Ticks {
  symbol: string;
  date: string;
  ts: Float64Array;
  price: Float64Array;
  vol: Float64Array;
}

/** One trade as published, with the numbers of both brokers. */
export interface Raw {
  ts: number;
  price: number;
  q: number;
  buyer: number;
  seller: number;
}
/** Hears every trade that counts, in file order. `begin` comes first in each reading: with cancellations there are two. */
export interface Listener {
  begin(): void;
  trade(r: Raw): void;
}

/** B3 serves an empty table when it has not published the day yet. It is not a day without trades. */
export class HeaderOnly extends Error {
  constructor(symbol: string, date: string) {
    super(`A B3 ainda não publicou os negócios de ${symbol} em ${date}.`);
  }
}

const incomplete = (why: string) => new Error(`Arquivo de negócios da B3 incompleto: ${why}.`);

interface Entry {
  data: Buffer;
  size: number;
  crc: number;
}

/** The archive's only entry. B3 writes ZIP64: the real sizes are in the directory's extra field. */
function entry(zip: Buffer): Entry {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (zip.subarray(0, 2).toString("latin1") !== "PK" || end < 0 || end + 22 > zip.length) throw incomplete("não é um ZIP inteiro");
  try {
    const dir = zip.readUInt32LE(end + 16);
    let packed = zip.readUInt32LE(dir + 20);
    let size = zip.readUInt32LE(dir + 24);
    const from = dir + 46 + zip.readUInt16LE(dir + 28);
    const to = from + zip.readUInt16LE(dir + 30);
    for (let p = from; p + 4 <= to; p += 4 + zip.readUInt16LE(p + 2)) {
      if (zip.readUInt16LE(p) !== 1) continue;
      let q = p + 4;
      if (size === 0xffffffff) {
        size = Number(zip.readBigUInt64LE(q));
        q += 8;
      }
      if (packed === 0xffffffff) packed = Number(zip.readBigUInt64LE(q));
    }
    const local = zip.readUInt32LE(dir + 42);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    if (start + packed > dir) throw new RangeError();
    return { data: zip.subarray(start, start + packed), size, crc: zip.readUInt32LE(dir + 16) };
  } catch {
    throw incomplete("índice do ZIP inválido");
  }
}

/** A small archive's only file. */
export function unzip(zip: Buffer): Buffer {
  const e = entry(zip);
  const data = inflateRawSync(e.data);
  if (data.length !== e.size || crc32(data) !== e.crc) throw incomplete("o conteúdo não confere");
  return data;
}

/** The text is over 400 MB on a busy day, so it is read in pieces. */
async function* lines(e: Entry): AsyncGenerator<string[]> {
  const inflate = createInflateRaw();
  Readable.from([e.data]).pipe(inflate);
  let rest = "";
  let size = 0;
  let crc = 0;
  try {
    for await (const chunk of inflate) {
      size += (chunk as Buffer).length;
      crc = crc32(chunk as Buffer, crc);
      const parts = (rest + (chunk as Buffer).toString("latin1")).split("\n");
      rest = parts.pop()!;
      yield parts;
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code?.startsWith("Z_")) throw incomplete("dados corrompidos");
    throw err;
  }
  if (rest) yield [rest];
  if (size !== e.size || crc !== e.crc) throw incomplete("o conteúdo não confere");
}

const COLUMNS = ["DataReferencia", "CodigoInstrumento", "AcaoAtualizacao", "PrecoNegocio", "QuantidadeNegociada", "HoraFechamento", "CodigoIdentificadorNegocio"];
const BROKERS = ["CodigoParticipanteComprador", "CodigoParticipanteVendedor"];

export async function readTrades(zip: Buffer, symbol: string, date: string, listener?: Listener): Promise<Ticks> {
  const e = entry(zip);
  const cancelled = new Set<string>();
  const first = await pass(e, symbol, date, cancelled, listener);
  // A cancellation comes after the trade that it takes out: only a second reading can leave that trade aside.
  return cancelled.size ? pass(e, symbol, date, cancelled, listener) : first;
}

async function pass(e: Entry, symbol: string, date: string, cancelled: Set<string>, listener?: Listener): Promise<Ticks> {
  listener?.begin();
  const known = new Set(cancelled);
  const midnight = b3Time(date, "00:00");
  const ts: number[] = [];
  const price: number[] = [];
  const vol: number[] = [];
  let at: number[] | null = null;
  let n = 0;
  let last = 0;
  for await (const part of lines(e)) {
    for (const line of part) {
      n++;
      const f = line.trimEnd().split(";");
      if (!at) {
        at = [...COLUMNS, ...(listener ? BROKERS : [])].map((c) => f.indexOf(c));
        if (at.includes(-1)) throw new Error("Arquivo de negócios da B3 com colunas desconhecidas.");
        continue;
      }
      if (line.length < 2) continue;
      const [day, code, action, p, q, time, id, buyer, seller] = at.map((i) => f[i] ?? "") as [string, string, string, string, string, string, string, string, string];
      if (day !== date || code !== symbol) throw new Error(`Arquivo de negócios da B3 trocado: veio ${code} de ${day}, pedido ${symbol} de ${date}.`);
      if (action !== "0") {
        cancelled.add(id);
        continue;
      }
      if (known.size && known.has(id)) continue;
      const value = Number(p.replace(",", "."));
      const quantity = Number(q);
      const clock = Number(time);
      if (!(value > 0) || !(quantity > 0) || !time || !(clock >= 0)) throw new Error(`Arquivo de negócios da B3: não entendi a linha ${n}.`);
      const ms = Math.floor(clock / 1e7) * 3_600_000 + (Math.floor(clock / 1e5) % 100) * 60_000 + (clock % 1e5);
      last = Math.max(last, midnight + ms);
      listener?.trade({ ts: midnight + ms, price: value, q: quantity, buyer: Number(buyer), seller: Number(seller) });
      if (price[price.length - 1] === value && Math.floor(last / 60_000) === Math.floor(ts[ts.length - 1]! / 60_000)) vol[vol.length - 1]! += quantity;
      else {
        ts.push(last);
        price.push(value);
        vol.push(quantity);
      }
    }
  }
  if (!ts.length) throw new HeaderOnly(symbol, date);
  return { symbol, date, ts: Float64Array.from(ts), price: Float64Array.from(price), vol: Float64Array.from(vol) };
}

/** Our own file: a JSON line, then the three columns. */
export function pack(t: Ticks): Buffer {
  const head = Buffer.from(`${JSON.stringify({ symbol: t.symbol, date: t.date, n: t.ts.length })}\n`);
  return gzipSync(Buffer.concat([head, ...[t.ts, t.price, t.vol].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))]), { level: 6 });
}

export function unpack(b: Buffer): Ticks {
  const raw = gunzipSync(b);
  const from = raw.indexOf(10) + 1;
  const { symbol, date, n } = JSON.parse(raw.subarray(0, from).toString()) as { symbol: string; date: string; n: number };
  if (raw.length !== from + n * 24) throw new Error(`Arquivo de negócios guardado com defeito: ${symbol} de ${date}.`);
  // Copied, because a Float64Array must start at a multiple of 8.
  const column = (i: number) => new Float64Array(new Uint8Array(raw.subarray(from + i * n * 8, from + (i + 1) * n * 8)).buffer);
  return { symbol, date, ts: column(0), price: column(1), vol: column(2) };
}
