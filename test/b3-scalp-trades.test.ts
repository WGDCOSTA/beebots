import { describe, expect, it } from "vitest";
import { HeaderOnly, pack, readTrades, unpack } from "../src/b3/scalp/trades.js";
import { trade, tradesZip } from "./b3-scalp-util.js";

const read = (lines: string[], o = {}) => readTrades(tradesZip(lines, o), "WING27", "2026-12-22");

describe("B3 trades", () => {
  it("merges trades at the same price", async () => {
    const t = await read([trade("090235836", "169920,000", 500, 10), trade("090235836", "169920,000", 1000, 20), trade("090236001", "169925,000", 1, 30)]);
    expect([...t.price]).toEqual([169920, 169925]);
    expect([...t.vol]).toEqual([1500, 1]);
  });

  it("starts again each minute, so that no candle loses its first price", async () => {
    const t = await read([trade("090059000", "100,000", 1, 1), trade("090101000", "100,000", 4, 2), trade("090102000", "100,000", 2, 3)]);
    expect([...t.vol]).toEqual([1, 6]);
  });

  it("reads Brasilia time", async () => {
    const t = await read([trade("90235836", "169920,000", 1, 10)]);
    expect(t.ts[0]).toBe(Date.parse("2026-12-22T12:02:35.836Z"));
  });

  it("drops cancelled trades", async () => {
    const t = await read([trade("090000000", "100,000", 1, 10), trade("090001000", "250,000", 9, 20), trade("090002000", "105,000", 1, 30), trade("090003000", "250,000", 9, 20, { action: 2 })]);
    expect([...t.price]).toEqual([100, 105]);
    expect([...t.vol]).toEqual([1, 1]);
  });

  it("refuses another contract or date", async () => {
    await expect(read([trade("090000000", "100,000", 1, 10, { symbol: "WINJ27" })])).rejects.toThrow(/WINJ27/);
    await expect(read([trade("090000000", "100,000", 1, 10, { date: "2026-12-21" })])).rejects.toThrow(/2026-12-21/);
  });

  it("refuses a line it cannot read", async () => {
    await expect(read([trade("090000000", "", 1, 10)])).rejects.toThrow(/linha 2/);
    await expect(read(["2026-12-22;WING27;0"])).rejects.toThrow(/linha 2/);
  });

  it("a file with only the header is not a day", async () => {
    await expect(read([])).rejects.toBeInstanceOf(HeaderOnly);
  });

  it("refuses a truncated file, a web page and a CRC mismatch", async () => {
    const whole = tradesZip(Array.from({ length: 500 }, (_, i) => trade("090000000", `${100 + (i % 7)},000`, 1, i)));
    await expect(readTrades(whole.subarray(0, whole.length / 2), "WING27", "2026-12-22")).rejects.toThrow(/incompleto/);
    await expect(readTrades(Buffer.from("<html>"), "WING27", "2026-12-22")).rejects.toThrow(/incompleto/);
    await expect(read([trade("090000000", "100,000", 1, 10)], { crc: 1 })).rejects.toThrow(/incompleto/);
  });

  it("reads a file longer than one chunk", async () => {
    const t = await read(Array.from({ length: 20000 }, (_, i) => trade("090000000", `${100 + (i % 2)},500`, 1, i)));
    expect(t.price).toHaveLength(20000);
    expect(t.price[19999]).toBe(101.5);
  });

  it("packs and unpacks", async () => {
    const t = await read([trade("090235836", "5659,500", 2, 10), trade("090300000", "5660,000", 3, 20)]);
    expect(unpack(pack(t))).toEqual(t);
    expect(() => unpack(pack(t).subarray(0, 40))).toThrow();
  });
});
