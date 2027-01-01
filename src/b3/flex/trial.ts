// A strategy of the owner's on the sessions kept here: the recent ones with every trade, and the old years when they were
// downloaded. It runs in a process of its own (tools/b3-flex.ts). Whoever changes a strategy after looking at these numbers
// is choosing by them, so nothing here approves: the best that it can say is that it deserves to be followed without money.
import { b3Time } from "../calendar.js";
import type { C, Day } from "../scalp/candles.js";
import { Days, largestFall } from "../scalp/diary.js";
import { contractOn, days as savedDays, nextSession, type Asset } from "../scalp/download.js";
import { FROZEN } from "../scalp/frozen.js";
import type { Candles } from "../scalp/lab.js";
import { beatsControl, MIN_CONTROL, stats, type Stats } from "../scalp/judge.js";
import { oldDays } from "../scalp/old.js";
import { simulate, type Run, type Target, type Trade } from "../scalp/sim.js";
import { methodOf } from "../scalp/change.js";
import { blockOf } from "./blocks.js";
import { build, RECIPE, ruleOf, targetOf, type Recipe } from "./recipe.js";

/** Sessions looked at, and those that go to the page with their candles. */
const RECENT = 60;
const DRAWN = 8;
const MANY = 200;
const FEW = 30;

export interface Part {
  from: string;
  until: string;
  sessions: number;
  stats: Stats;
  /** The largest fall of the balance, in reais. */
  fall: number;
  /** Share of the versions with random entries that it beats. */
  control: number | null;
}
export interface Trial {
  recent: Part & {
    /** With twice the cost. */
    costly: number;
    /** Entries refused because the target would not pay twice the cost. */
    skipped: number;
    days: Array<{ date: string; reais: number; trades: number }>;
    hours: Array<{ hour: number; reais: number; trades: number }>;
    exits: Array<{ why: string; reais: number; trades: number }>;
    trades: Trade[];
    /** [end, open, high, low, close, contracts] */
    drawn: Array<{ date: string; candles: Array<[number, number, number, number, number, number]> }>;
  };
  old: (Part & { years: Array<{ year: string; reais: number; trades: number }> }) | null;
  /** The bee's own rule on the same sessions, when this is a copy of one. */
  original: { recent: Stats; old: Stats | null } | null;
  /** The same strategy with one number a step away. */
  near: Array<{ what: string; recent: number; old: number | null }>;
  verdict: Verdict;
}
export interface Verdict {
  kind: "perdeu" | "poucos" | "sorte" | "fragil" | "acompanhar";
  reasons: string[];
}

const br = (x: number) => String(Math.round(x * 100) / 100).replace(".", ",");
const reais = (x: number) => `${x < 0 ? "−" : ""}R$ ${new Intl.NumberFormat("pt-BR").format(Math.abs(Math.round(x)))}`;
const total = (r: Run) => r.trades.reduce((a, t) => a + t.reais, 0);
const part = (run: Run, days: Day[], target: Target): Part => ({ from: days[0]!.date, until: days.at(-1)!.date, sessions: days.length, stats: stats(run, days.length), fall: largestFall(run.trades.map((t) => t.reais)), control: run.trades.length ? beatsControl(run, days, target, 1) : null });

