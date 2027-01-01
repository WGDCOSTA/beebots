import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { BLOCKS, saysOf } from "../src/b3/flex/blocks.js";
import { BLANK, build, copyOf, learnIt, piecesNow, RECIPE, targetOf, type Recipe } from "../src/b3/flex/recipe.js";
import { flexStats } from "../src/b3/flex/stats.js";
import { neighbours, tryOut, verdictOf, type Trial } from "../src/b3/flex/trial.js";
import { WorkshopStore } from "../src/b3/flex/workshop-store.js";
import { Workshop } from "../src/b3/flex/workshop.js";
import type { Deal } from "../src/b3/fx-metrics.js";
import { B3Market } from "../src/b3/market.js";
import { fromBars, fromTicks, type Day } from "../src/b3/scalp/candles.js";
import { methodOf } from "../src/b3/scalp/change.js";
import { FROZEN } from "../src/b3/scalp/frozen.js";
import type { Stats } from "../src/b3/scalp/judge.js";
import { LiveStore } from "../src/b3/scalp/live-store.js";
import { LiveSignals } from "../src/b3/scalp/live.js";
import { reasonOf } from "../src/b3/scalp/reasons.js";
import { COST, simulate, simulateDay } from "../src/b3/scalp/sim.js";
import { Team } from "../src/b3/scalp/team.js";
import { pack } from "../src/b3/scalp/trades.js";
import { B3Store } from "../src/b3/store.js";
import { BEFORE, minutes, ticks } from "./b3-scalp-walk.js";

vi.setConfig({ testTimeout: 60_000 });
const rule = (method: string) => FROZEN.rules.find((r) => r.method === method)!;
const daysOf = (asset: "WIN" | "WDO", size: 1 | 2 | 5): Day[] => BEFORE.map((d) => fromTicks(ticks(asset, d), asset, size));
const upsideDown = (d: Day): Day => ({ ...d, price: d.price.map((p) => 400_000 - p), candles: d.candles.map((c) => ({ ...c, o: 400_000 - c.o, h: 400_000 - c.l, l: 400_000 - c.h, c: 400_000 - c.c, vwap: 400_000 - c.vwap })) });
const own = (x: Partial<Recipe>): Recipe => RECIPE.parse({ ...BLANK, filters: [], ...x });

