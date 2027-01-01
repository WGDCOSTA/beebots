import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { fromTicks } from "../src/b3/scalp/candles.js";
import { DiaryStore, type DiaryDay, type Entry } from "../src/b3/scalp/diary-store.js";
import { diaryReport, diarySummary, updateDiary } from "../src/b3/scalp/diary.js";
import { contractOn, type Asset } from "../src/b3/scalp/download.js";
import { packFlow, type Step } from "../src/b3/scalp/flow.js";
import { ACTIVE, FROZEN } from "../src/b3/scalp/frozen.js";
import type { Candles, ScalpReport } from "../src/b3/scalp/lab.js";
import { OWN } from "../src/b3/scalp/own.js";
import { METHODS } from "../src/b3/scalp/setups.js";
import { COST, simulate } from "../src/b3/scalp/sim.js";
import { pack } from "../src/b3/scalp/trades.js";
import type { Bar } from "../src/b3/types.js";
import { AROUND, BEFORE, sessions, ticks, walk } from "./b3-scalp-walk.js";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const night = (date: string) => b3Time(date, "22:00");

const put = (dir: string, folder: string, symbol: string, date: string, body: Buffer) => {
  mkdirSync(join(dir, folder), { recursive: true });
  writeFileSync(join(dir, folder, `${symbol}_${date}.gz`), body);
};
function save(dir: string, asset: Asset, date: string, { flow = true, level = 0 } = {}): void {
  const t = ticks(asset, date, undefined, level);
  put(dir, "negocios", t.symbol, date, pack(t));
  const steps = Array.from({ length: 3240 }, (_, i): Step => ({ at: b3Time(date, "09:00") + i * 10_000, broker: [3, 8, 85, 93][i % 4]!, buyHit: (i * 7) % 50, sellHit: (i * 13) % 50, buyRest: 0, sellRest: 0, orders: 1, bigBuy: 0, bigSell: 0 }));
  if (flow) put(dir, "agressao", t.symbol, date, packFlow({ symbol: t.symbol, date, sure: 0.7, steps, sweeps: [] }));
}
const folder = (dates: string[]) => {
  const dir = mkdtempSync(join(tmpdir(), "diary-"));
  for (const date of dates) for (const a of ["WIN", "WDO"] as const) save(dir, a, date);
  return dir;
};
const run = (dir: string, until: string, store = new DiaryStore(":memory:"), candles: Candles | null = null) => {
  const said: string[] = [];
  return { store, said, ...updateDiary({ dir, store, candles, now: night(until), log: (s) => said.push(s) }) };
};
const plain = (days: DiaryDay[]) => days.map((d) => ({ asset: d.asset, date: d.date, entries: d.entries }));

const own = (e: Entry) => OWN.some((m) => m.id === e.method);

