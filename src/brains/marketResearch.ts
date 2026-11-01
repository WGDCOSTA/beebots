// Full-universe observation is separate from permission to trade. Component backtests are NOT a backtest of
// the ensemble. Its opt-in paper policy requires agreeing method families and records every rejection.
import type { Ranking, SkillResult } from "../lab/tournament.js";
import { skillHash, type ContractEvidence } from "../lab/contractEvidence.js";
import { paramKey, type Skill } from "../lab/skills/types.js";
import { atr, ema } from "../market/indicators.js";
import { relationship } from "../market/relationships.js";
import type { Candle, MarketView } from "../market/types.js";

export interface ResearchRow {
  instId: string;
  coin: string;
  evaluated: number;
  eligible: number;
  longs: number;
  shorts: number;
  side: "long" | "short" | null;
  methods: string[];
  atrPct: number | null;
  costBps: number;
  betaBtc: number | null;
  correlationBtc: number | null;
  residualPct: number | null;
  reason: string;
  evidenceRejections?: Record<string, number>;
  neutral?: number;
  signalErrors?: number;
  agreement?: number;
}
export interface ResearchReport {
  at: number;
  ranked: number;
  registered: number;
  scanned: number;
  opportunities: number;
  rows: ResearchRow[];
}

/** Fixed parameters, real hourly data and recent positive NET evidence on this coin, not a global average. */
export function evidenceRejection(r: SkillResult, instId: string, ranking: Ranking, now: number): string | null {
  if (r.family === "benchmark") return "benchmark";
  if (!Number.isFinite(ranking.createdAt) || now < ranking.createdAt || now - ranking.createdAt > 14 * 86_400_000) return "stale_ranking";
  if (!ranking.datasets.some((d) => d.id === `${instId} 1H` && d.source === "okx")) return "missing_exact_contract_history";
  const ds = new Set(ranking.datasets.filter((d) =>
    d.id === `${instId} 1H` &&
    d.source === "okx" && Number.isFinite(d.to) && d.to <= now && now - d.to < 14 * 86_400_000,
  ).map((d) => d.id));
  const folds = r.folds.filter((f) => ds.has(f.dataset));
  if (!ds.size) return "stale_contract_history";
  if (folds.length < 3 || new Set(folds.map((f) => `${f.dataset}:${f.fold}`)).size !== folds.length) return "insufficient_unique_folds";
  // Do not deploy a consensus parameter set that was never tested consistently for this coin.
  if (folds.some((f) => paramKey(f.params) !== paramKey(r.params))) return "parameter_mismatch";
  if (folds.some((f) => !Number.isFinite(f.oos.totalReturnPct) || f.oos.totalReturnPct <= -100 || !Number.isFinite(f.oos.trades) || f.oos.trades < 0 || !Number.isFinite(f.oos.maxDrawdownPct) || f.oos.maxDrawdownPct < 0)) return "invalid_metrics";
  const trades = folds.reduce((s, f) => s + f.oos.trades, 0);
  const net = folds.reduce((s, f) => s * (1 + f.oos.totalReturnPct / 100), 1) - 1;
  if (trades < 20) return "insufficient_trades";
  if (!(net > 0) || !Number.isFinite(net)) return "nonpositive_net_return";
  if (folds.filter((f) => f.oos.totalReturnPct > 0).length / folds.length < 2 / 3) return "unstable_folds";
  if (Math.max(...folds.map((f) => f.oos.maxDrawdownPct)) > 20) return "excessive_drawdown";
  return null;
}

/** The full exchange instrument identifier is required; a coin ticker is not sufficient evidence. */
export function eligibleOnContract(r: SkillResult, instId: string, ranking: Ranking, now: number): boolean {
  return evidenceRejection(r, instId, ranking, now) === null;
}

export class MarketResearch {
  private cache: { view: MarketView["stats"]; ranking: Ranking | null; evidence: ContractEvidence | null; until: number; report: ResearchReport } | null = null;
  constructor(private skills: Map<string, Skill>, private ranking: () => Ranking | null,
    private contracts?: () => ContractEvidence | null) {}

