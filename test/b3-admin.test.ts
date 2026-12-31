import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Controls, DEFAULTS, PAUSED } from "../src/b3/controls.js";
import { loadB3Config } from "../src/b3/config.js";
import { CryptoBridge } from "../src/b3/crypto-bridge.js";
import { Journal } from "../src/b3/journal.js";
import { log } from "../src/log.js";
import { notesOf } from "../dashboard/src/adminNotes.js";
import { healthOf } from "../dashboard/src/engineHealth.js";

const NOW = Date.parse("2026-12-29T12:00:00-03:00");

describe("the owner's controls", () => {
  let dir: string;
  beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), "b3-admin-"))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("start as the tests were made, with nobody paused", () => {
    const c = new Controls(dir, () => NOW);
    expect(c.limits()).toEqual({ risk: 500, day: 2000, contracts: 5 });
    expect(c.paused("ouro:x")).toBe(false);
    expect(c.view()).toMatchObject({ limits: DEFAULTS, changes: [], error: null });
  });

  it("keep new limits and pauses after a restart, and tell what changed", () => {
    const c = new Controls(dir, () => NOW);
    expect(c.setLimits({ risk: 800, day: 1500, contracts: 3 })).toBeNull();
    c.pause("ouro:x", true, "Garimpeira");
    const again = new Controls(dir, () => NOW);
    expect(again.limits()).toEqual({ risk: 800, day: 1500, contracts: 3 });
    expect(again.paused("ouro:x")).toBe(true);
    expect(again.view().changes.map((x) => x.what)).toEqual(["Garimpeira pausada", "Limites: R$ 800 por operação, R$ 1.500 por dia, até 3 contratos"]);
    again.pause("ouro:x", false, "Garimpeira");
    expect(new Controls(dir, () => NOW).paused("ouro:x")).toBe(false);
  });

  it("refuse limits outside what the owner accepts", () => {
    const c = new Controls(dir, () => NOW);
    for (const bad of [{ risk: 499, day: 2000, contracts: 5 }, { risk: 500, day: 2001, contracts: 5 }, { risk: 500, day: 2000, contracts: 6 }, { risk: 500, day: 2000, contracts: 0 }, { risk: 1000, day: 900, contracts: 1 }, { risk: 500.5, day: 2000, contracts: 1 }, { risk: "500", day: 2000, contracts: 1 }, null]) expect(c.setLimits(bad)).toMatch(/./);
    expect(c.limits()).toEqual(DEFAULTS);
  });

  it("a file that cannot be read stops every bee until the owner says otherwise", () => {
    writeFileSync(join(dir, "controles.json"), "{oops");
    const c = new Controls(dir, () => NOW);
    expect(c.limits()).toEqual(DEFAULTS);
    expect(c.paused("ouro:x")).toBe(true);
    expect(c.view().error).toMatch(/controles/);
    expect(readFileSync(join(dir, "controles.json"), "utf8")).toBe("{oops");
    c.setLimits(DEFAULTS);
    expect(c.paused("ouro:x")).toBe(false);
    expect(c.view().error).toBeNull();
  });

  it("keep the voice of each bee, and read a file from before there were any", () => {
    writeFileSync(join(dir, "controles.json"), JSON.stringify({ limits: DEFAULTS, paused: ["ouro:x"], changes: [] }));
    const c = new Controls(dir, () => NOW);
    expect([c.paused("ouro:x"), c.voice("a")]).toEqual([true, null]);
    expect(c.setVoice("a", "kimi", "Aurora")).toBe(true);
    expect(new Controls(dir, () => NOW).voice("a")).toBe("kimi");
    c.setVoice("a", null, "Aurora");
    expect(new Controls(dir, () => NOW).voice("a")).toBeNull();
    expect(c.view().changes[0]!.what).toBe("Aurora: a voz voltou ao rodízio das IAs");
    writeFileSync(join(dir, "controles.json"), "{oops");
    expect(new Controls(dir, () => NOW).setVoice("a", "kimi", "Aurora")).toBe(false);
  });

  it("has a reason that can be read on the screens", () => expect(PAUSED).toBe("pausada por você"));
});

describe("the journal of what went wrong", () => {
  it("counts repeated messages of today, the newest first, without the ordinary ones", () => {
    let now = NOW;
    const j = new Journal(() => now);
    log.info("nothing");
    log.warn("leitor parado");
    now += 1000;
    log.error("falhou", { err: "sem internet" });
    log.warn("leitor parado");
    expect(j.view()).toEqual({ since: NOW, today: 3, latest: [{ at: NOW + 1000, level: "warn", text: "leitor parado", n: 2 }, { at: NOW + 1000, level: "error", text: "falhou: sem internet", n: 1 }] });
    now += 86_400_000;
    expect(j.view().today).toBe(0);
    j.stop();
    log.warn("depois");
    expect(j.view().latest).toEqual([]);
  });
});

