import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildContractEvidence, CONTRACT_EVIDENCE_FILE, loadContractEvidence, saveContractEvidence } from "../src/lab/contractEvidence.js";
import { syntheticCandles, type Dataset } from "../src/lab/history.js";
import type { Skill } from "../src/lab/skills/types.js";

const skill: Skill = { id: "fixture", name: "fixture", description: "test", source: "test", family: "trend",
  defaults: { side: 1 }, grid: { side: [-1, 1] }, signal: (c, p) => new Int8Array(c.length).fill(p.side!) };
const dataset = (id = "BTC-USD_UM_XPERP-310404"): Dataset => ({ id: `${id} 1H`, instId: id, bar: "1H", source: "okx", candles: syntheticCandles(123, 900, 3_600_000) });

describe("isolated frozen contract evidence", () => {
  it("freezes parameters before every reserved fold, unaffected by changes to reserved prices", () => {
    const ds = dataset();
    const a = buildContractEvidence([skill], [ds]);
    const changed = { ...ds, candles: ds.candles.map((b, i) => i < 450 ? b : { ...b, o: b.o * 5, h: b.h * 5, l: b.l * 5, c: b.c * 5 }) };
    const b = buildContractEvidence([skill], [changed]);
    const result = a.contracts[ds.instId]!.results[0]!;
    expect(result.folds).toHaveLength(3);
    expect(result.folds.every(f => JSON.stringify(f.params) === JSON.stringify(result.params))).toBe(true);
    expect(b.contracts[ds.instId]!.results[0]!.params).toEqual(result.params);
    expect(a.contracts[ds.instId]!.opts.selection).toBe("frozen_initial");
  });

  it("selects independently for each contract", () => {
    const a = dataset(), b = dataset("ETH-USD_UM_XPERP-310404");
    a.candles = a.candles.map((x, i) => ({ ...x, o: 100 + i, h: 102 + i, l: 99 + i, c: 101 + i }));
    b.candles = b.candles.map((x, i) => ({ ...x, o: 1000 - i, h: 1001 - i, l: 998 - i, c: 999 - i }));
    const report = buildContractEvidence([skill], [a, b]);
    expect(report.contracts[a.instId]!.results[0]!.params.side).toBe(1);
    expect(report.contracts[b.instId]!.results[0]!.params.side).toBe(-1);
  });

  it("rejects short, synthetic, duplicate and gapped histories", () => {
    const ds = dataset();
    expect(() => buildContractEvidence([skill], [{ ...ds, source: "synthetic" }])).toThrow();
    expect(() => buildContractEvidence([skill], [{ ...ds, candles: ds.candles.slice(0, 500) }])).toThrow();
    expect(() => buildContractEvidence([skill], [ds, ds])).toThrow();
    expect(() => buildContractEvidence([skill], [{ ...ds, candles: ds.candles.filter((_, i) => i !== 400) }])).toThrow();
  });

  it("writes independently of ranking.json and fails closed on malformed or legacy reports", () => {
    const dir = mkdtempSync(join(tmpdir(), "beebots-contract-test-"));
    try {
      const path = join(dir, CONTRACT_EVIDENCE_FILE);
      const global = join(dir, "ranking.json");
      writeFileSync(global, "unchanged");
      const report = buildContractEvidence([skill], [dataset()]);
      saveContractEvidence(path, report);
      expect(loadContractEvidence(path)).toEqual(report);
      expect(readFileSync(global, "utf8")).toBe("unchanged");
      writeFileSync(path, "{}");
      expect(loadContractEvidence(path)).toBeNull();
      writeFileSync(path, "{");
      expect(loadContractEvidence(path)).toBeNull();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
