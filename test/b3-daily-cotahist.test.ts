import { describe, expect, it } from "vitest";
import { parseLine, readZip } from "../src/b3/daily/cotahist.js";
import { all, file, line, text, zip } from "./b3-daily-util.js";

describe("COTAHIST", () => {
  it("parses a share", () => {
    expect(parseLine(line())).toEqual({
      date: "2024-04-16", ticker: "BBAS3", name: "BRASIL", cls: "ON", mark: "EB", isin: "BRBBASACNOR3", dist: 325,
      open: 27.91, high: 28, low: 27.5, close: 27.6, volume: 1_000_000,
    });
  });

  it("divides by the quotation factor", () => {
    expect(parseLine(line({ close: 5000, factor: 1000 }))!.close).toBe(5);
  });

  it("keeps companies in judicial recovery", () => {
    expect(parseLine(line({ bdi: "08", ticker: "OIBR3" }))!.ticker).toBe("OIBR3");
  });

  it("skips BDRs, ETFs, options, forwards and odd lots", () => {
    for (const p of [{ isin: "BRAAPLBDR004" }, { isin: "BRBOVACTF003" }, { market: "070" }, { market: "030" }, { market: "020" }]) expect(parseLine(line(p))).toBeNull();
  });

  it("ignores listing segments as marks", () => {
    expect(parseLine(line({ spec: "ON      NM" }))).toMatchObject({ cls: "ON", mark: "" });
    expect(parseLine(line({ spec: "PNA EDJ N1" }))).toMatchObject({ cls: "PNA", mark: "EDJ" });
    expect(parseLine(line({ spec: "ON  *EDJNM" }))).toMatchObject({ mark: "EDJ" });
  });

  it("reads a ZIP in chunks", async () => {
    const rows = await all(readZip(file(zip(text([line(), line({ ticker: "PETR4" }), line({ ticker: "VALE3" })])))));
    expect(rows.map((r) => r.ticker)).toEqual(["BBAS3", "PETR4", "VALE3"]);
    const many = Array.from({ length: 5000 }, (_, i) => line({ dist: i % 1000 }));
    expect(await all(readZip(file(zip(text(many)))))).toHaveLength(5000);
  });

  it("refuses a truncated ZIP and an HTML page", async () => {
    const whole = zip(text(Array.from({ length: 200 }, () => line())));
    await expect(all(readZip(file(whole.subarray(0, whole.length / 2))))).rejects.toThrow(/incompleto/);
    await expect(all(readZip(file("<!DOCTYPE html>blocked")))).rejects.toThrow(/incompleto/);
    const broken = Buffer.from(whole);
    broken.fill(0xff, 60, 90);
    await expect(all(readZip(file(broken)))).rejects.toThrow(/incompleto/);
  });

  it("accepts a trailer that leaves out the header and itself, as in 2025", async () => {
    expect(await all(readZip(file(zip(text([line(), line()], 2)))))).toHaveLength(2);
  });

  it("refuses a file whose trailer count differs", async () => {
    await expect(all(readZip(file(zip(text([line()], 99)))))).rejects.toThrow(/incompleto/);
    await expect(all(readZip(file(zip(line() + "\r\n"))))).rejects.toThrow(/incompleto/);
  });
});
