// A strategy of the owner's: a trigger (one of the pieces, or the rule of a bee), what else must be true, when, how much it
// may lose and how it leaves. A copy of a frozen rule is another strategy: nothing here changes the bees' rules.
import { z } from "zod";
import { methodOf, teach } from "../scalp/change.js";
import type { C, Minutes } from "../scalp/candles.js";
import { ASSETS, type Asset } from "../scalp/download.js";
import { FROZEN, type Rule } from "../scalp/frozen.js";
import { idea, type Want } from "../scalp/ideas.js";
import { Look, turned } from "../scalp/look.js";
import { explain, reasonOf } from "../scalp/reasons.js";
import { COST, PROFITS, type Method, type Order, type Step, type Target } from "../scalp/sim.js";
import { BLOCKS, blockOf, saysOf } from "./blocks.js";

const HOUR = 3_600_000;
const RULES: readonly Rule[] = FROZEN.rules;
/** Before the id of the rule that a copy starts from. */
const COPY = "regra:";
export const MOST_FILTERS = 6;
/** Candles that each market's rules are already read on. */
export const SIZES: Record<Asset, Minutes[]> = { WIN: [1, 2, 5], WDO: [2, 5] };

const whole = (min: number, max: number) => z.number().int().min(min).max(max);
const PIECE = z.object({ id: z.string(), n: z.number().nullable() }).strict();
const STOP = z.discriminatedUnion("kind", [
  /** The rule's own, times `n`. Only in a copy. */
  z.object({ kind: z.literal("regra"), n: z.number().min(0.5).max(3) }).strict(),
  /** This part of a usual day. */
  z.object({ kind: z.literal("dia"), n: z.number().min(0.05).max(1) }).strict(),
  /** Behind this many candles. */
  z.object({ kind: z.literal("candles"), n: whole(1, 20) }).strict(),
  /** With one contract. */
  z.object({ kind: z.literal("reais"), n: whole(20, 2000) }).strict(),
]);
const EXIT = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("regra") }).strict(),
  /** Times the risk. */
  z.object({ kind: z.literal("vezes"), n: z.number().min(0.5).max(10) }).strict(),
  z.object({ kind: z.literal("lucro"), n: z.number().refine((x) => (PROFITS as readonly number[]).includes(x)) }).strict(),
  z.object({ kind: z.literal("surf") }).strict(),
]);
const onStep = (n: number, { min, step }: { min: number; step: number }) => Math.abs((n - min) / step - Math.round((n - min) / step)) < 1e-6;
function fits({ id, n }: { id: string; n: number | null }, kind: "gatilho" | "filtro"): boolean {
  const b = blockOf(id);
  if (b?.kind !== kind) return false;
  return b.knob ? n !== null && n >= b.knob.min && n <= b.knob.max && onStep(n, b.knob) : n === null;
}

export const RECIPE = z
  .object({
    name: z.string().trim().min(1).max(40),
    asset: z.enum(ASSETS as [Asset, ...Asset[]]),
    minutes: z.union([z.literal(1), z.literal(2), z.literal(5)]),
    trigger: PIECE,
    filters: z.array(PIECE).max(MOST_FILTERS),
    side: z.enum(["ambos", "compra", "venda"]),
    /** Of the close that decides, in Brasília: from `from`, before `until`. */
    from: whole(9, 17),
    until: whole(10, 18),
    stop: STOP,
    exit: EXIT,
    /** Candles that a trade may last. Null: until the session ends. */
    hold: whole(1, 120).nullable(),
    /** Trades in a session. */
    most: whole(1, 20),
    /** Reais per contract. A larger fall retires it. */
    fall: whole(500, 5000),
  })
  .strict()
  .superRefine((r, ctx) => {
    const no = (message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, message });
    const rule = ruleOf(r.trigger.id);
    if (rule) {
      if (r.trigger.n !== null) no("O gatilho não tem número.");
      if (r.asset !== rule.asset || r.minutes !== rule.minutes) no("Uma cópia usa o mesmo ativo e o mesmo tempo de candle da abelha.");
    } else {
      if (!fits(r.trigger, "gatilho")) no("Escolha um gatilho da lista, com o número dentro da faixa.");
      if (r.stop.kind === "regra" || r.exit.kind === "regra") no("O stop e a saída da regra só existem na cópia de uma abelha.");
    }
    if (!SIZES[r.asset].includes(r.minutes)) no("Este tempo de candle não existe para o ativo.");
    if (!r.filters.every((f) => fits(f, "filtro"))) no("Um dos filtros não existe ou está com o número fora da faixa.");
    if (new Set(r.filters.map((f) => f.id)).size < r.filters.length) no("O mesmo filtro aparece duas vezes.");
    if (r.until <= r.from) no("O horário final precisa ser depois do inicial.");
  });
