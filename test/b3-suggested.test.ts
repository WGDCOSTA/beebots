import { mkdtempSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import type { Market } from "../src/b3/indicators/past.js";
import { SignalBook, type Proposal } from "../src/b3/opinion/signals.js";
import type { Notice } from "../src/b3/phone.js";

const MIN = 60_000;
const START = b3Time("2027-01-05", "10:00");
const CLOSE = b3Time("2027-01-05", "18:25");
const BUY: Proposal = { side: "compra", from: 169_500, to: 169_600, stop: 169_100, target: 170_600, why: "Apoio da manhã." };
const SELL: Proposal = { side: "venda", from: 170_400, to: 170_500, stop: 170_900, target: 169_400, why: "Topo do dia." };

function setup(path = ":memory:") {
  const s = {
    now: START, price: 170_000 as number | null, told: [] as Notice[], book: null as unknown as SignalBook,
    open: () => new SignalBook({ db: new DatabaseSync(path), price: () => s.price, now: () => s.now, tell: (n) => s.told.push(n) }),
    propose: (list: Proposal[], more: Partial<{ market: Market; closesAt: number | null; price: number; cost: number }> = {}) => s.book.propose({ ask: 1, brain: "claude", market: "WIN", price: 170_000, cost: 17, closesAt: CLOSE, ...more }, list),
    /** Second by second would be the same: what matters is that no silence is longer than two minutes. */
    go(price: number | null, ms = 1000) {
      s.now += ms;
      s.price = price;
      s.book.tick();
    },
    wait(minutes: number, price: number | null) {
      for (let i = 0; i < minutes; i++) s.go(price, MIN);
    },
    last: () => s.book.all().at(-1)!,
  };
  s.book = s.open();
  return s;
}

describe("the signals an AI suggests", () => {
  it("are kept with real prices, and with the contracts that fit in the loss accepted", () => {
    const s = setup();
    expect(s.propose([{ ...BUY, from: 169_598, to: 169_501, stop: 169_102 }, SELL])).toBe(0);
    // 500 points from the far edge of the region to the stop: R$ 100 a contract, five fit in R$ 500.
    expect(s.book.all()[0]).toMatchObject({ side: 1, low: 169_500, high: 169_600, stop: 169_100, target: 170_600, contracts: 5, accepted: null, touched: null, end: null, until: START + 120 * MIN });
    expect(s.book.all()[1]).toMatchObject({ side: -1, low: 170_400, high: 170_500, contracts: 5 });
  });

  it("are thrown away, and counted, when they make no sense", () => {
    const s = setup();
    const bad: Proposal[] = [
      { ...BUY, stop: 169_550 }, { ...BUY, target: 169_550 }, { ...SELL, stop: 170_000 }, { ...BUY, stop: 100_000 }, { ...BUY, target: 169_610 }, { ...BUY, from: 169_110, to: 169_900 },
    ];
    for (const p of bad) expect(s.propose([p]), JSON.stringify(p)).toBe(1);
    expect(s.propose([BUY, SELL, BUY])).toBe(1);
    expect(s.book.all()).toHaveLength(2);
    // Half an hour before the end there is no time left.
    expect(s.propose([BUY], { closesAt: START + 30 * MIN })).toBe(1);
  });

  it("one contract may already be too much", () => {
    const s = setup();
    s.propose([{ ...BUY, stop: 166_900, target: 174_000 }]);
    expect(s.last().contracts).toBe(0);
  });

  it("warns once when the price touches the region of one that was accepted, and again at its end", () => {
    const s = setup();
    s.propose([BUY, SELL]);
    const [buy] = s.book.all();
    expect(s.book.accept(buy!.id, true)).toBeNull();
    s.go(169_650);
    expect(s.told).toEqual([]);
    s.go(169_590);
    s.go(169_580);
    expect(s.told).toHaveLength(1);
    expect(s.told[0]).toMatchObject({ title: "▲ COMPRA · WIN · sinal do Claude", urgent: true });
    expect(s.told[0]!.message).toContain("agora em 169.590");
    expect(s.told[0]!.message).toContain("Stop 169.100: −490 pontos, −R$ 490 com 5 contratos");
    expect(s.told[0]!.message).toContain("Alvo 170.600: +1.010 pontos, +R$ 1.010 com 5 contratos");
    expect(s.told[0]!.message).toMatch(/nenhuma ordem/i);
    s.go(170_650);
    expect(s.told[1]).toMatchObject({ title: "● Alvo · WIN · sinal do Claude" });
    expect(s.book.all()[0]).toMatchObject({ touched: { price: 169_590 }, end: { price: 170_600, why: "alvo" } });
  });

  it("follows the ones not accepted too, in silence", () => {
    const s = setup();
    s.propose([SELL]);
    s.go(170_450);
    s.go(170_950);
    expect(s.told).toEqual([]);
    // A stop leaves at the price there was, not at the one wished for.
    expect(s.last()).toMatchObject({ touched: { price: 170_450 }, end: { price: 170_950, why: "stop" } });
    expect(s.book.accept(s.last().id, true)).toMatch(/terminou/);
    expect(s.book.accept(99, true)).toMatch(/não existe/i);
  });

  it("sees a region jumped over between two seconds, unless the stop was jumped as well", () => {
    const s = setup();
    s.propose([BUY]);
    s.go(169_300);
    expect(s.last()).toMatchObject({ touched: { price: 169_300 }, end: null });
    s.propose([{ ...BUY, from: 169_000, to: 169_050, stop: 168_800 }]);
    s.go(168_000);
    expect(s.last()).toMatchObject({ touched: null, end: { why: "passou direto" } });
  });

  it("gives up after two hours without a touch, and leaves two hours after it, or before the close", () => {
    const s = setup();
    s.propose([BUY]);
    s.wait(120, 170_000);
    expect(s.last().end).toMatchObject({ why: "não tocou" });
    s.propose([BUY]);
    s.go(169_550);
    s.wait(119, 169_700);
    expect(s.last().end).toBeNull();
    s.wait(1, 169_700);
    expect(s.last().end).toMatchObject({ why: "tempo", price: 169_700 });
    s.propose([BUY], { closesAt: s.now + 40 * MIN });
    s.go(169_550);
    s.wait(25, 169_700);
    expect(s.last().end).toMatchObject({ why: "tempo" });
  });

  it("without a price keeps watching, but no longer counts", () => {
    const s = setup();
    s.propose([BUY]);
    s.book.accept(s.last().id, true);
    s.go(null);
    s.wait(3, null);
    s.go(169_550);
    expect(s.told).toHaveLength(1);
    s.go(170_700);
    expect(s.last()).toMatchObject({ gap: true, end: { why: "alvo" } });
    expect(s.book.score().find((x) => x.id === "claude")).toMatchObject({ n: 0 });
    s.propose([BUY]);
    s.go(169_550);
    s.wait(130, null);
    expect(s.last().end).toMatchObject({ why: "sem dados", price: null });
  });

  it("goes on after a restart, and does not repeat a warning", () => {
    const path = join(mkdtempSync(join(tmpdir(), "sinais-")), "p.sqlite");
    const s = setup(path);
    s.propose([BUY, SELL]);
    s.book.accept(1, true);
    s.go(169_550);
    s.book = s.open();
    s.go(169_560);
    expect(s.told).toHaveLength(1);
    expect(s.book.all()).toMatchObject([{ accepted: START, touched: { price: 169_550 }, gap: true }, { accepted: null, gap: true }]);
  });

  it("can be taken back, and one accepted after the touch only warns of its end", () => {
    const s = setup();
    s.propose([BUY, SELL]);
    s.book.accept(2, true);
    s.book.accept(2, false);
    s.go(170_450);
    expect(s.told).toEqual([]);
    s.book.accept(2, true);
    s.go(170_460);
    expect(s.told).toEqual([]);
    expect(s.book.followed().map((x) => x.id)).toEqual([2]);
    s.go(169_300);
    expect(s.told.map((n) => n.title)).toEqual(["● Alvo · WIN · sinal do Claude"]);
    // It stays on the page until the end of the day.
    expect(s.book.followed()).toHaveLength(1);
    s.now += 24 * 60 * MIN;
    expect(s.book.followed()).toHaveLength(0);
  });

  it("is judged once, on its first fifty, one at a time", () => {
    const s = setup();
    for (let i = 0; i < 50; i++) {
      s.price = 170_000;
      s.propose([BUY, { ...BUY, why: "igual" }], { closesAt: null });
      s.go(169_550);
      s.go(i % 5 ? 170_600 : 169_100);
    }
    // Two that ran at the same time are one case.
    const x = s.book.score().find((y) => y.id === "claude")!;
    expect(x).toMatchObject({ proposed: 100, n: 50, target: 40, stop: 10, verdict: "paga" });
    expect(x.net).toBeCloseTo((0.8 * 1050 - 0.2 * 450 - 17) / 169_550, 6);
  });

  it("gold has no contracts here: only dollars an ounce", () => {
    const s = setup();
    s.price = 3600;
    s.propose([{ side: "compra", from: 3590, to: 3591, stop: 3580, target: 3610.004, why: "a" }], { market: "XAU", price: 3600, cost: 0.65, closesAt: null });
    expect(s.last()).toMatchObject({ target: 3610, contracts: null });
    s.book.accept(1, true);
    s.go(3590.5);
    expect(s.told[0]!.message).toContain("Stop 3.580,00: −10,50 dólares por onça");
    expect(s.told[0]!.message).not.toContain("R$");
  });
});