  scan(view: MarketView, candles: (id: string) => Candle[], feeRate: number, now: number): ResearchReport {
    const ranking = this.ranking();
    const evidence = this.contracts?.() ?? null;
    if (this.cache?.view === view.stats && this.cache.ranking === ranking && this.cache.evidence === evidence && now < this.cache.until) return this.cache.report;
    const btc = [...view.instruments.values()].find((i) => i.coin === "BTC" && i.kind === "crypto");
    const btcBars = btc ? candles(btc.instId) : [];
    const rows: ResearchRow[] = [];
    for (const id of view.gated) {
      const s = view.stats.get(id);
      if (!s || view.instruments.get(id)?.kind !== "crypto") continue;
      const c = candles(id).filter((b) => b.confirmed && b.ts + 3_600_000 <= now);
      const latest = c[c.length - 1];
      const rel = relationship(c, btcBars);
      const a = atr(c);
      const row: ResearchRow = { instId: id, coin: s.coin, evaluated: 0, eligible: 0, longs: 0, shorts: 0, side: null, methods: [], atrPct: a && latest?.c ? 100 * a / latest.c : null,
        costBps: 2 * feeRate * 10_000 + s.spreadBp + 4 + Math.abs(s.fundingPct ?? 0) * 100,
        betaBtc: rel?.beta ?? null, correlationBtc: rel?.correlation ?? null, residualPct: rel?.residualPct ?? null, reason: "no_eligible_methods",
        evidenceRejections: {}, neutral: 0, signalErrors: 0, agreement: 0 };
      rows.push(row);
      if ((s.updatedAt !== undefined && now - s.updatedAt > 210_000) || c.length < 100 || !latest || now - (latest.ts + 3_600_000) > 70 * 60_000 || c.slice(-100).some((b, i, xs) => i > 0 && b.ts - xs[i - 1]!.ts !== 3_600_000)) {
        row.reason = "insufficient_or_stale_candles"; continue;
      }
      const families = { long: new Set<string>(), short: new Set<string>() };
      const methods = { long: [] as string[], short: [] as string[] };
      const selected = this.contracts ? evidence?.contracts[id] : ranking;
      if (!selected) { row.reason = this.contracts && evidence ? "missing_exact_contract_history" : "missing_ranking"; continue; }
      for (const r of selected.results) {
        const skill = this.skills.get(r.skillId);
        if (!skill || skill.family === "benchmark") continue;
        row.evaluated++;
        const rejected = this.contracts && evidence?.skillHashes[r.skillId] !== skillHash(skill)
          ? "strategy_definition_changed" : evidenceRejection(r, id, selected, now);
        if (rejected) { row.evidenceRejections![rejected] = (row.evidenceRejections![rejected] ?? 0) + 1; continue; }
        row.eligible++;
        try {
          const sig = skill.signal(c, { ...skill.defaults, ...r.params }).at(-1);
          if (sig !== 0 && sig !== 1 && sig !== -1) { row.signalErrors!++; continue; }
          if (sig === 1) { row.longs++; families.long.add(skill.family); methods.long.push(skill.id); }
          if (sig === -1) { row.shorts++; families.short.add(skill.family); methods.short.push(skill.id); }
          if (sig === 0) row.neutral!++;
        } catch { row.signalErrors!++; }
      }
      if (!row.eligible) {
        const reasons = Object.keys(row.evidenceRejections!);
        row.reason = reasons.length === 1 ? reasons[0]! : "no_eligible_methods";
        continue;
      }
      if (row.signalErrors) { row.reason = "signal_evaluation_failed"; continue; }
      const side = row.longs > row.shorts ? "long" : "short";
      const agreeing = side === "long" ? row.longs : row.shorts;
      row.agreement = agreeing / row.eligible;
      if (!row.longs && !row.shorts) { row.reason = "all_methods_neutral"; continue; }
      if (agreeing < 2) { row.reason = "insufficient_directional_votes"; continue; }
      if (families[side].size < 2) { row.reason = "insufficient_method_families"; continue; }
      if (row.agreement < 0.7) { row.reason = "insufficient_consensus"; continue; }
      const closes = c.map((b) => b.c);
      const fast = ema(closes, 20).at(-1)!, slow = ema(closes, 50).at(-1)!;
      const dir = side === "long" ? 1 : -1;
      if (dir * (fast - slow) <= 0 || dir * (latest.c - fast) <= 0) { row.reason = "chart_disagrees"; continue; }
      // ATR is movement capacity, not a predicted profit. Reject costs that consume that capacity.
      if (!row.atrPct || row.atrPct * 100 < row.costBps * 3) { row.reason = "costs_exceed_movement_budget"; continue; }
      if (Math.abs(s.mid / latest.c - 1) > row.atrPct / 100) { row.reason = "price_ran_away_from_signal"; continue; }
      row.side = side; row.methods = methods[side]; row.reason = "paper_candidate";
    }
    const ranked = this.contracts ? new Set(Object.values(evidence?.contracts ?? {}).flatMap(r => r.results.map(s => s.skillId))).size : ranking?.results.length ?? 0;
    const report = { at: now, ranked, registered: this.skills.size, scanned: rows.length, opportunities: rows.filter((r) => r.side).length, rows };
    this.cache = { view: view.stats, ranking, evidence, until: now + 30_000, report };
    return report;
  }
}
