// Strategies the owner writes as ready-made blocks in data/b3/regras/*.json, without programming. A rule becomes a
// family (which blocks) plus numbers, so changing its name or its numbers does not make it a new idea.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { above, highest, mean, median, rsi } from "./indicators.js";
import { FAMILIES, perShare, ruleId, type Strategy, type Stretch } from "./strategies.js";

/** Per day of a stretch: a number when the condition holds (its strength), NaN when it does not. */
type Block = (s: Stretch, ...n: number[]) => (j: number) => number;
const when = (ok: boolean, strength = 1) => (ok ? strength : NaN);

const aboveMean: Block = ({ close }, n) => {
  const m = mean(close, n!);
  return (j) => when(above(close[j]!, m[j]!));
};

interface Spec {
  /** Limits of each number; whole numbers unless `decimal`. */
  numbers: Array<{ min: number; max: number; decimal?: true }>;
  block: Block;
}
const WINDOW = { min: 2, max: 400 };

const BLOCKS: Record<"tendencia" | "gatilho" | "filtro" | "saida", Record<string, Spec>> = {
  tendencia: {
    acimaDaMedia: { numbers: [WINDOW], block: aboveMean },
    retornoPositivo: { numbers: [WINDOW], block: ({ close }, n) => (j) => when(j >= n! && above(close[j]!, close[j - n!]!)) },
  },
  gatilho: {
    ifrAbaixo: {
      numbers: [WINDOW, { min: 1, max: 99, decimal: true }],
      block: ({ close }, n, x) => {
        const r = rsi(close, n!);
        return (j) => when(r[j]! < x!, x! - r[j]!);
      },
    },
    rompeMaxima: {
      numbers: [WINDOW],
      block: ({ close }, n) => {
        const top = highest(close, n!);
        return (j) => when(j > 0 && above(close[j]!, top[j - 1]!), close[j]! / top[j - 1]! - 1);
      },
    },
    quedaAbaixoDaMedia: {
      numbers: [WINDOW, { min: 0.1, max: 90, decimal: true }],
      block: ({ close }, n, pct) => {
        const m = mean(close, n!);
        return (j) => when(above(m[j]! * (1 - pct! / 100), close[j]!), 1 - close[j]! / m[j]!);
      },
    },
  },
  filtro: {
    volumeAcimaDe: {
      numbers: [{ min: 0.1, max: 100, decimal: true }],
      block: ({ volume }, k) => {
        const usual = median(volume, 20);
        return (j) => when(j > 0 && volume[j]! > k! * usual[j - 1]!);
      },
    },
    forcaAcimaDoIndice: {
      numbers: [WINDOW],
      block: ({ close, at, ctx }, n) => (j) => when(j >= n! && above(close[j]! / close[j - n!]!, ctx.index[at[j]!]! / ctx.index[at[j - n!]!]!)),
    },
  },
  saida: {
    acimaDaMedia: { numbers: [WINDOW], block: aboveMean },
    abaixoDaMedia: {
      numbers: [WINDOW],
      block: ({ close }, n) => {
        const m = mean(close, n!);
        return (j) => when(above(m[j]!, close[j]!));
      },
    },
    aposPregoes: { numbers: [{ min: 1, max: 400 }], block: () => () => NaN },
  },
};
type Part = keyof typeof BLOCKS;
const PARTS = Object.keys(BLOCKS) as Part[];
const PREFIX = "regra:";

