// The safety copy, outside this computer: the folder of the copies goes to a private place of the owner's own Supabase
// project. Each content is kept under its own hash, in small compressed parts, and an index says which file is made of what.
// The index is written last: a copy cut in the middle leaves the one before it whole. Nothing is ever replaced by the copy of
// another computer, nor of a new installation that has not brought the old one back.
import { createHash, randomUUID } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync, statSync, utimesSync, writeSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { z } from "zod";
import { writePrivateJson } from "../settings.js";
import { b3Date } from "./calendar.js";
import { DONE, keptDays, listCopies } from "./backup.js";

export const BUCKET = "beebots-copias";
/** A single request suits files of up to 6 MB. */
const PART = 5 * 1024 * 1024;
const INDEX = "indice.json";
const TIMEOUT_MS = 120_000;
const TRIES = 3;
const RETRY_MS = 3_600_000;
/** What a free project holds, and when to warn. */
export const FREE = 1024 ** 3;

const HASH = /^[0-9a-f]{64}$/;
const FILE = z.object({ hash: z.string().regex(HASH), size: z.number().int().nonnegative(), at: z.number(), parts: z.number().int().nonnegative(), sent: z.number().nonnegative() });
const INDEXED = z.object({ version: z.literal(1), owner: z.string().min(1), at: z.number(), files: z.record(z.string(), FILE) });
type Indexed = z.infer<typeof INDEXED>;

const PLACE = z.object({ url: z.string().regex(/^https:\/\/[a-z0-9]{8,40}\.supabase\.co$/), key: z.string().regex(/^sb_secret_[\w-]{16,200}$/) });
const KEPT = PLACE.extend({ last: z.object({ at: z.number(), copy: z.number(), bytes: z.number() }).nullable() });
type Kept = z.infer<typeof KEPT>;
const fileOf = (dir: string) => join(dir, "nuvem.json");
/** Which installation this is. It outlives the key, so that a new key is still of the same one. */
const ownerFile = (dir: string) => join(dir, "nuvem-dono.json");
function ownerOf(dir: string): string {
  try {
    return z.object({ owner: z.string().min(1) }).parse(JSON.parse(readFileSync(ownerFile(dir), "utf8"))).owner;
  } catch {
    const owner = randomUUID();
    writePrivateJson(ownerFile(dir), { owner });
    return owner;
  }
}

/** The place that the owner chose. Its key stays in this file, which no copy takes. */
export function readCloud(dir: string): Kept | null {
  try {
    return KEPT.parse(JSON.parse(readFileSync(fileOf(dir), "utf8")));
  } catch {
    return null;
  }
}
const save = (dir: string, kept: Kept) => writePrivateJson(fileOf(dir), kept);
/** False when they do not look right. The same project keeps what was known of it. */
export function setCloud(dir: string, said: unknown): boolean {
  const got = PLACE.safeParse(typeof said === "object" && said !== null ? Object.fromEntries(Object.entries(said).map(([k, v]) => [k, typeof v === "string" ? v.trim().replace(/\/+$/, "") : v])) : said);
  if (!got.success) return false;
  const before = readCloud(dir);
  save(dir, { ...got.data, last: before?.url === got.data.url ? before.last : null });
  return true;
}
/** What is known of the tables: which ones they are, the copy that filled them, and the pieces already there. */
const FILLED = z.object({ url: z.string(), made: z.string(), state: z.enum(["faltam", "antigas", "ok"]), at: z.number(), copy: z.number(), sent: z.record(z.string(), z.array(z.string())) });
export type Filled = z.infer<typeof FILLED>;
const filledFile = (dir: string) => join(dir, "nuvem-tabelas.json");
/** Null when nothing is known, or it was of another project. */
export function readTables(dir: string): Filled | null {
  try {
    const got = FILLED.parse(JSON.parse(readFileSync(filledFile(dir), "utf8")));
    return got.url === readCloud(dir)?.url ? got : null;
  } catch {
    return null;
  }
}
export const saveTables = (dir: string, filled: Filled): void => writePrivateJson(filledFile(dir), filled);
export const clearCloud = (dir: string): void => rmSync(fileOf(dir), { force: true });

type Fetch = typeof fetch;
export const REFUSED = "O Supabase recusou a chave. Confira se é a chave secreta (sb_secret_…) deste projeto.";