function sums<K extends string | number>(trades: Trade[], key: (t: Trade) => K): Array<[K, { reais: number; trades: number }]> {
  const out = new Map<K, { reais: number; trades: number }>();
  for (const t of trades) {
    const k = key(t);
    const x = out.get(k) ?? { reais: 0, trades: 0 };
    out.set(k, { reais: x.reais + t.reais, trades: x.trades + 1 });
  }
  return [...out].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

/** One number at a time, about 15% to each side and at least a step, where it still fits. */
export function neighbours(r: Recipe): Array<{ what: string; recipe: Recipe }> {
  const out: Array<{ what: string; recipe: Recipe }> = [];
  const add = (what: string, recipe: unknown) => {
    const got = RECIPE.safeParse(recipe);
    if (got.success) out.push({ what, recipe: got.data });
  };
  const near = (n: number, step: number) => {
    const far = step * Math.max(1, Math.round((0.15 * n) / step));
    return [n - far, n + far].map((x) => Math.round(x * 100) / 100);
  };
  const pieces = [r.trigger, ...r.filters];
  pieces.forEach((p, i) => {
    const b = blockOf(p.id);
    if (!b?.knob || p.n === null) return;
    for (const n of near(p.n, b.knob.step)) {
      const moved = { ...p, n };
      add(`${b.name}: ${br(n)}`, i ? { ...r, filters: r.filters.map((f, k) => (k === i - 1 ? moved : f)) } : { ...r, trigger: moved });
    }
  });
  const stepOf = { regra: 0.25, dia: 0.05, candles: 1, reais: 50 }[r.stop.kind];
  for (const n of near(r.stop.n, stepOf)) add(`Stop: ${r.stop.kind === "dia" ? `${br(100 * n)}% do dia` : r.stop.kind === "reais" ? reais(n) : r.stop.kind === "candles" ? `${n} candles` : `${br(n)} vez(es)`}`, { ...r, stop: { ...r.stop, n } });
  if (r.exit.kind === "vezes") for (const n of near(r.exit.n, 0.5)) add(`Alvo: ${br(n)} vez(es) o risco`, { ...r, exit: { ...r.exit, n } });
  return out;
}

export function verdictOf(t: { recent: Pick<Trial["recent"], "stats" | "costly" | "control" | "skipped">; old: Pick<Part, "stats" | "control" | "from" | "until"> | null; near: Trial["near"] }): Verdict {
  const { stats: s, costly } = t.recent;
  const recent = s.trades >= FEW ? t.recent : null;
  const old = t.old && t.old.stats.trades >= MANY ? t.old : null;
  const lost: string[] = [];
  if (old && old.stats.total <= 0) lost.push(`perdeu ${reais(-old.stats.total)} em ${old.stats.trades} operações de ${old.from.slice(0, 4)} a ${old.until.slice(0, 4)}`);
  if (recent && s.total <= 0) lost.push(`perdeu ${reais(-s.total)} nos ${s.days} pregões recentes`);
  if (lost.length) return { kind: "perdeu", reasons: lost };
  if (!recent && !old) return { kind: "poucos", reasons: [`só ${s.trades} operações nos pregões recentes: com menos de ${FEW}, o resultado não diz nada`, ...(t.recent.skipped > s.trades ? [`${t.recent.skipped} entradas foram puladas porque o alvo era pequeno demais para pagar o custo`] : [])] };
  const lucky = [old && ["nos anos antigos", old.control!] as const, recent && ["nos pregões recentes", recent.control!] as const].flatMap((x) => (x && x[1] < MIN_CONTROL ? [`${x[0]}, entradas sorteadas com o mesmo stop e o mesmo alvo foram tão bem quanto ela em ${Math.round(100 * (1 - x[1]))}% das vezes (o máximo aceito é 5%)`] : []));
  if (lucky.length) return { kind: "sorte", reasons: lucky };
  const weak: string[] = [];
  if (recent && costly <= 0) weak.push("com o dobro do custo, o lucro some");
  const good = t.near.filter((n) => (old ? n.old! : n.recent) > 0).length;
  if (t.near.length && 2 * good < t.near.length) weak.push(`mudando um só número, ${t.near.length - good} de ${t.near.length} versões perdem dinheiro`);
  if (!old) weak.push(t.old ? `só ${t.old.stats.trades} operações nos anos antigos (mínimo: ${MANY})` : "os anos antigos não estão neste computador, e um mês é pouco");
  if (weak.length) return { kind: "fragil", reasons: weak };
  return { kind: "acompanhar", reasons: ["ganhou nos anos antigos, foi melhor do que entradas sorteadas e continua ganhando com os números vizinhos", recent ? "ganhou também nos pregões recentes" : `os pregões recentes tiveram só ${s.trades} operações e ainda não dizem nada`] };
}

export function tryOut(r: Recipe, d: { dir: string; candles: Candles | null; hidden: string | null }): Trial {
  const { asset, minutes } = r;
  const days = recentDays(asset, d).map((x) => x.day(minutes));
  if (!days.length) throw new Error("Ainda não há pregões guardados para testar. Rode primeiro: pnpm b3:scalp diario");
  const past = oldDays(d.dir, asset, minutes);
  const [m, target] = [build("teste", r), targetOf(r)];
  const run = simulate(m, days, target);
  const before = past.length ? simulate(m, past, target) : null;
  const rule = ruleOf(r.trigger.id);
  const own = rule && { m: methodOf(rule.method), target: rule.target };
  const near = neighbours(r).map(({ what, recipe }) => {
    const [mine, goal] = [build("teste", recipe), targetOf(recipe)];
    return { what, recent: total(simulate(mine, days, goal)), old: past.length ? total(simulate(mine, past, goal)) : null };
  });
  const byDay = new Map(sums(run.trades, (t) => t.date));
  const recent = {
    ...part(run, days, target),
    costly: total(simulate(m, days, target, 2)),
    skipped: run.skippedCost,
    days: days.map((x) => ({ date: x.date, reais: 0, trades: 0, ...byDay.get(x.date) })),
    hours: sums(run.trades, (t) => Math.floor((t.in - b3Time(t.date, "00:00")) / 3_600_000)).map(([hour, x]) => ({ hour, ...x })),
    exits: sums(run.trades, (t) => t.why).map(([why, x]) => ({ why, ...x })),
    trades: run.trades,
    drawn: days.slice(-DRAWN).map((x) => ({ date: x.date, candles: x.candles.map((c: C): [number, number, number, number, number, number] => [c.end, c.o, c.h, c.l, c.c, c.vol]) })),
  };
  const old = before && { ...part(before, past, target), years: sums(before.trades, (t) => t.date.slice(0, 4)).map(([year, x]) => ({ year, ...x })) };
  return {
    recent, old, near,
    original: own ? { recent: stats(simulate(own.m, days, own.target), days.length), old: past.length ? stats(simulate(own.m, past, own.target), past.length) : null } : null,
    verdict: verdictOf({ recent, old, near }),
  };
}

/** From the first session with B3's trades, as the diary does: what came before may be in the vault, which nobody opens. */
function recentDays(asset: Asset, d: { dir: string; candles: Candles | null; hidden: string | null }) {
  const first = savedDays(d.dir, asset)[0]?.date ?? FROZEN.from;
  const last = [savedDays(d.dir, asset).at(-1)?.date, d.candles?.dates(asset).at(-1)?.date].filter((x) => x !== undefined).sort().at(-1);
  const all = new Days(d);
  const out: Array<{ day(m: Recipe["minutes"]): Day }> = [];
  let symbol = "";
  for (let date = first; last !== undefined && date <= last; date = nextSession(date)) {
    if (d.hidden && date <= d.hidden) continue;
    const full = all.full(asset, date);
    if (!full) continue;
    const mine = contractOn(asset, date);
    const gap = symbol && symbol !== mine ? all.gap(asset, date) : undefined;
    symbol = mine;
    out.push({ day: (m) => ({ ...full.day(m), gap }) });
  }
  return out.slice(-RECENT);
}
