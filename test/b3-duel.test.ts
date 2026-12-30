import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { Duel, ENOUGH, verdictOf, type Signal } from "../src/b3/duel.js";
import { SignalBook } from "../src/b3/opinion/signals.js";
import { DatabaseSync } from "node:sqlite";

const DAY = "2027-01-05";
const at = b3Time(DAY, "10:00");
const trade = { who: "voce", asset: "WIN", side: -1, contracts: 3, entry: 171_000, exit: 170_700, at, stance: "contra" };
const open = (signals: Signal[] = [], path = ":memory:") => new Duel({ path, signals: () => signals, now: () => b3Time(DAY, "17:00") });
const player = (d: Duel, id: string) => d.view().players.find((p) => p.id === id)!;

describe("the scoreboard", () => {
  it("counts the owner per contract with fees only, for their prices hold the slippage", () => {
    const d = open();
    expect(d.add(trade)).toBeNull();
    expect(player(d, "voce")).toMatchObject({ n: 1, won: 1 });
    expect(player(d, "voce").net).toBeCloseTo(59.5);
    expect(d.view().lines[0]).toMatchObject({ points: 300, gross: 180, contracts: 3, rehearsal: false });
    expect(d.view().stances.map((s) => [s.stance, s.n])).toEqual([["a favor", 0], ["contra", 1], ["sozinho", 0]]);
  });

  it("the contrary takes Claude's entries the other way round, and both pay the whole cost", () => {
    const d = open([{ asset: "WIN", at, side: 1, entry: 171_000, exit: 170_700 }]);
    expect(player(d, "claude").net).toBeCloseTo(-63.5);
    expect(player(d, "contrario").net).toBeCloseTo(56.5);
    const flat = open([{ asset: "WIN", at, side: 1, entry: 171_000, exit: 171_005 }]);
    expect([player(flat, "claude").won, player(flat, "contrario").won]).toEqual([0, 0]);
  });

  it("counts the mini dollar at ten reais a point", () => {
    const d = open();
    d.add({ ...trade, asset: "WDO", entry: 5700, exit: 5695, contracts: 1 });
    expect(player(d, "voce").net).toBeCloseTo(47.6);
  });

  it("shows what came before the count only while nothing counts, and Claude's first loss is among it", () => {
    const d = open();
    expect(d.view()).toMatchObject({ rehearsal: true, lines: [{ who: "claude", id: null, points: -330 }] });
    expect(player(d, "claude")).toMatchObject({ n: 1, won: 0, verdict: null });
    d.add(trade);
    expect(d.view().rehearsal).toBe(false);
    expect(player(d, "claude").n).toBe(0);
    expect(d.view().lines).toHaveLength(2);
  });

  it("refuses what cannot have been", () => {
    const d = open();
    const no = (more: object) => d.add({ ...trade, ...more });
    expect(no({ side: 0 })).toContain("campos");
    expect(no({ contracts: 0 })).toContain("campos");
    expect(no({ entry: null })).toContain("campos");
    expect(no({ entry: 171 })).toContain("preços");
    expect(no({ exit: 17_100 })).toContain("preços");
    expect(no({ asset: "WDO" })).toContain("preços");
    expect(no({ at: b3Time(DAY, "17:01") })).toContain("ainda não chegou");
    expect(no({ at: b3Time("2027-01-02", "10:00") })).toContain("Não houve pregão");
    expect(no({ who: "claude", entry: 171_001 })).toContain("múltiplos de 5");
    // The mean price of a trade that went in by parts.
    expect(no({ entry: 171_001.5 })).toBeNull();
  });

  it("a trade that is taken out leaves the count, and is told of", () => {
    const path = join(mkdtempSync(join(tmpdir(), "duel-")), "placar.sqlite");
    const d = open([], path);
    d.add(trade);
    const id = d.view().lines[0]!.id;
    expect([d.remove(id), d.remove(id), d.remove("1")]).toEqual([true, false, false]);
    d.stop();
    expect(open([], path).view()).toMatchObject({ gone: 1, rehearsal: true });
  });

  it("gives its verdict once, on the first fifty", () => {
    const good = Array.from({ length: ENOUGH }, (_, i) => (i % 3 ? 60 : -40));
    expect(verdictOf(good.slice(1))).toBeNull();
    expect(verdictOf(good)).toBe("paga");
    expect(verdictOf([...good, ...good.map(() => -900)])).toBe("paga");
    expect(verdictOf(good.map((_, i) => (i % 2 ? 60 : -50)))).toBe("sem-prova");
  });
});

it("a signal of the program comes in at the touch and out at its end", () => {
  const s = { now: at, price: 171_000 };
  const book = new SignalBook({ db: new DatabaseSync(":memory:"), price: () => s.price, now: () => s.now, tell: () => {} });
  book.propose({ ask: 1, brain: "claude", market: "WIN", price: 171_000, cost: 17.5, closesAt: null }, [{ side: "compra", from: 170_900, to: 170_950, stop: 170_700, target: 171_300, why: "" }]);
  for (const price of [170_950, 170_800, 170_690]) {
    s.now += 1000;
    s.price = price;
    book.tick();
  }
  expect(book.ran("claude")).toMatchObject([{ market: "WIN", side: 1, entry: 170_950, exit: 170_690, why: "stop" }]);
  expect(book.ran("kimi")).toEqual([]);
});