/** One request to the project, tried again when it is the network or the service that failed. */
export async function askCloud(place: Pick<Kept, "url" | "key">, tools: { fetch: Fetch; sleep: (ms: number) => Promise<void> }, method: string, path: string, body?: Uint8Array | object, headers: Record<string, string> = {}): Promise<Response> {
  const raw = body instanceof Uint8Array;
  for (let n = 1; ; n++) {
    let wrong: string;
    try {
      const r = await tools.fetch(`${place.url}/${path}`, {
        // The key goes to this address and to no other.
        method, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { apikey: place.key, ...(body && { "content-type": raw ? "application/octet-stream" : "application/json" }), ...headers },
        ...(body && { body: raw ? Buffer.from(body) : JSON.stringify(body) }),
      });
      if (r.status !== 429 && r.status < 500) return r;
      wrong = `O Supabase respondeu com erro ${r.status}.`;
    } catch {
      wrong = "Sem resposta do Supabase. Veja a internet, e se o projeto não está pausado.";
    }
    if (n === TRIES) throw new Error(wrong);
    await tools.sleep(2_000 * n);
  }
}

/** The few requests to Storage that this needs. */
class Bucket {
  constructor(private place: Pick<Kept, "url" | "key">, readonly fetch: Fetch, readonly sleep: (ms: number) => Promise<void>) {}

  private ask = (method: string, path: string, body?: Uint8Array | object): Promise<Response> => askCloud(this.place, this, method, `storage/v1/${path}`, body, body instanceof Uint8Array ? { "x-upsert": "true" } : {});
  private async fail(r: Response): Promise<never> {
    const said = (await r.json().catch(() => null)) as { statusCode?: unknown; message?: unknown } | null;
    const code = Number(said?.statusCode ?? r.status);
    if (code === 401 || code === 403) throw new Error(REFUSED);
    if (code === 413) throw new Error("O Supabase recusou um arquivo por tamanho. Veja se o espaço do projeto acabou.");
    throw new Error(`O Supabase recusou o pedido (${code}).`);
  }

  /** Makes it when it is not there. Never uses one that anybody may read. */
  async open(): Promise<void> {
    const r = await this.ask("GET", "bucket");
    if (!r.ok) return this.fail(r);
    const mine = ((await r.json()) as Array<{ id: string; public: boolean }>).find((b) => b.id === BUCKET);
    if (mine?.public) throw new Error(`O espaço ${BUCKET} está público no Supabase. Deixe-o privado e tente de novo.`);
    if (mine) return;
    const made = await this.ask("POST", "bucket", { id: BUCKET, name: BUCKET, public: false });
    if (!made.ok) return this.fail(made);
  }
  async put(name: string, body: Uint8Array): Promise<void> {
    const r = await this.ask("POST", `object/${BUCKET}/${name}`, body);
    if (!r.ok) return this.fail(r);
    await r.arrayBuffer();
  }
  /** Null only when it is surely not there. */
  async get(name: string): Promise<Uint8Array | null> {
    const r = await this.ask("GET", `object/authenticated/${BUCKET}/${name}`);
    if (r.ok) return new Uint8Array(await r.arrayBuffer());
    const said = (await r.clone().json().catch(() => null)) as { statusCode?: unknown; error?: unknown } | null;
    if (r.status === 404 || (r.status === 400 && String(said?.statusCode) === "404")) return null;
    return this.fail(r);
  }
  async remove(names: string[]): Promise<void> {
    for (let i = 0; i < names.length; i += 500) {
      const r = await this.ask("DELETE", `object/${BUCKET}`, { prefixes: names.slice(i, i + 500) });
      if (!r.ok) return this.fail(r);
      await r.arrayBuffer();
    }
  }
  async index(): Promise<Indexed | null> {
    const raw = await this.get(INDEX);
    if (!raw) return null;
    try {
      return INDEXED.parse(JSON.parse(Buffer.from(raw).toString("utf8")));
    } catch {
      throw new Error("O índice da cópia na nuvem não pôde ser lido. Nada foi alterado.");
    }
  }
}

const partOf = (hash: string, i: number) => `conteudo/${hash}/${i}`;
const partsOf = (x: Indexed) => new Set(Object.values(x.files).flatMap((f) => Array.from({ length: f.parts }, (_, i) => partOf(f.hash, i))));

