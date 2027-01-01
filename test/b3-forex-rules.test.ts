import { describe, expect, it } from "vitest";
import { exitOf, play, readingOf, RULES } from "../src/b3/forex/rules.js";
import type { Bar } from "../src/b3/gold/rules.js";
import { night, OPEN, past } from "./b3-forex-bars.js";

describe("the rules of the forex team", () => {
  it("fade a stretch in the night: sell what jumped, buy what fell", () => {
    for (const { id } of RULES)
      for (const side of [1, -1] as const) {
        const { trades } = play([...past(), ...night(0.02 * side)], id);
        expect(trades[0], id).toMatchObject({ side: -side, signalAt: OPEN + 95 * 60_000 });
      }
  });
  it("the stop is a share of the usual day", () => {
    const bars = [...past(), ...night(0.012)];
    const usual = (19 * 0.01 + 0.012) / 20;
    expect(play(bars, "elastico-20h").trades[0]!.risk).toBeCloseTo(0.35 * usual, 4);
    expect(play(bars, "elastico-4h").trades[0]!.risk).toBeCloseTo(0.6 * usual, 4);
  });
  it("only from 19:00 to 2:00 in New York: at the reopening the spread is too wide", () => {
    for (const { id } of RULES) {
      expect(play([...past(), ...night(0.012, 50)], id).trades, id).toEqual([]);
      expect(play([...past(), ...night(0.012, 485, 600)], id).trades, id).toEqual([]);
    }
  });
  it("the one of twenty hours waits for an agitated eve", () => {
    const bars = [...past(0.006), ...night(0.012)];
    expect(play(bars, "elastico-20h").trades).toEqual([]);
    expect(play(bars, "elastico-4h").trades).toHaveLength(1);
  });
  it("a small move is no stretch, and the reading tells how far it is", () => {
    const bars = [...past(), ...night(0.0005, 90, 150)];
    for (const { id } of RULES) {
      expect(play(bars, id).trades, id).toEqual([]);
      const r = readingOf(bars, id)!;
      expect(r.stretch).toBeGreaterThan(0);
      expect(r.stretch).toBeLessThan(1);
    }
    expect(readingOf(past().slice(-100), "elastico-20h")).toBeNull();
  });
});

describe("the end of a trade", () => {
  const trade = { date: "2027-01-11", signalAt: OPEN + 95 * 60_000, side: -1 as const, entry: 1.112, risk: 0.003 };
  const bar = (m: number, h: number, l: number, o = l): Bar => ({ ts: OPEN + m * 60_000, o, h, l, c: l });
  it("is the stop, at the worse price after a gap", () => {
    expect(exitOf(trade, [bar(95, 1.113, 1.111), bar(100, 1.1151, 1.112)])).toMatchObject({ why: "stop", price: 1.115, at: OPEN + 105 * 60_000 });
    expect(exitOf(trade, [bar(95, 1.118, 1.117)])).toMatchObject({ why: "stop", price: 1.117 });
  });
  it("is 16:45 in New York otherwise, and nothing before", () => {
    const bars = [bar(95, 1.112, 1.111), bar(1360, 1.11, 1.109), bar(1370, 1.1, 1.09)];
    expect(exitOf(trade, bars.slice(0, 1))).toBeNull();
    const e = exitOf(trade, bars)!;
    expect(e).toMatchObject({ why: "fim do dia", price: 1.109 });
    expect(e.gross).toBeCloseTo(0.003);
  });
  it("a day that stopped early ends at its last price, once another has begun", () => {
    expect(exitOf(trade, [bar(95, 1.112, 1.111), bar(24 * 60, 1.2, 1.2)])).toMatchObject({ why: "fim do dia", price: 1.111 });
  });
  it("ignores what came before the signal", () => {
    expect(exitOf(trade, [bar(90, 1.2, 1.1)])).toBeNull();
  });
});
