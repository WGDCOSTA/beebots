import { expect, it } from "vitest";
import { auditSignal } from "../src/lab/signalAudit.js";
import { syntheticCandles } from "../src/lab/history.js";
import type { Skill } from "../src/lab/skills/types.js";

const bars = syntheticCandles(3, 500);
const rule: Skill = { id: "audit", name: "audit", description: "fixture", family: "trend", source: "builtin", defaults: {}, grid: {}, signal: (c) => Int8Array.from(c.map((b) => b.c >= b.o ? 1 : -1)) };

it("checks causal prefix stability and the actual rolling window without mutating inputs", () => {
  expect(auditSignal(rule, bars, {})).toMatchObject({ status: "passed_sampled_checks", checked: 12, futureDataMismatches: 0, rollingHistoryMismatches: 0 });
});
it("detects future dependence and rolling-history dependence separately", () => {
  const future = { ...rule, signal: (c: typeof bars) => Int8Array.from(c.map((_, i) => i === c.length - 1 ? 1 : -1)) };
  expect(auditSignal(future, bars, {}).futureDataMismatches).toBeGreaterThan(0);
  const recursive = { ...rule, signal: (c: typeof bars) => Int8Array.from(c.map((_, i) => i >= 300 ? 1 : 0)) };
  expect(auditSignal(recursive, bars, {})).toMatchObject({ status: "failed", futureDataMismatches: 0 });
  expect(auditSignal(recursive, bars, {}).rollingHistoryMismatches).toBeGreaterThan(0);
});
it("fails closed on invalid signals, exceptions, malformed data and short history", () => {
  expect(auditSignal(rule, bars.slice(0, 300), {}).status).toBe("insufficient_history");
  expect(auditSignal({ ...rule, signal: () => new Int8Array(1) }, bars, {}).status).toBe("failed");
  expect(auditSignal({ ...rule, signal: () => { throw new Error("broken"); } }, bars, {}).status).toBe("failed");
  expect(auditSignal(rule, bars.toReversed(), {}).status).toBe("failed");
});
