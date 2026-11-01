import { expect, it } from "vitest";
import { BUILTIN_SKILLS } from "../src/lab/skills/index.js";
import type { Candle } from "../src/market/types.js";

it.each([1, -1])("Williams keeps an intraday %s signal at the end of a runtime prefix, then exits at UTC close", (direction) => {
  const skill = BUILTIN_SKILLS.find((s) => s.id === "williams_vol_breakout")!;
  const bars: Candle[] = Array.from({ length: 48 }, (_, i) => {
    const c = i >= 30 ? 100 + 5 * direction : 100;
    const o = i > 30 ? c : 100;
    return { ts: Date.UTC(2025, 0, 1) + i * 3_600_000, o, h: Math.max(o, c) + 0.1, l: Math.min(o, c) - 0.1, c, volUsd: 1e6, confirmed: true };
  });
  const full = skill.signal(bars, skill.defaults);
  expect(full[30]).toBe(direction);
  expect(full[47]).toBe(0);
  for (let length = 25; length <= bars.length; length++) {
    expect(skill.signal(bars.slice(0, length), skill.defaults).at(-1)).toBe(full[length - 1]);
  }
});