describe("the nightly diary", () => {
  let dir: string;
  let all: ReturnType<typeof run>;
  beforeAll(() => {
    dir = folder(BEFORE);
    all = run(dir, BEFORE.at(-1)!);
  });

  it("writes the lab's own trades", () => {
    expect(all).toMatchObject({ added: 22, waiting: [] });
    let count = 0;
    for (const r of ACTIVE) {
      const lab = simulate(METHODS.find((m) => m.id === r.method)!, BEFORE.map((d) => fromTicks(ticks(r.asset, d), r.asset, r.minutes)), r.target);
      const mine = all.store.days().filter((d) => d.asset === r.asset).flatMap((d) => d.entries.filter((e) => e.method === r.method).map((e) => e.trade));
      // The diary keeps JSON, which has no minus zero.
      expect(mine, r.method).toEqual(JSON.parse(JSON.stringify(lab.trades)));
      count += mine.length;
    }
    expect(count).toBeGreaterThan(5);
  });

  it("each entry has the close that decided it, twice the costs, and its markers", () => {
    for (const d of all.store.days())
      for (const e of d.entries) {
        expect(e.signalAt % (FROZEN.rules.find((r) => r.method === e.method)!.minutes * 60_000)).toBe(0);
        expect(e.trade.in - e.signalAt).toBe(1000);
        expect(e.trade.reais - e.reais2x).toBeCloseTo(d.asset === "WIN" ? 3.5 : 17.4);
        expect(Object.keys(e.markers)).toHaveLength(d.asset === "WIN" ? 12 : 16);
        expect(e.markers["saldo5"]).not.toBeNull();
        // Nothing while there are fewer than a hundred candles.
        expect([0, 2]).toContain(e.climate!.length);
        if (own(e)) expect(e.climate).toHaveLength(2);
        // Fifteen minutes of the other market are needed first.
        expect(e.markers["outro"] === null).toBe(e.signalAt < b3Time(d.date, "09:20"));
        // It asks for five sessions, as our own rules do. The two public ones play from the second.
        if (own(e)) expect(e.markers["atr"]).not.toBeNull();
      }
    expect(all.store.days().every((d) => d.example && d.state === "ok" && d.joined && d.reactions!.length > 0)).toBe(true);
  });

  it("running twice adds nothing", () => {
    const before = all.store.days();
    expect(run(dir, BEFORE.at(-1)!, all.store).added).toBe(0);
    expect(all.store.days()).toEqual(before);
    expect(all.store.corrections()).toEqual([]);
  });

  it("running day by day equals running all at once", () => {
    const store = new DiaryStore(":memory:");
    for (const d of BEFORE) run(dir, d, store);
    expect(store.days()).toEqual(all.store.days());
    expect(store.corrections()).toEqual([]);
  });

  it("keeps what random entries would have made in the days that count, and fills the nights that did not", () => {
    const dates = sessions(FROZEN.from, 11);
    const d = folder(dates);
    const { store } = run(d, dates.at(-1)!);
    const lists = store.draws();
    let seen = 0;
    for (const day of store.days())
      for (const { method } of ACTIVE.filter((r) => r.asset === day.asset)) {
        const list = lists.get(method)?.get(day.date);
        const traded = day.entries.some((e) => e.method === method);
        expect(list?.length, `${method} ${day.date}`).toBe(traded ? 200 : undefined);
        seen += Number(traded);
      }
    expect(seen).toBeGreaterThan(5);

    // Written by a program from before the draws: the next night works them out, and touches nothing else.
    const older = new DiaryStore(":memory:");
    for (const day of store.days()) older.put(day, "2027-01-20");
    expect(older.draws().size).toBe(0);
    expect(run(d, dates.at(-1)!, older).added).toBe(0);
    expect(older.draws()).toEqual(lists);
    expect([older.days(), older.corrections()]).toEqual([store.days(), []]);
    // December proves nothing, so nobody spends time on it.
    expect(all.store.draws().size).toBe(0);
  });

  it("opens a book that was made before the draws", () => {
    const path = join(folder([]), "sinais.sqlite");
    const db = new DatabaseSync(path);
    db.exec("CREATE TABLE days (version INTEGER, asset TEXT, date TEXT, written TEXT, body TEXT)");
    db.close();
    expect(new DiaryStore(path, { readOnly: true }).draws().size).toBe(0);
  });

  it("waits for the night", () => {
    const store = new DiaryStore(":memory:");
    updateDiary({ dir, store, candles: null, now: b3Time(BEFORE[2]!, "18:00"), log: () => {} });
    expect(store.days().map((d) => d.date).sort().at(-1)).toBe(BEFORE[1]);
  });

  it("stops at a recent hole and tells it", () => {
    const d = folder(BEFORE.filter((_, i) => i !== 6));
    const r = run(d, BEFORE.at(-1)!);
    expect(r.waiting).toEqual([`WIN ${BEFORE[6]}`, `WDO ${BEFORE[6]}`]);
    expect(r.store.days()).toHaveLength(12);
    // Also when only the aggression has not come yet.
    save(d, "WIN", BEFORE[6]!, { flow: false });
    save(d, "WDO", BEFORE[6]!);
    expect(run(d, BEFORE.at(-1)!, r.store).waiting).toEqual([`WIN ${BEFORE[6]}`]);
    save(d, "WIN", BEFORE[6]!);
    expect(run(d, BEFORE.at(-1)!, r.store)).toMatchObject({ added: 5, waiting: [] });
    expect(plain(r.store.days())).toEqual(plain(all.store.days()));
  });

  it("after seven sessions goes on without that day, and a late day does not rewrite the next ones", () => {
    const d = folder(BEFORE.filter((_, i) => i !== 1));
    const r = run(d, BEFORE.at(-1)!);
    expect(r).toMatchObject({ added: 22, waiting: [] });
    const lost = r.store.days().filter((x) => x.date === BEFORE[1]);
    expect(lost).toMatchObject([{ state: "sem dados", entries: [], source: null }, { state: "sem dados" }]);
    const before = r.store.days();
    save(d, "WIN", BEFORE[1]!);
    run(d, BEFORE.at(-1)!, r.store);
    expect(r.store.days()).toEqual(before);
  });

  it("an old day without aggression is counted, without reactions", () => {
    const d = folder(BEFORE);
    rmSync(join(d, "agressao"), { recursive: true });
    const r = run(d, sessions(BEFORE.at(-1)!, 9).at(-1)!);
    const kept = r.store.days().filter((x) => x.state === "ok");
    expect(plain(kept).map((x) => x.entries.map((e) => e.trade))).toEqual(plain(all.store.days()).map((x) => x.entries.map((e) => e.trade)));
    expect(kept.every((x) => x.reactions === null)).toBe(true);
  });

  it("falls back to one-minute candles for a day that never came", () => {
    const d = folder(BEFORE.filter((_, i) => i !== 1));
    const bars = (asset: Asset, date: string): Bar[] => {
      const p = walk(asset, date).map((x) => x * COST[asset].tick);
      return Array.from({ length: 540 }, (_, i) => { const m = p.slice(i * 6, i * 6 + 6); return { ts: b3Time(date, "09:00") + i * 60_000, o: m[0]!, h: Math.max(...m), l: Math.min(...m), c: m[5]!, vol: 18, trades: 6 }; });
    };
    const candles: Candles = {
      dates: (a) => [{ date: BEFORE[1]!, symbol: contractOn(a, BEFORE[1]!) }],
      bars: (symbol, date) => (date === BEFORE[1] ? bars(symbol.slice(0, 3) as Asset, date) : []),
    };
    const r = run(d, BEFORE.at(-1)!, undefined, candles);
    expect(r.store.days().filter((x) => x.date === BEFORE[1])).toMatchObject([{ state: "ok", source: "candles", reactions: null }, { source: "candles" }]);
    // The days after it see the same past as if nothing had happened.
    expect(plain(r.store.days()).filter((x) => x.date > BEFORE[1]!).flatMap((x) => x.entries.map((e) => e.trade))).toEqual(plain(all.store.days()).filter((x) => x.date > BEFORE[1]!).flatMap((x) => x.entries.map((e) => e.trade)));
  });

  describe("a change of contract", () => {
    // WING27 starts on 16/12, 420 ticks over WINZ26.
    const LEVEL = 420;
    const start = (eve: boolean, until = AROUND.at(-1)!) => {
      const d = mkdtempSync(join(tmpdir(), "diary-"));
      for (const date of AROUND) {
        save(d, "WIN", date, { level: date >= "2026-12-16" ? LEVEL : 0 });
        save(d, "WDO", date);
      }
      if (eve) put(d, "emendas", "WING27", "2026-12-15", pack(ticks("WIN", "2026-12-15", "WING27", LEVEL)));
      return run(d, until).store.days().filter((x) => x.asset === "WIN");
    };
    it("the rules go on as if it were one contract", () => {
      const joined = start(true);
      const one = ACTIVE.filter((r) => r.asset === "WIN").flatMap((r) => simulate(METHODS.find((m) => m.id === r.method)!, AROUND.map((d) => fromTicks(ticks("WIN", d, "ONE"), "WIN", r.minutes)), r.target).trades);
      const after = (t: Array<{ date: string; in: number; reais: number }>) => t.filter((x) => x.date >= "2026-12-16").map((x) => [x.in, x.reais]).sort((a, b) => a[0]! - b[0]!);
      expect(after(joined.flatMap((d) => d.entries.map((e) => e.trade)))).toEqual(after(one));
      expect(after(one).filter(([t]) => t! < b3Time("2026-12-23", "00:00")).length).toBeGreaterThan(0);
      expect(joined.every((d) => d.joined)).toBe(true);
    });
    it("waits for the next contract's price while it may still come", () => {
      const d = mkdtempSync(join(tmpdir(), "diary-"));
      for (const date of AROUND.filter((x) => x <= "2026-12-17")) save(d, "WIN", date, { level: date >= "2026-12-16" ? LEVEL : 0 });
      const store = new DiaryStore(":memory:");
      expect(run(d, "2026-12-17", store).waiting).toContain("WIN 2026-12-16");
      expect(store.has("WIN", "2026-12-15")).toBe(true);
      expect(store.has("WIN", "2026-12-16")).toBe(false);
      put(d, "emendas", "WING27", "2026-12-15", pack(ticks("WIN", "2026-12-15", "WING27", LEVEL)));
      expect(run(d, "2026-12-17", store).waiting.filter((x) => x.startsWith("WIN"))).toEqual([]);
      expect(store.days().filter((x) => x.asset === "WIN" && x.date >= "2026-12-16").map((x) => x.joined)).toEqual([true, true]);
    });
    it("without the next contract's price, starts over and says so", () => {
      // Eight sessions later nobody waits for it any more.
      const days = start(false, sessions("2026-12-16", 9).at(-1)!);
      expect(days.filter((d) => !d.joined).map((d) => d.date)).toEqual(["2026-12-16"]);
      // Our own rules need five sessions: 16, 17, 18, 21 and 22.
      expect(days.filter((d) => d.date >= "2026-12-16" && d.date <= "2026-12-22").flatMap((d) => d.entries.filter(own))).toEqual([]);
    });
  });
});

