import { describe, expect, it } from "vitest";
import { compareBars, onlySession, parseProfitCsv } from "../src/b3/compare.js";
import { coverageReport } from "../src/b3/report.js";
import { B3Store } from "../src/b3/store.js";
import type { Bar } from "../src/b3/types.js";

const M = 60_000;
const T0 = Date.UTC(2026, 11, 28, 12, 0); // 09:00 in Brasilia
const bar = (i: number, x: Partial<Bar> = {}): Bar => ({ ts: T0 + i * M, o: 160000 + i * 40, h: 160020 + i * 40, l: 159990 + i * 40, c: 160010 + i * 40, vol: 1, trades: 1, ...x });
const run = (n: number, from = 0) => Array.from({ length: n }, (_, i) => bar(from + i));

describe("parseProfitCsv", () => {
  it("reads a Brazilian export, newest first, in Latin-1", () => {
    const csv = Buffer.from(
      "Ativo;Data;Hora;Abertura;Máximo;Mínimo;Fechamento;Volume\nWING27;28/12/2026;09:01;160.010,00;160.050,00;160.000,00;160.045,00;10\nWING27;28/12/2026;09:00;160.000,00;160.020,00;159.990,00;160.010,00;12\n",
      "latin1",
    );
    const bars = parseProfitCsv(csv);
    expect(bars.map((b) => b.ts)).toEqual([T0, T0 + M]);
    expect(bars[1]).toMatchObject({ o: 160010, h: 160050, l: 160000, c: 160045 });
  });

  it("reads UTF-8 with BOM, tabs, one date-time column and other column names", () => {
    const csv = Buffer.from("\ufeffData\tAbertura\tMáxima\tMínima\tFechamento\r\n28/12/2026 09:00:00\t5512,5\t5513\t5512\t5.512,5\r\n", "utf8");
    expect(parseProfitCsv(csv)).toMatchObject([{ ts: T0, o: 5512.5, h: 5513, l: 5512, c: 5512.5 }]);
  });

  it("reads dot decimals, quotes and comma separators", () => {
    const csv = Buffer.from('"Data","Hora","Abertura","Maximo","Minimo","Fechamento"\n"28/12/2026","09:00","41.04","41.10","41.00","41.05"\n');
    expect(parseProfitCsv(csv)).toMatchObject([{ ts: T0, o: 41.04, h: 41.1, l: 41, c: 41.05 }]);
  });

  it("tells thousands from decimals by the whole file, not the cell", () => {
    // "160.010" alone could be 160.01; the comma elsewhere in the file settles it.
    const csv = Buffer.from("Data;Hora;Abertura;Máximo;Mínimo;Fechamento;Volume\n28/12/2026;09:00;160.010;160.050;160.000;160.045;1.234,5\n");
    expect(parseProfitCsv(csv)[0]).toMatchObject({ o: 160010, h: 160050 });
    const index = Buffer.from("Data;Hora;Abertura;Máximo;Mínimo;Fechamento\n28/12/2026;09:00;160.010;160.050;160.000;160.045\n");
    expect(parseProfitCsv(index)[0]).toMatchObject({ o: 160010, h: 160050 });
  });

  it("names a missing column or a bad line", () => {
    expect(() => parseProfitCsv(Buffer.from("Data;Hora;Abertura\n"))).toThrow(/Máximo/);
    expect(() => parseProfitCsv(Buffer.from("Data;Hora;Abertura;Máximo;Mínimo;Fechamento\n28/12/2026;09:00;x;1;1;1\n"))).toThrow(/linha 2/);
    expect(() => parseProfitCsv(Buffer.from("Data;Abertura;Máximo;Mínimo;Fechamento\n28/12/2026;1;1;1;1\n"))).toThrow(/1 minuto/);
  });
});

describe("compareBars", () => {
  it("tolerates one tick and no more", () => {
    const r = compareBars(run(10), run(10).map((b, i) => (i === 3 ? { ...b, c: b.c + 5 } : i === 7 ? { ...b, c: b.c + 10 } : b)), 5);
    expect(r).toMatchObject({ minutes: 10, equal: 9, pct: 90, shiftMin: 0, onlyProfit: 0, onlyMt5: 0 });
    expect(r.examples).toEqual([{ ts: T0 + 7 * M, field: "c", profit: 160290, mt5: 160300 }]);
  });

  it("tolerates one cent despite binary fractions", () => {
    const p = [bar(0, { o: 41.04, h: 41.1, l: 41, c: 41.05 })];
    expect(compareBars(p, [{ ...p[0]!, o: 41.05, c: 41.04 }], 0.01).pct).toBe(100);
  });

  it("counts a minute missing on either side", () => {
    expect(compareBars(run(100), run(98), 5)).toMatchObject({ minutes: 100, pct: 98, onlyProfit: 2, onlyMt5: 0 });
    expect(compareBars(run(98), run(100), 5)).toMatchObject({ minutes: 100, pct: 98, onlyProfit: 0, onlyMt5: 2 });
  });

  it("finds and reports a one-minute shift", () => {
    const late = run(20).map((b) => ({ ...b, ts: b.ts + M }));
    expect(compareBars(late, run(20), 5)).toMatchObject({ shiftMin: -1, pct: 100 });
  });

  it("reports 0%, not 100%, with nothing to compare", () => {
    expect(compareBars([], [], 5).pct).toBe(0);
  });

  it("compares only session minutes, and only the days in the file", () => {
    const before = bar(-5);
    const holiday = bar(0, { ts: Date.UTC(2027, 0, 1, 15, 0) });
    expect(onlySession("win", [before, bar(0), holiday])).toEqual([bar(0)]);
  });
});

it("reports coverage, delay, contracts and rejects in plain Portuguese", () => {
  const store = new B3Store(":memory:");
  store.upsertBars("WING27", run(3));
  store.setActive("2026-12-28", "WIN", "WING27");
  store.addLatency("2026-12-28", 450);
  store.reject({ ts: T0, kind: "bar", symbol: "WING27", reason: "bad_bar" });
  const text = coverageReport(store);
  store.close();
  expect(text).toMatch(/WING27\s+28\/12\/2026\s+28\/12\/2026\s+3\s+1/);
  expect(text).toMatch(/28\/12\/2026\s+0,5 s\s+0,5 s/);
  expect(text).toMatch(/28\/12\/2026\s+WIN WING27/);
  expect(text).toMatch(/bar.*bad_bar.*1/);
});
