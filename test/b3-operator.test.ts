import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { OperatorLink } from "../src/b3/operator.js";
import { LiveStore, type LiveSignal } from "../src/b3/scalp/live-store.js";
import { Team } from "../src/b3/scalp/team.js";

const DAY = "2027-01-05";
const STATE = {
  blocked: null, stops: [], day: 0, month: 0, limits: { day: 500, month: 2000, contracts: 1 }, sessions: 1, today: DAY,
  stage: { pregoes: 1, ordens: 0, variacoes: null, incidentes: 0, botao: false, passou: false }, open: [], orders: [], refusals: [], events: [],
};

describe("the bees and the pretend operator", () => {
  let dir: string;
  let folder: string;
  let now: number;
  let live: LiveStore;
  let team: Team;
  let link: OperatorLink;
  let stop: number | null;
  let quotes: Record<string, { bid: number; ask: number }>;
  const said: string[] = [];
  const engine = () => new OperatorLink({ dir, trades: () => team.trades(), bees: () => team.working(), quotes: () => quotes, stopNow: () => stop, now: () => now, log: (s) => said.push(s) });

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "b3-op-"));
    folder = join(dir, "operador-ensaio");
    now = b3Time(DAY, "09:00");
    [stop, quotes, live] = [null, { WING27: { bid: 129_995, ask: 130_000 } }, new LiveStore(":memory:")];
    said.length = 0;
    team = new Team({ live, days: () => [], pause: () => null, now: () => now, log: () => {} });
    link = engine();
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const operator = (o: object = {}) => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "estado.json"), JSON.stringify({ ...STATE, at: now, ...o }));
  };
  const signal = (method: string, time: string, o: Partial<LiveSignal> = {}) => {
    const signalAt = b3Time(DAY, time);
    const s: LiveSignal = { asset: "WIN", date: DAY, symbol: "WING27", method, signalAt, side: 1, shownAt: signalAt + 1000, late: false, entry: 130_000, stop: 129_500, far: 1000, breakeven: null, ...o };
    live.add(s);
    now = s.shownAt;
    return s;
  };
  const tick = () => (team.tick(), link.tick());
  const asked = () => (existsSync(join(folder, "pedidos")) ? readdirSync(join(folder, "pedidos")).map((f) => JSON.parse(readFileSync(join(folder, "pedidos", f), "utf8")) as Record<string, unknown>) : []);
  const taken = () => rmSync(join(folder, "pedidos"), { recursive: true });
  const read = (f: string) => JSON.parse(readFileSync(join(folder, f), "utf8")) as unknown;

  it("writes nothing while no operator is running, and does not ask late when it comes", () => {
    signal("engolfo-manha", "09:30");
    tick();
    expect([existsSync(folder), link.view().on]).toEqual([false, false]);
    now += 11_000;
    operator();
    tick();
    expect(asked()).toEqual([]);
    now += 60_000;
    expect(link.view()).toMatchObject({ on: false, at: now - 60_000 });
  });

  it("does not write for an operator that was closed", () => {
    operator();
    now += 11_000;
    signal("engolfo-manha", "09:30");
    tick();
    expect(readdirSync(folder)).toEqual(["estado.json"]);
  });

  it("asks once for what a bee of the team did, with one contract, and gives the prices and who may go in", () => {
    signal("engolfo-manha", "09:30");
    operator();
    tick();
    const [o, ...more] = asked();
    expect(more).toEqual([]);
    expect(o).toEqual({
      tipo: "entrar", id: expect.stringMatching(/^[A-Za-z0-9-]{8,27}$/), abelha: "engolfo-manha", ativo: "WIN", contrato: "WING27", lado: 1, contratos: 1,
      preco: 130_000, stop: 129_500, alvo: 131_000, feito: now, validade: now + 9_000 + 1_000,
    });
    expect(read("cotacoes.json")).toEqual({ em: now, cotacoes: { WING27: [129_995, 130_000] } });
    const { abelhas } = read("andares.json") as { abelhas: Record<string, string> };
    expect(Object.keys(abelhas)).toHaveLength(6);
    expect(new Set(Object.values(abelhas))).toEqual(new Set(["ensaio"]));
    taken();
    tick();
    expect(asked()).toEqual([]);
    // After a restart the number is the same, and the operator would ignore it.
    link = engine();
    tick();
    expect(asked().map((x) => x.id)).toEqual([o!.id]);
    expect(readdirSync(folder).filter((f) => f.endsWith(".tmp"))).toEqual([]);
  });

  it("leaves out the bees in training, and the ones that did not go in", () => {
    signal("camarilla", "09:30");
    signal("engolfo-manha", "09:30", { late: true, entry: null });
    operator();
    tick();
    expect(team.view().bees.find((b) => b.method === "camarilla")).toMatchObject({ training: true, today: { trades: 1 } });
    expect(asked()).toEqual([]);
  });

  it("moves the stop only in favour, and asks to leave when the bee left", () => {
    const s = signal("engolfo-manha", "09:30");
    operator();
    tick();
    const id = asked()[0]!.id;
    taken();
    operator({ open: [{ id, stop: 129_500, side: 1 }] });
    stop = 129_500;
    tick();
    stop = 129_400;
    tick();
    expect(asked()).toEqual([]);
    stop = 130_000;
    tick();
    expect(asked()).toEqual([{ tipo: "stop", id: expect.stringMatching(/^[A-Za-z0-9-]{8,27}$/), entrada: id, stop: 130_000 }]);
    taken();
    tick();
    expect(asked()).toEqual([]);
    live.finish(s, { at: now, price: 130_400, reais: 79.5, why: "tempo", estimated: false });
    tick();
    expect(asked()).toEqual([{ tipo: "sair", id: expect.stringMatching(/^[A-Za-z0-9-]{8,27}$/), entrada: id }]);
    taken();
    tick();
    expect(asked()).toEqual([]);
  });

  it("shows each order beside what the simulator did, with one contract", () => {
    const s = signal("engolfo-manha", "09:30");
    operator();
    tick();
    const id = String(asked()[0]!.id);
    live.finish(s, { at: now + 60_000, price: 131_000, reais: 199.5, why: "alvo", estimated: false });
    const row = { id, at: now, state: "fechada", why: null, bee: "engolfo-manha", asset: "WIN", side: 1, contracts: 1, supposed: 130_000, stop: 129_500, target: 131_000, volume: 1, price: 130_005, filled: now, out: 131_000, closed: now + 60_000, reais: 198.5 };
    const none = { bee: null, asset: null, side: null, contracts: null, supposed: null, stop: null, target: null, volume: null, price: null, filled: null, out: null, closed: null, reais: null };
    operator({ orders: [row, { ...row, ...none, id: "outro-pedido", state: "recusada", why: "mercado" }, { ...row, ...none, state: "recusada", why: "já há posição neste ativo" }] });
    tick();
    const v = link.view();
    expect(v).toMatchObject({ on: true, pressed: false });
    expect(v.state!.orders).toMatchObject([
      { bee: "engolfo-manha", reais: 198.5, slip: 1, bySim: { entry: 130_000, out: 131_000, reais: 199.5, why: "alvo" } },
      { bee: null, slip: null, bySim: null },
      { bee: "engolfo-manha", asset: "WIN", side: 1, why: "já há posição neste ativo" },
    ]);
  });

  it("a state that cannot be read counts as no operator", () => {
    mkdirSync(folder);
    for (const bad of ["{", "[]", '{"at":1}', JSON.stringify({ ...STATE, at: "x" })]) {
      writeFileSync(join(folder, "estado.json"), bad);
      expect(link.view(), bad).toMatchObject({ on: false, state: null });
      expect(() => tick()).not.toThrow();
    }
  });

  it("presses the stop button with no operator running, and switches on again in the safe order", () => {
    link.press("parar");
    expect([readdirSync(folder), link.view().pressed]).toEqual([["PARAR"], true]);
    link.press("religar");
    expect([readdirSync(folder), link.view().pressed]).toEqual([["RELIGAR"], false]);
    link.press("parar");
    expect(readdirSync(folder)).toEqual(["PARAR"]);
    link.press("reabrir");
    expect(readdirSync(folder).sort()).toEqual(["PARAR", "REABRIR"]);
  });

  it("a folder that cannot be written does not stop the engine, and is said once", () => {
    signal("engolfo-manha", "09:30");
    operator();
    writeFileSync(join(folder, "pedidos"), "");
    tick();
    tick();
    expect(said).toHaveLength(1);
    rmSync(join(folder, "pedidos"));
    tick();
    expect(asked()).toHaveLength(1);
  });
});
