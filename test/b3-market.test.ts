import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ReaderStatus } from "../src/b3/ingest.js";
import { B3Market } from "../src/b3/market.js";
import { B3Store } from "../src/b3/store.js";
import type { Quote, Root } from "../src/b3/types.js";

const at = (s: string) => Date.parse(`${s}-03:00`);
const NOON = at("2026-12-28T12:00:00");
const OK: ReaderStatus = { mt5: "ok", clockSkewMs: 0, version: "1" };

describe("B3Market", () => {
  let store: B3Store;
  let now: number;
  let mk: B3Market;

  const quote = (symbol: string, ts: number, x: Partial<Quote> = {}, received = ts) =>
    mk.apply({ duplicate: false, rejected: 0, status: null, quotes: [{ symbol, ts, bid: 100, ask: 101, last: 100, volume: 1, ...x }] }, received);
  const status = (x: Partial<ReaderStatus> = {}, received = now) => mk.apply({ duplicate: false, rejected: 0, quotes: [], status: { ...OK, ...x } }, received);
  const asset = (root: Root) => mk.snapshot().assets.find((a) => a.root === root)!;

  beforeEach(() => {
    store = new B3Store(":memory:");
    store.setActive("2026-12-28", "WIN", "WING27");
    now = NOON;
    mk = new B3Market(store, () => now);
  });
  afterEach(() => store.close());

  it("lists the seven assets with the contract in force", () => {
    expect(mk.snapshot().assets.map((a) => [a.root, a.symbol])).toEqual([
      ["WIN", "WING27"], ["WDO", null], ["PETR4", "PETR4"], ["VALE3", "VALE3"], ["ITUB4", "ITUB4"], ["BBDC4", "BBDC4"], ["BBAS3", "BBAS3"],
    ]);
    expect(asset("WDO").state).toBe("waiting");
  });

  it.each([["WIN", "WING27", 10_000], ["PETR4", "PETR4", 60_000]] as const)("goes stale after its own limit: %s", (root, sym, limit) => {
    quote(sym, NOON);
    now = NOON + limit;
    status();
    expect(asset(root)).toMatchObject({ state: "live", ageMs: limit });
    now++;
    expect(asset(root).state).toBe("stale");
  });

  it("calls nothing live once the reader or MT5 stops", () => {
    status();
    quote("PETR4", NOON);
    expect(asset("PETR4").state).toBe("live");
    status({ mt5: "not_connected" });
    expect(asset("PETR4").state).toBe("stale");
    status();
    now += 5001;
    expect(asset("PETR4").state).toBe("stale");
    now = at("2026-12-28T20:00:00");
    expect(asset("PETR4").state).toBe("closed");
  });

  it("shows an auction instead of an error", () => {
    status();
    quote("WING27", NOON, { bid: 0, ask: 0 });
    expect(asset("WIN").state).toBe("auction");
    quote("WING27", NOON + 1, { bid: 101, ask: 101 });
    expect(asset("WIN").state).toBe("auction");
  });

  it("is closed, not stale, on a holiday and after hours", () => {
    quote("WING27", NOON);
    now = at("2027-01-01T11:00:00");
    expect(asset("WIN")).toMatchObject({ state: "closed", closesAt: null });
    now = at("2026-12-28T18:25:00");
    expect(asset("WIN").state).toBe("closed");
  });

  it("says so when the calendar has no rule", () => {
    now = at("2027-03-15T11:00:00");
    expect(asset("WIN").state).toBe("no_rule");
  });

  it("ignores yesterday's quote at the open", () => {
    quote("PETR4", NOON);
    now = at("2026-12-29T10:00:01");
    expect(asset("PETR4").state).toBe("waiting");
  });

  it("does not go back to an older quote", () => {
    quote("WING27", NOON, { last: 105 });
    quote("WING27", NOON - 1000, { last: 90 });
    expect(asset("WIN").last).toBe(105);
  });

  it("trusts a healthy feed", () => {
    status();
    expect(mk.snapshot()).toMatchObject({ trusted: true, warnings: [], reader: { connected: true, mt5: "ok", clockOk: true } });
  });

  it("says only that the reader stopped", () => {
    status({ mt5: "not_running", clockSkewMs: 99_000 });
    now += 5000;
    expect(mk.snapshot().reader.connected).toBe(true);
    now += 1;
    expect(mk.snapshot()).toMatchObject({ trusted: false, warnings: ["Leitor parado. Abra o atalho Beebots B3."] });
  });

  it("does not take a history download for the live reader", () => {
    mk.apply({ duplicate: false, rejected: 0, quotes: [], status: null }, now);
    expect(mk.snapshot().reader.connected).toBe(false);
  });

  it("explains a closed or disconnected MT5", () => {
    status({ mt5: "not_running" });
    expect(mk.snapshot()).toMatchObject({ trusted: false, warnings: ["MetaTrader 5 fechado. Abra o MT5."] });
    status({ mt5: "not_connected" });
    expect(mk.snapshot().warnings).toEqual(["MT5 sem conexão com a Clear. Confira o login."]);
  });

  it("distrusts a clock more than 30 s off, or unknown during the session", () => {
    status({ clockSkewMs: 30_000 });
    expect(mk.snapshot()).toMatchObject({ trusted: true, reader: { clockOk: true } });
    status({ clockSkewMs: -30_001 });
    expect(mk.snapshot()).toMatchObject({ trusted: false, warnings: ["Relógio do computador diferente do relógio da bolsa. Ajuste a hora do Windows."] });
    status({ clockSkewMs: null });
    expect(mk.snapshot()).toMatchObject({ trusted: false, warnings: [] });
    now = at("2026-12-28T20:00:00");
    status({ clockSkewMs: null });
    expect(mk.snapshot().trusted).toBe(true);
  });

  it("measures latency only when the quote changes, during the session", () => {
    quote("WING27", NOON, {}, NOON + 450);
    quote("WING27", NOON, {}, NOON + 1450);
    quote("PETR4", at("2026-12-28T09:30:00"), {}, at("2026-12-28T09:30:09"));
    expect(mk.snapshot().latency).toEqual({ n: 1, p50: 500, p95: 500 });
  });

  it("counts today's rejects and shows the last stored minute", () => {
    store.reject({ ts: NOON - 86_400_000, kind: "bar", symbol: "WING27", reason: "bad_bar" });
    store.reject({ ts: NOON, kind: "bar", symbol: "WING27", reason: "bad_bar" });
    store.upsertBars("WING27", [{ ts: NOON - 60_000, o: 1, h: 1, l: 1, c: 1, vol: 1, trades: 1 }]);
    expect(mk.snapshot().rejectsToday).toBe(1);
    expect(asset("WIN")).toMatchObject({ lastBarTs: NOON - 60_000, closesAt: at("2026-12-28T18:25:00") });
  });
});
