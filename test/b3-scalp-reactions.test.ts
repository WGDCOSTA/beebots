import { describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { fromTicks, type Day } from "../src/b3/scalp/candles.js";
import type { Flow, Step, Sweep } from "../src/b3/scalp/flow.js";
import { KINDS, reactions, type Reaction } from "../src/b3/scalp/reactions.js";

const DATE = "2026-12-22";
const OPEN = b3Time(DATE, "09:00");
const N = 3390; // 9:00 to 18:25
const clock = (time: string) => (b3Time(DATE, time) - OPEN) / 10_000;
/** One price and one balance for each ten seconds. The quiet market goes one tick up and down, and trades as little. */
interface Play { price: number[]; net: number[]; broker?: number; sweeps?: Sweep[] }
const quiet = (): Play => ({
  price: Array.from({ length: N }, (_, i) => 100000 + 10 * (Math.floor(i / 30) % 2)),
  net: Array.from({ length: N }, (_, i) => (i % 2 ? 1 : -1) * (1 + (i % 3))),
});
function build(p: Play, until = N): { day: Day; flow: Flow } {
  const n = Math.min(until, N);
  const ts = Float64Array.from({ length: n }, (_, i) => OPEN + i * 10_000 + 5_000);
  const steps = Array.from({ length: n }, (_, i): Step => ({ at: OPEN + i * 10_000, broker: p.broker ?? 93, buyHit: Math.max(p.net[i]!, 0), sellHit: Math.max(-p.net[i]!, 0), buyRest: 0, sellRest: 0, orders: 1, bigBuy: 0, bigSell: 0 }));
  return {
    day: fromTicks({ symbol: "WING27", date: DATE, ts, price: Float64Array.from(p.price.slice(0, n)), vol: new Float64Array(n).fill(1) }, "WIN", 5),
    flow: { symbol: "WING27", date: DATE, sure: 1, steps, sweeps: (p.sweeps ?? []).filter((s) => s.ts < OPEN + n * 10_000) },
  };
}
const play = (p: Play, until = N) => { const { day, flow } = build(p, until); return reactions(day, flow); };
const of = (all: Reaction[], kind: Reaction["kind"]) => all.filter((r) => r.kind === kind);
/** From step `i`, `n` steps with this balance and this move of price in each; the price stays there afterwards. */
function push(p: Play, i: number, n: number, net: number, move: number): Play {
  for (let k = i; k < N; k++) {
    p.price[k]! += move * Math.min(k - i + 1, n);
    if (k < i + n) p.net[k] = net;
  }
  return p;
}
const AT = clock("12:00");

describe("reactions to who hits", () => {
  it("a quiet day has none", () => {
    expect(play({ ...quiet(), net: quiet().net.map(() => 0) })).toEqual([]);
  });

  it("impulso: a strong balance that takes the price along", () => {
    const r = of(play(push(quiet(), AT, 30, 100, 10)), "impulso");
    expect(r[0]!.side).toBe(1);
    // Strong only once it is under way, and never an impulse without it.
    expect(r.every((x) => x.at > OPEN + AT * 10_000 && x.at <= OPEN + (AT + 60) * 10_000)).toBe(true);
    expect(of(play(push(quiet(), AT, 30, -100, -10)), "impulso")[0]!.side).toBe(-1);
  });
  it("absorcao: a strong balance and a price that stays", () => {
    const r = play(push(quiet(), AT, 30, 100, 0));
    expect(of(r, "absorcao").some((x) => x.side === -1 && x.at > OPEN + AT * 10_000 && x.at <= OPEN + (AT + 60) * 10_000)).toBe(true);
    expect(of(r, "impulso")).toEqual([]);
  });
  it("absorcao-extremo: buyers hit at the top of half an hour, and the last minute gives nothing", () => {
    const p = push(quiet(), AT, 20, 100, 20);
    for (let k = AT + 20; k < AT + 40; k++) p.net[k] = 100;
    // Flat after the push, whatever the quiet market did.
    for (let k = AT + 18; k < N; k++) p.price[k] = 100400;
    const r = of(play(p), "absorcao-extremo").filter((x) => x.side === -1 && x.at <= OPEN + (AT + 60) * 10_000 && x.at > OPEN + AT * 10_000);
    expect(r[0]).toMatchObject({ side: -1, price: 100400 });
    // The same in the middle of the range is not one.
    const middle = push(quiet(), AT, 20, 100, 10);
    middle.price[AT - 60] = 101000;
    for (let k = AT + 20; k < AT + 40; k++) middle.net[k] = 100;
    expect(of(play(middle), "absorcao-extremo").filter((x) => x.side === -1 && x.at > OPEN + AT * 10_000 && x.at <= OPEN + (AT + 60) * 10_000)).toEqual([]);
  });
  it("exaustao: after an impulse, the last minute hits the other way", () => {
    const p = push(quiet(), AT, 30, 100, 10);
    for (let k = AT + 30; k < AT + 36; k++) p.net[k] = -20;
    const r = of(play(p), "exaustao");
    expect(r[0]).toMatchObject({ side: -1 });
    // The impulse alone, with no one hitting back, is not one.
    const alone = push(quiet(), AT, 30, 100, 10);
    for (let k = AT + 30; k < N; k++) alone.net[k] = 1;
    expect(of(play(alone), "exaustao")).toEqual([]);
  });
  it("divergencia: a new top with the balance far behind its own", () => {
    const p = push(quiet(), AT, 30, 100, 10);
    for (let k = AT + 30; k < AT + 90; k++) p.net[k] = -40;
    p.price[AT + 85] = 101000;
    const r = of(play(p), "divergencia").filter((x) => x.at === OPEN + (AT + 86) * 10_000);
    expect(r).toMatchObject([{ side: -1, price: 101000 }]);
  });
  it("varrida: with the side that swept", () => {
    const p = { ...quiet(), sweeps: [{ ts: OPEN + AT * 10_000 + 1, broker: 8, side: -1 as const, q: 50, from: 100, to: 60 }] };
    expect(of(play(p), "varrida")).toMatchObject([{ side: -1, at: OPEN + (AT + 1) * 10_000 }]);
  });
  it("ondas: against the retail brokers, with UBS", () => {
    for (const broker of [3, 85, 4090]) expect(of(play({ ...push(quiet(), AT, 30, 100, 0), broker }), "onda-xp-btg-toro").find((x) => x.at > OPEN + AT * 10_000)!.side).toBe(-1);
    expect(of(play({ ...push(quiet(), AT, 30, 100, 0), broker: 8 }), "onda-ubs").find((x) => x.at > OPEN + AT * 10_000)!.side).toBe(1);
    expect(of(play(push(quiet(), AT, 30, 100, 0)), "onda-ubs")).toEqual([]);
  });

  const sweepAt = (time: string): Sweep => ({ ts: b3Time(DATE, time), broker: 8, side: 1, q: 1, from: 0, to: 30 });
  it("once in five minutes, for each kind", () => {
    const at = of(play({ ...quiet(), sweeps: ["12:00", "12:02", "12:04", "12:05", "12:11"].map(sweepAt) }), "varrida").map((r) => (r.at - OPEN) / 10_000 - 1);
    expect(at).toEqual([clock("12:00"), clock("12:05"), clock("12:11")]);
  });
  it("not before 9:30 nor after 17:30", () => {
    const r = of(play({ ...quiet(), sweeps: ["09:20", "09:30", "17:29", "17:31"].map(sweepAt) }), "varrida");
    expect(r.map((x) => (x.at - OPEN) / 10_000 - 1)).toEqual([clock("09:30"), clock("17:29")]);
  });

  it("tells what price did afterwards, from the next step on", () => {
    const p = quiet();
    p.price = p.price.map(() => 100000);
    const i = AT;
    p.price[i + 1] = 100010; // where it starts to count
    for (let k = i + 2; k < N; k++) p.price[k] = 100000 - 5 * Math.min(k - i, 100);
    const [r] = of(play({ ...p, sweeps: [{ ...sweepAt("12:00"), side: -1 }] }), "varrida");
    expect(r!.price).toBe(100000);
    expect(r!.after).toEqual({ 1: 10 + 35, 5: 10 + 155, 15: 10 + 455, 30: 10 + 500 });
  });
  it("does not know what comes after the close", () => {
    const short: Play = { ...quiet(), sweeps: [sweepAt("17:29")] };
    const { day, flow } = build(short);
    const [r] = of(reactions({ ...day, closeMs: b3Time(DATE, "17:40") }, flow), "varrida");
    expect(Object.entries(r!.after).filter(([, v]) => v === null).map(([k]) => k)).toEqual(["15", "30"]);
  });

  it("cutting the future changes nothing already said", () => {
    let x = 11;
    const n = (k: number) => (x = (x * 48271) % 2147483647) % k;
    let at = 100000;
    const net = Array.from({ length: N }, () => n(201) - 100);
    const p: Play = { price: net.map((v) => (at += 5 * (n(7) - 3) + 5 * Math.round(v / 30))), net, broker: 8, sweeps: Array.from({ length: 40 }, (_, i) => ({ ...sweepAt("09:00"), ts: OPEN + (i * 80 + n(80)) * 10_000 })) };
    const until = clock("14:00");
    const plain = (r: Reaction[]) => r.map(({ kind, at: when, side, price }) => ({ kind, when, side, price }));
    const whole = play(p);
    const before = (r: Reaction[]) => plain(r.filter((x) => x.at <= OPEN + until * 10_000));
    expect(before(play(p, until))).toEqual(before(whole));
    expect(new Set(whole.map((r) => r.kind)).size).toBe(KINDS.length - 1); // one broker cannot be both waves
  });
});
