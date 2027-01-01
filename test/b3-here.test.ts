import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllEnvs());
const load = async (zone: string) => {
  vi.stubEnv("B3_FUSO", zone);
  vi.resetModules();
  return import("../src/b3/here.js");
};

describe("the texts of the engine", () => {
  const ts = Date.parse("2027-01-06T14:05:00Z");
  it("tell the time here, with Brasília's beside it", async () => {
    const h = await load("Europe/Dublin");
    expect([h.clockHere(ts), h.bothClocks(ts), h.hourAt(Date.parse("2027-01-06T09:00:00Z")), h.hourAt(Date.parse("2027-07-06T12:00:00Z"))]).toEqual(["14:05", "14:05 (11:05 em Brasília)", "9h", "13h"]);
  });
  it("say it once in Brazil", async () => expect((await load("America/Sao_Paulo")).bothClocks(ts)).toBe("11:05"));
});
