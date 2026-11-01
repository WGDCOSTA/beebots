import { describe, expect, it } from "vitest";
import { eligibleOnContract, evidenceRejection, MarketResearch } from "../src/brains/marketResearch.js";
import { evidenceBrain } from "../src/bees/evidence.js";
import { maxNotionalUsd } from "../src/bees/common.js";
import { relationship } from "../src/market/relationships.js";
import { DEFAULT_TOURNAMENT, type Ranking, type SkillResult } from "../src/lab/tournament.js";
import { skillHash, type ContractEvidence } from "../src/lab/contractEvidence.js";
import type { Skill } from "../src/lab/skills/types.js";
import type { Candle } from "../src/market/types.js";
import { bee, coin, ctx, NOW, testConfig, view } from "./fixtures.js";
const CONTRACT = "TEST-USD_UM_XPERP-310404";

function bars(direction = 1): Candle[] {
  return Array.from({ length: 180 }, (_, i) => {
    const c = 100 * Math.exp(direction * (i * 0.001 + 0.0001 * Math.sin(i)));
    return { ts: NOW - (180 - i) * 3_600_000, o: c, h: c * 1.01, l: c * 0.99, c, volUsd: 1e6, confirmed: true };
  });
}
function fixture() {
  const skills: Skill[] = ["trend", "momentum"].map((family, i) => ({
    id: `rule${i}`, name: `rule${i}`, description: "test", family: family as Skill["family"],
    source: "builtin", defaults: {}, grid: {}, signal: (c) => Int8Array.from(c.map((_, j) => j ? Math.sign(c[j]!.c - c[j - 1]!.c) : 0)),
  }));
  const result = (s: Skill): SkillResult => ({
    skillId: s.id, family: s.family, params: {}, folds: [0, 1, 2].map((fold) => ({ dataset: `${CONTRACT} 1H`, fold, params: {},
      oos: { totalReturnPct: 2, trades: 10, maxDrawdownPct: 3 } })),
  } as SkillResult);
  const ranking: Ranking = { createdAt: NOW, datasets: [{ id: `${CONTRACT} 1H`, source: "okx", bars: 2000, from: NOW - 2000 * 3_600_000, to: NOW - 3_600_000 }], opts: DEFAULT_TOURNAMENT, errors: [], results: skills.map(result) };
  return { skills, ranking };
}

