import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { b3Time } from "../src/b3/calendar.js";
import { judgeOld, type Old } from "../src/b3/scalp/judge.js";
import { screenAll } from "../src/b3/scalp/lab.js";
import { collectOld, oldDays } from "../src/b3/scalp/old.js";
import type { Method } from "../src/b3/scalp/sim.js";
import { ScalpStore } from "../src/b3/scalp/store.js";
import { pack } from "../src/b3/scalp/trades.js";

vi.setConfig({ testTimeout: 60_000 });
const temp = () => mkdtempSync(join(tmpdir(), "scalp-old-"));
const two = (n: number) => String(n).padStart(2, "0");
const time = (m: number) => `${two(9 + Math.floor(m / 60))}:${two(m % 60)}`;
type Price = (day: string, i: number) => number;
/** As the mini dollar's file: oldest first, no header. */
const wdo = (dates: string[], n: number, p: Price) => dates.flatMap((d) => Array.from({ length: n }, (_, i) => `${d.replaceAll("-", ".")} ${time(5 * i)},${p(d, i)},${p(d, i) + 2},${p(d, i) - 2},${p(d, i) + 1},10,100`)).join("\r\n") + "\r\n";
/** As the mini index's: newest first, with a header. */
const win = (dates: string[], m: number, n: number, p: Price) =>
  ["CANDLE;OPEN;HIGH;LOW;CLOSE;VFIN;VNEG", ...dates.flatMap((d) => Array.from({ length: n }, (_, i) => `${d.split("-").reverse().join("/")} ${time(m * i)};${p(d, i)};${p(d, i) + 20};${p(d, i) - 20};${p(d, i) + 5};41185005,61;50`)).reverse()].join("\r\n");
function save(files: Record<string, string>): string {
  const dir = temp();
  mkdirSync(join(dir, "antigos"));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, "antigos", name), text);
  return dir;
}

describe("the old candles", () => {
  it("reads the mini dollar, with each candle ending when it should", () => {
    const [d, e] = oldDays(save({ "WDONM5.csv": wdo(["2019-03-12", "2019-03-13"], 100, () => 3800) }), "WDO", 5);
    expect([d!.date, e!.date]).toEqual(["2019-03-12", "2019-03-13"]);
    expect(d!.symbol).toBe(e!.symbol);
    expect(d!.candles).toHaveLength(100);
    expect(d!.candles[0]).toMatchObject({ ts: b3Time("2019-03-12", "09:00"), end: b3Time("2019-03-12", "09:05"), o: 3800, h: 3802, l: 3798, c: 3801, vol: 100 });
    expect(d!.candles[99]!.end).toBe(b3Time("2019-03-12", "17:20"));
    expect(d!.closeMs).toBe(d!.candles[99]!.end);
    expect(d!.bars).toHaveLength(100);
  });
  it("reads the mini index, by contract and in order", () => {
    const dir = save({ "WINZ21_2M.csv": win(["2021-11-03", "2021-11-04"], 2, 200, () => 105000), "WING22_2M.csv": win(["2022-01-04"], 2, 200, () => 104000), "WINZ21_5M.csv": win(["2021-11-03"], 5, 100, () => 105000) });
    const days = oldDays(dir, "WIN", 2);
    expect(days.map((d) => `${d.symbol} ${d.date}`)).toEqual(["WINZ21 2021-11-03", "WINZ21 2021-11-04", "WING22 2022-01-04"]);
    expect(days[0]!.candles[0]).toMatchObject({ ts: b3Time("2021-11-03", "09:00"), end: b3Time("2021-11-03", "09:02"), o: 105000, vol: 50 });
    expect(oldDays(dir, "WIN", 5)).toHaveLength(1);
  });
  it("leaves out half days, and has none of one minute", () => {
    const text = wdo(["2019-03-12", "2019-03-13"], 100, () => 3800) + wdo(["2019-03-14"], 40, () => 3800);
    const dir = save({ "WDONM5.csv": text });
    expect(oldDays(dir, "WDO", 5)).toHaveLength(2);
    expect(oldDays(dir, "WDO", 1)).toEqual([]);
    expect(oldDays(dir, "WIN", 5)).toEqual([]);
    expect(oldDays(temp(), "WDO", 5)).toEqual([]);
  });
  it("downloads what is missing, zipped or not, and never keeps a web page", async () => {
    const plain = wdo(["2019-03-12"], 100, () => 3800);
    const zipped = win(["2021-11-03"], 5, 100, () => 105000);
    const asked: string[] = [];
    const answer = (url: string) => (url.endsWith("WDONM5.csv") ? Buffer.from(plain) : url.endsWith("WINZ21_5M.csv") ? zip(zipped) : Buffer.from("<html>volte mais tarde</html>"));
    const fetch = (async (url: string) => {
      asked.push(url);
      return new Response(new Uint8Array(answer(url)));
    }) as unknown as typeof globalThis.fetch;
    const dir = temp();
    const net = { fetch, log: () => {}, sleep: async () => {}, dir };
    const r = await collectOld(net);
    expect(r.saved).toBe(2);
    expect(r.missing).toHaveLength(asked.length - 2);
    expect(readdirSync(join(dir, "antigos")).sort()).toEqual(["WDONM5.csv", "WINZ21_5M.csv"]);
    expect(oldDays(dir, "WIN", 5)).toHaveLength(1);
    const before = asked.length;
    await collectOld(net);
    expect(asked.length - before).toBe(before - 2);
  });
});

