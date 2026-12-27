import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { approveAll, checklist, fromStore, historyCheck, openVault, screenAll, type Candles } from "../src/b3/scalp/lab.js";
import { B3Store } from "../src/b3/store.js";
import { ScalpStore } from "../src/b3/scalp/store.js";
import { pack } from "../src/b3/scalp/trades.js";
import { SETUPS } from "../src/b3/scalp/setups.js";
import type { Method, Target } from "../src/b3/scalp/sim.js";
import type { Bar } from "../src/b3/types.js";

// Each of these simulates days of trades: seconds on a free computer, more on a busy one.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });
// They never wait for anything, and Vitest gives up on a file that does not let it speak for a minute.
afterEach(() => new Promise<void>((done) => void setImmediate(done)));

const quiet = () => {};
const NOW = "2026-12-27T12:00:00.000Z";
const weekdays = (from: string, to: string): string[] => {
  const out: string[] = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86_400_000) if (![0, 6].includes(new Date(t).getUTCDay())) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
};
const SCREENED = ["2026-12-21", "2026-12-22", "2026-12-23"];

/** Trades for three sessions of both contracts: a wave, so that every method has something to do. */
function folder(): string {
  const dir = mkdtempSync(join(tmpdir(), "scalp-lab-"));
  mkdirSync(join(dir, "negocios"));
  for (const [symbol, base, tick] of [["WING27", 170000, 5], ["WDOF27", 5600, 0.5]] as const)
    for (const date of SCREENED) {
      const start = b3Time(date, "09:00");
      const n = 6000;
      const ts = Float64Array.from({ length: n }, (_, i) => start + i * 5000);
      const price = Float64Array.from(ts, (_, i) => base + Math.round(60 * Math.sin(i / 90) + 30 * Math.sin(i / 13)) * tick);
      writeFileSync(join(dir, "negocios", `${symbol}_${date}.gz`), pack({ symbol, date, ts, price, vol: new Float64Array(n).fill(1) }));
    }
  return dir;
}

const wave = new Map<string, Bar[]>();
/** Four hours that go up and down once an hour, by a different amount each day. */
function waveBars(date: string): Bar[] {
  let bars = wave.get(date);
  if (!bars) {
    const start = b3Time(date, "10:00");
    let x = Date.parse(date) / 86_400_000;
    const random = () => (x = (x * 48271 + 11) % 2147483647) / 2147483647;
    for (let i = 0; i < 5; i++) random();
    const size = 230 + 250 * random();
    const close = Array.from({ length: 241 }, (_, i) => 170000 + Math.round((size * Math.sin((i * Math.PI) / 30) + 40 * random()) / 5) * 5);
    bars = Array.from({ length: 240 }, (_, i) => ({ ts: start + i * 60_000, o: close[i]!, c: close[i + 1]!, h: Math.max(close[i]!, close[i + 1]!) + 5, l: Math.min(close[i]!, close[i + 1]!) - 5, vol: 1, trades: 1 }));
    wave.set(date, bars);
  }
  return bars;
}
function candles(from: string, to: string, change?: (date: string, bar: Bar) => Bar | null): Candles {
  const dates = weekdays(from, to);
  return {
    dates: () => dates.map((date) => ({ date, symbol: "X" })),
    bars: (_symbol, date) => (change ? waveBars(date).flatMap((b) => change(date, b) ?? []) : waveBars(date)),
  };
}
/** Buys near the bottom and sells near the top: it should pass everything. The other one does the opposite. */
const extremes = (id: string, way: 1 | -1): Method => ({
  id, name: id, warmup: 0,
  start: () => ({
    next: (c) => {
      if (c.ts % 86_400_000 > 14.5 * 3_600_000) return null; // the first 90 minutes are enough
      const side = c.c <= 169800 ? way : c.c >= 170200 ? -way : 0;
      return side ? { side: side as 1 | -1, level: null, stop: c.c - side * 200, target: { short: 200, long: 300 }, breakeven: 250, candles: 1 } : null;
    },
  }),
});
const winner = extremes("bom", 1);
const loser = extremes("ruim", -1);
const METHODS = [winner, loser];
const TWO: Target[] = ["curto", "longo"];