export type Recipe = z.infer<typeof RECIPE>;

/** The bee's rule that a trigger copies. */
export const ruleOf = (trigger: string): Rule | undefined => (trigger.startsWith(COPY) ? RULES.find((r) => r.method === trigger.slice(COPY.length)) : undefined);
export const copyOf = (rule: Rule, name: string): Recipe => ({
  name: name.slice(0, 40), asset: rule.asset, minutes: rule.minutes, trigger: { id: COPY + rule.method, n: null }, filters: [], side: "ambos", from: 9, until: 18,
  stop: { kind: "regra", n: 1 }, exit: { kind: "regra" }, hold: holdOf(methodOf(rule.method)), most: 20, fall: Math.min(5000, Math.max(500, rule.fall)),
});
const holdOf = (m: Method) => (m.hold === undefined ? 20 : Number.isFinite(m.hold) ? m.hold : null);
export const BLANK: Recipe = {
  name: "Minha estratégia", asset: "WIN", minutes: 5, trigger: { id: "recuo-media", n: 21 }, filters: [{ id: "acima-vwap", n: null }], side: "ambos", from: 9, until: 17,
  stop: { kind: "dia", n: 0.2 }, exit: { kind: "vezes", n: 2 }, hold: null, most: 5, fall: 2000,
};

export function targetOf(r: Recipe): Target {
  if (r.exit.kind === "surf") return "surf";
  if (r.exit.kind === "lucro") return `lucro${r.exit.n as (typeof PROFITS)[number]}`;
  return r.exit.kind === "regra" ? ruleOf(r.trigger.id)!.target : "curto";
}

/** The buyers read the chart as it is, the sellers upside down, where prices are negative. */
const isBuyer = (x: Look) => x.at().c > 0;
function allowed(r: Recipe, x: Look): boolean {
  if (r.side !== "ambos" && isBuyer(x) !== (r.side === "compra")) return false;
  if (x.clock < r.from * HOUR || x.clock >= r.until * HOUR) return false;
  return r.filters.every((f) => blockOf(f.id)!.is(x, f.n ?? 0));
}

/** Where the stop goes for an entry at `from`, in the buyers' way of reading. Null: the rule's own. */
function stopAt(r: Recipe, x: Look, from: number): number | null {
  const { stop } = r;
  if (stop.kind === "regra") return null;
  if (stop.kind === "candles") return x.low(stop.n) - x.tick;
  if (stop.kind === "reais") return from - stop.n / COST[r.asset].point;
  return from - Math.max(4, Math.ceil((stop.n * x.dayRange(5, 10)) / x.tick)) * x.tick;
}

function fromPieces(id: string, r: Recipe): Method {
  const trigger = blockOf(r.trigger.id)!;
  const want = (x: Look): Want | false => {
    if (!allowed(r, x) || !trigger.is(x, r.trigger.n ?? 0)) return false;
    const c = x.at().c;
    const stop = stopAt(r, x, c)!;
    const goal = c + (r.exit.kind === "vezes" ? r.exit.n : 2) * (c - stop);
    return Number.isFinite(stop) && stop < c && { level: null, stop, goal, far: goal };
  };
  return idea(id, r.name, want, { hold: r.hold ?? Infinity });
}

