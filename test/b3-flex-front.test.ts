import { beforeAll, describe, expect, it } from "vitest";
import { answer, beesOf, boxesOf, fill, moved, PREFS, put, readPrefs, same, without } from "../dashboard/src/flexModel.js";
import type { FlexView } from "../src/b3/admin.js";
import { catalog, type Catalog, type Recipe } from "../src/b3/flex/recipe.js";

let c: Catalog;
beforeAll(() => {
  c = catalog();
});
const ids = (r: Recipe) => boxesOf(r, c, (m) => m).boxes.map((b) => b.id);
const block = (kind: string, not: string[] = []) => c.blocks.find((b) => b.kind === kind && !not.includes(b.id))!;

describe("a strategy as boxes", () => {
  it("goes from the market to the account, with every arrow between boxes that exist", () => {
    for (const r of [c.blank, { ...c.blank, filters: [] }, ...c.rules.map((x) => x.recipe)]) {
      const { boxes, arrows } = boxesOf(r, c, (m) => m);
      const all = new Set(boxes.map((b) => b.id));
      expect(all.size).toBe(boxes.length);
      for (const [a, b] of arrows) expect(all.has(a) && all.has(b)).toBe(true);
      // Every box but the ends has a way in and a way out.
      for (const b of boxes) {
        expect(arrows.some(([, to]) => to === b.id)).toBe(b.id !== "mercado");
        expect(arrows.some(([from]) => from === b.id)).toBe(b.id !== "conta");
      }
      const places = new Set(boxes.map((b) => `${b.x} ${b.y}`));
      expect(places.size).toBe(boxes.length);
      for (const b of boxes) expect(b.text + (b.other ?? "")).not.toMatch(/#|@|undefined|null|NaN/);
    }
  });

  it("takes a filter once, up to the most there can be, and lets it go", () => {
    let r: Recipe = { ...c.blank, filters: [] };
    const used: string[] = [];
    for (let i = 0; i < c.mostFilters; i++) {
      const b = block("filtro", used);
      used.push(b.id);
      r = put(r, b, c) as Recipe;
    }
    expect(ids(r).filter((x) => x.startsWith("filtro:"))).toHaveLength(c.mostFilters);
    expect(put(r, block("filtro", used), c)).toMatch(/Cabem até/);
    expect(put({ ...r, filters: r.filters.slice(0, 1) }, c.blocks.find((b) => b.id === used[0])!, c)).toMatch(/já está/);
    expect(without(r, used[0]!).filters.map((f) => f.id)).toEqual(used.slice(1));
  });

  it("does not keep the stop of a rule whose entry was changed", () => {
    const copy = c.rules[0]!.recipe;
    expect(copy.stop.kind).toBe("regra");
    const r = put(copy, block("gatilho"), c) as Recipe;
    expect([r.stop.kind, r.exit.kind]).not.toContain("regra");
  });

  it("writes the number of a piece in its words, and looks past the name when comparing", () => {
    expect(fill("acima de # e abaixo de @", 30)).toBe("acima de 30 e abaixo de 70");
    expect(same(c.blank, { ...c.blank, name: "outro" })).toBe(true);
    expect(same(c.blank, { ...c.blank, most: c.blank.most + 1 })).toBe(false);
  });
});

describe("the bees now", () => {
  const row = (id: string, over = {}) => ({ id, name: id, team: "equipe", trades: 0, wins: 0, net: 0, balance: 0, fall: 0, ...over });
  const rule = (method: string, over = {}) => ({ method, asset: "WIN", minutes: 5, waiting: "o rompimento", signal: null, ...over });
  const bee = (method: string, over = {}) => ({ method, position: null, stopped: null, retired: null, today: { reais: 0, trades: 0 }, ...over });
  const view = (gray: string | null = null) =>
    ({
      today: "2027-01-05", from: "2027-01-04", closed: [], open: [], decisions: [], says: {},
      bees: [row("a"), row("b"), row("c"), row("d"), row("minha-1", { team: "minhas" }), row("minha-2", { team: "minhas" })],
      live: {
        signals: { assets: [{ asset: "WIN", gray }], rules: [rule("a"), rule("b", { signal: { side: -1, invite: true } }), rule("c"), rule("d")] },
        team: { bees: [bee("a"), bee("b"), bee("c", { position: { side: 1, entry: 1, stop: 0, contracts: 1, signalAt: 1 } }), bee("d", { stopped: "pausada por você" })], limits: { risk: 500, day: 2000, contracts: 5 } },
        night: { bee: { position: null, waiting: null, retired: false } },
        mine: { signals: { rules: [rule("minha-1")] }, team: { bees: [bee("minha-1")] } },
      },
    }) as unknown as FlexView;

  it("says what each is doing, the owner's strategies from their own account", () => {
    expect(beesOf(view()).map((b) => [b.id, b.state])).toEqual([["a", "esperando"], ["b", "sinal"], ["c", "operando"], ["d", "parada"], ["minha-1", "esperando"], ["minha-2", "parada"]]);
    expect(beesOf(view())[1]!.text).toBe("sinal de venda agora");
    expect(beesOf(view("Pregão fechado"))[0]!.state).toBe("fechado");
  });

  it("answers without promising anything", () => {
    const m = view();
    const say = { money: (x: number) => `R$ ${x}`, time: String, price: (_: string, x: number) => String(x) };
    const all = beesOf(m);
    expect(answer(all[4]!, "prova", m, say)).toMatch(/^Nada ainda/);
    expect(answer(all[0]!, "ultima", m, say)).toMatch(/Não dei nenhum sinal/);
    expect(answer(all[0]!, "vai", m, say)).toMatch(/Ainda não fechei/);
    m.bees[0] = { ...m.bees[0]!, trades: 5, wins: 4, net: 300 };
    expect(answer(beesOf(m)[0]!, "vai", m, say)).toMatch(/pode ser só sorte/);
  });
});

describe("the owner's choices", () => {
  it("come back as they were, and never broken", () => {
    const mine = { ...PREFS, group: "todas", columns: 3, hidden: ["risco"], every: 60 } as const;
    expect(readPrefs(JSON.stringify(mine))).toEqual(mine);
    for (const bad of [null, "", "{", "null", '{"columns":9,"group":"x","hidden":"y","every":"5"}']) expect(readPrefs(bad)).toEqual(PREFS);
  });

  it("move a card one place, and not past the ends", () => {
    expect(moved(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moved(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
  });
});
