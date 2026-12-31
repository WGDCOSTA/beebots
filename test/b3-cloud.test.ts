import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { listCopies, makeCopy, restoreCopy } from "../src/b3/backup.js";
import { BUCKET, clearCloud, Cloud, fetchCopy, readCloud, saveTables, sendCopy, setCloud } from "../src/b3/cloud.js";

const [URL_, KEY] = ["https://abcdefghijklmnopqrst.supabase.co", "sb_secret_abcdefghijklmnop"];
const at = (s: string) => Date.parse(`${s}:00-03:00`);
let root: string;
beforeEach(() => void (root = mkdtempSync(join(tmpdir(), "nuvem-"))));
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** As Storage answers. */
function storage() {
  const s = { objects: new Map<string, Buffer>(), buckets: [] as Array<{ id: string; public: boolean }>, puts: [] as string[], keys: new Set<string>(), fail: null as ((method: string, path: string) => Response | Error | null) | null, fetch: null as unknown as typeof fetch };
  s.fetch = (async (input: string, init: RequestInit) => {
    const path = input.slice(`${URL_}/storage/v1/`.length);
    const method = init.method!;
    s.keys.add((init.headers as Record<string, string>)["apikey"]!);
    const bad = s.fail?.(method, path);
    if (bad instanceof Error) throw bad;
    if (bad) return bad;
    if (path === "bucket") {
      if (method === "GET") return Response.json(s.buckets);
      s.buckets.push(JSON.parse(init.body as string) as { id: string; public: boolean });
      return Response.json({ name: BUCKET });
    }
    if (method === "DELETE") {
      for (const p of (JSON.parse(init.body as string) as { prefixes: string[] }).prefixes) s.objects.delete(p);
      return Response.json([]);
    }
    const name = path.replace(/^object\/(?:authenticated\/)?beebots-copias\//, "");
    if (method === "POST") {
      s.objects.set(name, Buffer.from(init.body as Buffer));
      s.puts.push(name);
      return Response.json({ Key: name });
    }
    const got = s.objects.get(name);
    return got ? new Response(new Uint8Array(got)) : Response.json({ statusCode: "404", error: "not_found", message: "Object not found" }, { status: 400 });
  }) as unknown as typeof fetch;
  return s;
}
function computer(name: string, cloud: ReturnType<typeof storage>) {
  const [dir, dest] = [join(root, name), join(root, `${name}-copias`)];
  mkdirSync(join(dir, "negocios"), { recursive: true });
  setCloud(dir, { url: URL_, key: KEY });
  const net = { fetch: cloud.fetch, sleep: async () => {} };
  return {
    dir, dest,
    write(value: string) {
      const x = new DatabaseSync(join(dir, "sinais.sqlite"));
      x.exec("CREATE TABLE IF NOT EXISTS t (x TEXT)");
      x.prepare("INSERT INTO t VALUES (?)").run(value);
      x.close();
    },
    read(path = join(dir, "sinais.sqlite")) {
      const x = new DatabaseSync(path, { readOnly: true });
      const rows = x.prepare("SELECT x FROM t").all().map((r) => r.x);
      x.close();
      return rows;
    },
    copy: (when: string, crypto: string[] = []) => makeCopy({ dir, dest, now: at(when), crypto }),
    send: (when = "2027-01-04T19:00") => sendCopy({ dir, dest, now: at(when), ...net }),
    bring: () => fetchCopy({ dir, dest, ...net }),
  };
}

describe("the copy in the cloud", () => {
  it("brings everything back on a new computer, and a large file in parts", async () => {
    const s = storage();
    const old = computer("a", s);
    old.write("um");
    const big = randomBytes(11 * 1024 * 1024);
    writeFileSync(join(old.dir, "negocios", "dia.zip"), big);
    writeFileSync(join(old.dir, "auth.json"), "segredo");
    old.copy("2027-01-04T18:50");
    await old.send();
    expect(s.buckets).toEqual([{ id: BUCKET, name: BUCKET, public: false }]);
    expect(Math.max(...[...s.objects.values()].map((x) => x.length))).toBeLessThan(6e6);
    expect([...s.objects.values()].some((x) => x.includes(KEY) || x.includes("segredo"))).toBe(false);

    const fresh = computer("b", s);
    expect(await fresh.bring()).toMatchObject({ days: ["2027-01-04"] });
    restoreCopy({ dir: fresh.dir, dest: fresh.dest, now: 1, date: "2027-01-04" });
    expect(fresh.read()).toEqual(["um"]);
    expect(readFileSync(join(fresh.dir, "negocios", "dia.zip")).equals(big)).toBe(true);
    // Now it is the one that sends.
    fresh.write("dois");
    fresh.copy("2027-01-05T18:50");
    await expect(fresh.send()).resolves.toMatchObject({});
  });

  it("sends only what is new, and throws away what nobody uses", async () => {
    const s = storage();
    const c = computer("a", s);
    c.write("um");
    writeFileSync(join(c.dir, "negocios", "dia.zip"), "negocios");
    c.copy("2027-01-04T18:50");
    await c.send();
    s.puts = [];
    expect((await c.send()).sent).toBe(0);
    expect(s.puts).toEqual(["indice.json"]);
    c.write("dois");
    c.copy("2027-01-04T19:50");
    const count = s.objects.size;
    expect((await c.send()).sent).toBe(2); // the database and the file that says that the day is whole
    expect(s.objects.size).toBe(count);
  });

  it("does not touch the copy of another installation, nor lose its own when the key changes", async () => {
    const s = storage();
    const [mine, other] = [computer("a", s), computer("b", s)];
    for (const c of [mine, other]) {
      c.write("um");
      c.copy("2027-01-04T18:50");
    }
    await mine.send();
    const before = new Map(s.objects);
    await expect(other.send()).rejects.toThrow("outra instalação");
    expect(s.objects).toEqual(before);
    clearCloud(mine.dir);
    setCloud(mine.dir, { url: URL_, key: `${KEY}nova` });
    await mine.send();
    expect(s.keys).toContain(`${KEY}nova`);
  });

  it("keeps the last whole copy when it is cut in the middle, and days that this computer lost", async () => {
    const s = storage();
    const c = computer("a", s);
    c.write("um");
    c.copy("2027-01-04T18:50");
    await c.send();
    rmSync(join(c.dest, "dias"), { recursive: true });
    c.write("dois");
    c.copy("2027-01-05T18:50");
    s.fail = (m, p) => (m === "POST" && p.endsWith("indice.json") ? new Error("caiu") : null);
    await expect(c.send()).rejects.toThrow("Sem resposta");
    s.fail = null;
    const b = computer("b", s);
    expect((await b.bring()).days).toEqual(["2027-01-04"]);
    expect(b.read(join(b.dest, "dias", "2027-01-04", "sinais.sqlite"))).toEqual(["um"]);
    await c.send();
    expect((await computer("c", s).bring()).days).toEqual(["2027-01-05", "2027-01-04"]);
  });

  it("never takes an answer that failed for an empty place, and refuses a public one", async () => {
    const s = storage();
    const c = computer("a", s);
    c.write("um");
    c.copy("2027-01-04T18:50");
    s.fail = (m, p) => (m === "GET" && p.includes("indice") ? new Response("", { status: 503 }) : null);
    await expect(c.send()).rejects.toThrow("erro 503");
    s.fail = () => Response.json({ statusCode: "403", message: "x" }, { status: 400 });
    await expect(c.send()).rejects.toThrow("recusou a chave");
    s.fail = null;
    expect(s.puts).toEqual([]);
    s.buckets = [{ id: BUCKET, public: true }];
    await expect(c.send()).rejects.toThrow("público");
  });

  it("does not accept a damaged part, nor a path outside the folder", async () => {
    const s = storage();
    const c = computer("a", s);
    c.write("um");
    c.copy("2027-01-04T18:50");
    await c.send();
    const index = s.objects.get("indice.json")!;
    s.objects.set("indice.json", Buffer.from(index.toString().replace("dias/2027-01-04/sinais.sqlite", "dias/../../fora.sqlite")));
    await expect(computer("b", s).bring()).rejects.toThrow("fora da pasta");
    expect(existsSync(join(root, "fora.sqlite"))).toBe(false);
    s.objects.set("indice.json", index);
    const parts = [...s.objects.keys()].filter((k) => k.startsWith("conteudo/"));
    [s.objects.get(parts[0]!), s.objects.get(parts[1]!)].forEach((x, i) => s.objects.set(parts[1 - i]!, x!));
    const d = computer("d", s);
    await expect(d.bring()).rejects.toThrow("defeito");
    expect(listCopies(d.dest)).toEqual([]);
  });

  it("goes only to an address of Supabase, with a secret key", () => {
    const dir = join(root, "x");
    for (const url of ["http://abcdefghijklmnopqrst.supabase.co", "https://abcdefghijklmnopqrst.supabase.co.evil.com", "https://evil.com/.supabase.co"]) expect(setCloud(dir, { url, key: KEY })).toBe(false);
    expect(setCloud(dir, { url: URL_, key: "sb_publishable_abcdefghijklmnop" })).toBe(false);
    expect(setCloud(dir, null)).toBe(false);
    expect(readCloud(dir)).toBeNull();
    expect(setCloud(dir, { url: ` ${URL_}/ `, key: ` ${KEY}\n` })).toBe(true);
    expect(readCloud(dir)).toMatchObject({ url: URL_, key: KEY });
  });

  it("runs once after each copy, and an hour after a failure, told once a day", async () => {
    const c = computer("a", storage());
    let [now, runs, broken] = [at("2027-01-04T19:00"), 0, true];
    const told: string[] = [];
    const cloud = new Cloud({ dir: c.dir, dest: c.dest, now: () => now, tell: (t) => told.push(t), run: async () => { runs++; if (broken) throw new Error("caiu"); await c.send(); saveTables(c.dir, { url: URL_, made: "", state: "faltam", at: now, copy: now, sent: {} }); } });
    await cloud.tick();
    expect(runs).toBe(0);
    c.write("um");
    c.copy("2027-01-04T18:50");
    await cloud.tick();
    await cloud.tick();
    expect([runs, told]).toEqual([1, ["A cópia na nuvem falhou: caiu"]]);
    now += 3_600_000;
    broken = false;
    await cloud.tick();
    await cloud.tick();
    expect(runs).toBe(2);
    expect(cloud.view()).toMatchObject({ on: true, error: null, last: at("2027-01-04T19:00") });
    expect(cloud.view().bytes).toBeGreaterThan(0);
    expect(JSON.stringify(cloud.view())).not.toContain(KEY);
  });
});

it("the memory of the crypto bees goes too, and comes back only when it is missing or broken", () => {
  const c = computer("a", storage());
  c.write("um");
  const bees = join(root, "bees-dry.sqlite");
  const x = new DatabaseSync(bees);
  x.exec("CREATE TABLE t (x TEXT); INSERT INTO t VALUES ('mel')");
  x.close();
  c.copy("2027-01-04T18:50", [bees, join(root, "nao-ha.sqlite")]);
  expect(readdirSync(join(c.dest, "arquivos", "cripto"))).toEqual(["bees-dry.sqlite"]);
  writeFileSync(bees, "quebrado");
  restoreCopy({ dir: c.dir, dest: c.dest, now: 1, crypto: [bees] });
  expect(c.read(bees)).toEqual(["mel"]);
});