function zip(text: string): Buffer {
  const data = Buffer.from(text);
  const packed = deflateRawSync(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt32LE(crc32(data), 16);
  central.writeUInt32LE(packed.length, 20);
  central.writeUInt32LE(data.length, 24);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt32LE(30 + packed.length, 16);
  return Buffer.concat([local, packed, central, end]);
}

const old = (x: Partial<Old>): Old => ({ from: "2017-05-08", until: "2021-01-20", sessions: 900, trades: 500, perTrade: 5, total: 2500, hidden: 0, seen: false, ...x });
describe("what the old years say", () => {
  const good = { status: "Promissor" as const, reasons: [] };
  const few = { status: "Poucos dados" as const, reasons: ["só 9 operações (mínimo: 30)"] };
  it("rejects what lost in them, even with few trades this month", () => {
    const lost = old({ perTrade: -20, total: -10000 });
    expect(judgeOld(good, lost)).toEqual({ status: "Reprovado", reasons: ["perdeu nos anos antigos: R$ 20,00 por operação, em 500 operações de 2017 a 2021"] });
    expect(judgeOld(few, lost).status).toBe("Reprovado");
  });
  it("does not reject when the candles' own error is larger than the loss", () => {
    const r = judgeOld(good, old({ perTrade: -4, total: -2000, hidden: 6 }));
    expect(r.status).toBe("Poucos dados");
    expect(r.reasons[0]).toContain("candles escondem");
    expect(judgeOld(few, old({ perTrade: -4, hidden: 6 }))).toEqual(few);
  });
  it("changes nothing with a gain, few trades, no old years, or a rejection", () => {
    for (const o of [old({}), old({ trades: 99, perTrade: -20 }), null]) expect(judgeOld(good, o)).toEqual(good);
    const bad = { status: "Reprovado" as const, reasons: ["x"] };
    expect(judgeOld(bad, old({ perTrade: -20 }))).toBe(bad);
  });
});

describe("the screening with old years", () => {
  /** Buys once at 10:00 each day. */
  const buyer = (extra: Partial<Method> = {}): Method => ({ id: "dez", name: "dez", warmup: 0, start: () => ({ next: (c) => (c.end % 86_400_000 === 13 * 3_600_000 ? { side: 1, level: null, stop: c.c - 10, target: { short: 10, long: 20 }, breakeven: 10, candles: 1 } : null) }), ...extra });
  function lab(up: 1 | -1, m: Method) {
    const dates = Array.from({ length: 150 }, (_, i) => new Date(Date.parse("2018-01-01") + i * 86_400_000).toISOString().slice(0, 10));
    const dir = save({ "WDONM5.csv": wdo(dates, 100, (_d, i) => 3800 + up * 2 * i) });
    mkdirSync(join(dir, "negocios"));
    for (const date of ["2026-12-21", "2026-12-22"]) {
      const ts = Float64Array.from({ length: 6000 }, (_, i) => b3Time(date, "09:00") + i * 5000);
      writeFileSync(join(dir, "negocios", `WDOF27_${date}.gz`), pack({ symbol: "WDOF27", date, ts, price: ts.map((_, i) => 5600 + Math.floor(i / 60) * 0.5), vol: new Float64Array(6000).fill(1) }));
    }
    return screenAll({ dir, store: new ScalpStore(":memory:"), log: () => {}, now: "2026-12-27T12:00:00.000Z", methods: [m], targets: ["curto"] }).rows.filter((r) => r.asset === "WDO");
  }
  it("shows them on five minutes, and rejects by them", () => {
    const rows = lab(-1, buyer());
    const five = rows.find((r) => r.minutes === 5)!;
    expect(five.old).toMatchObject({ from: "2018-01-01", sessions: 150, trades: 150, seen: false });
    expect(five.old!.perTrade).toBeLessThan(0);
    expect(five.status).toBe("Reprovado");
    expect(rows.find((r) => r.minutes === 1)!).toMatchObject({ old: null, status: "Poucos dados" });
  });
  it("leaves the month's answer when they gained, and says when the method came from them", () => {
    const five = lab(1, buyer({ fromOld: true })).find((r) => r.minutes === 5)!;
    expect(five.old!.perTrade).toBeGreaterThan(0);
    expect(five.old!.seen).toBe(true);
    expect(five.status).toBe("Poucos dados");
  });
});
