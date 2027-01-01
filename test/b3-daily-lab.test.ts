import { beforeEach, describe, expect, it } from "vitest";
import { DailyStore } from "../src/b3/daily/store.js";
import { openVault, runLab, vaultData, type LabDeps } from "../src/b3/daily/lab.js";
import type { Strategy } from "../src/b3/daily/strategies.js";
import { paper, random } from "./b3-daily-util.js";

/** Only Tuesdays and Thursdays from 2009 to mid-2024, so the whole lab runs in a blink. */
const dates: string[] = [];
for (let t = Date.UTC(2009, 0, 1); t < Date.UTC(2024, 6, 1); t += 86_400_000) if ([2, 4].includes(new Date(t).getUTCDay())) dates.push(new Date(t).toISOString().slice(0, 10));

/** Prices swing between two levels every 5 sessions; `buyLow` gains from it, and neither the basket nor luck explains it. */
function market(after2023: "same" | "crash" = "same"): DailyStore {
  const s = new DailyStore(":memory:");
  for (let k = 0; k < 14; k++) {
    const r = random(k);
    const closes = dates.map((d, i) => {
      const swing = Math.floor((i + k) / 5) % 2 ? 1.02 : 1;
      return (d >= "2023" && after2023 === "crash" ? 20 * 0.995 ** (i - dates.findIndex((x) => x >= "2023")) : 20 * swing) * (1 + (r() - 0.5) * 0.004);
    });
    s.upsertDay(paper(`P${10 + k}X3`, dates, closes, { volume: 1e9, name: `P${k}`, isin: `BRP${10 + k}XACNOR1` }));
  }
  s.putCdi(dates.map((date) => ({ date, rate: 0.0001 })));
  for (let k = 0; k < 14; k++) {
    s.putCash(`P${k}`, [], "2024-07-01");
    s.putSplits("b3", `P${10 + k}X`, [], "2024-07-01");
  }
  return s;
}

const strategy = (family: string, params: Record<string, number>, prepare: Strategy["prepare"]): Strategy => ({ family, label: family, params, prepare });
/** Buys in the low stretch, sells in the high one. `wait` only makes variants of the same idea. */
const buyLow = (wait = 0): Strategy =>
  strategy("baixa", { wait }, (ctx) => ({
    score: (t, i) => {
      const p = ctx.papers.get(t)!;
      const c = p.days[p.row[i]!]!.close;
      return c < 20.15 - wait / 100 ? 21 - c : null;
    },
    exit: (t, i) => ctx.papers.get(t)!.days[ctx.papers.get(t)!.row[i]!]!.close > 20.25,
  }));
const never = (n: number) => strategy("nunca", { n }, () => ({ score: () => null, exit: () => false }));

