import type { Candle } from "../market/types.js";
import type { Params, Skill } from "./skills/types.js";

export interface SignalAudit {
  skillId: string;
  params: Params;
  status: "passed_sampled_checks" | "failed" | "insufficient_history";
  checked: number;
  futureDataMismatches: number;
  rollingHistoryMismatches: number;
  invalidSignals: number;
  error: string | null;
}

/** No orders or model calls. Sampled checks are not a proof of causality or profitability. */
export function auditSignal(skill: Skill, bars: Candle[], params: Params, window = 300, samples = 12): SignalAudit {
  if (!Number.isInteger(window) || window < 2 || !Number.isInteger(samples) || samples < 1 || samples > 100) throw new Error("Invalid audit bounds");
  const result: SignalAudit = { skillId: skill.id, params, status: "insufficient_history", checked: 0, futureDataMismatches: 0, rollingHistoryMismatches: 0, invalidSignals: 0, error: null };
  if (bars.length < window + 2) return result;
  if (bars.some((b, i) => !b.confirmed || ![b.ts, b.o, b.h, b.l, b.c].every(Number.isFinite) || b.c <= 0 || (i > 0 && b.ts <= bars[i - 1]!.ts))) {
    return { ...result, status: "failed", error: "Invalid or nonchronological candles" };
  }
  // Copy inputs so an imported rule cannot mutate another audit's history or parameter selection.
  const signal = (c: Candle[]) => skill.signal(c.map((b) => ({ ...b })), { ...params });
  try {
    const full = signal(bars);
    if (full.length !== bars.length) throw new Error("Signal length differs from candles");
    const indices = new Set(Array.from({ length: samples }, (_, k) => window + Math.floor(k * (bars.length - window - 2) / Math.max(1, samples - 1))));
    for (const i of indices) {
      const prefix = signal(bars.slice(0, i + 1));
      const rolling = signal(bars.slice(i + 1 - window, i + 1));
      const actual = prefix.at(-1), bounded = rolling.at(-1), reference = full[i];
      result.checked++;
      if (prefix.length !== i + 1 || rolling.length !== window || [actual, bounded, reference].some((s) => s !== -1 && s !== 0 && s !== 1)) result.invalidSignals++;
      if (reference !== actual) result.futureDataMismatches++;
      if (actual !== bounded) result.rollingHistoryMismatches++;
    }
    result.status = result.futureDataMismatches || result.rollingHistoryMismatches || result.invalidSignals ? "failed" : "passed_sampled_checks";
  } catch (e) {
    result.status = "failed";
    result.error = e instanceof Error ? e.message : "Rule evaluation failed";
  }
  return result;
}
