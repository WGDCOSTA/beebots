import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { adjust } from "../src/b3/daily/adjust.js";
import { context } from "../src/b3/daily/context.js";
import { build, loadRules, neighbours } from "../src/b3/daily/rules.js";
import { ruleId } from "../src/b3/daily/strategies.js";
import { paper, weekdays } from "./b3-daily-util.js";

const files = (o: Record<string, unknown>) => {
  const dir = mkdtempSync(join(tmpdir(), "b3-rules-"));
  mkdirSync(join(dir, "regras"));
  for (const [name, v] of Object.entries(o)) writeFileSync(join(dir, "regras", name), typeof v === "string" ? v : JSON.stringify(v));
  return dir;
};
const load = (rule: unknown) => loadRules(files({ "minha.json": rule }))[0]!;
const RULE = { nome: "Minha regra", tendencia: { acimaDaMedia: 20 }, gatilho: { ifrAbaixo: [2, 20] }, filtro: { volumeAcimaDe: 1.5 }, saida: { acimaDaMedia: 5 } };

function trace(rule: unknown, closes: number[], volumes: Record<number, number> = {}): string {
  const dates = weekdays(closes.length);
  const rows = paper("AAAA3", dates, closes);
  for (const [i, v] of Object.entries(volumes)) rows[Number(i)]!.volume = v;
  const ctx = context(new Map([["AAAA3", adjust(rows, [], []).days]]), dates, new Map());
  const s = load(rule).prepare(ctx);
  return closes.map((_, i) => (s.score("AAAA3", i) !== null ? "B" : s.exit("AAAA3", i) ? "S" : ".")).join("");
}
const up = Array.from({ length: 30 }, (_, i) => 100 + i);

describe("block rules", () => {
  it("builds a strategy from blocks", () => {
    expect(trace(RULE, [...up, 123, 135], { 30: 2e8 }).slice(-2)).toBe("BS");
    expect(trace(RULE, [...up, 123, 135]).slice(-2)).toBe(".S"); // usual volume
    expect(trace(RULE, [...up, 100, 135], { 30: 2e8 }).slice(-2)).toBe(".S"); // below the trend
    expect(load(RULE).label).toBe("Minha regra");
  });

  it("knows the other blocks", () => {
    expect(trace({ nome: "x", gatilho: { rompeMaxima: 3 }, saida: { abaixoDaMedia: 3 } }, [10, 11, 10, 12, 9])).toBe("..SBS");
    expect(trace({ nome: "x", gatilho: { quedaAbaixoDaMedia: [3, 5] }, saida: { aposPregoes: 4 } }, [10, 10, 10, 8, 10])).toBe("...B.");
    expect(load({ nome: "x", gatilho: { rompeMaxima: 3 }, saida: { aposPregoes: 4 } }).maxDays).toBe(4);
    expect(trace({ nome: "x", tendencia: { retornoPositivo: 3 }, gatilho: { rompeMaxima: 2 }, saida: { aposPregoes: 4 } }, [20, 10, 10, 11, 12])).toBe("....B");
  });

  it.each([
    [{ ...RULE, gatilho: { ifrAbaxo: [2, 10] } }, /minha\.json.*"ifrAbaxo".*ifrAbaixo, rompeMaxima, quedaAbaixoDaMedia/],
    [{ ...RULE, gatilhos: {} }, /minha\.json.*"gatilhos"/],
    [{ ...RULE, gatilho: { ifrAbaixo: 10 } }, /minha\.json.*ifrAbaixo.*2 números/],
    [{ ...RULE, gatilho: { ifrAbaixo: [2.5, 10] } }, /minha\.json.*inteiro/],
    [{ ...RULE, gatilho: {} }, /minha\.json.*gatilho/],
    [{ ...RULE, saida: undefined }, /minha\.json.*saida/],
    [{ ...RULE, nome: "" }, /minha\.json.*nome/],
    ["{ nome", /minha\.json.*JSON/],
  ])("explains in Portuguese, with the file name, what is wrong (%#)", (rule, message) => {
    expect(() => load(rule)).toThrow(message as RegExp);
  });

  it("renaming a rule does not create a new attempt", () => {
    expect(ruleId(load({ ...RULE, nome: "Outra" }))).toBe(ruleId(load(RULE)));
    expect(ruleId(load({ saida: RULE.saida, filtro: RULE.filtro, gatilho: RULE.gatilho, tendencia: RULE.tendencia, nome: "Outra ordem" }))).toBe(ruleId(load(RULE)));
  });

  it("changing only the numbers stays in the same family", () => {
    const other = load({ ...RULE, gatilho: { ifrAbaixo: [3, 15] } });
    expect(other.family).toBe(load(RULE).family);
    expect(ruleId(other)).not.toBe(ruleId(load(RULE)));
    expect(load({ ...RULE, filtro: undefined }).family).not.toBe(load(RULE).family);
  });

  it("rules have no neighbours to hide", () => {
    const near = neighbours(load(RULE));
    // Trend 16/24, RSI period 2 (20% of it rounds back to 2), level 16/24, volume 1.2/1.8, exit 4/6.
    expect(near).toHaveLength(8);
    expect(new Set(near.map(ruleId)).size).toBe(8);
    expect(near.every((s) => s.family === load(RULE).family)).toBe(true);
  });

  it("is rebuilt from what is saved, without the file", () => {
    const s = load(RULE);
    expect(ruleId(build(s.family, s.params, s.label))).toBe(ruleId(s));
    expect(build("medias", { curta: 10, longa: 50 }).label).toBe("Cruzamento de médias");
    expect(() => build("nada", {})).toThrow(/nada/);
  });

  it("no folder means no rules", () => expect(loadRules(mkdtempSync(join(tmpdir(), "b3-")))).toEqual([]));
});
