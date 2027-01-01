import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeCopy } from "../src/b3/backup.js";
import { Cloud, readTables, setCloud } from "../src/b3/cloud.js";
import { LEFT_OUT, sendTables, TABLES, tablesSql, TABLES_VERSION } from "../src/b3/cloud-tables.js";
import { DailyStore } from "../src/b3/daily/store.js";
import { Duel } from "../src/b3/duel.js";
import { WorkshopStore } from "../src/b3/flex/workshop-store.js";
import { ForexAgent } from "../src/b3/forex/agent.js";
import { GoldAgent } from "../src/b3/gold/agent.js";
import { Hive } from "../src/b3/hive/hive.js";
import { IndexAgent } from "../src/b3/indices/agent.js";
import { SecondVote } from "../src/b3/jev/second.js";
import { Critic } from "../src/b3/news/critic.js";
import { Newsroom } from "../src/b3/news/room.js";
import { NightAgent } from "../src/b3/night/agent.js";
import { Panel } from "../src/b3/opinion/panel.js";
import { DiaryStore } from "../src/b3/scalp/diary-store.js";
import { LearnStore } from "../src/b3/scalp/learn-store.js";
import { LiveStore } from "../src/b3/scalp/live-store.js";
import { ScalpStore } from "../src/b3/scalp/store.js";
import { B3Store } from "../src/b3/store.js";
import { Db } from "../src/db.js";

const [URL_, KEY] = ["https://abcdefghijklmnopqrst.supabase.co", "sb_secret_abcdefghijklmnop"];
let root: string;
let dir: string;
let dest: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "tabelas-"));
  [dir, dest] = [join(root, "b3"), join(root, "copias")];
  mkdirSync(dir);
  setCloud(dir, { url: URL_, key: KEY });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

type Row = Record<string, unknown>;
/** As the tables of Supabase answer. */
function project() {
  const s = { made: null as { id: string; version: string } | null, tables: new Map<string, Map<string, Row>>(), posts: [] as Array<{ table: string; rows: Row[] }>, fail: null as Response | null, fetch: null as unknown as typeof fetch };
  s.fetch = (async (input: string, init: RequestInit) => {
    const url = new URL(input);
    expect([url.origin, (init.headers as Record<string, string>).apikey]).toEqual([URL_, KEY]);
    const table = url.pathname.replace("/rest/v1/", "");
    if (s.fail && init.method === "POST") return s.fail.clone();
    if (!s.made) return Response.json({ code: "PGRST205", message: "x" }, { status: 404 });
    if (init.method === "GET") return Response.json([s.made]);
    const rows = JSON.parse(init.body as string) as Row[];
    const key = url.searchParams.get("on_conflict")!.split(",");
    const t = s.tables.get(table) ?? new Map<string, Row>();
    for (const r of rows) t.set(key.map((k) => r[k]).join("|"), r);
    s.tables.set(table, t);
    s.posts.push({ table, rows });
    return new Response(null, { status: 201 });
  }) as unknown as typeof fetch;
  return s;
}
const send = (p: ReturnType<typeof project>) => sendTables({ dir, dest, fetch: p.fetch, sleep: async () => {} });
const copy = (when: string, crypto: string[] = []) => makeCopy({ dir, dest, now: Date.parse(`${when}:00-03:00`), crypto });
const write = (file: string, ...sql: string[]) => {
  const db = new DatabaseSync(file);
  sql.forEach((x) => db.exec(x));
  db.close();
};