let dir: string;
let approved: string;
beforeAll(() => {
  dir = folder();
  approved = join(dir, "aprovado.sqlite");
  const store = new ScalpStore(approved);
  screenAll({ dir, store, log: quiet, now: NOW, methods: METHODS, targets: TWO });
  approveAll(deps(store));
  store.close();
});
/** A copy of the lab right after the approval. */
let copies = 0;
const tested = () => {
  const path = join(dir, `copia${copies++}.sqlite`);
  copyFileSync(approved, path);
  return new ScalpStore(path);
};
const ready = () => {
  const store = new ScalpStore(":memory:");
  screenAll({ dir, store, log: quiet, now: NOW, methods: METHODS, targets: TWO });
  return store;
};
const FROM = "2025-12-22";
const TO = "2026-12-18";
const deps = (store: ScalpStore, c: Candles = candles(FROM, TO)) => ({ store, candles: c, log: quiet, now: NOW, methods: METHODS, targets: TWO });

describe("screening with real trades", () => {
  it("runs 2,604 combinations, and counts each attempt once", () => {
    const store = new ScalpStore(":memory:");
    const r = screenAll({ dir, store, log: quiet, now: NOW });
    expect(r.rows).toHaveLength(2604);
    expect(r).toMatchObject({ source: "negocios", from: "2026-12-21", until: "2026-12-23", sessions: 3, attempts: 2604 });
    expect(new Set(r.rows.map((x) => x.id)).size).toBe(2604);
    expect(r.rows.every((x) => x.status === "Poucos dados")).toBe(true); // three sessions prove nothing
    expect(store.report("negocios")).toEqual(r);
    // Short profit and surf are for the mini index only.
    expect(new Set(r.rows.filter((x) => x.asset === "WDO").map((x) => x.target))).toEqual(new Set(["curto", "longo", "zero", "zerocedo"]));
    expect(new Set(r.rows.filter((x) => x.asset === "WIN").map((x) => x.target)).size).toBe(10);
    for (const x of r.rows) {
      const best = store.detail(x.id)!.trades.map((t) => t.reais).sort((a, b) => b - a).slice(0, 3);
      expect(x.withoutBest).toBeCloseTo(x.stats.total - best.reduce((a, b) => a + b, 0));
    }
    const traded = r.rows.find((x) => x.stats.trades > 0)!;
    const d = store.detail(traded.id)!;
    expect(d.trades).toHaveLength(traded.stats.trades);
    expect(d.days.map((x) => x.date)).toEqual(SCREENED);
    expect(d.days.reduce((a, x) => a + x.reais, 0)).toBeCloseTo(traded.stats.total);
    expect(d.hours.reduce((a, x) => a + x.trades, 0)).toBe(traded.stats.trades);
    expect(screenAll({ dir, store, log: quiet, now: NOW, targets: TWO }).attempts).toBe(2604); // the same ones again
  });

  it("draws trades to check on the chart, with times in Brasilia", () => {
    const store = new ScalpStore(":memory:");
    screenAll({ dir, store, log: quiet, now: NOW, methods: SETUPS });
    const lines = checklist(store, 5, () => 0.5).trim().split("\r\n");
    expect(lines[0]).toBe("data;ativo;metodo;tempo;saida;lado;entrada_hora;entrada_preco;saida_hora;saida_preco;motivo;pontos;resultado_reais");
    expect(lines).toHaveLength(6);
    expect(new Set(lines).size).toBe(6);
    expect(lines[1]).toMatch(/^\d\d\/12\/2026;(WIN|WDO);.+;(compra|venda);(09|1\d):\d\d:\d\d;/);
    expect(() => checklist(new ScalpStore(":memory:"), 5)).toThrow(/b3:scalp testar/);
  });

  it("hides from the screening what the vault holds, even when it arrives late", () => {
    const part = mkdtempSync(join(tmpdir(), "scalp-part-"));
    mkdirSync(join(part, "negocios"));
    const bring = (date: string) => ["WING27", "WDOF27"].forEach((s) => copyFileSync(join(dir, "negocios", `${s}_${date}.gz`), join(part, "negocios", `${s}_${date}.gz`)));
    const store = new ScalpStore(":memory:");
    const screenPart = () => screenAll({ dir: part, store, log: quiet, now: NOW, methods: METHODS, targets: TWO });
    bring("2026-12-23");
    screenPart();
    bring("2026-12-22"); // an older day, before any approval: the vault only moves back
    expect(screenPart().from).toBe("2026-12-22");
    approveAll(deps(store, candles(FROM, "2026-12-21")));
    expect(store.vaultPeriod()!.to).toBe("2026-12-21");
    bring("2026-12-21");
    expect(screenPart()).toMatchObject({ from: "2026-12-22", sessions: 2 });
  });

  it("asks for data first", () => {
    expect(() => screenAll({ dir: mkdtempSync(join(tmpdir(), "x-")), store: new ScalpStore(":memory:"), log: quiet, now: NOW })).toThrow(/b3:scalp baixar/);
  });
});

