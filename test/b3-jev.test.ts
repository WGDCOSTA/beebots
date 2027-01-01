import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { JevAsk, JevResult } from "../src/jev.js";
import { b3Time } from "../src/b3/calendar.js";
import { factsOf } from "../src/b3/hive/facts.js";
import { sceneOf } from "../src/b3/jev/scene.js";
import { askOf, CUT, JUDGED, luckOf, SecondVote, verdictOf, type Judged } from "../src/b3/jev/second.js";
import type { C } from "../src/b3/scalp/candles.js";
import { FROZEN } from "../src/b3/scalp/frozen.js";
import type { LiveSignal, Result } from "../src/b3/scalp/live-store.js";

const MIN = 60_000;
const D1 = "2027-01-04";
const signal = (date = D1, time = "10:00", more: Partial<LiveSignal> = {}): LiveSignal => {
  const signalAt = b3Time(date, time);
  return { asset: "WIN", date, symbol: "WING27", method: "engolfo-manha", signalAt, side: 1, shownAt: signalAt + 1000, late: false, entry: 170_000, stop: 169_700, far: 170_600, breakeven: null, ...more } as LiveSignal;
};
const ok = (choice: string, more: object = {}): JevResult => ({ ok: true, choice, probabilities: { ENTER: 0.7, SKIP: 0.3 }, confidence: 0.7, conviction: 2, convictionRaw: 2, inputTokens: 600, costUsd: 0.000025, latencyMs: 300, model: "jev", trace: {} as never, ...more }) as JevResult;

function setup(answer: (ask: JevAsk) => Promise<JevResult> = async () => ok("ENTER")) {
  const s = {
    now: b3Time(D1, "10:00") + 2000, signals: [signal()], results: new Map<number, Result>(), key: "chave" as string | null, asked: [] as JevAsk[], logs: [] as string[], keys: [] as string[],
    vote: null as unknown as SecondVote,
    async go() {
      s.vote.tick();
      await s.vote.idle();
      return s.vote.view();
    },
  };
  s.vote = new SecondVote({
    path: ":memory:", key: () => s.key, check: async () => null, now: () => s.now, log: (x) => s.logs.push(x), scene: () => ({ side: "buy" }),
    jev: (key) => (s.keys.push(key), { decide: (ask) => (s.asked.push(ask), answer(ask)) }),
    signals: (date) => s.signals.filter((x) => x.date === date), result: (x) => s.results.get(x.signalAt) ?? null,
  });
  return s;
}

describe("Jev's second vote", () => {
  it("is asked once for each signal, and compared with how it ended", async () => {
    const s = setup();
    expect((await s.go()).latest).toMatchObject([{ method: "engolfo-manha", yes: true, sure: 0.7, points: null }]);
    await s.go();
    expect(s.asked).toHaveLength(1);
    s.results.set(s.signals[0]!.signalAt, { at: s.now, price: 169_700, why: "stop", reais: -60.5, estimated: false } as Result);
    expect(s.vote.view()).toMatchObject({ sessions: 1, verdict: { WIN: null, WDO: null }, today: { n: 1 }, sides: { yes: { WIN: { trades: 1, won: 0, points: -300, gross: -60, reais: -60.5 } }, no: { WIN: { trades: 0 } } } });
  });

  it("goes in from the cut of each market on, whatever the choice", async () => {
    const s = setup(async () => ok("SKIP", { probabilities: { ENTER: 0.2, SKIP: 0.8 } }));
    expect(CUT.WIN < 0.2 && CUT.WDO > 0.2).toBe(true);
    s.signals = [signal(), signal(D1, "10:00", { asset: "WDO", method: "macd-topo" })];
    const { latest } = await s.go();
    expect(Object.fromEntries(latest.map((v) => [v.asset, [v.yes, v.sure]]))).toEqual({ WIN: [true, 0.2], WDO: [false, 0.2] });
  });

  it("asks about signals of the same close at the same time", async () => {
    let [now, most] = [0, 0];
    const s = setup(async () => {
      most = Math.max(most, ++now);
      await new Promise((r) => setTimeout(r, 5));
      now--;
      return ok("ENTER");
    });
    s.signals = ["a", "b", "c"].map((method) => signal(D1, "10:00", { method }));
    await s.go();
    expect([most, s.asked.length]).toEqual([3, 3]);
  });

  it("votes only on what is fresh and on time", async () => {
    const s = setup();
    s.signals = [signal(D1, "10:00", { late: true }), signal(D1, "09:30")];
    await s.go();
    expect(s.asked).toEqual([]);
  });

  it("does not take a vote that came after the price of the signal was gone", async () => {
    const s: ReturnType<typeof setup> = setup(async () => {
      s.now += 20_000;
      return ok("SKIP");
    });
    expect(await s.go()).toMatchObject({ latest: [{ yes: null }], silent: 1, today: { n: 0, usd: 0.000025 } });
  });

  it("writes a failure down, and does not ask the same signal again", async () => {
    const s = setup(async () => ({ ok: false, reason: "error", error: { code: "401", message: "" }, latencyMs: 5, trace: {} as never }) as JevResult);
    expect(await s.go()).toMatchObject({ error: expect.stringContaining("recusou a chave"), silent: 1, latest: [{ yes: null }] });
    await s.go();
    expect(s.asked).toHaveLength(1);
  });

  it("spends nothing without a key, turned off, or over the ceiling", async () => {
    const s = setup();
    s.key = null;
    expect((await s.go()).state).toBe("sem-chave");
    s.key = "chave";
    expect(s.vote.setCeiling(7)).toBe(false);
    s.vote.setCeiling(0);
    expect((await s.go()).state).toBe("desligado");
    expect(s.asked).toEqual([]);
    const dear = setup(async () => ok("ENTER", { costUsd: 0.1 }));
    await dear.go();
    dear.signals = [signal(), signal(D1, "10:00", { method: "varrida-queda" })];
    expect(await dear.go()).toMatchObject({ state: "teto", silent: 1 });
    expect(dear.asked).toHaveLength(1);
  });

  it("keeps the days before the count apart", async () => {
    const s = setup();
    [s.signals, s.now] = [[signal("2026-12-30")], b3Time("2026-12-30", "10:00") + 2000];
    expect(await s.go()).toMatchObject({ sessions: 0, latest: [{ example: true, yes: true }] });
  });

  it("nothing that trades is given it", () => {
    const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
    const readers = files("src").filter((f) => !f.includes(join("b3", "jev")) && /from "[^"]*\/jev\/(?:second|scene)\.js"/.test(readFileSync(f, "utf8")));
    expect(readers.map((f) => f.split(/[\\/]/).at(-1)).sort()).toEqual(["admin.ts", "main.ts", "server.ts"]);
  });
});

