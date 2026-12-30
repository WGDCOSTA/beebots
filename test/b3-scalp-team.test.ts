import { describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import type { DiaryDay } from "../src/b3/scalp/diary-store.js";
import { FROZEN, type Rule } from "../src/b3/scalp/frozen.js";
import { LiveStore, type LiveSignal, type Result } from "../src/b3/scalp/live-store.js";
import { LIMITS, Team } from "../src/b3/scalp/team.js";

const DAY = "2027-01-05";
const NEXT = "2027-01-06";

class Scene {
  live = new LiveStore(":memory:");
  days: DiaryDay[] = [];
  now = b3Time(DAY, "09:00");
  said: string[] = [];
  team = this.engine();
  news: { name: string; from: number; until: number } | null = null;
  /** Born from another rule, and in the team. */
  born: Rule[] = [];
  limits = { risk: 500, day: 2000, contracts: 5 };
  paused = new Set<string>();
  engine() { return new Team({ limits: () => this.limits, paused: (m) => this.paused.has(m), live: this.live, born: () => this.born, days: () => this.days, pause: (at) => (this.news && at >= this.news.from && at < this.news.until ? this.news : null), now: () => this.now, log: (s) => this.said.push(s) }); }
  /** A signal at the close of a candle, looked at a second later. The stop, in WIN, is worth R$ 100 a contract. */
  signal(method: string, time: string, o: Partial<LiveSignal> = {}, date = DAY) {
    const signalAt = b3Time(date, time);
    const asset = [...FROZEN.rules, ...this.born].find((r) => r.method === method)!.asset;
    const price = asset === "WIN" ? { entry: 130000, stop: 129500 } : { entry: 5400, stop: 5390 };
    const s: LiveSignal = { asset, date, symbol: `${asset}G27`, method, signalAt, side: 1, shownAt: signalAt + 1000, late: false, ...price, far: 1000, breakeven: null, ...o };
    this.live.add(s);
    this.now = Math.max(this.now, s.shownAt);
    return s;
  }
  /** `reais` of one contract. */
  end(s: LiveSignal, reais: number, why: Result["why"] = reais < 0 ? "stop" : "alvo", minutes = 2) {
    const at = s.signalAt + minutes * 60_000;
    this.live.finish(s, { at, price: s.entry! + 100, reais, why, estimated: false });
    this.now = Math.max(this.now, at);
  }
  play(method: string, time: string, reais: number, o: Partial<LiveSignal> = {}, date = DAY, why?: Result["why"]) {
    const x = this.signal(method, time, o, date);
    this.team.tick();
    this.end(x, reais, why);
    this.team.tick();
  }
  bee = (method: string) => this.team.view().bees.find((b) => b.method === method)!;
  /** What was decided on each signal: the contracts, or why not. */
  did = () => this.live.decisions().map((d) => d.why ?? d.contracts);
}

/** Two of the mini dollar that learned their way into the team. */
const dollar = (): Rule[] => ["macd-manha~s2", "ifr2-topo~s2"].map((method) => ({ method, asset: "WDO", minutes: 5, target: "curto", fall: 2750, watch: false }));

describe("the team", () => {
  it("has a bee for each rule: three in the team, the others in training", () => {
    const { bees } = new Scene().team.view();
    expect(bees.map((b) => b.method)).toEqual(FROZEN.rules.map((r) => r.method));
    expect(bees.filter((b) => !b.training)).toHaveLength(3);
  });

  it("one born from another works in the team, under the same limits, and leaves at its own fall", () => {
    const s = new Scene();
    const id = "engolfo-manha~s2";
    s.born = [{ method: id, asset: "WIN", minutes: 5, target: "curto", fall: 250, watch: false }];
    s.play(id, "09:30", -100);
    expect(s.bee(id)).toMatchObject({ training: false, name: "Engolfo da manhã em dia curto (nosso), stop 2 vezes", today: { trades: 1, reais: -500 } });
    expect(s.team.view()).toMatchObject({ today: -500, room: LIMITS.day - 500 });
    s.play(id, "10:00", -200, {});
    s.now = b3Time(NEXT, "09:00");
    s.signal(id, "09:30", {}, NEXT);
    s.team.tick();
    expect(s.did().at(-1)).toBe("regra aposentada");
    expect(s.bee(id).retired).toMatchObject({ date: NEXT, fall: 300 });
  });

  it("goes in once on a fresh signal, with the contracts that fit in the risk of a trade", () => {
    const s = new Scene();
    s.signal("engolfo-manha", "09:30", { stop: 129000 }); // R$ 200 a contract
    expect(s.team.tick()).toBe(true);
    expect(s.team.tick()).toBe(false);
    expect(s.live.decisions()).toMatchObject([{ method: "engolfo-manha", taken: true, at: s.now, contracts: 2 }]);
    expect(s.bee("engolfo-manha")).toMatchObject({ position: { side: 1, entry: 130000, stop: 129000, contracts: 2 }, today: { trades: 1, reais: 0 }, stopped: null });
  });

  it("follows the limits that the owner chose, from the next trade on", () => {
    const s = new Scene();
    s.limits = { risk: 1000, day: 1200, contracts: 3 };
    s.signal("engolfo-manha", "09:30", { stop: 129000 }); // R$ 200 a contract: five would fit
    s.team.tick();
    expect(s.did()).toEqual([3]);
    expect(s.team.view()).toMatchObject({ room: 595.5, limits: { risk: 1000, day: 1200, contracts: 3, stops: LIMITS.stops } });
  });

  it("one that the owner paused stays out, and what it had open ends by itself", () => {
    const s = new Scene();
    const x = s.signal("engolfo-manha", "09:30");
    s.team.tick();
    s.paused.add("engolfo-manha");
    expect(s.bee("engolfo-manha")).toMatchObject({ stopped: "pausada por você", position: { contracts: 5 } });
    s.end(x, 100);
    s.team.tick();
    s.signal("engolfo-manha", "10:00");
    s.team.tick();
    expect(s.did()).toEqual([5, "pausada por você"]);
    expect(s.bee("engolfo-manha").today).toEqual({ trades: 1, reais: 500 });
  });

  it("uses from one to five contracts", () => {
    const s = new Scene();
    s.signal("engolfo-manha", "09:30", { stop: 129950 });
    s.signal("varrida-queda-larga", "09:30", { stop: 125000 });
    s.team.tick();
    expect(new Map(s.live.decisions().map((d) => [d.method, d.contracts]))).toEqual(new Map([["engolfo-manha", 5], ["varrida-queda-larga", 1]]));
  });

  it("each bee holds its own position, one at a time", () => {
    const s = new Scene();
    s.signal("engolfo-manha", "10:00");
    s.signal("varrida-queda", "10:00");
    s.team.tick();
    s.signal("engolfo-manha", "10:05");
    s.team.tick();
    expect(s.did().filter((x) => typeof x === "string")).toEqual(["posição aberta"]);
    expect(s.team.view().bees.filter((b) => b.position)).toHaveLength(2);
  });

  it("does not go in on what was found late, by the screen or by itself", () => {
    const s = new Scene();
    s.signal("engolfo-manha", "09:30", { late: true, entry: null });
    s.team.tick();
    s.signal("varrida-queda", "09:40");
    s.now += 60_000;
    s.team.tick();
    expect(s.did()).toEqual(["atrasado", "atrasado"]);
  });

  it("does not go in when the price is already at the stop", () => {
    const s = new Scene();
    s.signal("engolfo-manha", "09:30", { stop: 130000 });
    s.team.tick();
    expect(s.did()).toEqual(["preço já no stop"]);
  });

  it("the open risk and the day's loss together never pass the day's limit", () => {
    const s = new Scene();
    s.born = dollar();
    const wide = { stop: 127500 }; // R$ 500 a contract, 501.50 with a tick and the fees
    for (const m of ["recuo-dia-estreito", "engolfo-manha", "varrida-queda"]) s.signal(m, "10:00", wide);
    s.team.tick();
    // R$ 495.50 are left: four contracts of R$ 101.50, not five.
    s.signal("macd-manha~s2", "10:05");
    s.team.tick();
    s.signal("ifr2-topo~s2", "10:10");
    s.team.tick();
    expect(s.did()).toEqual([1, 1, 1, 4, "limite de perda do dia"]);
    expect(s.team.view().room).toBeLessThan(100);
    // Another day starts from zero.
    for (const x of s.live.signals(DAY)) if (s.bee(x.method).position) s.end(x, -400);
    s.signal("ifr2-topo~s2", "10:00", {}, NEXT);
    s.team.tick();
    expect(s.live.decisions().at(-1)).toMatchObject({ date: NEXT, contracts: 5 });
  });

  it("what the day already lost leaves less to risk, and a gain does not leave more", () => {
    const s = new Scene();
    s.play("engolfo-manha", "09:30", 300);
    expect(s.team.view().room).toBe(LIMITS.day);
    s.play("varrida-queda", "10:00", -600);
    expect(s.team.view().room).toBe(LIMITS.day - 1500);
  });

  it("nobody goes in at news, and who is in stays with its stop", () => {
    const s = new Scene();
    s.signal("engolfo-manha", "09:30");
    s.team.tick();
    s.news = { name: "IPCA", from: b3Time(DAY, "09:35"), until: b3Time(DAY, "09:50") };
    s.signal("varrida-queda", "09:40");
    s.team.tick();
    s.signal("vwap-contra", "09:45");
    s.team.tick();
    expect(s.did()).toEqual([5, "notícia: IPCA", "notícia: IPCA"]);
    expect(s.bee("engolfo-manha").position).not.toBeNull();
    s.signal("varrida-queda", "09:50");
    s.team.tick();
    expect(s.did().at(-1)).toBe(5);
  });

  it("a bee in training does not touch the team's money or its limit", () => {
    const s = new Scene();
    s.play("vwap-contra", "09:30", -300);
    expect(s.bee("vwap-contra")).toMatchObject({ training: true, account: { balance: -1500, trades: 1 } });
    expect(s.team.view()).toMatchObject({ balance: 0, trades: 0, today: 0, room: LIMITS.day });
  });

  it("a bee stops for the day after three stops in a row, and only that one", () => {
    const s = new Scene();
    for (const [time, reais] of [["09:10", -10], ["09:20", -10], ["09:30", 5], ["09:40", -10], ["09:50", -10], ["10:00", -10], ["10:10", 99]] as const) s.play("engolfo-manha", time, reais);
    s.signal("varrida-queda", "10:20");
    s.team.tick();
    expect(s.did()).toEqual([5, 5, 5, 5, 5, 5, "3 stops seguidos", 5]);
    expect(s.bee("engolfo-manha").stopped).toBe("3 stops seguidos");
  });

  it("a restart finds the same accounts, with their open positions", () => {
    const s = new Scene();
    const x = s.signal("engolfo-manha", "09:30");
    s.team.tick();
    const before = s.team.view();
    s.team = s.engine();
    s.team.tick();
    expect(s.team.view()).toEqual(before);
    s.end(x, 40);
    s.team = s.engine();
    s.team.tick();
    expect(s.team.view()).toMatchObject({ balance: 200, trades: 1, wins: 1 });
    expect(s.bee("engolfo-manha").position).toBeNull();
  });

  it("the team's balance is the sum of its bees, without the rehearsals and what had no data", () => {
    const s = new Scene();
    s.born = dollar();
    s.now = b3Time("2026-12-29", "09:00");
    s.team = s.engine();
    s.play("engolfo-manha", "10:00", 140, {}, "2026-12-29");
    s.play("engolfo-manha", "10:00", 20);
    s.play("engolfo-manha", "10:10", 0, {}, DAY, "sem dados");
    s.play("ifr2-topo~s2", "11:00", 90);
    s.play("engolfo-manha", "10:00", -6, {}, NEXT);
    s.play("engolfo-manha", "10:10", -4, {}, NEXT);
    const v = s.team.view();
    expect(v).toMatchObject({ balance: 500, trades: 4, wins: 2, fall: 50, best: 550, worst: -50, sessions: 2, reached: 1, today: -50, rehearsal: { balance: 700, trades: 1 } });
    expect(v.bees.filter((b) => !b.training).reduce((a, b) => a + b.account.balance, 0)).toBe(500);
    expect(s.bee("engolfo-manha")).toMatchObject({ account: { balance: 50, trades: 3, wins: 1, fall: 50 }, rehearsal: { balance: 700, trades: 1 } });
  });

  it("shows each trade in points, gross reais and net, with its contracts", () => {
    const s = new Scene();
    s.play("engolfo-manha", "09:30", 19.5);
    expect(s.bee("engolfo-manha").last).toMatchObject([{ side: 1, contracts: 5, entry: 130000, result: { price: 130100, points: 100, gross: 100, reais: 97.5, why: "alvo" }, skipped: null }]);
  });

  it("an older decision, without contracts, was of one", () => {
    const s = new Scene();
    const x = s.signal("engolfo-manha", "09:30");
    s.live.decide(x, { at: s.now, taken: true, why: null } as never);
    s.end(x, 40);
    s.team.tick();
    expect(s.team.view()).toMatchObject({ balance: 40 });
  });

  it("retires for good a rule that fell more than its limit a contract, by the night's numbers first", () => {
    const s = new Scene();
    const limit = FROZEN.rules.find((r) => r.method === "recuo-dia-estreito")!.fall;
    const night = (date: string, reais: number): DiaryDay => ({ asset: "WIN", date, state: "ok", example: false, joined: true, source: "negocios", skippedCost: 0, reactions: null, entries: [{ method: "recuo-dia-estreito", signalAt: b3Time(date, "11:30"), trade: { reais }, reais2x: 0, markers: {} }] as never });
    // The screen saw a gain where the night found the loss.
    s.play("recuo-dia-estreito", "11:30", 500);
    s.days = [night("2027-01-04", 100), night(DAY, -limit)];
    s.team = s.engine();
    s.team.tick();
    expect(s.bee("recuo-dia-estreito").retired).toBeNull();
    s.days[1] = night(DAY, -limit - 1);
    s.signal("recuo-dia-estreito", "11:30", {}, NEXT);
    s.team.tick();
    expect(s.live.decisions().at(-1)).toMatchObject({ date: NEXT, taken: false, why: "regra aposentada" });
    expect(s.bee("recuo-dia-estreito").retired).toEqual({ date: NEXT, fall: limit + 1 });
    s.days = [];
    s.team = s.engine();
    s.team.tick();
    expect(s.bee("recuo-dia-estreito").retired).not.toBeNull();
  });

  it("those that the owner retired are shown so, and go in no more", () => {
    const s = new Scene();
    expect(s.bee("macd-contra")).toMatchObject({ training: true, retired: { date: "2026-12-30", fall: null } });
    s.signal("estocastico-topo", "10:00");
    s.team.tick();
    expect(s.did()).toEqual(["regra aposentada"]);
    expect(s.team.working()).toEqual(["recuo-dia-estreito", "engolfo-manha", "varrida-queda"]);
  });

  it("December does not retire a rule", () => {
    const s = new Scene();
    s.days = [{ asset: "WIN", date: "2026-12-22", state: "ok", entries: [{ method: "recuo-dia-estreito", signalAt: 0, trade: { reais: -9999 } }] } as never];
    s.team = s.engine();
    s.team.tick();
    expect(s.team.view().bees.every((b) => b.retired === null || b.retired.fall === null)).toBe(true);
  });

  it("does not go in when it cannot write, says so, and does not throw", () => {
    const s = new Scene();
    s.signal("engolfo-manha", "09:30");
    const real = s.live.decide.bind(s.live);
    s.live.decide = () => { throw new Error("disk full"); };
    expect(s.team.tick()).toBe(false);
    expect(s.team.view()).toMatchObject({ error: expect.stringContaining("gravar") });
    expect(s.bee("engolfo-manha").position).toBeNull();
    s.live.decide = real;
    s.team.tick();
    expect(s.team.view()).toMatchObject({ error: null });
    expect(s.bee("engolfo-manha").position).not.toBeNull();
  });

  it("what was decided cannot be changed", () => {
    const s = new Scene();
    const x = s.signal("engolfo-manha", "09:30");
    s.team.tick();
    expect(s.live.decide(x, { at: 0, taken: false, why: "outro", contracts: 0 })).toBe(false);
    expect(s.live.decisions()).toMatchObject([{ taken: true }]);
  });
});
