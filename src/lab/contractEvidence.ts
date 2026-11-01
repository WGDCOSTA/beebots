import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Dataset } from "./history.js";
import { auditSignal } from "./signalAudit.js";
import type { Skill } from "./skills/types.js";
import { runTournament, type Ranking, type TournamentOpts } from "./tournament.js";

export const CONTRACT_EVIDENCE_FILE = "contract-evidence-v1.json";
export interface ContractEvidence {
  version: 1;
  createdAt: number;
  contracts: Record<string, Ranking>;
  skillHashes: Record<string, string>;
}

/** Detect changed rule definitions; not a hash of transitive indicator dependencies. */
export function skillHash(s: Skill): string {
  return createHash("sha256").update(JSON.stringify({ signal: s.signal.toString(), defaults: s.defaults,
    grid: s.grid, exits: s.exits, stopAtr: s.stopAtr, family: s.family })).digest("hex");
}

/** Independent per-contract selection; reserved folds are never used to choose parameters. */
export function buildContractEvidence(skills: Skill[], datasets: Dataset[], opts: Partial<TournamentOpts> = {}): ContractEvidence {
  if (!datasets.length || new Set(datasets.map(d => d.instId)).size !== datasets.length) throw new Error("Missing or duplicate contracts");
  const contracts: Record<string, Ranking> = {};
  for (const ds of datasets) {
    if (ds.source !== "okx" || ds.bar !== "1H" || ds.id !== `${ds.instId} 1H` || ds.candles.length < 600 ||
      ds.candles.some((b, i, a) => !b.confirmed || ![b.ts, b.o, b.h, b.l, b.c, b.volUsd].every(Number.isFinite) ||
        Math.min(b.o, b.h, b.l, b.c) <= 0 || b.h < Math.max(b.o, b.c, b.l) || b.l > Math.min(b.o, b.c) ||
        (i > 0 && b.ts - a[i - 1]!.ts !== 3_600_000))) throw new Error(`Invalid contiguous hourly history: ${ds.instId}`);
    const ranking = runTournament(skills, [ds], { ...opts, folds: 3, testFrac: 0.5, selection: "frozen_initial" });
    ranking.results = ranking.results.filter(r => {
      const skill = skills.find(s => s.id === r.skillId)!;
      const audit = auditSignal(skill, ds.candles, r.params);
      if (audit.status === "passed_sampled_checks") return true;
      ranking.errors.push(`${r.skillId}: ${audit.status} signal consistency`);
      return false;
    });
    contracts[ds.instId] = ranking;
  }
  return { version: 1, createdAt: Date.now(), contracts, skillHashes: Object.fromEntries(skills.map(s => [s.id, skillHash(s)])) };
}

/** Atomic replacement; ordinary lab ranking writers cannot overwrite this report. */
export function saveContractEvidence(path: string, report: ContractEvidence): void {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(report));
  renameSync(temp, path);
}

export function loadContractEvidence(path: string): ContractEvidence | null {
  try {
    const r = JSON.parse(readFileSync(path, "utf8")) as ContractEvidence;
    if (r.version !== 1 || !Number.isFinite(r.createdAt) || !r.contracts || !r.skillHashes ||
      !Object.values(r.contracts).every(c => c.opts?.selection === "frozen_initial" && Array.isArray(c.results) && Array.isArray(c.datasets))) return null;
    return r;
  } catch { return null; }
}
