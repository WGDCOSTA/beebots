import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { DiaryStore, type DiaryDay } from "../src/b3/scalp/diary-store.js";
import { FROZEN } from "../src/b3/scalp/frozen.js";

const file = () => join(mkdtempSync(join(tmpdir(), "diary-")), "sinais.sqlite");
const trade = (reais: number) => ({ date: "2027-01-04", side: 1 as const, in: 10, out: 20, entry: 100, exit: 110, points: 10, reais, why: "alvo" as const });
const day = (o: Partial<DiaryDay> = {}): DiaryDay => ({
  asset: "WIN", date: "2027-01-04", state: "ok", example: false, joined: true, source: "negocios", skippedCost: 0,
  entries: [{ method: "engolfo-manha", signalAt: 9, trade: trade(12.5), reais2x: 9, markers: { atr: 0.1, ubs: null } }],
  reactions: [{ kind: "varrida", at: 5, side: 1, price: 100, after: { 1: 5, 5: -5, 15: 0, 30: null } }], ...o,
});

describe("the diary's memory", () => {
  it("keeps a day, whole", () => {
    const s = new DiaryStore(file());
    expect(s.has("WIN", "2027-01-04")).toBe(false);
    expect(s.put(day(), "2027-01-04T22:00:00Z")).toBe("new");
    expect(s.has("WIN", "2027-01-04")).toBe(true);
    expect(s.has("WDO", "2027-01-04")).toBe(false);
    s.put(day({ date: "2026-12-30", example: true, entries: [] }), "2027-01-05T22:00:00Z");
    expect(s.days()).toEqual([day({ date: "2026-12-30", example: true, entries: [] }), day()]);
  });

  it("the same day twice stays one", () => {
    const s = new DiaryStore(file());
    s.put(day(), "a");
    // What is only watched may change without being a correction.
    expect(s.put(day({ reactions: null, entries: [{ ...day().entries[0]!, markers: {} }] }), "b")).toBe("same");
    expect(s.days()).toEqual([day()]);
    expect(s.corrections()).toEqual([]);
  });

  it("a different day keeps the first and notes the second, once", () => {
    const s = new DiaryStore(file());
    s.put(day(), "a");
    const other = day({ entries: [{ ...day().entries[0]!, trade: trade(-30) }] });
    expect(s.put(other, "b")).toBe("different");
    expect(s.put(other, "c")).toBe("different");
    expect(s.days()).toEqual([day()]);
    expect(s.corrections()).toMatchObject([{ asset: "WIN", date: "2027-01-04", noted: "b" }]);
    s.put(day({ state: "sem dados", entries: [], reactions: null }), "d");
    expect(s.corrections()).toHaveLength(2);
  });

  it("a day that fails half way leaves nothing", () => {
    const s = new DiaryStore(file());
    expect(() => s.put(day({ skippedCost: 1n as unknown as number }), "a")).toThrow();
    expect(s.days()).toEqual([]);
  });

  it("nothing in it can be deleted or changed, not even by hand", () => {
    const path = file();
    const s = new DiaryStore(path);
    s.put(day(), "a");
    s.put(day({ entries: [] }), "b");
    s.close();
    const db = new DatabaseSync(path);
    for (const sql of ["DELETE FROM days", "UPDATE days SET body = ''", "DELETE FROM corrections", "UPDATE corrections SET noted = ''"]) expect(() => db.exec(sql), sql).toThrow(/diário/);
    db.close();
  });

  it("opens read-only for the page, and counts each version of the rules apart", () => {
    const path = file();
    new DiaryStore(path).put(day(), "a");
    const page = new DiaryStore(path, { readOnly: true });
    expect(page.days()).toHaveLength(1);
    expect(() => page.put(day({ date: "2027-01-05" }), "b")).toThrow();
    const next = new DiaryStore(path, { version: FROZEN.version + 1 });
    expect(next.days()).toEqual([]);
    expect(next.put(day(), "c")).toBe("new");
    expect(new DiaryStore(path).days()).toHaveLength(1);
  });
});
