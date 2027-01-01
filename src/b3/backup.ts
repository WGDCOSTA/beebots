// The safety copy. The small databases, whole, in a folder per day; the laboratories and the files that B3 takes off
// its site after a month, once each, brought up to date. No secret goes: neither the password nor the phone's channel.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { b3Date, b3Time } from "./calendar.js";

const DAILY = ["b3", "sinais", "ouro", "forex", "indices", "fora", "oficina", "alertas", "pareceres", "colmeia", "placar", "jev"].map((n) => `${n}.sqlite`);
const LABS = ["scalp", "diario"].map((n) => `${n}.sqlite`);
const FOLDERS = ["negocios", "agressao", "emendas", "regras"];
const FILES = ["ajustes.csv", "noticias.json", "controles.json"];
/** Written last: a folder without it is a copy that did not finish. */
export const DONE = "completa.json";
/** The memory of the crypto bees, which another engine writes. */
const CRYPTO = "cripto";
const KEEP_DAYS = 7;
const KEEP_MONTHS = 12;
const CLOSED = "18:40";
const RETRY_MS = 3_600_000;
const DAY_MS = 86_400_000;

export interface Copy {
  date: string;
  at: number;
}
type Place = { dir: string; dest: string; crypto?: string[] };

const textOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

function sound(path: string): boolean {
  let db: DatabaseSync | null = null;
  try {
    db = new DatabaseSync(path, { readOnly: true });
    return db.prepare("PRAGMA quick_check(1)").get()?.quick_check === "ok";
  } catch {
    return false;
  } finally {
    db?.close();
  }
}

/** Under another name until it is whole, so that a good copy is never half replaced. */
function put(to: string, write: (tmp: string) => void): void {
  const tmp = `${to}.${process.pid}.tmp`;
  mkdirSync(dirname(to), { recursive: true });
  try {
    rmSync(tmp, { force: true });
    write(tmp);
    renameSync(tmp, to);
  } finally {
    rmSync(tmp, { force: true });
  }
}

/** Works while other programs write to the database. */
function copyDb(from: string, to: string): void {
  put(to, (tmp) => {
    const db = new DatabaseSync(from, { readOnly: true });
    try {
      db.exec("PRAGMA busy_timeout = 5000");
      db.prepare("VACUUM INTO ?").run(tmp);
    } finally {
      db.close();
    }
    if (!sound(tmp)) throw new Error("a cópia saiu com defeito");
  });
}

/** Size and time tell a file that has not changed. The time of a database is also that of its journal. */
const stampOf = (path: string) => Math.max(...[path, `${path}-wal`].filter((f) => existsSync(f)).map((f) => Math.floor(statSync(f).mtimeMs / 1000)));
function mirror(from: string, to: string, copy: (from: string, to: string) => void, sameSize: boolean): void {
  const stamp = stampOf(from);
  if (existsSync(to) && Math.floor(statSync(to).mtimeMs / 1000) === stamp && (!sameSize || statSync(to).size === statSync(from).size)) return;
  copy(from, to);
  utimesSync(to, stamp, stamp);
}
const copyFile = (from: string, to: string) => put(to, (tmp) => copyFileSync(from, tmp));

const filesIn = (dir: string) => [
  ...FILES.filter((f) => existsSync(join(dir, f))),
  ...FOLDERS.filter((f) => existsSync(join(dir, f))).flatMap((f) => readdirSync(join(dir, f), { withFileTypes: true }).filter((e) => e.isFile() && !e.name.endsWith(".tmp")).map((e) => join(f, e.name))),
];

/** Throws at the end when something could not be copied. The rest is copied all the same. */
export function makeCopy({ dir, dest, now, crypto = [] }: Place & { now: number }): void {
  if (`${resolve(dest)}${sep}`.startsWith(`${resolve(dir)}${sep}`)) throw new Error("A pasta das cópias não pode ficar dentro da pasta dos dados.");
  const daily = DAILY.filter((f) => existsSync(join(dir, f)));
  if (!daily.length) throw new Error("Ainda não há dados para copiar.");
  const date = b3Date(now);
  const day = join(dest, "dias", date);
  const wrong: string[] = [];
  const attempt = (name: string, work: () => void) => {
    try {
      work();
    } catch (err) {
      wrong.push(`${name}: ${textOf(err)}`);
    }
  };
  for (const f of daily) attempt(f, () => copyDb(join(dir, f), join(day, f)));
  for (const f of LABS) if (existsSync(join(dir, f))) attempt(f, () => mirror(join(dir, f), join(dest, "arquivos", f), copyDb, false));
  for (const f of crypto) if (existsSync(f)) attempt(basename(f), () => mirror(f, join(dest, "arquivos", CRYPTO, basename(f)), copyDb, false));
  for (const f of filesIn(dir)) attempt(f, () => mirror(join(dir, f), join(dest, "arquivos", f), copyFile, true));
  if (wrong.length) throw new Error(`${wrong.slice(0, 3).join("; ")}${wrong.length > 3 ? ` e mais ${wrong.length - 3}` : ""}`);
  put(join(day, DONE), (tmp) => writeFileSync(tmp, JSON.stringify({ at: now })));

  const copies = listCopies(dest);
  const keep = keptDays(copies.map((c) => c.date));
  for (const c of copies) if (!keep.has(c.date)) rmSync(join(dest, "dias", c.date), { recursive: true, force: true });
}