describe("market research", () => {
  it("uses only isolated contract evidence, invalidates report cache, and rejects changed rules", () => {
    const { ranking, skills } = fixture();
    const c = bars(), v = view([coin("TEST", {}, c.at(-1)!.c)]);
    const selected = structuredClone(ranking);
    let evidence: ContractEvidence | null = null;
    const scanner = new MarketResearch(new Map(skills.map(s => [s.id, s])), () => ranking, () => evidence);
    expect(scanner.scan(v, () => c, 0.0005, NOW).opportunities).toBe(0);
    evidence = { version: 1, createdAt: NOW, contracts: { [CONTRACT]: selected },
      skillHashes: Object.fromEntries(skills.map(s => [s.id, skillHash(s)])) };
    ranking.results = [];
    expect(scanner.scan(v, () => c, 0.0005, NOW).opportunities).toBe(1);
    skills[0]!.defaults = { changed: 1 };
    expect(scanner.scan(v, () => c, 0.0005, NOW + 31_000).rows[0]!.evidenceRejections).toEqual({ strategy_definition_changed: 1 });
    evidence = { ...evidence, contracts: {} };
    expect(scanner.scan(v, () => c, 0.0005, NOW + 32_000).rows[0]!.reason).toBe("missing_exact_contract_history");
  });
  it("requires real, fresh, per-coin net evidence for the exact parameters", () => {
    const { ranking } = fixture();
    const r = ranking.results[0]!;
    expect(eligibleOnContract(r, CONTRACT, ranking, NOW)).toBe(true);
    expect(eligibleOnContract(r, "TEST-USDT-SWAP", ranking, NOW)).toBe(false);
    expect(eligibleOnContract(r, "TEST", ranking, NOW)).toBe(false);
    expect(eligibleOnContract(r, CONTRACT, ranking, NOW + 15 * 86_400_000)).toBe(false);
    expect(evidenceRejection({ ...r, params: { changed: 1 } }, CONTRACT, ranking, NOW)).toBe("parameter_mismatch");
    ranking.datasets[0]!.source = "synthetic";
    expect(eligibleOnContract(r, CONTRACT, ranking, NOW)).toBe(false);
  });

  it.each([1, -1])("scans beyond twelve coins and supports direction %s only with evidence", (direction) => {
    const { ranking, skills } = fixture();
    const c = bars(direction);
    const v = view([...Array.from({ length: 15 }, (_, i) => coin(`C${i}`)), coin("TEST", {}, c.at(-1)!.c)]);
    const scanner = new MarketResearch(new Map(skills.map((s) => [s.id, s])), () => ranking);
    const r = scanner.scan(v, () => c, 0.0005, NOW);
    expect(r.scanned).toBe(16);
    expect(r.rows.at(-1)).toMatchObject({ eligible: 2, side: direction === 1 ? "long" : "short", reason: "paper_candidate" });
    expect(r.opportunities).toBe(1);
    const brain = evidenceBrain(() => r);
    const context = ctx("boozy", bee("bee3"), v);
    expect(Object.keys(brain.menu(context))).toContain(`EVIDENCE_${direction === 1 ? "LONG" : "SHORT"}_TEST`);
    const n = v.stats.get("TEST-USD_UM_XPERP-310404")!;
    const option = Object.values(brain.menu(context)).find((o) => o.intent.kind === "open")!.intent;
    if (option.kind !== "open") throw new Error("missing entry");
    const fraction = brain.sizeFrac(option, 3, context);
    const stop = brain.stopFor(n.instId, option.side, n.mid, context)!;
    const notional = fraction * maxNotionalUsd(context);
    expect(notional * (Math.abs(stop / n.mid - 1) + r.rows.at(-1)!.costBps / 10000)).toBeLessThanOrEqual(333 * 0.005 + 1e-8);
  });

  it("rejects stale history and does not turn an empty ranking into a trade", () => {
    const { skills, ranking } = fixture();
    const c = bars();
    const v = view([coin("TEST", {}, c.at(-1)!.c)]);
    const scanner = new MarketResearch(new Map(skills.map((s) => [s.id, s])), () => ranking);
    expect(scanner.scan(v, () => c, 0.0005, NOW + 2 * 3_600_000).rows[0]!.reason).toBe("insufficient_or_stale_candles");
    ranking.results = [];
    const empty = new MarketResearch(new Map(), () => ranking).scan(v, () => c, 0.0005, NOW);
    expect(empty.opportunities).toBe(0);
    expect(Object.keys(evidenceBrain(() => empty).menu(ctx("boozy", bee("bee3"), v)))).toEqual(["WAIT"]);
  });

  it("distinguishes wrong contracts, neutral signals and insufficient votes", () => {
    const { skills, ranking } = fixture();
    const c = bars();
    const v = view([coin("TEST", {}, c.at(-1)!.c)]);
    const scan = () => new MarketResearch(new Map(skills.map((s) => [s.id, s])), () => ranking).scan(v, () => c, 0.0005, NOW).rows[0]!;
    ranking.datasets[0]!.id = "TEST-USDT-SWAP 1H";
    expect(scan()).toMatchObject({ reason: "missing_exact_contract_history", evidenceRejections: { missing_exact_contract_history: 2 } });
    ranking.datasets[0]!.id = `${CONTRACT} 1H`;
    skills[0]!.signal = (b) => new Int8Array(b.length);
    expect(scan()).toMatchObject({ reason: "insufficient_directional_votes", eligible: 2, neutral: 1 });
    skills[1]!.signal = (b) => new Int8Array(b.length);
    expect(scan()).toMatchObject({ reason: "all_methods_neutral", eligible: 2, neutral: 2 });
    skills[1]!.signal = () => { throw new Error("bad rule"); };
    expect(scan()).toMatchObject({ reason: "signal_evaluation_failed", signalErrors: 1 });
  });

  it("cannot enable autonomous execution with real funds", () => {
    expect(testConfig({ AUTONOMOUS_PAPER: "true" }).lab.autonomousPaper).toBe(true);
    const keys = Object.fromEntries([1, 2, 3, 4].flatMap((i) => ["KEY", "SECRET", "PASSPHRASE"].map((k) => [`BEE${i}_OKX_DEMO_API_${k}`, "fixture"])));
    expect(testConfig({ ...keys, DRY_RUN: "false", MODE: "demo", AUTONOMOUS_PAPER: "true" }).lab.autonomousPaper).toBe(false);
  });
});

describe("return relationships", () => {
  it("aligns timestamps, measures both correlation signs, and rejects insufficient overlap", () => {
    const a = bars();
    expect(relationship(a, a)?.correlation).toBeCloseTo(1);
    expect(relationship(a, bars(-1))?.correlation).toBeCloseTo(-1);
    expect(relationship(a, a.slice(-20))).toBeNull();
    expect(relationship(a, a.map((b) => ({ ...b, ts: b.ts + 1000 })))).toBeNull();
  });
});
