import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Copier, lastClose, listCopies, makeCopy, restoreCopy } from "../src/b3/backup.js";

const at = (s: string) => Date.parse(`${s}:00-03:00`);
let root: string, dir: string, dest: string;
const open: DatabaseSync[] = [];

function db(name: string, value: string): DatabaseSync {
  const x = new DatabaseSync(join(dir, name));
  open.push(x);
  x.exec("PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS t (x TEXT)");
  x.prepare("INSERT INTO t VALUES (?)").run(value);
  return x;
}
const read = (path: string) => {
  const x = new DatabaseSync(path, { readOnly: true });
  try {
    return x.prepare("SELECT x FROM t").all().map((r) => r.x);
  } finally {
    x.close();
  }
};
const closeAll = () => open.splice(0).forEach((x) => x.close());

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "copia-"));
  [dir, dest] = [join(root, "b3"), join(root, "o'copias")];
  mkdirSync(join(dir, "negocios"), { recursive: true });
  writeFileSync(join(dir, "auth.json"), "segredo");
  writeFileSync(join(dir, "celular.json"), "segredo");
  writeFileSync(join(dir, "negocios", "WING27_2026-12-28.gz"), "trades");
});
afterEach(() => {
  closeAll();
  rmSync(root, { recursive: true, force: true });
});