/** A strategy from what is saved about it: a family of the first batch, or a rule of blocks. */
export function build(family: string, params: Record<string, number>, label?: string): Strategy {
  const known = FAMILIES[family];
  if (known) return known.make(params);
  if (!family.startsWith(PREFIX)) throw new Error(`Família desconhecida: ${family}.`);

  const blocks = family.slice(PREFIX.length).split("+").map((key) => {
    const [part, name] = key.split(".") as [Part, string];
    const spec = BLOCKS[part]?.[name];
    if (!spec) throw new Error(`Família desconhecida: ${family}.`);
    return { part, spec, n: spec.numbers.map((_, i) => params[`${key}.${i}`]!) };
  });
  return {
    family,
    label: label ?? "Regra sem nome",
    params,
    maxDays: params["saida.aposPregoes.0"],
    prepare: (ctx) =>
      perShare(ctx, (s, score, exit) => {
        const ready = blocks.map((b) => ({ part: b.part, at: b.spec.block(s, ...b.n) }));
        const trigger = ready.find((b) => b.part === "gatilho")!;
        const conditions = ready.filter((b) => b.part === "tendencia" || b.part === "filtro");
        const exits = ready.filter((b) => b.part === "saida");
        s.close.forEach((_, j) => {
          if (exits.some((b) => !Number.isNaN(b.at(j)))) exit[j] = 1;
          else if (conditions.every((b) => !Number.isNaN(b.at(j)))) score[j] = trigger.at(j);
        });
      }),
  };
}

/** The same strategy with each number moved 20% down and up, one at a time. */
export function neighbours(s: Strategy): Strategy[] {
  const seen = new Set([ruleId(s)]);
  return Object.entries(s.params)
    .flatMap(([key, v]) => {
      const [part, name, i] = key.split(".");
      const decimal = part! in BLOCKS ? BLOCKS[part as Part][name!]!.numbers[Number(i)]!.decimal : key === "x" || key === "k";
      return [0.8, 1.2].map((f) => build(s.family, { ...s.params, [key]: decimal ? Number((v * f).toFixed(4)) : Math.max(1, Math.round(v * f)) }, s.label));
    })
    .filter((n) => !seen.has(ruleId(n)) && seen.add(ruleId(n)));
}

export function loadRules(dir: string): Strategy[] {
  const folder = join(dir, "regras");
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => parse(join(folder, f)));
}

function parse(path: string): Strategy {
  const fail = (why: string): never => {
    throw new Error(`Regra ${basename(path)}: ${why}.`);
  };
  const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
  let rule: unknown;
  try {
    rule = JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    fail("o arquivo não é um JSON válido; confira vírgulas, aspas e chaves");
  }
  if (!isObject(rule)) return fail("o arquivo não é um JSON com blocos");
  const { nome, ...parts } = rule;
  if (typeof nome !== "string" || !nome.trim()) return fail('falta o "nome"');

  const params: Record<string, number> = {};
  const keys: string[] = [];
  for (const part of Object.keys(parts)) if (!PARTS.includes(part as Part)) fail(`"${part}" não existe. Use: nome, ${PARTS.join(", ")}`);
  for (const part of PARTS) {
    const chosen = parts[part] ?? {};
    if (!isObject(chosen)) return fail(`"${part}" precisa ser um bloco entre chaves`);
    const names = Object.keys(chosen).sort();
    const options = Object.keys(BLOCKS[part]).join(", ");
    if (part === "gatilho" && names.length !== 1) fail(`"gatilho" precisa ter exatamente um destes: ${options}`);
    if (part === "saida" && !names.length) fail(`"saida" precisa ter pelo menos um destes: ${options}`);
    for (const name of names) {
      const spec = Object.hasOwn(BLOCKS[part], name) ? BLOCKS[part][name] : undefined;
      if (!spec) return fail(`"${name}" não existe em "${part}". Use: ${options}`);
      const given = [chosen[name]].flat();
      if (given.length !== spec.numbers.length) fail(`"${name}" precisa de ${spec.numbers.length === 1 ? "1 número" : `${spec.numbers.length} números, entre colchetes`}`);
      spec.numbers.forEach(({ min, max, decimal }, i) => {
        const v = given[i];
        if (typeof v !== "number" || !(v >= min && v <= max) || (!decimal && !Number.isInteger(v))) fail(`"${name}" precisa de um número ${decimal ? "" : "inteiro "}de ${min} a ${max}`);
        params[`${part}.${name}.${i}`] = v as number;
      });
      keys.push(`${part}.${name}`);
    }
  }
  return build(PREFIX + keys.join("+"), params, nome.trim());
}
