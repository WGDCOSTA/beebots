import { describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { Agent, LIMITS } from "../src/b3/scalp/agent.js";
import type { DiaryDay } from "../src/b3/scalp/diary-store.js";
import { FROZEN } from "../src/b3/scalp/frozen.js";
import { LiveStore, type LiveSignal, type Result } from "../src/b3/scalp/live-store.js";

const DAY = "2027-01-05";
const NEXT = "2027-01-06";

class Scene {
  live = new LiveStore(":memory:");
  days: DiaryDay[] = [];
  now = b3Time(DAY, "09:00");
  said: string[] = [];
  agent = this.engine();
  engine() { return new Agent({ live: this.live, days: () => this.days, now: () => this.now, log: (s) => this.said.push(s) }); }
  /** A signal at the close of a candle, looked at a second later. */
  signal(method: string, time: string, o: Partial<LiveSignal> = {}, date = DAY) {
    const signalAt = b3Time(date, time);
    const asset = FROZEN.rules.find((r) => r.method === method)!.asset;
    const s: LiveSignal = { asset, date, symbol: `${asset}G27`, method, signalAt, side: 1, shownAt: signalAt + 1000, late: false, entry: 130000, stop: 129500, far: 1000, breakeven: null, ...o };
    this.live.add(s);
    this.now = Math.max(this.now, s.shownAt);
    return s;
  }
  end(s: LiveSignal, reais: number, why: Result["why"] = reais < 0 ? "stop" : "alvo", minutes = 2) {
    const at = s.signalAt + minutes * 60_000;
    this.live.finish(s, { at, price: 1, reais, why, estimated: false });
    this.now = Math.max(this.now, at);
  }
  /** What was decided on each signal: null when it went in. */
  whys = () => this.live.decisions().map((d) => (d.taken ? null : d.why));
}

describe("the agent", () => {
  it("goes in on a fresh signal of the six, and only once", () => {
    const s = new Scene();
    s.signal("engolfo-manha", "09:30");
    expect(s.agent.tick()).toBe(true);
    expect(s.agent.tick()).toBe(false);
    expect(s.live.decisions()).toMatchObject([{ method: "engolfo-manha", taken: true, at: s.now }]);
    expect(s.agent.view().assets[0]).toMatchObject({ asset: "WIN", position: { method: "engolfo-manha", side: 1, entry: 130000 }, trades: 1, reais: 0, stopped: null });
  });

  it("leaves alone the rules that are only watched", () => {
    const s = new Scene();
    s.signal("vwap-contra", "09:30");
    s.agent.tick();
    expect(s.whys()).toEqual([]);
  });

  it("does not go in on what was found late, by the screen or by itself", () => {
    const s = new Scene();
    s.signal("engolfo-manha", "09:30", { late: true, entry: null });
    s.agent.tick();
    s.signal("varrida-queda", "09:40");
    s.now += 60_000;
    s.agent.tick();
    expect(s.whys()).toEqual(["atrasado", "atrasado"]);
  });

  it("holds one position an asset, and the first in the list goes first", () => {
    const s = new Scene();
    s.signal("varrida-queda", "10:00");
    s.signal("engolfo-manha", "10:00");
    s.signal("macd-manha", "10:00");
    s.agent.tick();
    const by = new Map(s.live.decisions().map((d) => [d.method, d.taken ? null : d.why]));
    expect(by).toEqual(new Map([["engolfo-manha", null], ["varrida-queda", "posição aberta"], ["macd-manha", null]]));
    s.end(s.live.signals(DAY).find((x) => x.method === "engolfo-manha")!, 50);
    s.agent.tick();
    s.signal("recuo-dia-estreito", "11:00");
    s.agent.tick();
    expect(s.live.decisions().at(-1)).toMatchObject({ method: "recuo-dia-estreito", taken: true });
  });

  it("stops for the day at the loss accepted, in that asset alone, and comes back the next one", () => {
    const s = new Scene();
    s.end(s.signal("macd-manha", "09:30"), -LIMITS.loss);
    s.agent = s.engine(); // decided late: nothing was risked
    s.agent.tick();
    expect(s.whys()).toEqual(["atrasado"]);
    const lose = (time: string, reais: number) => { const x = s.signal("ifr2-topo", time); s.agent.tick(); s.end(x, reais); s.agent.tick(); };
    lose("10:00", -LIMITS.loss + 1);
    lose("10:10", -1);
    lose("10:20", 900);
    s.signal("engolfo-manha", "10:30");
    s.agent.tick();
    const last = s.live.decisions().slice(-2);
    expect(new Map(last.map((d) => [d.method, d.taken ? null : d.why]))).toEqual(new Map([["ifr2-topo", "limite de perda do dia"], ["engolfo-manha", null]]));
    expect(s.agent.view().assets[1]).toMatchObject({ asset: "WDO", reais: -LIMITS.loss, stopped: "limite de perda do dia" });
    s.signal("ifr2-topo", "10:00", {}, NEXT);
    s.agent.tick();
    expect(s.live.decisions().at(-1)).toMatchObject({ date: NEXT, taken: true });
  });

  it("stops after three stops in a row; a gain between them starts the count again", () => {
    const s = new Scene();
    const play = (time: string, reais: number) => { const x = s.signal("engolfo-manha", time); s.agent.tick(); s.end(x, reais); s.agent.tick(); };
    for (const [time, reais] of [["09:10", -10], ["09:20", -10], ["09:30", 5], ["09:40", -10], ["09:50", -10], ["10:00", -10], ["10:10", 99]] as const) play(time, reais);
    expect(s.whys()).toEqual([null, null, null, null, null, null, "3 stops seguidos"]);
  });

  it("stops at the number of trades of a day", () => {
    const s = new Scene();
    for (let i = 0; i <= LIMITS.trades; i++) { const x = s.signal("engolfo-manha", `${10 + Math.floor(i / 12)}:${String((i % 12) * 5).padStart(2, "0")}`); s.agent.tick(); s.end(x, 1); s.agent.tick(); }
    expect(s.whys().filter((x) => x === null)).toHaveLength(LIMITS.trades);
    expect(s.whys().at(-1)).toBe("limite de operações do dia");
  });

  it("a restart finds the same account, with its open position", () => {
    const s = new Scene();
    const x = s.signal("engolfo-manha", "09:30");
    s.agent.tick();
    const before = s.agent.view();
    s.agent = s.engine();
    s.agent.tick();
    expect(s.agent.view()).toEqual(before);
    s.end(x, 40);
    s.agent = s.engine();
    s.agent.tick();
    expect(s.agent.view()).toMatchObject({ balance: 40, trades: 1, wins: 1 });
    expect(s.agent.view().assets[0]!.position).toBeNull();
  });

  it("the balance is the sum of its trades, without the rehearsals and what had no data", () => {
    const s = new Scene();
    const run = (method: string, time: string, reais: number, why: Result["why"] | undefined, date: string) => { const x = s.signal(method, time, {}, date); s.agent.tick(); s.end(x, reais, why); s.agent.tick(); };
    s.now = b3Time("2026-12-29", "09:00");
    s.agent = s.engine();
    run("engolfo-manha", "10:00", 700, "alvo", "2026-12-29");
    run("engolfo-manha", "10:00", 100, "alvo", DAY);
    run("engolfo-manha", "10:10", 0, "sem dados", DAY);
    run("ifr2-topo", "11:00", 450, "alvo", DAY);
    run("engolfo-manha", "10:00", -30, "stop", NEXT);
    run("engolfo-manha", "10:10", -20, "stop", NEXT);
    expect(s.agent.view()).toMatchObject({ balance: 500, trades: 4, wins: 2, fall: 50, best: 550, worst: -50, reached: 1 });
    expect(s.agent.view().last).toHaveLength(6);
  });

  it("retires for good a rule that fell more than its limit, by the night's numbers first", () => {
    const s = new Scene();
    const limit = FROZEN.rules.find((r) => r.method === "recuo-dia-estreito")!.fall;
    const night = (date: string, reais: number): DiaryDay => ({ asset: "WIN", date, state: "ok", example: false, joined: true, source: "negocios", skippedCost: 0, reactions: null, entries: [{ method: "recuo-dia-estreito", signalAt: b3Time(date, "11:30"), trade: { reais }, reais2x: 0, markers: {} }] as never });
    // The screen saw a gain where the night found the loss.
    const x = s.signal("recuo-dia-estreito", "11:30");
    s.agent.tick();
    s.end(x, 500);
    s.days = [night("2027-01-04", 100), night(DAY, -limit)];
    s.agent = s.engine();
    s.agent.tick();
    expect(s.agent.view().retired).toEqual([]);
    s.days[1] = night(DAY, -limit - 1);
    s.signal("recuo-dia-estreito", "11:30", {}, NEXT);
    s.agent.tick();
    expect(s.live.decisions().at(-1)).toMatchObject({ date: NEXT, taken: false, why: "regra aposentada" });
    expect(s.agent.view().retired).toMatchObject([{ method: "recuo-dia-estreito", date: NEXT, fall: limit + 1 }]);
    s.days = [];
    s.agent = s.engine();
    s.agent.tick();
    expect(s.agent.view().retired).toHaveLength(1);
  });

  it("December does not retire a rule", () => {
    const s = new Scene();
    s.days = [{ asset: "WIN", date: "2026-12-22", state: "ok", entries: [{ method: "recuo-dia-estreito", signalAt: 0, trade: { reais: -9999 } }] } as never];
    s.agent = s.engine();
    s.agent.tick();
    expect(s.agent.view().retired).toEqual([]);
  });

  it("does not go in when it cannot write, says so, and does not throw", () => {
    const s = new Scene();
    s.signal("engolfo-manha", "09:30");
    const real = s.live.decide.bind(s.live);
    s.live.decide = () => { throw new Error("disk full"); };
    expect(s.agent.tick()).toBe(false);
    expect(s.agent.view()).toMatchObject({ error: expect.stringContaining("gravar") });
    expect(s.agent.view().assets[0]!.position).toBeNull();
    s.live.decide = real;
    s.agent.tick();
    expect(s.agent.view()).toMatchObject({ error: null });
    expect(s.agent.view().assets[0]!.position).not.toBeNull();
  });

  it("what was decided cannot be changed", () => {
    const s = new Scene();
    const x = s.signal("engolfo-manha", "09:30");
    s.agent.tick();
    expect(s.live.decide(x, { at: 0, taken: false, why: "outro" })).toBe(false);
    expect(s.live.decisions()).toMatchObject([{ taken: true }]);
  });
});
