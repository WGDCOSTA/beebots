import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { fromBars, type Day, type Minutes } from "../src/b3/scalp/candles.js";
import { ACTIVE, FROZEN } from "../src/b3/scalp/frozen.js";
import { METHODS } from "../src/b3/scalp/setups.js";
import { COST, simulate } from "../src/b3/scalp/sim.js";

/** Ordinary sessions, always the same ones: a random walk of one-minute bars. */
function made(asset: "WIN" | "WDO", sessions: number, minutes: Minutes = 5): Day[] {
  let x = asset === "WIN" ? 12345 : 54321;
  const random = () => (x = (x * 48271) % 2147483647) / 2147483647;
  const { tick } = COST[asset];
  let p = asset === "WIN" ? 26000 : 11000; // in ticks
  const out: Day[] = [];
  for (let t = Date.parse("2019-02-04"); out.length < sessions; t += 86_400_000) {
    if ([0, 6].includes(new Date(t).getUTCDay())) continue;
    const date = new Date(t).toISOString().slice(0, 10);
    // Each day opens away from the last close, leans to one side, and is calm or busy.
    p += Math.round((random() - 0.5) * 200);
    const drift = (random() - 0.5) * 0.6;
    const size = 4 + 14 * random();
    const bars = Array.from({ length: 540 }, (_, i) => {
      const o = p;
      const steps = Array.from({ length: 4 }, () => (p += Math.round((random() - 0.5) * size + drift)));
      return { ts: b3Time(date, "09:00") + i * 60_000, o: o * tick, h: Math.max(o, ...steps) * tick, l: Math.min(o, ...steps) * tick, c: p * tick, vol: 1 + Math.floor(random() * 500), trades: 1 };
    });
    out.push(fromBars(`${asset}J19`, date, bars, asset, minutes));
  }
  return out;
}

// Months of sessions: seconds on a free computer, more on a busy one.
vi.setConfig({ testTimeout: 60_000 });

const HASH = "639aa6ceadd0e5e7f3f7e50f56955f557932ecef17f664aeb4e686cec05b944e";
const HASH_WATCHED = "49a7154f84dabf739e09d14fd4f2805cc15dc6ef0831ae316ceb35dd1c4b504f";

const HASH_MORE = "27b8b5a6940a94b65079b0d687b2841df637f9d1e17b5d17ef0b81e027189323";
const HASH_QUICK = "ebf8b2d14226410f12f7e4f6c1bb70c626b0456b80c08a23e420c7793837806c";
const HASH_READING = "8b21398e41433d462e54dab240f7a709e7c3de9ed397a7ab392ca35975b7b952";
const HASH_DECIDED = "bfb46e570da1e32ff4eb1f14f2b92ca579b5dce1ee4fbaccc4d3ae755a49aecd";
const HASH_WIDE = "31a74250b1ff30c300a40afc308d5667155aa84397e04c78430733718f6d85d7";

const [SIX, WATCHED, WIDE, MORE, QUICK, READING, DECIDED] = [[0, 6], [6, 10], [10, 11], [11, 17], [17, 24], [24, 25], [25]].map(([a, b]) => FROZEN.rules.slice(a, b)) as Group[] as [Group, Group, Group, Group, Group, Group, Group];

type Group = Array<(typeof FROZEN.rules)[number]>;

describe("the rules of the diary", () => {
  it("exist, once each, with the exit they were found with", () => {
    expect(SIX.map((r) => `${r.asset} ${r.method} ${r.target} ${r.fall}`)).toEqual([
      "WIN recuo-dia-estreito curto 1050", "WIN engolfo-manha curto 2350", "WIN varrida-queda curto 1650",
      "WDO varrida-abaixo longo 2100", "WDO macd-manha longo 2800", "WDO ifr2-topo curto 2750",
    ]);
    for (const r of FROZEN.rules) expect(METHODS.filter((m) => m.id === r.method)).toHaveLength(1);
    expect(FROZEN).toMatchObject({ version: 8, from: "2027-01-04" });
  });

  it("three of the mini index are the team, two were retired by the owner, and the others are watched", () => {
    expect(FROZEN.rules.filter((r) => !r.watch).map((r) => r.method)).toEqual(["recuo-dia-estreito", "engolfo-manha", "varrida-queda"]);
    const gone = FROZEN.rules.filter((r) => !ACTIVE.includes(r));
    expect(gone.map((r) => [r.method, r.watch, r.out])).toEqual([["macd-contra", true, "2026-12-30"], ["estocastico-topo", true, "2026-12-30"]]);
  });

  it("those that came after the six, with their exits", () => {
    expect(WATCHED.map((r) => `${r.asset} ${r.method} ${r.target} ${r.fall}`)).toEqual(["WIN di-meio-dia longo 1450", "WIN vwap-contra curto 1550", "WDO macd-topo curto 3200", "WDO di-contra longo 3250"]);
    expect(WIDE.map((r) => `${r.asset} ${r.method} ${r.target} ${r.fall}`)).toEqual(["WIN varrida-queda-larga curto 1950"]);
    expect(MORE.map((r) => `${r.asset} ${r.method} ${r.target} ${r.fall}`)).toEqual([
      "WIN ifr3-topo curto 1100", "WIN repique-21 longo 1250", "WIN macd-contra longo 2400",
      "WDO repique-200 longo 4150", "WDO minima-contra longo 3500", "WDO macd-vwap longo 4850",
    ]);
    expect(QUICK.map((r) => `${r.asset} ${r.method} ${r.minutes} ${r.target} ${r.fall}`)).toEqual([
      "WIN camarilla 1 longo 700", "WDO vwap-2dp 2 curto 1700", "WIN camarilla-vwap 2 curto 1450",
      "WIN vwap-aperto 2 longo 1250", "WDO camarilla-volume 5 curto 2200", "WDO vwap-topo 5 curto 3300", "WDO vwap-macd 5 longo 3700",
    ]);
    expect(READING.map((r) => `${r.asset} ${r.method} ${r.minutes} ${r.target} ${r.fall}`)).toEqual(["WIN estocastico-topo 5 longo 5500"]);
    expect(DECIDED.map((r) => `${r.asset} ${r.method} ${r.minutes} ${r.target} ${r.fall}`)).toEqual(["WIN dia-decidido 5 longo 3350"]);
    expect(FROZEN.rules.slice(0, 17).every((r) => r.minutes === 5)).toBe(true);
  });

  it.each([["six", SIX, HASH], ["watched", WATCHED, HASH_WATCHED], ["wide", WIDE, HASH_WIDE], ["more", MORE, HASH_MORE], ["quick", QUICK, HASH_QUICK], ["reading", READING, HASH_READING], ["decided", DECIDED, HASH_DECIDED]] as const)("%s: have not changed", (_name, rules, expected) => {
    const all = new Map<string, Day[]>();
    const daysOf = (r: (typeof FROZEN.rules)[number]) => all.get(`${r.asset}${r.minutes}`) ?? all.set(`${r.asset}${r.minutes}`, made(r.asset, r.minutes === 5 ? 600 : 250, r.minutes)).get(`${r.asset}${r.minutes}`)!;
    const hash = createHash("sha256");
    for (const r of rules) {
      const run = simulate(METHODS.find((m) => m.id === r.method)!, daysOf(r), r.target);
      expect(run.trades.length, r.method).toBeGreaterThan(3);
      hash.update(JSON.stringify([r.method, run.orders, run.trades]));
    }
    expect(hash.digest("hex"), "Mudar uma regra exige nova versão em frozen.ts e contagem do zero").toBe(expected);
  });
});