/** Calls with each piece of the file. The last one may be small; an empty file has none. */
async function pieces(path: string, each: (piece: Buffer, i: number) => Promise<void> | void): Promise<void> {
  const fd = openSync(path, "r");
  try {
    for (let i = 0; ; i++) {
      const buffer = Buffer.alloc(PART);
      let got = 0;
      for (let n = -1; n !== 0 && got < PART; got += n) n = readSync(fd, buffer, got, PART - got, null);
      if (got) await each(buffer.subarray(0, got), i);
      if (got < PART) return;
    }
  } finally {
    closeSync(fd);
  }
}
async function hashOf(path: string): Promise<string> {
  const h = createHash("sha256");
  await pieces(path, (p) => void h.update(p));
  return h.digest("hex");
}

/** Whole days and the files of `arquivos`, by their path with "/". */
function local(dest: string): string[] {
  const under = (dir: string): string[] => (existsSync(join(dest, dir)) ? readdirSync(join(dest, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? under(`${dir}/${e.name}`) : e.isFile() && !e.name.endsWith(".tmp") ? [`${dir}/${e.name}`] : [])) : []);
  return [...listCopies(dest).flatMap((c) => under(`dias/${c.date}`)), ...under("arquivos")];
}

interface Tools {
  dir: string;
  dest: string;
  now: number;
  fetch?: Fetch;
  sleep?: (ms: number) => Promise<void>;
}
export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export const placeOf = (dir: string) => readCloud(dir) ?? raise("Salve antes o endereço e a chave do Supabase na aba Dados.");
function raise(text: string): never {
  throw new Error(text);
}
export const OTHERS = "A nuvem já tem a cópia de outra instalação. Para não apagar nada, esta não foi enviada. Com o Beebots B3 fechado, traga a cópia de volta com pnpm b3:cli nuvem-baixar.";

/** Sends what is new of the copies' folder. `at`: of the newest copy sent. */
export async function sendCopy({ dir, dest, now, fetch: f = fetch, sleep = wait }: Tools): Promise<{ sent: number; bytes: number }> {
  const place = placeOf(dir);
  const copy = listCopies(dest)[0] ?? raise("Ainda não há cópia para enviar.");
  const owner = ownerOf(dir);
  const bucket = new Bucket(place, f, sleep);
  await bucket.open();
  const before = await bucket.index();
  if (before && before.owner !== owner) throw new Error(OTHERS);

  // What this computer no longer has stays there, but for the days that are too old.
  const files: Indexed["files"] = { ...before?.files };
  const known = new Map(Object.values(files).map((x) => [x.hash, x]));
  let sent = 0;
  for (const name of local(dest)) {
    const path = join(dest, ...name.split("/"));
    const { size, mtimeMs } = statSync(path);
    const at = Math.floor(mtimeMs);
    if (files[name]?.size === size && files[name].at === at) continue;
    const hash = await hashOf(path);
    let same = known.get(hash);
    if (!same) {
      let [parts, bytes] = [0, 0];
      const read = createHash("sha256");
      await pieces(path, async (piece, i) => {
        read.update(piece);
        const small = gzipSync(piece);
        await bucket.put(partOf(hash, i), small);
        parts++;
        bytes += small.length;
      });
      if (read.digest("hex") !== hash) throw new Error("Outra cópia estava sendo feita ao mesmo tempo. O envio será repetido.");
      same = { hash, size, at, parts, sent: bytes };
      known.set(hash, same);
      sent++;
    }
    files[name] = { ...same, at };
  }
  const days = [...new Set(Object.keys(files).filter((n) => n.startsWith("dias/")).map((n) => n.split("/")[1]!))].filter((d) => files[`dias/${d}/${DONE}`]);
  const keep = keptDays(days);
  for (const n of Object.keys(files)) if (n.startsWith("dias/") && !keep.has(n.split("/")[1]!)) delete files[n];

  const after: Indexed = { version: 1, owner, at: now, files };
  await bucket.put(INDEX, Buffer.from(JSON.stringify(after)));
  const bytes = [...new Map(Object.values(files).map((x) => [x.hash, x.sent])).values()].reduce((a, x) => a + x, 0);
  const current = readCloud(dir);
  if (current?.url === place.url) save(dir, { ...current, last: { at: now, copy: copy.at, bytes } });
  if (before) {
    const used = partsOf(after);
    // The copy is already whole: what could not be thrown away only takes room.
    await bucket.remove([...partsOf(before)].filter((p) => !used.has(p))).catch(() => undefined);
  }
  return { sent, bytes };
}