describe("the lab", () => {
  let store: DailyStore;
  let seen: string[];
  const watch = (s: Strategy): Strategy => ({ ...s, prepare: (ctx) => (seen.push(ctx.sessions.at(-1)!), s.prepare(ctx)) });
  const all = [buyLow(0), buyLow(1), never(1), never(2)].map((s) => () => watch(s));
  const deps = (o: Partial<LabDeps> = {}): LabDeps => ({
    now: "2024-07-01T12:00:00Z", log: () => {}, manual: new Map(),
    strategies: all.map((f) => f()),
    build: (family, params) => all.map((f) => f()).find((s) => s.family === family && JSON.stringify(s.params) === JSON.stringify(params)) ?? watch({ ...(family === "baixa" ? buyLow(params.wait) : never(params.n!)), params }),
    neighbours: (s) => (s.family === "baixa" ? [watch(buyLow(s.params.wait! + 2))] : []),
    ...o,
  });

  beforeEach(() => {
    store = market();
    seen = [];
  });

  it("counts every attempt once, including discarded ones and neighbours", () => {
    const a = runLab(store, deps());
    expect(a.attempts).toBe(5); // 4 of the grid and one neighbour
    expect(runLab(store, deps()).attempts).toBe(5);
    expect(runLab(store, deps({ strategies: [never(1)] })).attempts).toBe(5);
    expect(runLab(store, deps({ strategies: [never(1)] })).rows.map((r) => r.family).sort()).toEqual(["baixa", "nunca"]);
  });

  it("never reads vault dates before the vault opens", () => {
    const r = runLab(store, deps());
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((d) => d < "2023-01-01")).toBe(true);
    expect(r.dataUntil).toBe(dates.at(-1));
    expect(r.rows.every((x) => x.vault === "—")).toBe(true);
    expect(store.detail("baixa")!.choice.dates.at(-1)! < "2023").toBe(true);
  });

  it("ranks what passed first and explains the rest", () => {
    const { rows } = runLab(store, deps());
    expect(rows.map((r) => [r.family, r.status])).toEqual([["baixa", "Pronta para o cofre"], ["nunca", "Reprovada"]]);
    expect(rows[0]!.reasons).toEqual([]);
    expect(rows[0]).toMatchObject({ beatsCdi: true, trades: expect.any(Number) });
    expect(rows[1]!.reasons).toContain("perde do CDI");
    expect(rows[1]!.beatsCdi).toBe(false);
    expect(store.report()!.rows).toEqual(rows);
  });

  it("opens the vault once per family", () => {
    runLab(store, deps());
    expect(openVault(store, "baixa", deps())).toEqual({ passed: true, reasons: [] });
    expect(seen.some((d) => d >= "2023")).toBe(true);
    expect(store.report()!.rows[0]).toMatchObject({ status: "Aprovada", vault: "lucro" });
    expect(store.detail("baixa")!.vault!.dates[0]! >= "2023").toBe(true);
    expect(() => openVault(store, "baixa", deps())).toThrow(/já foi aberto/);
    expect(() => openVault(store, "baixa", deps({ strategies: [buyLow(1)] }))).toThrow(/já foi aberto/);
    seen = [];
    expect(runLab(store, deps()).rows[0]).toMatchObject({ status: "Aprovada", vault: "lucro" });
    expect(seen.every((d) => d < "2023")).toBe(true);
  });

  it("says why a strategy failed in the vault", () => {
    store = market("crash");
    const v = openVault(store, "baixa", deps());
    expect(v.passed).toBe(false);
    expect(store.report()!.rows.find((r) => r.family === "baixa")).toMatchObject({ status: "Reprovada", reasons: v.reasons.map((x) => `no cofre: ${x}`) });
  });

  it("refuses a strategy that did not pass the choice period", () => {
    expect(() => openVault(store, "nunca", deps())).toThrow(/não passou/);
    expect(() => openVault(store, "outra", deps())).toThrow(/não existe.*baixa, nunca/);
    expect(store.vault("nunca")).toBeNull();
  });

  it("a crash during the vault run still counts as opened", () => {
    const breaks = (s: Strategy): Strategy => ({ ...s, prepare: (ctx) => { if (ctx.sessions.at(-1)! >= "2023") throw new Error("energia"); return s.prepare(ctx); } });
    const d = deps({ strategies: deps().strategies.map(breaks) });
    d.build = (f, p) => breaks(deps().build(f, p));
    expect(() => openVault(store, "baixa", d)).toThrow("energia");
    expect(() => openVault(store, "baixa", deps())).toThrow(/já foi aberto/);
    expect(runLab(store, deps()).rows.find((r) => r.family === "baixa")).toMatchObject({ status: "Reprovada", reasons: [expect.stringContaining("não terminou")] });
  });

  it("keeps showing the rule that was in the vault, even if another now leads its family", () => {
    // The variant that is added later is steadier in 2010–2018.
    openVault(store, "baixa", deps({ strategies: [buyLow(0)] }));
    const vault = store.detail("baixa")!.vault;
    const logs: string[] = [];
    const r = runLab(store, deps({ strategies: [buyLow(13)], log: (x) => logs.push(x) })).rows.find((x) => x.family === "baixa")!;
    expect(r).toMatchObject({ params: { wait: 0 }, status: "Aprovada", vault: "lucro" });
    expect(store.detail("baixa")!.vault).toEqual(vault);
    expect(logs.join()).toMatch(/baixa.*cofre.*outros números/);
  });

  it("takes the approval back if the rule no longer passes the choice period", () => {
    openVault(store, "baixa", deps());
    store.putCdi(dates.filter((d) => d > "2019" && d < "2023").map((date) => ({ date, rate: 0.02 })));
    const r = runLab(store, deps()).rows.find((x) => x.family === "baixa")!;
    expect(r).toMatchObject({ status: "Reprovada", vault: "lucro" });
    expect(r.reasons).toContain("perde do CDI");
  });

  it("does not give the same strategy a second chance under other blocks", () => {
    const twin = (): Strategy => ({ ...watch(buyLow(0)), family: "gemea", label: "gemea" });
    const plain = deps();
    const d = deps({ strategies: [...plain.strategies, twin()], build: (f, p, l) => (f === "gemea" ? twin() : plain.build(f, p, l)) });
    expect(runLab(store, d).rows.map((r) => [r.family, r.status])).toContainEqual(["gemea", "Pronta para o cofre"]);
    openVault(store, "baixa", d);
    expect(() => openVault(store, "gemea", d)).toThrow(/quase igual.*baixa/);
    expect(store.vault("gemea")).toBeNull();
    expect(store.report()!.rows.find((r) => r.family === "gemea")).toMatchObject({ status: "Reprovada", vault: "—" });
  });

  describe("does not spend the only chance on incomplete data", () => {
    const refused = (why: RegExp, now = "2024-07-01T12:00:00Z") => {
      expect(() => openVault(store, "baixa", deps({ now }))).toThrow(why);
      expect(store.vault("baixa")).toBeNull();
    };
    const sql = (q: string) => (store as unknown as { db: { exec(q: string): void } }).db.exec(q);

    it("quotes that stopped", () => refused(/27\/06\/2024.*baixar/, "2024-08-20T12:00:00Z"));
    it("a hole in the quotes", () => {
      sql("DELETE FROM daily WHERE date BETWEEN '2023-05-01' AND '2023-08-01'");
      refused(/Faltam cotações.*2023.*baixar/);
    });
    it("no quotes after 2022", () => {
      sql("DELETE FROM daily WHERE date >= '2023'");
      refused(/baixar/);
    });
    it("an interbank rate that stopped", () => {
      sql("DELETE FROM cdi WHERE date > '2024-01-31'");
      refused(/CDI.*baixar/);
    });
    it("dividends or splits never asked about", () => {
      sql("DELETE FROM asked WHERE key = 'P10X'");
      refused(/proventos/);
    });
    it("says until when the data goes", () => expect(vaultData(store, "2024-07-01T12:00:00Z")).toBe(dates.at(-1)));
  });

  it("does not take a missing interbank rate for a rate of zero", () => {
    (store as unknown as { db: { exec(q: string): void } }).db.exec("DELETE FROM cdi WHERE date > '2018-12-31'");
    expect(() => runLab(store, deps())).toThrow(/CDI.*baixar/);
  });

  it("asks for data first", () => expect(() => runLab(new DailyStore(":memory:"), deps())).toThrow(/baixar/));

  it("asks for data up to the end of the choice period", () => {
    const short = new DailyStore(":memory:");
    short.upsertDay(paper("AAAA3", dates.filter((d) => d < "2015"), dates.filter((d) => d < "2015").map(() => 10)));
    expect(() => runLab(short, deps())).toThrow(/baixar/);
  });
});
