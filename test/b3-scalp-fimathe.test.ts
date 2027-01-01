import { describe, expect, it } from "vitest";
import type { C } from "../src/b3/scalp/candles.js";
import { classic, pcm } from "../src/b3/scalp/fimathe.js";
import type { Method, Order } from "../src/b3/scalp/sim.js";

/** Opening channel 100000 to 100100. */
const OPENING: Array<[number, number]> = [[100100, 100050], [100060, 100000], [100050, 100020], [100080, 100040]];
const candle = (i: number, h: number, l: number, c: number): C => ({ ts: i * 60_000, end: (i + 1) * 60_000, o: l, h, l, c, vol: 1, vwap: c });
/** Closes after the opening; `busy` lists the candles (from the first of the day) that end in a position. */
function orders(m: Method, closes: number[], busy: number[] = []): Array<Order | null | undefined> {
  const s = m.start([], 5);
  return [...OPENING.map(([h, l]) => candle(0, h, l, (h + l) / 2)), ...closes.map((c) => candle(0, c, c, c))].map((c, i) => s.next({ ...c, ts: i * 60_000 }, i, !busy.includes(i)));
}

describe("Fimathe, public versions", () => {
  it("builds the channel from the first 4 candles", () => {
    expect(orders(classic, [100205]).map(Boolean)).toEqual([false, false, false, false, true]);
  });

  it("classic buys above the reference channel", () => {
    expect(orders(classic, [100195])[4]).toBeFalsy();
    expect(orders(classic, [100200])[4]).toBeFalsy();
    expect(orders(classic, [100205])[4]).toMatchObject({ side: 1, level: null, stop: 100095, target: { short: 100, long: 200 }, breakeven: 100 });
  });

  it("classic sells below the reference channel", () => {
    // Going down, the opening channel is neutral and the reference is 99900 to 100000.
    expect(orders(classic, [99905])[4]).toBeFalsy();
    expect(orders(classic, [99895])[4]).toMatchObject({ side: -1, stop: 100005 });
  });

  it("PCM waits one more channel", () => {
    expect(orders(pcm, [100205])[4]).toBeFalsy();
    expect(orders(pcm, [100305])[4]).toMatchObject({ side: 1, stop: 100255 });
    expect(orders(pcm, [99795])[4]).toMatchObject({ side: -1, stop: 99845 });
  });

  it("counts again from where the last trade left it", () => {
    // In a position at candles 5 and 6; out by candle 7, which closes at 100250: channel 100200 to 100300 is now neutral.
    const o = orders(classic, [100205, 100280, 100260, 100250, 100395, 100405], [5, 6]);
    expect(o.map(Boolean)).toEqual([false, false, false, false, true, false, false, false, false, true]);
    expect(o[9]).toMatchObject({ stop: 100295 });
  });

  it("does not enter again when the trade began and ended inside one candle", () => {
    expect(orders(classic, [100205, 100210, 100290]).map(Boolean).slice(4)).toEqual([true, false, false]);
  });

  it("a new day has a new channel", () => {
    const s = classic.start(Array.from({ length: 50 }, (_, i) => candle(i, 90000, 80000, 85000)), 5);
    OPENING.forEach(([h, l], i) => s.next(candle(i, h, l, l), i, true));
    expect(s.next(candle(4, 100205, 100100, 100205), 4, true)).toMatchObject({ target: { short: 100 } });
  });

  it("does nothing on an opening without range", () => {
    const s = classic.start([], 5);
    for (let i = 0; i < 8; i++) expect(s.next(candle(i, 100000, 100000, 100000), i, true)).toBeFalsy();
  });
});