describe("approval with a year of candles", () => {
  it("reads the live program's candles, by the contract of each session", () => {
    const b3 = new B3Store(":memory:");
    const [bar] = waveBars("2026-12-22");
    b3.setActive("2026-12-22", "WIN", "WING27");
    b3.setActive("2026-12-22", "WDO", "WDOF27");
    b3.upsertBars("WING27", [bar!, { ...bar!, ts: bar!.ts + 86_400_000 }]);
    const c = fromStore(b3);
    expect(c.dates("WIN")).toEqual([{ date: "2026-12-22", symbol: "WING27" }, { date: "2026-12-23", symbol: "WING27" }]);
    expect(c.bars("WING27", "2026-12-22")).toEqual([bar]);
  });

  it("finds the contract of the days it did not see live, and uses the continuous series for expired ones", () => {
    const b3 = new B3Store(":memory:");
    b3.upsertBars("WIN$N", [...waveBars("2026-10-13"), ...waveBars("2026-10-14"), ...waveBars("2026-12-22")]);
    b3.upsertBars("WING27", waveBars("2026-12-22"));
    b3.upsertBars("WINJ27", waveBars("2026-12-22").slice(0, 5));
    const c = fromStore(b3);
    const found = c.dates("WIN");
    expect(found.map((x) => [x.date, x.symbol])).toEqual([["2026-10-13", "WINV26"], ["2026-10-14", "WINZ26"], ["2026-12-22", "WING27"]]);
    expect(found.map((x) => x.series ?? x.symbol)).toEqual(["WIN$N", "WIN$N", "WING27"]);
    expect(c.bars("WIN$N", "2026-10-13")).toEqual(waveBars("2026-10-13"));
    expect(c.dates("WDO")).toEqual([]);
  });

  it("approves with only the downloaded history, as the real program has it", () => {
    const b3 = new B3Store(":memory:");
    for (const root of ["WIN", "WDO"]) b3.upsertBars(`${root}$N`, weekdays(FROM, TO).flatMap(waveBars));
    const r = approveAll({ ...deps(ready(), fromStore(b3)), methods: [winner] });
    expect(r.rows.some((x) => x.asset === "WIN" && x.status === "Pronto para o cofre")).toBe(true);
  }, 30_000);

  it("fixes the vault only when there is enough history to approve", () => {
    const store = ready();
    expect(() => approveAll(deps(store, candles("2026-06-01", TO)))).toThrow(/12 meses/);
    expect(store.vaultPeriod()).toBeNull();
  });

  it("refuses less than 12 months, and before a screening", () => {
    expect(() => approveAll(deps(ready(), candles("2026-06-01", TO)))).toThrow(/12 meses.*01\/06\/2026/);
    expect(() => approveAll(deps(new ScalpStore(":memory:")))).toThrow(/b3:scalp testar/);
  });

  it("says whether the 12 months are complete, without fixing the vault", () => {
    const store = ready();
    const good = historyCheck({ store, candles: candles(FROM, TO) });
    expect(good).toMatchObject({ ok: true, lines: [expect.stringMatching(/21\/12\/2025 a 20\/12\/2026/), expect.stringMatching(/● WIN: completo, \d+ pregões/), expect.stringMatching(/● WDO/)] });
    expect(historyCheck({ store, candles: candles("2026-06-01", TO) })).toMatchObject({ ok: false, lines: [expect.anything(), expect.stringMatching(/■ WIN: Faltam candles/), expect.anything()] });
    const none = historyCheck({ store, candles: { dates: () => [], bars: () => [] } });
    expect(none.lines[1]).toMatch(/nenhum candle/);
    expect(store.vaultPeriod()).toBeNull();
  });

  it("tells the good from the bad", () => {
    const store = tested();
    const r = store.report("candles")!;
    expect(r).toMatchObject({ source: "candles", until: "2026-09-18", attempts: 24 });
    const good = r.rows.filter((x) => x.method === "bom" && x.asset === "WIN" && x.status === "Pronto para o cofre");
    expect(good.length).toBeGreaterThan(0);
    expect(r.rows.filter((x) => x.method === "ruim").every((x) => x.status === "Reprovado")).toBe(true);
    expect(store.report("negocios")).not.toBeNull();
  });

  it("never reads the vault months before opening", () => {
    const plain = tested().report("candles")!;
    const read: string[] = [];
    const spy = candles(FROM, TO, (d, b) => (d >= "2026-09-21" ? { ...b, o: 1, h: 1e9, l: 0, c: 1 } : b));
    const r = approveAll(deps(ready(), { dates: spy.dates, bars: (s, d) => (read.push(d), spy.bars(s, d)) }));
    expect(r.rows).toEqual(plain.rows);
    expect(read.every((d) => d < "2026-09-21")).toBe(true);
  });

  it("keeps the vault where it was when more trades arrive", () => {
    const store = tested();
    expect(store.vaultPeriod()).toEqual({ from: "2026-09-21", to: "2026-12-20" });
    store.setVaultPeriod({ from: "2027-01-01", to: "2027-03-31" });
    expect(store.vaultPeriod()).toEqual({ from: "2026-09-21", to: "2026-12-20" });
  });

  it("opens one vault per method and asset, and the answer stays", () => {
    expect(() => openVault("bom", "WIN", deps(ready()))).toThrow(/b3:scalp aprovar/);
    const store = tested();
    const d = deps(store);
    expect(() => openVault("ruim", "WIN", d)).toThrow(/não passou/);
    expect(() => openVault("nada", "WIN", d)).toThrow(/não existe/);
    expect(openVault("bom", "WIN", d).passed).toBe(true);
    const rows = () => store.report("candles")!.rows.filter((x) => x.method === "bom" && x.asset === "WIN");
    expect(rows().filter((x) => x.status === "Aprovado")).toHaveLength(1);
    expect(rows().some((x) => x.status === "Pronto para o cofre")).toBe(false);
    expect(() => openVault("bom", "WIN", d)).toThrow(/já foi aberto/);
    approveAll(d);
    expect(rows().filter((x) => x.status === "Aprovado")).toHaveLength(1);
  });

  it("a crash while testing spends the chance", () => {
    const store = tested();
    const broken = METHODS.map((m) => (m === winner ? { ...m, start: () => { throw new Error("queda"); } } : m));
    expect(() => openVault("bom", "WIN", { ...deps(store), methods: broken })).toThrow(/queda/);
    expect(() => openVault("bom", "WIN", deps(store))).toThrow(/já foi aberto/);
    const rows = approveAll(deps(store)).rows.filter((x) => x.method === "bom" && x.asset === "WIN");
    expect(rows.every((x) => x.status === "Reprovado")).toBe(true);
  });

  it("does not open on data that stopped or has holes: the chance remains", () => {
    const store = tested();
    const gap = candles(FROM, TO, (d, b) => (d > "2026-10-05" && d < "2026-10-20" ? null : b));
    const stopped = candles(FROM, "2026-11-20");
    const half = candles(FROM, TO, (d, b) => (d === "2026-11-10" && b.ts > b3Time(d, "11:00") ? null : b));
    for (const c of [gap, stopped, half]) expect(() => openVault("bom", "WIN", deps(store, c))).toThrow(/Faltam candles/);
    expect(store.vault("bom", "WIN")).toBeNull();
    expect(openVault("bom", "WIN", deps(store)).passed).toBe(true);
  });
});
