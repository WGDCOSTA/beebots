import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import type { ReaderStatus } from "../src/b3/ingest.js";
import { B3Market } from "../src/b3/market.js";
import { fromBars } from "../src/b3/scalp/candles.js";
import { ACTIVE, FROZEN, type Rule } from "../src/b3/scalp/frozen.js";
import { LiveStore } from "../src/b3/scalp/live-store.js";
import { checkLive, LiveSignals } from "../src/b3/scalp/live.js";
import { DiaryStore } from "../src/b3/scalp/diary-store.js";
import { Days, updateDiary } from "../src/b3/scalp/diary.js";
import { reasonOf } from "../src/b3/scalp/reasons.js";
import { METHODS } from "../src/b3/scalp/setups.js";
import { simulate } from "../src/b3/scalp/sim.js";
import { pack } from "../src/b3/scalp/trades.js";
import { SignalNotices } from "../src/b3/phone.js";
import type { TeamView } from "../src/b3/scalp/team.js";
import { B3Store } from "../src/b3/store.js";
import type { Bar } from "../src/b3/types.js";
import { BEFORE, minutes, ticks } from "./b3-scalp-walk.js";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });
const MIN = 60_000;
const FIVE = 5 * MIN;
const OK: ReaderStatus = { mt5: "ok", clockSkewMs: 0, version: "1" };

interface Wanted { method: string; at: number; side: 1 | -1; out: number; why: string }
/** What the lab's simulator does with the minutes of each day. */
const wanted = new Map<string, Wanted[]>();
beforeAll(() => {
  const all = ACTIVE.filter((r) => r.asset === "WIN").flatMap((r) => {
    const days = BEFORE.map((d) => { const t = ticks("WIN", d); return fromBars(t.symbol, d, minutes(t), "WIN", r.minutes); });
    return simulate(METHODS.find((m) => m.id === r.method)!, days, r.target).trades.map((t) => ({ date: t.date, method: r.method as string, at: t.in, side: t.side, out: t.out, why: t.why as string }));
  });
  for (const d of BEFORE) wanted.set(d, all.filter((x) => x.date === d).sort((a, b) => a.at - b.at || a.method.localeCompare(b.method)));
});

/** The mini index alone, in a day that follows `BEFORE`'s earlier ones. */
class Scene {
  dir = mkdtempSync(join(tmpdir(), "live-"));
  store = new B3Store(":memory:");
  file = join(this.dir, "sinais.sqlite");
  live = new LiveStore(this.file);
  now: number;
  market: B3Market;
  signals: LiveSignals;
  bars: Bar[];
  said: string[] = [];
  symbol: string;
  constructor(readonly date: string, { past = BEFORE.filter((d) => d < date), active = "" } = {}) {
    mkdirSync(join(this.dir, "negocios"));
    for (const d of past) { const t = ticks("WIN", d); writeFileSync(join(this.dir, "negocios", `${t.symbol}_${d}.gz`), pack(t)); }
    const t = ticks("WIN", date);
    this.bars = minutes(t);
    this.symbol = active || t.symbol;
    this.store.setActive(date, "WIN", this.symbol);
    this.now = b3Time(date, "08:55");
    this.market = new B3Market(this.store, () => this.now);
    this.signals = this.engine();
  }
  engine = () => new LiveSignals({ dir: this.dir, store: this.store, market: this.market, live: this.live, born: () => this.born, now: () => this.now, log: (s) => this.said.push(s) });
  born: Rule[] = [];
  restart() { this.market = new B3Market(this.store, () => this.now); this.signals = this.engine(); }
  /** The price now, or `last`, one tick between the sides. */
  quote(last?: number) {
    const p = last ?? this.bars.findLast((b) => b.ts <= this.now)?.c ?? this.bars[0]!.o;
    this.market.apply({ duplicate: false, tape: null, rejected: 0, status: OK, quotes: [{ symbol: this.symbol, ts: this.now, bid: p, ask: p + 5, last: p, volume: 1 }] }, this.now);
  }
  /** Every minute closed by now. */
  feed(until = this.now) { this.store.upsertBars(this.symbol, this.bars.filter((b) => b.ts + MIN <= until)); }
  at(ts: number, { quote = true, feed = true, price = undefined as number | undefined } = {}) {
    this.now = ts;
    if (feed) this.feed();
    if (quote) this.quote(price);
    this.signals.tick();
  }
  rule = (method: string) => this.signals.view().rules.find((r) => r.method === method)!;
  kept = () => this.live.signals(this.date);
}
/** A signal that has a day of its own to look at: the first of its rule, in a session with enough past. */
const pick = (keep: (w: Wanted) => boolean = () => true) => {
  for (const d of BEFORE.slice(6)) for (const w of wanted.get(d)!) if (keep(w)) return { date: d, w };
  throw new Error("no signal");
};