function fromRule(id: string, r: Recipe, rule: Rule): Method {
  const m = methodOf(rule.method);
  return {
    ...m, id, name: r.name, hold: r.hold ?? Infinity, fromOld: true,
    start(past, tick): Step {
      const [step, up] = [m.start(past, tick), new Look(past, tick)];
      const down = up.upsideDown();
      return {
        exit: step.exit && ((c, side) => step.exit!(c, side)),
        next(c, i, flat) {
          up.add(c);
          down.add(turned(c));
          const said = step.next(c, i, flat);
          if (!said) return said;
          const [x, s] = [said.side > 0 ? up : down, said.side];
          return allowed(r, x) ? resized(r, said, x, (said.level ?? c.c) * s) : null;
        },
      };
    },
  };
}
/** The order with the owner's stop and target. The target of the rule stays where it was. */
function resized(r: Recipe, o: Order, x: Look, from: number): Order | null {
  const risk = r.stop.kind === "regra" ? (from - o.stop * o.side) * r.stop.n : from - stopAt(r, x, from)!;
  if (!(risk > 0)) return null;
  const goal = r.exit.kind === "vezes" ? risk * r.exit.n : null;
  return { ...o, stop: (from - risk) * o.side, ...(goal !== null && { target: { short: goal, long: goal }, breakeven: goal }) };
}

/** No more than so many trades a session. An order that filled and ended inside one candle counts too. */
function atMost(m: Method, most: number): Method {
  return {
    ...m,
    start(past, tick) {
      const step = m.start(past, tick);
      let [n, wasFlat, asked] = [0, true, null as Order | null];
      return {
        ...step,
        next(c: C, i: number, flat: boolean) {
          const filled = asked && (asked.level === null || (asked.side > 0 ? c.h >= asked.level : c.l <= asked.level));
          if ((wasFlat && !flat) || (flat && filled)) n++;
          wasFlat = flat;
          const said = step.next(c, i, flat);
          const out = said && n >= most ? null : said;
          if (out !== undefined) asked = flat ? out : null;
          return out;
        },
      };
    },
  };
}

export function build(id: string, r: Recipe): Method {
  const rule = ruleOf(r.trigger.id);
  return atMost(rule ? fromRule(id, r, rule) : fromPieces(id, r), r.most);
}

/** Why it gives a signal, as the bees tell. */
function tellOf(r: Recipe) {
  const say = (side: "buy" | "sell") => {
    const rule = ruleOf(r.trigger.id);
    const start = rule ? reasonOf(rule.method)[side] : saysOf(blockOf(r.trigger.id)!, side, r.trigger.n);
    return [start, ...r.filters.map((f) => saysOf(blockOf(f.id)!, side, f.n))].join(" ");
  };
  return { buy: say("buy"), sell: say("sell"), ...(r.from > 9 && { from: r.from }), ...((r.from > 9 || r.until < 18) && { until: r.until }) };
}
/** From here on the simulator and the live signals know it by its id. */
export function learnIt(id: string, r: Recipe): void {
  teach(build(id, r));
  explain(id, tellOf(r));
}

/** What the page builds a strategy with. */
export const catalog = () => ({
  blocks: BLOCKS.map(({ id, kind, name, buy, sell, knob }) => ({ id, kind, name, buy, sell, knob })),
  /** Each bee's rule, ready to be copied. */
  rules: RULES.map((r) => ({ method: r.method, watch: r.watch, recipe: copyOf(r, methodOf(r.method).name), says: reasonOf(r.method) })),
  sizes: SIZES, profits: [...PROFITS], mostFilters: MOST_FILTERS, blank: BLANK,
});
export type Catalog = ReturnType<typeof catalog>;

export interface PieceNow {
  id: string;
  buy: boolean;
  sell: boolean;
}
/** What each piece says at the last closed candle. A rule copied has no pieces to look into. */
export function piecesNow(r: Recipe, past: C[], today: C[]): PieceNow[] {
  if (!today.length) return [];
  const up = new Look(past, COST[r.asset].tick);
  const down = up.upsideDown();
  for (const c of today) {
    up.add(c);
    down.add(turned(c));
  }
  return [r.trigger, ...r.filters].flatMap((p) => {
    const b = BLOCKS.find((x) => x.id === p.id);
    return b ? [{ id: p.id, buy: b.is(up, p.n ?? 0), sell: b.is(down, p.n ?? 0) }] : [];
  });
}