describe("the one judgement", () => {
  /** `no`: what each refused one gave. */
  const many = (yes: number, no: number, each: number = JUDGED.each): Judged[] => Array.from({ length: 2 * each }, (_, i) => ({ date: `d${i % 20}`, yes: Math.floor(i / 20) % 2 === 0 !== (i % 3 === 0), reais: 0 })).map((x) => ({ ...x, reais: x.yes ? yes : no }));
  it("wants enough on both sides", () => expect(verdictOf(many(10, -10, 10))).toBe("poucos"));
  it("wants the refused ones to have lost, beyond luck", () => {
    expect(verdictOf(many(10, -10, 60))).toBe("separa");
    expect(verdictOf(many(20, 10, 60))).toBe("nao-separa");
    expect(verdictOf(many(-10, 10, 60))).toBe("nao-separa");
  });
  it("counts a session as one, however many trades it had", () => {
    // Two sessions, a hundred trades: it can never be less than one in four.
    const two = Array.from({ length: 100 }, (_, i) => ({ date: `d${i % 2}`, yes: i % 4 < 2, reais: i % 4 < 2 ? 10 : -10 }));
    expect(luckOf(two)).toBeGreaterThan(0.2);
  });
});

describe("what Jev is shown", () => {
  const candle = (i: number, close: number): C => {
    const ts = b3Time(D1, "09:00") + i * 5 * MIN;
    return { ts, end: ts + 5 * MIN, o: close - 10, h: close + 20, l: close - 20, c: close, vol: 100, vwap: close - 50 };
  };
  const old = Array.from({ length: 120 }, (_, i) => candle(i - 400, 169_000 + i));
  const today = Array.from({ length: 20 }, (_, i) => candle(i, 169_800 + 10 * i));
  const around = { candles: { past: old, today }, five: { buy: 300, sell: 100 }, bee: factsOf({ days: [], rules: FROZEN.rules, retired: [] }).bees[0]!, closesAt: b3Time(D1, "18:25") };

  it("stops at the signal, and turns everything to the side of the trade", () => {
    const s = signal();
    const buy = sceneOf(s, around);
    expect(sceneOf(s, { ...around, candles: { past: old, today: today.filter((c) => c.end <= s.signalAt) } })).toEqual(buy);
    expect(buy).toMatchObject({ side: "buy", brasilia_hour: 10, minutes_to_close: 505, points_to_stop: 300, points_to_target: 600, aggressors_last_5_minutes: { with_the_trade: 300, against_it: 100 } });
    const sell = sceneOf({ ...s, side: -1 }, around);
    expect(sell).toMatchObject({ aggressors_last_5_minutes: { with_the_trade: 100, against_it: 300 } });
    expect((sell.last_closes_in_points_from_entry_positive_is_in_favour as number[])[0]).toBe(-(buy.last_closes_in_points_from_entry_positive_is_in_favour as number[])[0]!);
    // It came to nothing: the bee has no trades yet.
    expect(buy).not.toHaveProperty("record_of_this_rule");
  });

  it("does without what is missing", () => expect(() => sceneOf(signal(), { candles: null, five: null, bee: null, closesAt: null })).not.toThrow());
  it("offers only to go in or to stay out", () => expect(Object.keys(askOf(signal(), {}).menu)).toEqual(["ENTER", "SKIP"]));
});