describe("the bridge to the crypto engine", () => {
  let engine: http.Server;
  let url: string;
  let got: Array<{ method: string; url: string; headers: http.IncomingHttpHeaders; body: string }>;
  beforeEach(async () => {
    got = [];
    engine = http.createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        got.push({ method: req.method!, url: req.url!, headers: req.headers, body });
        res.writeHead(req.url === "/health" ? 200 : 401, { "content-type": "application/json", "set-cookie": "x=1" }).end('{"ok":true,"mode":"dry"}');
      });
    }).listen(0, "127.0.0.1");
    await new Promise((r) => engine.once("listening", r));
    url = `http://127.0.0.1:${(engine.address() as AddressInfo).port}`;
  });
  afterEach(() => void engine.close());

  /** The bridge behind a server, as in the B3 engine. */
  async function through(b: CryptoBridge, method: string, path: string, body?: string, headers: Record<string, string> = {}) {
    const s = http.createServer((q, r) => void b.pass(q.url!, q, r)).listen(0, "127.0.0.1");
    await new Promise((r) => s.once("listening", r));
    const r = await fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}${path}`, { method, body, headers });
    const out = { status: r.status, text: await r.text(), cookie: r.headers.get("set-cookie") };
    s.close();
    return out;
  }

  it("passes the panel's calls on with the owner's password, and nothing of the B3 session", async () => {
    const r = await through(new CryptoBridge(url), "POST", "/admin/metrics", '{"range":"24h"}', { "x-owner-password": "abc", cookie: "b3_session=secret", origin: "http://127.0.0.1:1", authorization: "Bearer z" });
    expect(r).toMatchObject({ status: 401, cookie: null });
    expect(got[0]).toMatchObject({ method: "POST", url: "/admin/metrics", body: '{"range":"24h"}' });
    expect(got[0]!.headers["x-owner-password"]).toBe("abc");
    for (const h of ["cookie", "origin", "authorization"]) expect(got[0]!.headers[h]).toBeUndefined();
  });

  it("knows only the paths of the panel", async () => {
    const b = new CryptoBridge(url);
    for (const [m, p] of [["GET", "/admin/state"], ["POST", "/setup/start"], ["POST", "/hive/join"], ["GET", "/snapshot"], ["POST", "/admin/../setup/start"], ["POST", "/admin/%2e%2e/setup"], ["GET", "/bee-image/../profile"], ["GET", "/bee-image/a?v=1&x=2"]] as const) expect((await through(b, m, p)).status).toBe(404);
    expect(got).toEqual([]);
    expect((await through(b, "GET", "/bee-image/bee1?v=2")).status).toBe(401);
    expect(got[0]!.url).toBe("/bee-image/bee1?v=2");
  });

  it("refuses a body that is too large, and says when the engine is closed", async () => {
    expect((await through(new CryptoBridge(url), "POST", "/admin/keys", "x".repeat(70_000))).status).toBe(413);
    expect(got).toEqual([]);
    expect(await new CryptoBridge(url).health()).toEqual({ reachable: true, ok: true, mode: "dry", setup: false });
    const closed = new CryptoBridge("http://127.0.0.1:9");
    expect(await closed.health()).toMatchObject({ reachable: false });
    expect((await through(closed, "POST", "/admin/login", "{}")).status).toBe(502);
  });

  it("sends the password in the clear only inside this computer", () => {
    expect(loadB3Config({}).cryptoUrl).toBe("http://127.0.0.1:8080");
    expect(loadB3Config({ B3_CRIPTO_URL: "https://meu.exemplo/" }).cryptoUrl).toBe("https://meu.exemplo");
    for (const bad of ["http://meu.exemplo", "ftp://127.0.0.1", "nada", "https://a:b@meu.exemplo"]) expect(() => loadB3Config({ B3_CRIPTO_URL: bad })).toThrow(/B3_CRIPTO_URL/);
  });
});

describe("the health of the crypto engine", () => {
  const ok = { ok: true, marketAgeMs: 1000 };
  it("is not healthy when many of the last hour's decisions failed", () => {
    expect(healthOf(ok, { n: 40, errors: 20, last: "401" })).toEqual({ tone: "bad", text: "▲ decisions failing", why: "20 of 40 decisions failed in the last hour: 401" });
    expect(healthOf(ok, { n: 40, errors: 1, last: "timeout" })).toMatchObject({ tone: "good", why: null });
    expect(healthOf(ok, { n: 2, errors: 2, last: null })).toMatchObject({ tone: "bad", why: "2 of 2 decisions failed in the last hour" });
    expect(healthOf(ok, undefined)).toMatchObject({ tone: "good" });
    expect(healthOf({ ok: false, marketAgeMs: 1 }, undefined)).toMatchObject({ tone: "bad", text: "■ stale data" });
  });
});

describe("what needs the owner on the panel", () => {
  const view = (health: object = {}, more: object = {}) =>
    ({
      now: NOW, controls: { error: null }, brains: [], note: { on: false, error: null }, jev: { on: false, error: null }, ...more,
      health: { open: true, reader: { connected: true }, warnings: [], copies: { error: null, busy: false, last: NOW - 3_600_000 }, phone: { on: false, last: null }, ...health },
    }) as unknown as Parameters<typeof notesOf>[0];
  it("says nothing when all is well", () => expect(notesOf(view())).toEqual([]));
  it("a stopped reader matters only while a market is open", () => {
    const off = { reader: { connected: false }, warnings: ["Leitor parado. Abra o atalho Beebots B3."] };
    expect(notesOf(view(off))).toEqual([{ tone: "bad", text: off.warnings[0] }]);
    expect(notesOf(view({ ...off, open: false }))).toEqual([]);
  });
  it("tells of the copy, the phone, the keys that are on and the owner's file", () => {
    expect(notesOf(view({ copies: { error: "disco cheio", busy: false, last: null } }))).toEqual([{ tone: "bad", text: "Cópia de segurança: disco cheio" }]);
    expect(notesOf(view({ copies: { error: null, busy: false, last: NOW - 7 * 86_400_000 } }))).toMatchObject([{ tone: "warn" }]);
    expect(notesOf(view({ phone: { on: true, last: { at: 1, error: "Sem resposta do ntfy." } } }, { controls: { error: "x" }, brains: [{ on: true, label: "Kimi", error: "sem crédito" }, { on: false, label: "GLM", error: "velho" }] })).map((n) => n.text)).toEqual(["x", "Avisos no celular: Sem resposta do ntfy.", "Kimi: sem crédito"]);
  });
});