/** The last days, and the last one of each month. */
export function keptDays(dates: string[]): Set<string> {
  const all = [...dates].sort();
  const months = new Map(all.map((d) => [d.slice(0, 7), d]));
  return new Set([...all.slice(-KEEP_DAYS), ...[...months.values()].slice(-KEEP_MONTHS)]);
}

/** The newest first. */
export function listCopies(dest: string): Copy[] {
  const folder = join(dest, "dias");
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((d) => /^\d{4}-\d\d-\d\d$/.test(d))
    .flatMap((date) => {
      try {
        const { at } = JSON.parse(readFileSync(join(folder, date, DONE), "utf8")) as { at: number };
        return [{ date, at }];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** With the program closed. What the day replaces is put aside, never deleted; a laboratory is touched only when missing or broken. */
export function restoreCopy({ dir, dest, now, date, crypto = [] }: Place & { now: number; date?: string }): { date: string; aside: string } {
  const copies = listCopies(dest);
  if (!copies.length) throw new Error(`Não há cópia em ${dest}.`);
  const copy = date ? copies.find((c) => c.date === date) : copies[0];
  if (!copy) throw new Error(`Não há cópia desse dia. Há destes: ${copies.map((c) => c.date).join(", ")}.`);
  const day = join(dest, "dias", copy.date);
  const labs = LABS.filter((f) => existsSync(join(dest, "arquivos", f)) && !sound(join(dir, f)));
  const back = [...DAILY.filter((f) => existsSync(join(day, f))).map((f) => [f, join(day, f)] as const), ...labs.map((f) => [f, join(dest, "arquivos", f)] as const)];
  const lost = crypto.map((f) => [f, join(dest, "arquivos", CRYPTO, basename(f))] as const).filter(([f, from]) => existsSync(from) && !sound(f));
  for (const [f, from] of [...back, ...lost]) if (!sound(from)) throw new Error(`A cópia de ${f} está com defeito. Nada foi alterado. Tente outro dia: ${copies.map((c) => c.date).join(", ")}.`);

  let aside = join(dir, `antes-de-restaurar-${now}`);
  for (let i = 2; existsSync(aside); i++) aside = join(dir, `antes-de-restaurar-${now}-${i}`);
  mkdirSync(aside, { recursive: true });
  for (const [f, from] of back) {
    // The journal of the old file must not be read into the new one.
    for (const x of ["", "-wal", "-shm"]) if (existsSync(join(dir, f + x))) renameSync(join(dir, f + x), join(aside, f + x));
    copyFile(from, join(dir, f));
  }
  for (const [f, from] of lost) {
    mkdirSync(join(aside, CRYPTO), { recursive: true });
    for (const x of ["", "-wal", "-shm"]) if (existsSync(f + x)) renameSync(f + x, join(aside, CRYPTO, basename(f) + x));
    copyFile(from, f);
  }
  const kept = join(dest, "arquivos");
  for (const f of filesIn(kept)) if (!existsSync(join(dir, f))) copyFile(join(kept, f), join(dir, f));
  return { date: copy.date, aside };
}

/** The last time a weekday's session was surely over. */
export function lastClose(now: number): number {
  for (let t = now; ; t -= DAY_MS) {
    const date = b3Date(t);
    const close = b3Time(date, CLOSED);
    if (close <= now && ![0, 6].includes(new Date(date).getUTCDay())) return close;
  }
}

export interface CopierView {
  dest: string;
  /** The owner chose the place. Otherwise it is on the same disk as the data. */
  apart: boolean;
  busy: boolean;
  last: number | null;
  days: number;
  error: string | null;
}

/** Copies once after each close, or as soon as the program opens again. */
export class Copier {
  private busy: Promise<void> | null = null;
  private error: string | null = null;
  private retryAt = 0;
  private toldOn = "";

  /** `run` works outside the engine: a large laboratory takes seconds, and the prices cannot wait. */
  constructor(private d: { dest: string; apart: boolean; run: () => Promise<void>; tell: (text: string) => void; now?: () => number }) {}
  private now = () => (this.d.now ?? Date.now)();

  async tick(): Promise<void> {
    if (this.now() < this.retryAt || (listCopies(this.d.dest)[0]?.at ?? 0) >= lastClose(this.now())) return;
    await this.copy();
  }

  copy(): Promise<void> {
    return (this.busy ??= this.work().finally(() => (this.busy = null)));
  }

  private async work(): Promise<void> {
    try {
      await this.d.run();
      this.error = null;
      this.retryAt = 0;
    } catch (err) {
      this.error = textOf(err);
      this.retryAt = this.now() + RETRY_MS;
      const today = b3Date(this.now());
      if (this.toldOn !== today) this.d.tell(`A cópia de segurança falhou: ${this.error}`);
      this.toldOn = today;
    }
  }

  view(): CopierView {
    const copies = listCopies(this.d.dest);
    return { dest: this.d.dest, apart: this.d.apart, busy: this.busy !== null, last: copies[0]?.at ?? null, days: copies.length, error: this.error };
  }
}
