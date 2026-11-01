import type { ResearchReport, ResearchRow } from "../brains/marketResearch.js";
import { maxNotionalUsd } from "./common.js";
import type { BeeBrain, BeeContext, Menu } from "./types.js";

/** Experimental paper ensemble. All eligible coins are analysed before making a bounded decision menu. */
export function evidenceBrain(report: () => ResearchReport): BeeBrain {
  const rows = (ctx: BeeContext) => report().rows.filter((r) => ctx.view.gated.includes(r.instId) &&
    (ctx.view.stats.get(r.instId)?.spreadBp ?? Infinity) <= ctx.knobs.spreadGateBps);
  const candidate = (r: ResearchRow) => r.side !== null && r.reason === "paper_candidate";
  const fresh = (ctx: BeeContext) => ctx.now - report().at <= 60_000;
  const ranked = (ctx: BeeContext) => fresh(ctx) ? rows(ctx).filter(candidate).sort((a, b) =>
    b.methods.length - a.methods.length || a.costBps - b.costBps || a.coin.localeCompare(b.coin)) : [];
  return {
    id: "skill",
    strategy: "Paper evidence ensemble, frozen-contract gate v3: trade only after hourly methods from two distinct families agree, with recent net reserved-period evidence using parameters frozen on this exact exchange contract and matching chart direction. Different families do not prove statistical independence. WAIT when evidence is missing. No LLM confidence is treated as a win probability.",
    convictionLabels: ["none", "weak", "agreement", "agreement"],
    neverForce: true,
    ownSizing: true,
    requiresStrictSetup: true,
    universe: (ctx) => rows(ctx).map((r) => r.instId),
    snapshotCoins: (ctx) => [...new Set([...ranked(ctx).slice(0, 8).map((r) => r.instId), ...[ctx.bee.position, ...(ctx.bee.legs ?? [])].filter((p) => p !== null).map((p) => p.instId)])],
    coinSnapshot(s) {
      const r = report().rows.find((x) => x.instId === s.instId);
      return { eligible: r?.eligible ?? 0, longs: r?.longs ?? 0, shorts: r?.shorts ?? 0, beta_btc: r?.betaBtc ?? null, residual_pct: r?.residualPct ?? null, gate: r?.reason ?? "not_scanned" };
    },
    menu(ctx) {
      const m: Menu = {};
      if (!ctx.bee.position) {
        for (const r of ranked(ctx).slice(0, 8)) m[`EVIDENCE_${r.side!.toUpperCase()}_${r.coin}`] = {
          desc: r.methods.join(", "), intent: { kind: "open", instId: r.instId, side: r.side!, sizeFrac: 1, setup: "strict" },
        };
      }
      m.WAIT = { desc: "wait for validated signals", intent: { kind: "hold" } };
      return m;
    },
    forcedEntry: () => null,
    sizeFrac(intent, _conviction, ctx) {
      const r = report().rows.find((x) => x.instId === intent.instId);
      const stopDist = Math.max(0.005, 3 * (r?.atrPct ?? 0) / 100);
      // At most 0.5% equity at the initial stop, INCLUDING estimated round-trip costs; at most 1x per coin.
      const n = ctx.bee.equityUsd * 0.005 / (stopDist + (r?.costBps ?? 20) / 10_000);
      const cap = maxNotionalUsd(ctx) / Math.max(1, ctx.slots ?? 1);
      return cap > 0 ? Math.max(0, Math.min(1, Math.min(n, ctx.bee.equityUsd) / cap)) : 0;
    },
    stopFor(id, side, px) {
      const r = report().rows.find((x) => x.instId === id);
      const dist = Math.max(0.005, 3 * (r?.atrPct ?? 0) / 100);
      return px * (1 - (side === "long" ? 1 : -1) * dist);
    },
    forcedClose(ctx) {
      if (!ctx.bee.position || !fresh(ctx)) return null;
      const r = report().rows.find((x) => x.instId === ctx.bee.position!.instId);
      if (!r || ["insufficient_or_stale_candles", "missing_ranking", "stale_ranking", "missing_exact_contract_history", "stale_contract_history", "signal_evaluation_failed", "price_ran_away_from_signal", "costs_exceed_movement_budget"].includes(r.reason)) return null;
      return !candidate(r) || r.side !== ctx.bee.position.side ? "evidence_withdrawn" : null;
    },
    idleStatus: (ctx) => `Evidence scan: ${rows(ctx).length} liquid coins; ${ranked(ctx).length} paper candidates; waiting when evidence fails`,
  };
}