describe("the tables in Supabase", () => {
  it("have every column that the program keeps, and say what is left out", () => {
    const at = (n: string) => join(dir, `${n}.sqlite`);
    // Only their tables are wanted: nothing here is run.
    const none = { fetch, log: () => {}, tell: () => {}, key: () => null, price: () => null, pause: () => null, signals: () => [], now: () => 0 } as never;
    const d = (n: string) => Object.assign({ path: at(n) }, none);
    new B3Store(at("b3")).close();
    [new DiaryStore(at("sinais")), new LearnStore(at("sinais")), new WorkshopStore(at("oficina")), new ScalpStore(at("scalp")), new DailyStore(at("diario"))].forEach((x) => x.close());
    void [new LiveStore(at("sinais")), new LiveStore(at("oficina")), new GoldAgent(d("ouro")), new ForexAgent(d("forex")), new IndexAgent(d("indices")), new NightAgent(d("fora")), new Newsroom(d("alertas")), new Critic(d("alertas")), new Panel(d("pareceres")), new Hive(d("colmeia")), new Duel(d("placar")), new SecondVote(d("jev"))];
    new Db(at("cripto")).close();

    const known = new Map(TABLES.map((t) => [`${t.file}.${t.table}`, t]));
    const files = ["b3", "sinais", "oficina", "scalp", "diario", "ouro", "forex", "indices", "fora", "alertas", "pareceres", "colmeia", "placar", "jev", "cripto"];
    const seen = files.flatMap((f) => {
      const db = new DatabaseSync(at(f), { readOnly: true });
      const names = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((r) => String(r.name));
      for (const n of names) {
        const t = known.get(`${f}.${n}`);
        if (!t) continue;
        const real = db.prepare(`PRAGMA table_info("${n}")`).all().map((c) => [String(c.name), { INTEGER: "bigint", REAL: "double precision" }[String(c.type)] ?? "text"]);
        const ours = t.columns.filter((c) => c.name !== "mode").map((c) => [c.name, c.type === "jsonb" ? "text" : c.type]);
        expect([`${f}.${n}`, ours.sort()]).toEqual([`${f}.${n}`, real.sort()]);
      }
      db.close();
      return names.map((n) => `${f}.${n}`);
    });
    expect(seen.filter((n) => !known.has(n)).sort()).toEqual([...LEFT_OUT].sort());
    expect([...known.keys()].filter((n) => !seen.includes(n)).sort()).toEqual(["colmeia_cripto.g_edges", "colmeia_cripto.g_nodes", "programa.estudos"]);
  });

  it("are the same in the file of the project, closed to everybody but the secret key", () => {
    const sql = tablesSql();
    expect(readFileSync("supabase/tabelas-b3.sql", "utf8")).toBe(sql);
    expect(sql).toContain(TABLES_VERSION);
    for (const t of TABLES) {
      expect(sql).toContain(`create table if not exists public."${t.name}"`);
      expect(sql).toContain(`alter table public."${t.name}" enable row level security;`);
      expect(sql).toContain(`revoke all on public."${t.name}" from public, anon, authenticated;`);
    }
    expect(sql).toContain(`public."${TABLES[0]!.name}"`);
    expect(sql).toMatch(/revoke delete, truncate, trigger on public\."b3_instruments", .*public\."beebots_tabelas" from service_role;/);
    for (const kind of ["all on tables", "all on sequences", "execute on functions"])
      expect(sql).toContain(`alter default privileges in schema public revoke ${kind} from anon, authenticated;`);
    // The locks do not ask for the tables to be made again where they already are.
    expect(TABLES_VERSION).toBe("15e91bfd0c87");
    expect(sql).not.toMatch(/create policy|drop |delete |truncate /i);
  });

  it("are filled from the copy: all at first, then only what changed", async () => {
    const p = project();
    write(join(dir, "placar.sqlite"), "CREATE TABLE trades (id INTEGER PRIMARY KEY, written INTEGER, who TEXT, asset TEXT, side INTEGER, contracts INTEGER, entry REAL, exit REAL, at INTEGER, stance TEXT, gone INTEGER)", "INSERT INTO trades VALUES (1, 5, 'voce', 'WIN', -1, 2, 171000, 170700, 9, NULL, NULL)");
    write(join(dir, "ouro.sqlite"), "CREATE TABLE bars (ts INTEGER PRIMARY KEY, o REAL, h REAL, l REAL, c REAL)", "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1200) INSERT INTO bars SELECT i, 1, 1, 1, i FROM n", "CREATE TABLE decisions (rule TEXT, signal_at INTEGER, body TEXT, result TEXT)", `INSERT INTO decisions VALUES ('a', 1, '{"lots":1}', NULL), ('b', 1, 'não é json' || char(0), '3')`);
    copy("2027-01-04T18:50");
    expect(await send(p)).toMatchObject({ state: "faltam", rows: 0 });
    expect(readTables(dir)).toMatchObject({ state: "faltam" });

    p.made = { id: "x", version: TABLES_VERSION };
    const first = await send(p);
    expect(first.state).toBe("ok");
    expect([...p.tables.get("placar_trades")!.values()]).toEqual([{ id: 1, written: 5, who: "voce", asset: "WIN", side: -1, contracts: 2, entry: 171000, exit: 170700, at: 9, stance: null, gone: null }]);
    expect(p.tables.get("ouro_bars")!.size).toBe(1200);
    expect(Math.max(...p.posts.map((x) => x.rows.length))).toBeLessThanOrEqual(500);
    expect([...p.tables.get("ouro_decisions")!.values()]).toEqual([{ rule: "a", signal_at: 1, body: { lots: 1 }, result: null }, { rule: "b", signal_at: 1, body: "não é json", result: 3 }]);
    expect(p.tables.get("estudos")!.size).toBeGreaterThan(0);

    p.posts = [];
    expect((await send(p)).rows).toBe(0);
    expect(p.posts).toEqual([]);
    write(join(dir, "ouro.sqlite"), "UPDATE decisions SET result = '9' WHERE rule = 'a'", "INSERT INTO bars VALUES (1201, 1, 1, 1, 1)");
    copy("2027-01-05T18:50");
    await send(p);
    expect(p.posts.map((x) => x.table).sort()).toEqual(["ouro_bars", "ouro_decisions"]);
    // Made again, or another project: everything goes again.
    p.made = { id: "y", version: TABLES_VERSION };
    p.tables.clear();
    await send(p);
    expect(p.tables.get("ouro_bars")!.size).toBe(1201);
  });

  it("keep the accounts of the crypto bees apart", async () => {
    const p = project();
    p.made = { id: "x", version: TABLES_VERSION };
    write(join(dir, "placar.sqlite"), "CREATE TABLE t (x)");
    const files = ["dry", "live"].map((m) => join(root, `bees-${m}.sqlite`));
    files.forEach((f, i) => {
      new Db(f).close();
      write(f, `INSERT INTO caps (id, ts, bee, cap) VALUES (1, ${i}, 'bee1', 'x')`);
    });
    copy("2027-01-04T18:50", files);
    await send(p);
    expect([...p.tables.get("cripto_caps")!.values()].map((r) => [r.mode, r.id, r.ts])).toEqual([["dry", 1, 0], ["live", 1, 1]]);
  });

  it("wait when they are of an older program, and go on after a failure from where it stopped", async () => {
    const p = project();
    write(join(dir, "ouro.sqlite"), "CREATE TABLE bars (ts INTEGER PRIMARY KEY, o REAL, h REAL, l REAL, c REAL)", "INSERT INTO bars VALUES (1, 1, 1, 1, 1)");
    copy("2027-01-04T18:50");
    p.made = { id: "x", version: "antiga" };
    expect((await send(p)).state).toBe("antigas");
    expect(p.posts).toEqual([]);
    p.made.version = TABLES_VERSION;
    p.fail = Response.json({ code: "42501", message: "segredo" }, { status: 403 });
    await expect(send(p)).rejects.toThrow("42501");
    await expect(send(p)).rejects.not.toThrow("segredo");
    p.fail = null;
    expect((await send(p)).state).toBe("ok");
    p.fail = Response.json({}, { status: 401 });
    write(join(dir, "ouro.sqlite"), "INSERT INTO bars VALUES (2, 1, 1, 1, 1)");
    copy("2027-01-05T18:50");
    await expect(send(p)).rejects.toThrow("recusou a chave");
  });

  it("are tried again on the same copy when only they failed", async () => {
    write(join(dir, "placar.sqlite"), "CREATE TABLE t (x)");
    copy("2027-01-04T18:50");
    const { at } = { at: Date.parse("2027-01-04T18:50:00-03:00") };
    let [now, runs] = [at, 0];
    const p = project();
    const kept = JSON.parse(readFileSync(join(dir, "nuvem.json"), "utf8")) as object;
    const { writePrivateJson } = await import("../src/settings.js");
    writePrivateJson(join(dir, "nuvem.json"), { ...kept, last: { at, copy: at, bytes: 1 } });
    const cloud = new Cloud({ dir, dest, now: () => now, tell: () => {}, run: async () => { if (++runs === 1) throw new Error("caiu"); await send(p); } });
    await cloud.tick();
    await cloud.tick();
    expect(runs).toBe(1);
    now += 3_600_000;
    await cloud.tick();
    await cloud.tick();
    expect(runs).toBe(2);
    expect(cloud.view().tables).toMatchObject({ state: "faltam" });
  });
});
