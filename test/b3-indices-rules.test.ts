import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BAR_MS, type Bar } from "../src/b3/gold/rules.js";
import { exitOf, leaveOf, nightsBetween, readingOf, signals, type DayBar } from "../src/b3/indices/rules.js";

/** Made-up prices, and what the study's own program did with them. */
const REF = JSON.parse(readFileSync(new URL("./fixtures/b3-indices.json", import.meta.url), "utf8")) as { days: Array<[string, number, number, number, number]>; trades: Array<{ date: string; side: 1 | -1; gross: number; days: number; risk: number }> };
const days: DayBar[] = REF.days.map(([date, o, h, l, c]) => ({ date, o, h, l, c }));

describe("the rule of the indices", () => {
  it("takes the same trades as the study, and leaves when it did", () => {
    const found: Array<{ date: string; side: number; days: number }> = [];
    let free = "";
    for (const s of signals(days)) {
      if (s.date < free) continue;
      const leave = leaveOf(s.date, s.side, days);
      const i = days.findIndex((d) => d.date === s.date);
      const entry = days[i + 1]?.o;
      if (!entry) break;
      // A stop inside the days ends it before the mean does.
      const stop = entry - s.side * s.risk;
      const hit = days.findIndex((d, j) => j > i && (s.side > 0 ? d.l <= stop : d.h >= stop));
      const end = leave ? days.findIndex((d) => d.date === leave.date) : days.length - 1;
      const last = hit >= 0 && hit <= end ? hit : end;
      found.push({ date: s.date, side: s.side, days: last - i });
      expect(s.risk / entry).toBeCloseTo(REF.trades[found.length - 1]!.risk, 7);
      free = days[last]!.date;
    }
    const n = REF.trades.length - 1;
    expect(found.slice(0, n)).toEqual(REF.trades.slice(0, n).map(({ date, side, days: d }) => ({ date, side, days: d })));
  });
  it("needs 200 closed days, and says how far it is from a signal", () => {
    expect(readingOf(days.slice(0, 199))).toBeNull();
    const r = readingOf(days)!;
    expect(r.date).toBe(days.at(-1)!.date);
    expect(r.force).toBeGreaterThanOrEqual(0);
    expect(r.force).toBeLessThanOrEqual(100);
    expect(r.mean200).toBeCloseTo(days.slice(-200).reduce((s, d) => s + d.c, 0) / 200, 6);
  });
  it("buys a fall only above the long mean, and sells a rise only below it", () => {
    for (const s of signals(days)) {
      const r = readingOf(days.slice(0, days.findIndex((d) => d.date === s.date) + 1))!;
      expect(s.side > 0 ? r.force < 20 && r.close > r.mean200 : r.force > 80 && r.close < r.mean200).toBe(true);
    }
  });
});

describe("the end of a trade", () => {
  // Reopens at 18:00 in New York on Sunday the 3rd, for the session of Monday the 4th.
  const MON = Date.parse("2027-01-03T18:00:00-05:00");
  const TUE = MON + 86_400_000;
  const bar = (ts: number, o: number, h = o + 1, l = o - 1, c = o): Bar => ({ ts, o, h, l, c });
  const t = { side: 1 as const, entry: 100, risk: 10, enteredAt: MON + 10 * 60_000 };

  it("is the stop, or the open after a jump over it", () => {
    expect(exitOf(t, [bar(MON, 80), bar(MON + 2 * BAR_MS, 95), bar(MON + 3 * BAR_MS, 92, 93, 88)], null)).toMatchObject({ price: 90, gross: -10, why: "stop" });
    expect(exitOf(t, [bar(MON + 2 * BAR_MS, 95), bar(TUE, 85)], null)).toMatchObject({ price: 85, gross: -15, why: "stop" });
  });
  it("is the first price of the session after the one that said so", () => {
    const leave = { date: "2027-01-04", why: "média" as const };
    expect(exitOf(t, [bar(MON + 2 * BAR_MS, 104)], leave)).toBeNull();
    expect(exitOf(t, [bar(MON + 2 * BAR_MS, 104), bar(TUE, 106)], leave)).toEqual({ at: TUE, price: 106, gross: 6, why: "média", date: "2027-01-05" });
  });
  it("pays for the nights it slept", () => {
    expect(nightsBetween("2027-01-04", "2027-01-04")).toBe(0);
    expect(nightsBetween("2027-01-08", "2027-01-11")).toBe(3);
  });
});