describe("the safety copy", () => {
  it("copies the databases while they are open, and the files B3 deletes, but no secret", () => {
    db("sinais.sqlite", "sinal");
    db("scalp.sqlite", "cofre");
    makeCopy({ dir, dest, now: at("2026-12-28T18:45") });
    expect(read(join(dest, "dias", "2026-12-28", "sinais.sqlite"))).toEqual(["sinal"]);
    expect(read(join(dest, "arquivos", "scalp.sqlite"))).toEqual(["cofre"]);
    expect(readFileSync(join(dest, "arquivos", "negocios", "WING27_2026-12-28.gz"), "utf8")).toBe("trades");
    const all = readdirSync(dest, { recursive: true }).map(String);
    expect(all.filter((f) => /auth|celular|tmp/.test(f))).toEqual([]);
    expect(listCopies(dest)).toEqual([{ date: "2026-12-28", at: at("2026-12-28T18:45") }]);
  });

  it("a second copy of the day takes the place of the first", () => {
    db("sinais.sqlite", "a");
    makeCopy({ dir, dest, now: at("2026-12-28T08:50") });
    db("sinais.sqlite", "b");
    makeCopy({ dir, dest, now: at("2026-12-28T18:45") });
    expect(read(join(dest, "dias", "2026-12-28", "sinais.sqlite"))).toEqual(["a", "b"]);
    expect(listCopies(dest)).toHaveLength(1);
  });

  it("never replaces a good copy with a broken file", () => {
    db("sinais.sqlite", "bom");
    db("scalp.sqlite", "bom");
    makeCopy({ dir, dest, now: at("2026-12-28T18:45") });
    closeAll();
    for (const f of ["sinais", "scalp"]) writeFileSync(join(dir, `${f}.sqlite`), "x".repeat(9000));
    expect(() => makeCopy({ dir, dest, now: at("2026-12-28T19:45") })).toThrow(/sinais\.sqlite/);
    expect(read(join(dest, "dias", "2026-12-28", "sinais.sqlite"))).toEqual(["bom"]);
    expect(read(join(dest, "arquivos", "scalp.sqlite"))).toEqual(["bom"]);
    expect(listCopies(dest)[0]!.at).toBe(at("2026-12-28T18:45"));
  });

  it("keeps seven days and the last one of each month, and leaves other folders alone", () => {
    db("sinais.sqlite", "a");
    mkdirSync(join(dest, "dias", "minhas fotos"), { recursive: true });
    for (const d of ["2026-10-29", "2026-10-30", "2026-11-30", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23"]) makeCopy({ dir, dest, now: at(`${d}T18:45`) });
    expect(listCopies(dest).map((c) => c.date)).toEqual(["2026-12-23", "2026-12-22", "2026-12-21", "2026-12-18", "2026-12-17", "2026-12-16", "2026-12-15", "2026-11-30", "2026-10-30"]);
    expect(existsSync(join(dest, "dias", "minhas fotos"))).toBe(true);
  });

  it("says so when there is nothing to copy, or when the place is inside the data", () => {
    expect(() => makeCopy({ dir, dest, now: 0 })).toThrow("Ainda não há dados");
    db("sinais.sqlite", "a");
    expect(() => makeCopy({ dir, dest: join(dir, "copias"), now: 0 })).toThrow("dentro");
  });
});

describe("bringing a copy back", () => {
  it("puts the day back, fills what is missing and keeps what was there", () => {
    db("sinais.sqlite", "antigo");
    db("scalp.sqlite", "cofre");
    makeCopy({ dir, dest, now: at("2026-12-28T18:45") });
    db("sinais.sqlite", "novo");
    db("scalp.sqlite", "mais novo");
    rmSync(join(dir, "negocios"), { recursive: true });
    closeAll();
    const r = restoreCopy({ dir, dest, now: at("2026-12-29T08:00") });
    expect(r.date).toBe("2026-12-28");
    expect(read(join(dir, "sinais.sqlite"))).toEqual(["antigo"]);
    expect(read(join(dir, "scalp.sqlite"))).toEqual(["cofre", "mais novo"]);
    expect(existsSync(join(dir, "negocios", "WING27_2026-12-28.gz"))).toBe(true);
    expect(read(join(r.aside, "sinais.sqlite"))).toEqual(["antigo", "novo"]);
    expect(readFileSync(join(dir, "auth.json"), "utf8")).toBe("segredo");
  });

  it("works on a new computer, with no data at all, and on a broken laboratory", () => {
    db("sinais.sqlite", "a");
    db("scalp.sqlite", "cofre");
    makeCopy({ dir, dest, now: at("2026-12-28T18:45") });
    closeAll();
    writeFileSync(join(dir, "scalp.sqlite"), "x".repeat(9000));
    restoreCopy({ dir, dest, now: 0 });
    expect(read(join(dir, "scalp.sqlite"))).toEqual(["cofre"]);
    rmSync(dir, { recursive: true });
    restoreCopy({ dir, dest, now: 0 });
    expect(read(join(dir, "sinais.sqlite"))).toEqual(["a"]);
    expect(read(join(dir, "scalp.sqlite"))).toEqual(["cofre"]);
  });

  it("asks for a day that exists", () => {
    expect(() => restoreCopy({ dir, dest, now: 0 })).toThrow("Não há cópia");
    db("sinais.sqlite", "a");
    makeCopy({ dir, dest, now: at("2026-12-28T18:45") });
    expect(() => restoreCopy({ dir, dest, now: 0, date: "../../x" })).toThrow("2026-12-28");
  });
});

describe("when to copy", () => {
  it("after each weekday's close", () => {
    expect(lastClose(at("2026-12-28T18:39"))).toBe(at("2026-12-25T18:40")); // a Monday: Friday's
    expect(lastClose(at("2026-12-28T18:40"))).toBe(at("2026-12-28T18:40"));
    expect(lastClose(at("2026-12-27T12:00"))).toBe(at("2026-12-25T18:40"));
  });

  it("once, again only after the next close, and an hour after a failure, which is told once a day", async () => {
    let now = at("2026-12-28T08:50");
    let bad = false;
    let ran = 0;
    const told: string[] = [];
    db("sinais.sqlite", "a");
    const c = new Copier({ dest, apart: false, now: () => now, tell: (s) => told.push(s), run: async () => {
      ran++;
      if (bad) throw new Error("disco cheio");
      makeCopy({ dir, dest, now });
    } });
    await c.tick();
    await c.tick();
    expect(ran).toBe(1);
    expect(c.view()).toEqual({ dest, apart: false, busy: false, last: now, days: 1, error: null });
    now = at("2026-12-28T18:41");
    bad = true;
    await c.tick();
    now += 59 * 60_000;
    await c.tick();
    expect(ran).toBe(2);
    now += 60_000;
    await c.tick();
    expect([ran, told]).toEqual([3, ["A cópia de segurança falhou: disco cheio"]]);
    expect(c.view().error).toBe("disco cheio");
    bad = false;
    await c.copy(); // the button does not wait
    expect(c.view()).toMatchObject({ last: now, error: null });
  });
});