describe("the diary's report", () => {
  const entry = (method: string, reais: number, i = 0, atr: number | null = null): Entry => ({ method, signalAt: i, trade: { date: "", side: 1, in: i, out: i, entry: 1, exit: 1, points: 0, reais, why: "alvo" }, reais2x: reais - 3.5, markers: { atr } });
  const day = (date: string, entries: Entry[], o: Partial<DiaryDay> = {}): DiaryDay => ({ asset: "WIN", date, state: "ok", example: date < FROZEN.from, joined: true, source: "negocios", skippedCost: 0, entries, reactions: [], ...o });
  const store = (...days: DiaryDay[]) => { const s = new DiaryStore(":memory:"); for (const d of days) s.put(d, "a"); return s; };
  const NEW = sessions(FROZEN.from, 800);

  it("examples are never added to new days", () => {
    const r = diaryReport(store(day("2026-12-22", [entry("engolfo-manha", -500)]), day(NEW[0]!, [entry("engolfo-manha", 10), entry("engolfo-manha", -4, 1)])), null);
    expect(r.rules.find((x) => x.method === "engolfo-manha")).toMatchObject({ trades: 2, hit: 0.5, total: 6, perTrade: 3, total2x: -1, fall: 4, limit: 2350, over: false, example: { trades: 1, total: -500 }, old: null });
    expect(r.rules.map((x) => [x.method, x.watch])).toEqual(ACTIVE.map((x) => [x.method, x.watch]));
    expect(r.sessions).toMatchObject({ example: 1, empty: 0 });
    expect(r.last.map((e) => [e.trade.reais, e.example])).toEqual([[-4, false], [10, false], [-500, true]]);
  });

  it("the fall starts at the highest point", () => {
    const rule = (...reais: number[]) => diaryReport(store(...reais.map((x, i) => day(NEW[i]!, [entry("recuo-dia-estreito", x)]))), null).rules[0]!;
    expect(rule(600, -400, 100, -800, 50)).toMatchObject({ fall: 1100, over: true });
    expect(rule(-300)).toMatchObject({ fall: 300, over: false });
  });

  it("the next verdict", () => {
    const after = (n: number) => diaryReport(store(...NEW.slice(0, n).flatMap((d) => [day(d, []), day(d, [], { asset: "WDO" })])), null);
    expect(after(0)).toMatchObject({ nextVerdict: 250, sessions: { new: 0 } });
    expect(after(249).nextVerdict).toBe(250);
    expect(after(250).nextVerdict).toBe(500);
    expect(after(750).nextVerdict).toBeNull();
    // A session counts when both assets have it.
    expect(diaryReport(store(day(NEW[0]!, []), day(NEW[0]!, [], { asset: "WDO", state: "sem dados" })), null).sessions).toEqual({ new: 0, example: 0, empty: 1 });
  });

  it("medians of winners and losers", () => {
    const e = [entry("engolfo-manha", 5, 0, 1), entry("engolfo-manha", 5, 1, 3), entry("engolfo-manha", 5, 2, 10), entry("engolfo-manha", -5, 3, 4), entry("engolfo-manha", -5, 4, 6), entry("engolfo-manha", -5, 5, null)];
    const r = diaryReport(store(day(NEW[0]!, e), day("2026-12-22", [entry("engolfo-manha", 5, 9, 50)])), null);
    expect(r.markers.filter((m) => m.asset === "WIN" && m.id === "atr")).toEqual([
      { asset: "WIN", id: "atr", name: "ATR contra a faixa dos últimos dias", family: "Tamanho", won: 3, lost: 5, n: 5, example: false },
      { asset: "WIN", id: "atr", name: "ATR contra a faixa dos últimos dias", family: "Tamanho", won: 50, lost: null, n: 1, example: true },
    ]);
  });

  it("reactions: all of them together, and the share of days on the right side", () => {
    const re = (five: number | null) => ({ kind: "varrida" as const, at: 0, side: 1 as const, price: 1, after: { 1: 1, 5: five, 15: null, 30: null } });
    const r = diaryReport(store(day(NEW[0]!, [], { reactions: [re(10), re(20), re(30)] }), day(NEW[1]!, [], { reactions: [re(-20), re(null)] }), day(NEW[2]!, [], { reactions: null })), null);
    expect(r.reactions.filter((x) => x.kind === "varrida")).toEqual([
      { asset: "WIN", kind: "varrida", name: "Varrida de 6 ou mais níveis", bet: "a favor", n: 5, perDay: 2.5, after: { 1: { points: 1, days: 1 }, 5: { points: 10, days: 0.5 }, 15: null, 30: null }, cost: 17.5, example: false },
    ]);
  });

  it("the summary says it is too early, and what is missing", () => {
    const text = diarySummary(diaryReport(store(day(NEW[0]!, [entry("engolfo-manha", 12.5)]), day(NEW[0]!, [], { asset: "WDO" })), null), ["WIN 2027-01-05"]).join("\n");
    expect(text).toContain("Ainda não dá para saber: faltam 249 pregões para o primeiro veredito.");
    expect(text).toMatch(/WIN +Engolfo da manhã.* 1 +100% +\+R\$ 12,50 +\+R\$ 12,50 +R\$ 0 de 2\.350/);
    expect(text).toContain("Esperando os arquivos da B3: WIN 05/01/2027.");
    const none = diarySummary(diaryReport(store(), null), []).join("\n");
    expect(none).toContain("A contagem começa em 04/01/2027.");
    expect(none).not.toContain("Esperando");
    expect(none.indexOf("Em observação")).toBeGreaterThan(none.indexOf("Engolfo da manhã"));
    expect(none.indexOf("Em observação")).toBeLessThan(none.indexOf("IFR2 perto do topo"));
    expect(diarySummary(diaryReport(store(...[0, 1].map((i) => day(NEW[i]!, [entry("recuo-dia-estreito", -600)]))), null), []).join("\n")).toContain("passou do limite");
  });

  it("brings the old years from the lab", () => {
    const row = { method: "engolfo-manha", asset: "WIN", minutes: 5, target: "curto", old: { trades: 232, total: 4066 } };
    const lab = { rows: [{ ...row, target: "longo", old: { trades: 1, total: 1 } }, row] } as unknown as ScalpReport;
    expect(diaryReport(store(), lab).rules.find((r) => r.method === "engolfo-manha")!.old).toEqual({ trades: 232, total: 4066 });
  });
});