/** Brings the copies back to their folder, each checked against its hash. `days`: those of the cloud, the newest first. From here on this computer may send to that place. */
export async function fetchCopy({ dir, dest, fetch: f = fetch, sleep = wait }: Omit<Tools, "now">): Promise<{ files: number; days: string[] }> {
  const place = placeOf(dir);
  const bucket = new Bucket(place, f, sleep);
  const index = (await bucket.index()) ?? raise("Não há cópia na nuvem.");
  const root = resolve(dest) + sep;
  let files = 0;
  // The file that says that a day is whole comes last.
  const names = Object.keys(index.files).sort((a, b) => Number(a.endsWith(`/${DONE}`)) - Number(b.endsWith(`/${DONE}`)));
  for (const name of names) {
    const x = index.files[name]!;
    const to = resolve(dest, name);
    if (!to.startsWith(root)) throw new Error("O índice da cópia na nuvem aponta para fora da pasta das cópias. Nada mais foi baixado.");
    if (existsSync(to) && statSync(to).size === x.size && (await hashOf(to)) === x.hash) continue;
    mkdirSync(dirname(to), { recursive: true });
    const tmp = `${to}.${process.pid}.tmp`;
    try {
      const [fd, h] = [openSync(tmp, "w"), createHash("sha256")];
      try {
        for (let i = 0; i < x.parts; i++) {
          const piece = gunzipSync((await bucket.get(partOf(x.hash, i))) ?? raise(`Falta um pedaço de ${name} na nuvem.`), { maxOutputLength: PART });
          h.update(piece);
          writeSync(fd, piece);
        }
      } finally {
        closeSync(fd);
      }
      if (h.digest("hex") !== x.hash) throw new Error(`${name} chegou com defeito. Tente de novo.`);
      utimesSync(tmp, x.at / 1000, x.at / 1000);
      renameSync(tmp, to);
    } finally {
      rmSync(tmp, { force: true });
    }
    files++;
  }
  writePrivateJson(ownerFile(dir), { owner: index.owner });
  const days = names.filter((n) => n.endsWith(`/${DONE}`)).map((n) => n.split("/")[1]!).sort().reverse();
  return { files, days };
}

export interface CloudView {
  on: boolean;
  url: string | null;
  busy: boolean;
  last: number | null;
  bytes: number;
  free: number;
  error: string | null;
  tables: { state: Filled["state"]; at: number } | null;
}

/** Sends once after each copy, and again an hour after a failure. */
export class Cloud {
  private busy: Promise<void> | null = null;
  private error: string | null = null;
  private retryAt = 0;
  private toldOn = "";

  /** `run` works outside the engine, as the copy does. */
  constructor(private d: { dir: string; dest: string; run: () => Promise<void>; tell: (text: string) => void; now?: () => number }) {}
  private now = () => (this.d.now ?? Date.now)();

  async tick(): Promise<void> {
    const place = readCloud(this.d.dir);
    if (!place || this.now() < this.retryAt || (listCopies(this.d.dest)[0]?.at ?? 0) <= Math.min(place.last?.copy ?? 0, readTables(this.d.dir)?.copy ?? 0)) return;
    await this.send();
  }
  send(): Promise<void> {
    return (this.busy ??= this.work().finally(() => (this.busy = null)));
  }
  private async work(): Promise<void> {
    try {
      await this.d.run();
      this.error = null;
      this.retryAt = 0;
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
      this.retryAt = this.now() + RETRY_MS;
      const today = b3Date(this.now());
      if (this.toldOn !== today) this.d.tell(`A cópia na nuvem falhou: ${this.error}`);
      this.toldOn = today;
    }
  }
  set(said: unknown): boolean {
    if (!setCloud(this.d.dir, said)) return false;
    this.error = null;
    this.retryAt = 0;
    return true;
  }
  clear(): void {
    clearCloud(this.d.dir);
    this.error = null;
  }
  view(): CloudView {
    const [place, tables] = [readCloud(this.d.dir), readTables(this.d.dir)];
    return { tables: tables && { state: tables.state, at: tables.at }, on: place !== null, url: place?.url ?? null, busy: this.busy !== null, last: place?.last?.at ?? null, bytes: place?.last?.bytes ?? 0, free: FREE, error: place ? this.error : null };
  }
}