describe("a strategy of the owner's", () => {
  it("copied from a bee, untouched, trades exactly as the bee does", () => {
    let trades = 0;
    for (const r of FROZEN.rules) {
      const copy = RECIPE.parse(copyOf(r, "Cópia"));
      const days = daysOf(r.asset, r.minutes);
      const bee = simulate(methodOf(r.method), days, r.target);
      expect(targetOf(copy)).toBe(r.target);
      expect(simulate(build("x", copy), days, r.target).trades).toEqual(bee.trades);
      trades += bee.trades.length;
    }
    expect(trades).toBeGreaterThan(100);
  });

  it("only takes away from a copy with a filter, an hour or a side, and moves the stop by what was asked", () => {
    const r = rule("vwap-2dp");
    const days = daysOf("WDO", r.minutes);
    const run = (x: Partial<Recipe>) => simulate(build("x", RECIPE.parse({ ...copyOf(r, "Cópia"), ...x })), days, r.target);
    const [all, buys, early] = [run({}), run({ side: "compra" }), run({ until: 12 })];
    expect(buys.trades.length).toBeGreaterThan(0);
    expect(buys.trades.length).toBeLessThan(all.trades.length);
    expect(buys.trades.every((t) => t.side > 0)).toBe(true);
    // Filled a second after the close that decides, which may be that of 11:59:59.
    expect(early.trades.every((t) => t.in < b3Time(t.date, "12:00") + 60_000)).toBe(true);
    const [first, wide] = [all, run({ stop: { kind: "regra", n: 2 } })].map((x) => x.orders[0]!.order);
    const entry = all.trades[0]!.entry - 2 * COST.WDO.tick * all.trades[0]!.side;
    expect(Math.abs(entry - wide!.stop) / Math.abs(entry - first!.stop)).toBeCloseTo(2, 0);
    expect(wide!.target).toEqual(first!.target);
  });

  it("each trigger sells where it would buy on the chart upside down", () => {
    const days = daysOf("WIN", 5);
    const seen = new Set<string>();
    for (const b of BLOCKS.filter((x) => x.kind === "gatilho")) {
      const m = build("x", own({ trigger: { id: b.id, n: b.knob?.start ?? null }, from: 9, until: 18 }));
      const [up, down] = [simulate(m, days, "curto").orders, simulate(m, days.map(upsideDown), "curto").orders];
      expect(down.map((o) => [o.at, -o.order.side])).toEqual(up.map((o) => [o.at, o.order.side]));
      if (up.length) seen.add(b.id);
    }
    // The walk of the test is too short for a few of them.
    expect(seen.size).toBeGreaterThanOrEqual(9);
  });

  it("each filter leaves some moments out and lets others in", () => {
    const days = daysOf("WIN", 5);
    const n = (filters: Recipe["filters"]) => simulate(build("x", own({ trigger: { id: "sequencia", n: 2 }, filters, most: 20, stop: { kind: "candles", n: 3 } })), days, "curto").trades.length;
    const all = n([]);
    const by = BLOCKS.filter((b) => b.kind === "filtro").map((b) => [b.id, n([{ id: b.id, n: b.knob?.start ?? null }])] as const);
    expect(by.filter(([, k]) => k === all).map(([id]) => id)).toEqual([]);
    expect(by.filter(([, k]) => k > 0).length).toBeGreaterThanOrEqual(by.length - 3);
  });

  it("puts the stop and the target where it was told", () => {
    const day = daysOf("WIN", 5);
    const orders = (x: Partial<Recipe>) => simulate(build("x", own({ trigger: { id: "sequencia", n: 2 }, ...x })), day, "curto").orders;
    for (const { at, order } of orders({ stop: { kind: "reais", n: 60 }, exit: { kind: "vezes", n: 3 } })) {
      const c = day.flatMap((d) => d.candles).find((x) => x.end <= at && at < x.end + 5 * 60_000)!;
      expect((c.c - order.stop) * order.side).toBeCloseTo(300);
      expect(order.target).toEqual({ short: 900, long: 900 });
    }
  });

  it("stops for the day after as many trades as it may make", () => {
    const [r, days] = [rule("vwap-2dp"), daysOf("WDO", 2)];
    for (const most of [1, 2, 3]) {
      const { trades } = simulate(build("x", RECIPE.parse({ ...copyOf(r, "Cópia"), most })), days, r.target);
      expect(Math.max(...days.map((d) => trades.filter((t) => t.date === d.date).length))).toBe(most);
    }
  });

  it("never looks at a candle that has not closed: cutting the day later changes nothing before", () => {
    const [eve, day] = daysOf("WIN", 5).slice(-2) as [Day, Day];
    const past = daysOf("WIN", 5).slice(0, -1).flatMap((d) => d.candles);
    expect(eve.date < day.date).toBe(true);
    const cut = day.candles[60]!.end;
    const half = { ...day, candles: day.candles.filter((c) => c.end <= cut), ts: day.ts.filter((t) => t < cut), price: day.price.slice(0, day.ts.filter((t) => t < cut).length) };
    for (const b of BLOCKS) {
      const m = build("x", b.kind === "gatilho" ? own({ trigger: { id: b.id, n: b.knob?.start ?? null } }) : own({ trigger: { id: "sequencia", n: 2 }, filters: [{ id: b.id, n: b.knob?.start ?? null }] }));
      const before = (r: ReturnType<typeof simulateDay>) => r.orders.filter((o) => o.at < cut - 5 * 60_000).map((o) => [o.at, o.order]);
      expect(before(simulateDay(m, half, past, "curto"))).toEqual(before(simulateDay(m, day, past, "curto")));
    }
  });

  it("refuses what is not on the list or out of its range", () => {
    const no = (x: object) => RECIPE.safeParse({ ...BLANK, ...x }).success;
    expect(no({})).toBe(true);
    for (const bad of [
      { trigger: { id: "nada", n: null } }, { trigger: { id: "recuo-media", n: 8 } }, { trigger: { id: "recuo-media", n: null } }, { trigger: { id: "acima-vwap", n: null } }, { trigger: { id: "engolfo", n: 3 } },
      { filters: [{ id: "acima-vwap", n: null }, { id: "acima-vwap", n: null }] }, { filters: [{ id: "engolfo", n: null }] }, { from: 12, until: 12 }, { stop: { kind: "regra", n: 1 } }, { exit: { kind: "regra" } }, { asset: "WDO", minutes: 1 },
      { most: 0 }, { fall: 100_000 }, { exit: { kind: "lucro", n: 7 } }, { trigger: { id: "regra:nada", n: null } }, { trigger: { id: "regra:varrida-abaixo", n: null } }, { surpresa: 1 }, { name: " " },
    ]) expect([bad, no(bad)]).toEqual([bad, false]);
  });

  it("says in words what it does, with the numbers of each side", () => {
    learnIt("minha-901", own({ trigger: { id: "ifr-volta", n: 30 }, filters: [{ id: "media-subindo", n: 21 }], from: 10, until: 15 }));
    expect(reasonOf("minha-901")).toEqual({ buy: "O IFR de 14 estava abaixo de 30 e volta para cima. A média de 21 sobe.", sell: "O IFR de 14 estava acima de 70 e volta para baixo. A média de 21 cai.", from: 10, until: 15 });
    for (const b of BLOCKS) for (const side of ["buy", "sell"] as const) expect(saysOf(b, side, b.knob?.start ?? null)).not.toMatch(/[#@]/);
    expect(() => learnIt("engolfo-manha", BLANK)).toThrow(/regra/);
  });

  it("shows which pieces say yes at the last candle, to each side", () => {
    const [day] = daysOf("WIN", 5).slice(-1);
    const past = daysOf("WIN", 5).slice(0, -1).flatMap((d) => d.candles);
    const got = piecesNow(own({ filters: [{ id: "acima-vwap", n: null }] }), past, day!.candles);
    const last = day!.candles.at(-1)!;
    expect(got.map((p) => p.id)).toEqual(["recuo-media", "acima-vwap"]);
    expect(got[1]).toEqual({ id: "acima-vwap", buy: last.c > last.vwap, sell: last.c < last.vwap });
    expect(piecesNow(BLANK, past, [])).toEqual([]);
  });
});

describe("the test of a strategy", () => {
  const dir = mkdtempSync(join(tmpdir(), "flex-"));
  mkdirSync(join(dir, "negocios"));
  for (const d of BEFORE) writeFileSync(join(dir, "negocios", `${ticks("WIN", d).symbol}_${d}.gz`), pack(ticks("WIN", d)));

  it("gives the same trades as the simulator, with the bee beside its copy", () => {
    const r = rule("vwap-contra");
    const t = tryOut(copyOf(r, "Cópia"), { dir, candles: null, hidden: null });
    const run = simulate(methodOf(r.method), daysOf("WIN", r.minutes), r.target);
    expect(t.recent.trades).toEqual(run.trades);
    expect(t.recent).toMatchObject({ from: BEFORE[0], until: BEFORE.at(-1), sessions: BEFORE.length });
    expect(t.original!.recent).toEqual(t.recent.stats);
    expect(t.recent.days.reduce((a, x) => a + x.reais, 0)).toBeCloseTo(t.recent.stats.total);
    expect(t.recent.drawn).toHaveLength(8);
    expect(t.old).toBeNull();
  });

  it("does not look at the days of the vault", () => {
    const t = tryOut(BLANK, { dir, candles: null, hidden: BEFORE[4]! });
    expect(t.recent.from).toBe(BEFORE[5]);
    expect(() => tryOut({ ...BLANK, asset: "WDO" }, { dir, candles: null, hidden: null })).toThrow(/diario/);
  });

  it("moves one number at a time, only to where it fits", () => {
    expect(neighbours(own({ trigger: { id: "recuo-media", n: 9 }, stop: { kind: "dia", n: 0.2 }, exit: { kind: "vezes", n: 2 } })).map((x) => x.what)).toEqual(["Recuo à média: 10", "Stop: 15% do dia", "Stop: 25% do dia", "Alvo: 1,5 vez(es) o risco", "Alvo: 2,5 vez(es) o risco"]);
    // One candle more or less of 80 would be the same strategy: about 15% each way.
    expect(neighbours(own({ trigger: { id: "recuo-media", n: 80 }, stop: { kind: "reais", n: 1000 } })).map((x) => x.what)).toEqual(expect.arrayContaining(["Recuo à média: 68", expect.stringMatching(/^Stop: .*850/), expect.stringMatching(/^Stop: .*1\.150/)]));
  });

  it("approves nothing, and says why it doubts", () => {
    const s = (trades: number, total: number): Stats => ({ trades, total, hit: 0.5, breakEven: 0.4, perTrade: total / (trades || 1), factor: 1, days: 20 });
    const of = (recent: [number, number, number], old: [number, number, number] | null, near: Array<[number, number | null]> = [[1, 1]], costly = 1): [string, string] => {
      const v = verdictOf({ recent: { stats: s(recent[0], recent[1]), control: recent[2], costly, skipped: 12 }, old: old && { stats: s(old[0], old[1]), control: old[2], from: "2021-06-01", until: "2023-10-01" }, near: near.map(([a, b]) => ({ what: "x", recent: a, old: b })) });
      return [v.kind, v.reasons.join("; ")];
    };
    expect(of([40, 500, 0.99], [300, -20, 0.99])).toEqual(["perdeu", "perdeu R$ 20 em 300 operações de 2021 a 2023"]);
    expect(of([10, 500, 0.99], null)).toEqual(["poucos", expect.stringMatching(/só 10 .*; 12 entradas foram puladas/)]);
    expect(of([40, 500, 0.5], null)[0]).toBe("sorte");
    expect(of([10, 500, 0.5], [300, 900, 0.9])).toEqual(["sorte", expect.stringMatching(/anos antigos.* 10% das vezes/)]);
    expect(of([40, 500, 0.99], null)[0]).toBe("fragil");
    expect(of([40, 500, 0.99], [300, 900, 0.99], [[1, -1], [1, -1], [1, 1]])[1]).toMatch(/2 de 3 versões/);
    expect(of([6, 70, 0.6], [300, 900, 0.99])).toEqual(["acompanhar", expect.stringMatching(/só 6 operações/)]);
  });
});

describe("the workshop", () => {
  const DAY = BEFORE.at(-1)!;
  class Bench {
    dir = mkdtempSync(join(tmpdir(), "oficina-"));
    file = join(this.dir, "oficina.sqlite");
    bars = new B3Store(":memory:");
    now = b3Time(DAY, "08:30");
    live = new LiveStore(this.file);
    symbol = ticks("WIN", DAY).symbol;
    minutes = minutes(ticks("WIN", DAY));
    market: B3Market;
    answer: () => Promise<Trial> = () => Promise.reject(new Error("sem dados"));
    shop: Workshop;
    constructor() {
      mkdirSync(join(this.dir, "negocios"));
      for (const d of BEFORE.slice(0, -1)) writeFileSync(join(this.dir, "negocios", `${ticks("WIN", d).symbol}_${d}.gz`), pack(ticks("WIN", d)));
      this.bars.setActive(DAY, "WIN", this.symbol);
      this.market = new B3Market(this.bars, () => this.now);
      this.shop = this.open();
    }
    open() {
      const now = () => this.now;
      return new Workshop({
        store: new WorkshopStore(this.file), run: () => this.answer(), now, log: () => {},
        live: (rules, stopped) => ({
          signals: new LiveSignals({ dir: this.dir, store: this.bars, market: this.market, live: this.live, rules, now, log: () => {} }),
          team: new Team({ live: this.live, rules, paused: stopped, days: () => [], pause: () => null, now, log: () => {} }),
        }),
      });
    }
    /** A whole day, each minute a second after it ends. */
    play(from = 0, to = this.minutes.length) {
      for (const [i, b] of this.minutes.entries()) {
        if (i < from || i >= to) continue;
        this.now = b.ts + 61_000;
        this.bars.upsertBars(this.symbol, [b]);
        this.market.apply({ duplicate: false, tape: null, rejected: 0, status: { mt5: "ok", clockSkewMs: 0, version: "1" }, quotes: [{ symbol: this.symbol, ts: this.now, bid: b.c, ask: b.c + 5, last: b.c, volume: 1 }] }, this.now);
        this.shop.tick();
      }
    }
  }
  const busy = own({ name: "Ligeira", trigger: { id: "sequencia", n: 2 }, stop: { kind: "candles", n: 3 }, until: 18, most: 20 });

  it("follows a strategy live from the next opening, in an account that is not the bees'", async () => {
    const b = new Bench();
    const saved = b.shop.save({ receita: busy });
    if (typeof saved === "string") throw new Error(saved);
    expect(b.shop.view().strategies).toMatchObject([{ id: saved.id, version: 1, state: "guardada" }]);
    expect(b.shop.follow(saved.id, true)).toBeNull();
    expect(b.shop.view().strategies[0]).toMatchObject({ state: "acompanhada", from: DAY });
    await b.shop.signals.ready();
    b.play();
    const past = BEFORE.slice(0, -1).flatMap((d) => fromTicks(ticks("WIN", d), "WIN", 5).candles);
    const lab = simulateDay(methodOf(saved.id), fromBars(b.symbol, DAY, b.minutes, "WIN", 5), past, "curto");
    expect(lab.orders.length).toBeGreaterThan(1);
    const deals = b.shop.deals(() => null);
    expect(deals.map((d) => d.bee)).toEqual(lab.orders.map(() => saved.id));
    expect(b.shop.team.view().bees).toMatchObject([{ method: saved.id, name: "Ligeira", training: false }]);
    expect(b.shop.signals.view().rules.map((r) => r.method)).toEqual([saved.id]);
    const { trades, balance } = ((x) => ({ trades: x.length, balance: x.reduce((a, d) => a + d.result!.reais, 0) }))(deals.filter((d) => d.result?.counts));
    expect(trades).toBeGreaterThan(0);
    // The six's account of the same day has nothing of it.
    expect(b.shop.team.view().rehearsal).toMatchObject({ trades, balance: expect.closeTo(balance, 6) as number });
  });

  it("during the session waits for the next one, and what was stopped keeps what is open but enters no more", async () => {
    const b = new Bench();
    const [one, two] = [b.shop.save({ receita: busy }), b.shop.save({ receita: { ...busy, name: "Outra" } })] as Array<{ id: string }>;
    b.shop.follow(one!.id, true);
    await b.shop.signals.ready();
    b.play(0, 60);
    b.shop.follow(two!.id, true);
    expect(b.shop.view().strategies[1]!.state).toBe("começa");
    expect(b.shop.follow(two!.id, false)).toBeNull();
    expect(b.shop.view().strategies[1]).toMatchObject({ state: "guardada", from: null });
    const before = b.shop.deals(() => null).length;
    b.shop.follow(one!.id, false);
    expect(b.shop.view().strategies[0]).toMatchObject({ state: "parada", until: DAY });
    await b.shop.signals.ready();
    b.play(60);
    const later = b.shop.deals(() => null).slice(before);
    expect(later.length).toBeGreaterThan(0);
    expect(later.every((d) => d.skipped === "pausada por você")).toBe(true);
    expect(b.shop.follow(one!.id, true)).toMatch(/versão nova/);
  });

  it("an edit is a new version, the old one stays as it was, and a restart knows them all", () => {
    const b = new Bench();
    const one = b.shop.save({ receita: busy }) as { id: string; root: number };
    const two = b.shop.save({ receita: { ...busy, until: 12 }, de: one.id }) as { id: string; root: number; version: number };
    expect(two).toMatchObject({ root: one.root, version: 2 });
    const again = b.open();
    expect(again.view().strategies.map((s) => [s.version, s.recipe.until])).toEqual([[1, 18], [2, 12]]);
    expect(methodOf(two.id).name).toBe("Ligeira");
    expect(b.shop.save({ receita: { ...busy, until: 99 } })).toMatch(/faixa/);
    expect(b.shop.save(null)).toMatch(/faixa/);
    expect(b.shop.archive(one.id, true)).toBeNull();
    expect(b.shop.follow(one.id, true)).toMatch(/arquivo/);
    expect(b.shop.follow("minha-999", true)).toMatch(/não existe/);
    expect(b.shop.follow("engolfo-manha", true)).toMatch(/não existe/);
  });

  it("tests one at a time, counts each different try, and says what went wrong", async () => {
    const b = new Bench();
    const trial = { verdict: { kind: "perdeu", reasons: [] } } as unknown as Trial;
    let done!: (t: Trial) => void;
    b.answer = () => new Promise((ok) => (done = ok));
    expect(b.shop.test({ receita: busy })).toBeNull();
    expect(b.shop.test({ receita: busy })).toMatch(/Já há um teste/);
    expect(b.shop.view().running).toMatchObject({ name: "Ligeira" });
    done(trial);
    await vi.waitFor(() => expect(b.shop.view().running).toBeNull());
    expect(b.shop.view()).toMatchObject({ attempts: 1, last: { trial, error: null } });
    // The name is not another strategy.
    b.answer = () => Promise.resolve(trial);
    for (const r of [{ ...busy, name: "Outro nome" }, { ...busy, until: 15 }]) {
      b.shop.test({ receita: r });
      await vi.waitFor(() => expect(b.shop.view().running).toBeNull());
    }
    expect(b.shop.view().attempts).toBe(2);
    const saved = b.shop.save({ receita: busy }) as { id: string };
    expect(b.shop.view().strategies[0]!.verdict).toBe("perdeu");
    expect(b.shop.trial(saved.id)).toMatchObject({ trial });
    b.answer = () => Promise.reject(new Error("Ainda não há pregões"));
    b.shop.test({ receita: busy });
    await vi.waitFor(() => expect(b.shop.view().running).toBeNull());
    expect(b.shop.view().last).toMatchObject({ error: "Ainda não há pregões" });
  });
});

describe("the numbers of the charts", () => {
  const deal = (bee: string, time: string, reais: number, o: Partial<Deal> = {}): Deal => ({ bee, market: "WIN", signalAt: b3Time("2027-01-05", time), side: 1, entry: 1, stop: 1, lots: 1, cost: 1, atStop: 0, skipped: null, now: null, result: { at: b3Time("2027-01-05", time) + 60_000, price: 1, why: "alvo", reais, counts: true }, ...o });
  it("adds up by day, hour, side and bee, with the sizes in round steps", () => {
    const s = flexStats([deal("a", "09:30", 40), deal("a", "10:10", -25), deal("b", "10:20", 90, { side: -1 }), deal("b", "11:00", 500, { result: null }), deal("b", "11:00", 7, { result: { at: 1e15, price: 1, why: "sem dados", reais: 7, counts: false } })], 0);
    expect(s.days).toEqual([{ date: "2027-01-05", net: 105, trades: 3, wins: 2 }]);
    expect(s.hours.filter((h) => h.trades)).toEqual([{ hour: 9, net: 40, trades: 1, wins: 1 }, { hour: 10, net: 65, trades: 2, wins: 1 }]);
    expect(s.weekdays[1]).toMatchObject({ day: 2, trades: 3 });
    expect(s.sides.map((x) => x.net)).toEqual([15, 90]);
    expect(s.heat.map((x) => [x.bee, x.net])).toEqual([["b", 90], ["a", 15]]);
    expect(s.falls.map((x) => x.fall)).toEqual([0, -25, 0]);
    expect(s.sizes[0]).toMatchObject({ from: -40, n: 1 });
    expect(s.sizes.at(-1)).toMatchObject({ from: 80, to: 100, n: 1 });
    expect(s.streaks).toEqual({ wins: 1, losses: 1 });
  });
  it("is empty without trades, and leaves out what ended before the period", () => {
    expect(flexStats([], 0)).toMatchObject({ days: [], sizes: [], heat: [], hit: [], falls: [] });
    expect(flexStats([deal("a", "09:30", 40)], b3Time("2027-01-06", "00:00")).days).toEqual([]);
  });
});