const s0 = (method: string) => FROZEN.rules.find((r) => r.method === method)!;

describe("live signals", () => {
  it("a rule born from another gives its own signals, when its parent does and its condition allows", async () => {
    const date = BEFORE.slice(6).find((d) => wanted.get(d)!.length)!;
    const first = wanted.get(date)![0]!;
    const hour = Math.floor((first.at - b3Time(date, "00:00")) / 3_600_000);
    const s = new Scene(date);
    const born = (code: string): Rule => ({ ...s0(first.method), method: `${first.method}~${code}`, watch: false });
    s.born = [born(`h${hour}-${hour + 1}`), born(`h${hour + 1}-${hour + 2}`)];
    s.restart();
    await s.signals.ready();
    s.at(first.at + 1000);
    const at = (r: Rule) => s.kept().filter((x) => x.method === r.method && x.signalAt === first.at).length;
    expect(s.born.map(at)).toEqual([1, 0]);
    expect(s.rule(s.born[0]!.method)).toMatchObject({ watch: false, signal: { signalAt: first.at, late: false } });
  });

  it("minute by minute, are the simulator's, each one on time and written once", async () => {
    let n = 0;
    for (const date of BEFORE.slice(7)) {
      const s = new Scene(date);
      await s.signals.ready();
      for (let t = b3Time(date, "09:00") + 1500; t < b3Time(date, "18:30"); t += MIN) s.at(t);
      expect(s.kept().map((x) => ({ method: x.method, at: x.signalAt, side: x.side })).sort((a, b) => a.at - b.at || a.method.localeCompare(b.method))).toEqual(wanted.get(date)!.map(({ method, at, side }) => ({ method, at, side })));
      expect(s.kept().every((x) => !x.late && x.shownAt - x.signalAt === 1500 && x.entry !== null)).toBe(true);
      expect(s.kept().every((x) => s.live.result(x))).toBe(true);
      n += s.kept().length;
    }
    expect(n).toBeGreaterThan(5);
  });

  it("tells the rule of the night the dollar's earlier days, and its quote only when it is good", async () => {
    const date = BEFORE.at(-1)!;
    const s = new Scene(date);
    const past = BEFORE.filter((d) => d < date).map((d) => ({ d, t: ticks("WDO", d) }));
    for (const { d, t } of past) writeFileSync(join(s.dir, "negocios", `${t.symbol}_${d}.gz`), pack(t));
    s.restart();
    await s.signals.ready();
    const same = past.filter(({ t }) => t.symbol === ticks("WDO", date).symbol).map(({ t }) => minutes(t)).map((bars) => Math.log(Math.max(...bars.map((b) => b.h)) / Math.min(...bars.map((b) => b.l))));
    const { symbol, ranges, quote } = s.signals.dollar();
    expect(symbol).toBe(ticks("WDO", date).symbol);
    expect(ranges.length).toBeGreaterThanOrEqual(same.length);
    expect(same.length).toBeGreaterThan(2);
    same.forEach((x, i) => expect(ranges.at(i - same.length)).toBeCloseTo(x, 6));
    expect(quote).toBeNull();
    s.store.setActive(date, "WDO", symbol);
    s.now = b3Time(date, "09:05");
    s.market.apply({ duplicate: false, tape: null, rejected: 0, status: OK, quotes: [{ symbol, ts: s.now, bid: 5500, ask: 5500.5, last: 5500, volume: 1 }] }, s.now);
    expect(s.signals.dollar().quote).toEqual({ bid: 5500, ask: 5500.5 });
    s.now += 30_000;
    expect(s.signals.dollar().quote).toBeNull();
  });

  it("knows where the mini index closed on the eve, and its quote only when it is good", async () => {
    const date = BEFORE.at(-1)!;
    const eve = ticks("WIN", BEFORE.at(-2)!);
    const s = new Scene(date);
    expect(s.signals.index()).toEqual({ quote: null, close: null });
    await s.signals.ready();
    expect(eve.symbol).toBe(s.symbol);
    expect(s.signals.index()).toEqual({ quote: null, close: minutes(eve).at(-1)!.c });
    s.now = b3Time(date, "09:05");
    s.quote(180_000);
    expect(s.signals.index().quote).toEqual({ bid: 180_000, ask: 180_005 });
  });

  it("shows what it costs and gives, in reais, fees paid", async () => {
    const { date, w } = pick();
    const s = new Scene(date);
    await s.signals.ready();
    s.at(w.at - 30_000);
    expect(s.rule(w.method).signal).toBeNull();
    s.at(w.at + 1500);
    const { signal } = s.rule(w.method);
    const close = s.bars.find((b) => b.ts === w.at)!.c;
    expect(signal).toMatchObject({ side: w.side, signalAt: w.at, shownAt: w.at + 1500, late: false, invite: true, entry: w.side > 0 ? close + 5 : close, result: null });
    expect(signal!.atStop).toBeCloseTo((signal!.stop - signal!.entry!) * w.side * 0.2 - 0.5 - 1);
    if (signal!.target !== null) expect(signal!.atTarget).toBeCloseTo((signal!.target - signal!.entry!) * w.side * 0.2 - 0.5);
    expect(signal!.why.length).toBeGreaterThan(20);
    const lost = Math.abs(signal!.entry! - signal!.stop);
    expect(signal!.stopPoints).toBe(-lost);
    if (signal!.target !== null) expect(signal!.targetPoints).toBe(Math.abs(signal!.target - signal!.entry!));
    for (const x of [signal!.entry!, signal!.stop, signal!.target ?? 0]) expect(x % 5).toBe(0);
  });

  it("tells the phone once, on the second the rule decides", async () => {
    const { date, w } = pick((x) => !s0(x.method).watch);
    const s = new Scene(date);
    await s.signals.ready();
    const sent: string[] = [];
    const notices = new SignalNotices((n) => void sent.push(n.title));
    for (const t of [w.at - 30_000, w.at + 1500, w.at + 2500]) {
      s.at(t);
      notices.tick(s.signals.view(), { bees: [] } as unknown as TeamView);
    }
    expect(sent.filter((x) => x.includes(s.rule(w.method).name))).toEqual([expect.stringMatching(w.side > 0 ? /^▲ COMPRA · WIN/ : /^▼ VENDA · WIN/)]);
  });

  it("invites for a minute, while the price is near", async () => {
    const { date, w } = pick((x) => x.out > x.at + FIVE);
    const s = new Scene(date);
    await s.signals.ready();
    s.at(w.at + 1500);
    const { entry, stop } = s.rule(w.method).signal!;
    const away = Math.ceil((Math.abs(entry! - stop) * 0.3) / 5) * 5;
    s.at(w.at + 4000, { price: entry! + w.side * away });
    expect(s.rule(w.method).signal!.invite).toBe(false);
    s.at(w.at + 6000, { price: entry! });
    expect(s.rule(w.method).signal!.invite).toBe(false); // it does not come back
    s.restart();
    await s.signals.ready();
    s.at(w.at + 62_000, { price: entry! });
    expect(s.rule(w.method).signal).toMatchObject({ invite: false, result: null });
  });

  it("without a trusted quote there is no invitation: what is found later is late", async () => {
    const { date, w } = pick();
    const s = new Scene(date);
    await s.signals.ready();
    s.at(w.at - 60_000);
    s.at(w.at + 1500, { quote: false });
    expect(s.signals.view().assets[0]).toMatchObject({ asset: "WIN", gray: "Leitor parado" });
    s.at(w.at + 20_000);
    expect(s.signals.view().assets[0]!.gray).toBeNull();
    expect(s.kept()).toEqual([expect.objectContaining({ method: w.method, signalAt: w.at, late: true, entry: null })]);
    expect(s.rule(w.method).signal).toMatchObject({ late: true, invite: false });
  });

  it("waits for the last minute of the candle", async () => {
    const { date, w } = pick();
    const s = new Scene(date);
    await s.signals.ready();
    s.now = w.at + 1500;
    s.feed(w.at - 1000);
    s.at(s.now, { feed: false });
    expect(s.kept()).toEqual([]);
    s.at(w.at + 4000);
    expect(s.kept()).toMatchObject([{ method: w.method, late: false }]);
  });

  it("what was shown stays, even when the candles change", async () => {
    const { date, w } = pick();
    const s = new Scene(date);
    await s.signals.ready();
    s.at(w.at + 1500);
    const before = s.kept();
    const last = s.bars.find((b) => b.ts === w.at - MIN)!;
    s.store.upsertBars(s.symbol, [{ ...last, c: last.o, h: last.o, l: last.o }]);
    s.at(w.at + 3000, { feed: false });
    expect(s.kept().slice(0, 1)).toEqual(before);
    const db = new DatabaseSync(s.file);
    for (const sql of ["DELETE FROM live_signals", "UPDATE live_signals SET body = ''"]) expect(() => db.exec(sql)).toThrow(/diário/);
    db.close();
  });

  it("after being off, finds the stop in the minutes that it did not see", async () => {
    const { date, w } = pick((x) => x.why === "stop" && x.out > x.at + FIVE);
    const s = new Scene(date);
    await s.signals.ready();
    s.at(w.at + 1500);
    s.restart();
    await s.signals.ready();
    s.at(w.out + 10 * MIN);
    const kept = s.kept().find((x) => x.method === w.method)!;
    expect(s.live.result(kept)).toMatchObject({ why: "stop", estimated: true });
    expect(s.rule(w.method).signal!.result).toMatchObject({ why: "stop" });
  });

  it("watched all along, the stop is the bid or the ask", async () => {
    const { date, w } = pick((x) => x.out > x.at + FIVE);
    const s = new Scene(date);
    await s.signals.ready();
    s.at(w.at + 1500);
    const { stop } = s.rule(w.method).signal!;
    s.at(w.at + 3000, { price: w.side > 0 ? stop - 20 : stop + 15 });
    const r = s.live.result(s.kept()[0]!)!;
    expect(r).toMatchObject({ price: stop - 20 * w.side, why: "stop", estimated: false, at: w.at + 3000 });
  });

  it.each(["alvo", "stop"] as const)("a touch between two quotes is seen when its minute closes: %s", async (why) => {
    const { date, w } = pick((x) => x.out > x.at + FIVE && s0(x.method).target === "curto");
    const s = new Scene(date);
    await s.signals.ready();
    for (let t = w.at - 9500; t < w.at + 58_000; t += 2000) s.at(t);
    const { stop, target } = s.rule(w.method).signal!;
    const spike = why === "alvo" ? target! + w.side * 5 : stop;
    const b = s.bars.find((x) => x.ts === w.at)!;
    Object.assign(b, { h: Math.max(b.h, spike), l: Math.min(b.l, spike) });
    expect(s.rule(w.method).signal!.result).toBeNull();
    for (let t = w.at + 58_500; t < w.at + 64_000; t += 2000) s.at(t);
    expect(s.rule(w.method).signal!.result).toMatchObject({ why, estimated: false, price: why === "alvo" ? target : stop - w.side * 5 });
  });

  it("explains every rule, for both sides", () => {
    for (const r of FROZEN.rules) expect(reasonOf(r.method).buy, r.method).not.toBe(reasonOf(r.method).sell);
  });

  it("says why there is no signal", async () => {
    const date = BEFORE[8]!;
    const short = new Scene(date, { past: BEFORE.slice(5, 8) });
    await short.signals.ready();
    short.at(b3Time(date, "10:00") + 1500);
    expect(short.signals.view().assets[0]!.note).toMatch(/precisam de 5 pregões seguidos/);
    const hole = new Scene(date, { past: BEFORE.slice(0, 7) });
    await hole.signals.ready();
    expect(hole.signals.view().assets[0]!.note).toMatch(/Falta o pregão de/);
    const other = new Scene(date, { active: "WINJ27" });
    await other.signals.ready();
    other.at(b3Time(date, "10:00") + 1500);
    expect(other.signals.view().assets[0]!.note).toMatch(/WINJ27/);
    const gap = new Scene(date);
    await gap.signals.ready();
    gap.bars = gap.bars.filter((b) => b.ts < b3Time(date, "10:00") || b.ts >= b3Time(date, "10:20"));
    gap.at(b3Time(date, "11:00") + 1500);
    expect(gap.signals.view().assets[0]!.note).toMatch(/Faltam 20 minutos/);
    expect(gap.kept()).toEqual([]);
  });

  it("looks again for a missing session, and only for that one", async () => {
    const date = BEFORE[8]!;
    const s = new Scene(date, { past: BEFORE.slice(0, 7) });
    await s.signals.ready();
    const full = vi.spyOn(Days.prototype, "full");
    const t = ticks("WIN", BEFORE[7]!);
    writeFileSync(join(s.dir, "negocios", `${t.symbol}_${BEFORE[7]}.gz`), pack(t));
    s.at(b3Time(date, "09:10") + 1500);
    await s.signals.ready();
    s.at(b3Time(date, "09:10") + 3000);
    expect(s.signals.view().assets[0]!.note).toBeNull();
    expect(full.mock.calls.filter(([, d]) => BEFORE.slice(0, 7).includes(d))).toEqual([["WDO", expect.any(String)], ["WDO", expect.any(String)], ["WDO", expect.any(String)], ["WDO", expect.any(String)], ["WDO", expect.any(String)], ["WDO", expect.any(String)], ["WDO", expect.any(String)]]);
    full.mockRestore();
  });

  it("does not confirm what it could not write", async () => {
    const { date, w } = pick();
    const s = new Scene(date);
    await s.signals.ready();
    const add = vi.spyOn(s.live, "add").mockImplementation(() => { throw new Error("disk full"); });
    expect(() => s.at(w.at + 1500)).not.toThrow();
    expect(s.rule(w.method).signal).toBeNull();
    expect(s.signals.view().error).toMatch(/gravar/);
    add.mockRestore();
    s.at(w.at + 2500);
    expect(s.rule(w.method).signal).toMatchObject({ late: false });
    expect(s.signals.view().error).toBeNull();
  });

  it("is compared with the diary at night", async () => {
    const { date, w } = pick();
    const s = new Scene(date);
    await s.signals.ready();
    s.at(w.at + 1500);
    for (let t = w.at + MIN + 1500; t < b3Time(date, "18:20"); t += MIN) s.at(t);
    const t = ticks("WIN", date);
    writeFileSync(join(s.dir, "negocios", `${t.symbol}_${date}.gz`), pack(t));
    const diary = new DiaryStore(":memory:");
    updateDiary({ dir: s.dir, store: diary, candles: null, now: b3Time("2026-12-31", "22:00"), log: () => {} });
    const all = checkLive(diary.days(), s.live)!;
    expect(all).toMatchObject({ sessions: 1 });
    expect(all.same).toBeGreaterThan(0);
    expect(all.same + all.differences.filter((x) => x.where === "só à noite").length).toBe(diary.days().find((d) => d.date === date && d.asset === "WIN")!.entries.length);
    expect(all.differences.every((x) => x.reason.length > 10)).toBe(true);
    expect(checkLive([], s.live)).toBeNull();
  });
});
