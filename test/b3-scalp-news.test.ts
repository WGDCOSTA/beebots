import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { b3Time, sessionOn } from "../src/b3/calendar.js";
import { Agenda, refreshNews } from "../src/b3/scalp/news.js";

const item = (titulo: string, data_divulgacao: string) => ({ titulo, data_divulgacao });
const ITEMS = [
  item("Índice Nacional de Preços ao Consumidor Amplo", "12/01/2027 12:00:00"),
  item("Índice Nacional de Preços ao Consumidor", "12/01/2027 12:00:00"),
  item("Índice Nacional de Preços ao Consumidor Amplo 15", "26/01/2027 12:00:00"),
  item("Pesquisa Mensal de Serviços", "13/01/2027 12:00:00"),
  item("Sistema de Contas Nacionais Trimestrais", "02/03/2027 12:00:00"),
];
const TODAY = b3Time("2027-01-04", "21:30");

describe("the pause at news", () => {
  let dir: string;
  let asked: string[];
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "news-"));
    asked = [];
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const refresh = (body: unknown, now = TODAY, status = 200) =>
    refreshNews({ dir, now, fetch: (async (url: string) => (asked.push(String(url)), new Response(JSON.stringify(body), { status }))) as unknown as typeof fetch });
  const agenda = () => new Agenda(dir);
  const pause = (date: string, time: string) => agenda().pause(b3Time(date, time))?.name ?? null;

  it("goes from five minutes before to fifteen after", async () => {
    expect(await refresh({ items: ITEMS })).toBe(3);
    expect(["08:54", "08:55", "09:00", "09:14", "09:15"].map((t) => pause("2027-01-12", t))).toEqual([null, "IPCA", "IPCA", "IPCA", null]);
    expect(pause("2027-01-26", "09:05")).toBe("IPCA-15");
    expect(pause("2027-03-02", "09:05")).toBe("PIB do Brasil");
    expect(pause("2027-01-13", "09:05")).toBeNull();
    expect(asked[0]).toMatch(/^https:\/\/servicodados\.ibge\.gov\.br\/.*de=01-04-2027/);
  });
  it("follows the clock of New York", () => {
    // Brasília is two hours ahead in winter, and one from 14 March to 7 November.
    expect(["10:24", "10:25", "10:44", "10:45"].map((t) => pause("2027-01-08", t))).toEqual([null, "Emprego dos EUA", "Emprego dos EUA", null]);
    expect(pause("2027-04-13", "09:30")).toBe("Inflação dos EUA");
    expect(pause("2027-04-13", "10:30")).toBeNull();
    expect(["15:54", "15:55", "16:59", "17:00"].map((t) => pause("2027-01-27", t))).toEqual([null, "Juros dos EUA (Fed)", "Juros dos EUA (Fed)", null]);
    expect(pause("2027-06-09", "15:30")).toBe("Juros dos EUA (Fed)");
  });
  it("shows the pause of now, the day's news and the next one", async () => {
    await refresh({ items: ITEMS }, b3Time("2027-01-11", "21:30"));
    const v = agenda().view(b3Time("2027-01-12", "09:03"));
    expect(v.now).toEqual({ name: "IPCA", until: b3Time("2027-01-12", "09:15") });
    expect(v.today).toEqual([{ name: "IPCA", at: b3Time("2027-01-12", "09:00"), pauses: true }]);
    expect(v.next).toMatchObject({ name: "Inflação dos EUA", at: b3Time("2027-01-13", "10:30") });
    expect(v.warning).toBeNull();
  });
  it("tells of the Copom, which decides after the close, without a pause", () => {
    const v = agenda().view(b3Time("2027-03-17", "10:00"));
    expect(v.today).toEqual([
      { name: "Juros dos EUA (Fed)", at: b3Time("2027-03-17", "15:00"), pauses: true },
      { name: "Copom", at: null, pauses: false },
    ]);
    expect(pause("2027-03-17", "18:00")).toBeNull();
  });
  it("warns when the dates of the IBGE are missing or old, or the American ones end", async () => {
    expect(agenda().view(TODAY).warning).toContain("pnpm b3:scalp diario");
    await refresh({ items: ITEMS });
    expect(agenda().view(TODAY + 7 * 86_400_000).warning).toBeNull();
    expect(agenda().view(TODAY + 8 * 86_400_000).warning).toContain("pnpm b3:scalp diario");
    await refresh({ items: ITEMS }, b3Time("2027-12-20", "21:00"));
    expect(agenda().view(b3Time("2027-12-20", "21:00")).warning).toContain("31/12/2027");
  });
  it("a bad answer keeps the dates already here, and a broken file does not stop the American pauses", async () => {
    await refresh({ items: ITEMS });
    await expect(refresh({ items: [] })).rejects.toThrow("IBGE");
    await expect(refresh({ items: [item("Índice Nacional de Preços ao Consumidor Amplo", "2027-01-12")] })).rejects.toThrow("IBGE");
    await expect(refresh({}, TODAY, 500)).rejects.toThrow("IBGE");
    expect(pause("2027-01-12", "09:05")).toBe("IPCA");
    writeFileSync(join(dir, "noticias.json"), "{");
    expect(pause("2027-01-12", "09:05")).toBeNull();
    expect(pause("2027-01-08", "10:30")).toBe("Emprego dos EUA");
    expect(agenda().view(TODAY).warning).toContain("diario");
  });
  it("sees dates that came while it was open", async () => {
    const open = agenda();
    expect(open.pause(b3Time("2027-01-11", "09:00"))).toBeNull();
    await refresh({ items: ITEMS });
    expect(open.pause(b3Time("2027-01-12", "09:00"))?.name).toBe("IPCA");
  });
  it("has twelve dates of each American report and eight of the Fed, all on weekdays", () => {
    const a = agenda();
    const names: string[] = [];
    for (let t = Date.parse("2027-01-01T15:00:00Z"); t < Date.parse("2028-01-01T00:00:00Z"); t += 86_400_000)
      for (const n of a.view(t).today) {
        names.push(n.name);
        const day = sessionOn("win", new Date(t).toISOString().slice(0, 10));
        expect(day.status === "closed" && day.reason === "Fim de semana").toBe(false);
      }
    expect(Object.fromEntries([...new Set(names)].map((n) => [n, names.filter((x) => x === n).length]))).toEqual({ "Emprego dos EUA": 12, "Inflação dos EUA": 12, "Juros dos EUA (Fed)": 8, Copom: 8 });
  });
});
