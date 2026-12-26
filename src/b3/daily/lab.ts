// Runs every strategy ever tried, chooses one per family, judges it, and guards the vault: the years nobody may look at
// until a strategy has passed everything else, and then only once.
import { linked, type Linked } from "./adjust.js";
import { context, type Ctx } from "./context.js";
import type { SplitEvent } from "./events.js";
import { beats, byYear, cdiRun, excess, judgeChoice, judgeVault, luck, stats, type Verdict } from "./judge.js";
import { buyAndHold, simulate, type Options, type Run, type Trade } from "./sim.js";
import type { DailyStore } from "./store.js";
import { ruleId, type Strategy } from "./strategies.js";
import { linkedVolumes, universe } from "./universe.js";

const CREATION = { from: "2010-01-01", to: "2018-12-31" };
const CHOICE = { from: "2019-01-01", to: "2022-12-31" };
const VAULT = { from: "2023-01-01", to: "9999" };

export interface LabDeps {
  now: string;
  log(s: string): void;
  manual: ReadonlyMap<string, SplitEvent[]>;
  /** The first batch and the owner's rules. */
  strategies: Strategy[];
  build(family: string, params: Record<string, number>, label?: string): Strategy;
  neighbours(s: Strategy): Strategy[];
}

export interface ReportRow {
  family: string;
  params: Record<string, number>;
  label: string;
  /** 2019–2022, after costs. */
  total: number;
  year: number;
  drawdown: number;
  /** The same with double costs. */
  total2x: number;
  /** Estimated income tax over the initial capital. */
  tax: number;
  trades: number;
  beatsCdi: boolean;
  vault: "—" | "lucro" | "prejuízo";
  status: "Aprovada" | "Pronta para o cofre" | "Reprovada";
  reasons: string[];
  /** Part of the gains and losses that crossed a dividend of unknown value. */
  missingCashShare: number;
}

export interface Report {
  created: string;
  dataUntil: string;
  attempts: number;
  pending: number;
  rows: ReportRow[];
}

/** Everything as a multiple of the initial money, at each month's end. */
export interface Curve {
  dates: string[];
  strategy: number[];
  cdi: number[];
  hold: number[];
  years: Array<{ year: string; strategy: number; cdi: number; hold: number }>;
  falls: Array<{ from: string; bottom: string; back: string | null; depth: number }>;
  trades: Trade[];
}

export interface Detail {
  choice: Curve;
  vault: Curve | null;
}

export interface VaultEntry {
  ruleId: string;
  opened: string;
  /** Null: it was opened, but the test never finished. */
  verdict: (Verdict & { profit: boolean }) | null;
}

function load(store: DailyStore, until: string, manual: LabDeps["manual"]): { ctx: Ctx; market: Linked } {
  const sessions = store.sessions().filter((d) => d <= until);
  const keys = new Set([...universe(linkedVolumes(store, sessions), sessions).values()].flat());
  const market = linked(store, keys, manual);
  return { ctx: context(market.series, sessions, store.cdi()), market };
}

function curve(run: Run, cdi: Run, hold: Run): Curve {
  const month = run.dates.flatMap((d, i) => (i === 0 || run.dates[i + 1]?.slice(0, 7) !== d.slice(0, 7) ? [i] : []));
  const at = (r: Run) => month.map((i) => Number((r.equity[i]! / r.equity[0]!).toFixed(4)));
  const yearly = [run, cdi, hold].map((r) => {
    let before = r.equity[0]!;
    return byYear(r).map(({ gain }) => {
      const part = gain / before;
      before += gain;
      return part;
    });
  });
  return {
    dates: month.map((i) => run.dates[i]!),
    strategy: at(run),
    cdi: at(cdi),
    hold: at(hold),
    years: byYear(run).map(({ year }, k) => ({ year, strategy: yearly[0]![k]!, cdi: yearly[1]![k]!, hold: yearly[2]![k]! })),
    falls: falls(run),
    trades: run.trades,
  };
}

/** The 5 deepest falls, each from a peak to the day it was recovered. */
export function falls(run: Run): Curve["falls"] {
  const out: Curve["falls"] = [];
  let top = 0;
  let open: Curve["falls"][number] | null = null;
  run.equity.forEach((e, i) => {
    if (e >= run.equity[top]!) {
      if (open) open.back = run.dates[i]!;
      open = null;
      top = i;
      return;
    }
    const depth = 1 - e / run.equity[top]!;
    if (!open) out.push((open = { from: run.dates[top]!, bottom: run.dates[i]!, back: null, depth }));
    else if (depth > open.depth) Object.assign(open, { bottom: run.dates[i]!, depth });
  });
  return out.sort((a, b) => b.depth - a.depth).slice(0, 5);
}

/** Mean over deviation: how steady the gain above the interbank rate was. */
function steadiness(x: Float64Array): number {
  const m = x.reduce((a, b) => a + b, 0) / x.length;
  const sd = Math.sqrt(x.reduce((a, b) => a + (b - m) ** 2, 0) / x.length);
  return sd < 1e-9 ? 0 : m / sd;
}

const missingShare = (trades: Trade[]) => {
  const size = (list: Trade[]) => list.reduce((s, t) => s + Math.abs(t.pnl), 0);
  return size(trades) ? size(trades.filter((t) => t.missingCash)) / size(trades) : 0;
};

const ORDER = ["Aprovada", "Pronta para o cofre", "Reprovada"];
const sorted = (rows: ReportRow[]) => rows.sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || b.total - a.total);

export function runLab(store: DailyStore, d: LabDeps): Report {
  return choose(store, d).report;
}

function choose(store: DailyStore, d: LabDeps): { report: Report; chosen: Map<string, Strategy> } {
  const last = store.sessions().at(-1);
  if (!last || last < CHOICE.to || !store.cdi().size) throw new Error("Faltam cotações até o fim de 2022. Rode primeiro: pnpm b3:lab baixar");
  d.log("Preparando os preços...");
  const { ctx, market } = load(store, CHOICE.to, d.manual);
  const periods = [CREATION, CHOICE].map((p) => {
    const o: Options = { ...p, costX: 1 };
    return { o, cdi: cdiRun(ctx, o), hold: buyAndHold(ctx, o) };
  });
  const [creation, choice] = periods as [(typeof periods)[number], (typeof periods)[number]];

  const done = new Map<string, { s: Strategy; candidate: boolean; run: Run; early: Float64Array; excess: Float64Array }>();
  const test = (s: Strategy, candidate: boolean) => {
    if (done.has(ruleId(s))) return done.get(ruleId(s))!;
    const [a, b] = [simulate(s, ctx, creation.o), simulate(s, ctx, choice.o)];
    const early = excess(a, creation.cdi);
    const entry = { s, candidate, run: b, early, excess: Float64Array.of(...early, ...excess(b, choice.cdi)) };
    done.set(ruleId(s), entry);
    return entry;
  };

  store.putAttempts(d.strategies, true, d.now);
  const attempts = store.attempts();
  attempts.forEach((a, i) => {
    if (i % 10 === 0) d.log(`Testando: ${i} de ${attempts.length}.`);
    test(d.build(a.family, a.params, a.label), a.candidate);
  });

  const chosen = new Map<string, Strategy>();
  for (const { s, candidate, early } of done.values()) {
    const best = chosen.get(s.family);
    if (candidate && (!best || steadiness(early) > steadiness(done.get(ruleId(best))!.early))) chosen.set(s.family, s);
  }
  d.log("Testando os parâmetros vizinhos...");
  const near = new Map([...chosen].map(([family, s]) => [family, d.neighbours(s)]));
  store.putAttempts([...near.values()].flat(), false, d.now);
  for (const n of [...near.values()].flat()) test(n, false);

  const all = [...done.values()];
  const rows: ReportRow[] = [];
  const details = new Map<string, Detail>();
  for (const [family, s] of chosen) {
    const mine = done.get(ruleId(s))!;
    const run2x = simulate(s, ctx, { ...choice.o, costX: 2 });
    const verdict = judgeChoice({
      run: mine.run,
      run2x,
      cdi: choice.cdi,
      hold: choice.hold,
      neighbours: near.get(family)!.map((n) => done.get(ruleId(n))!.run),
      luck: luck(all.map((x) => x.excess), all.indexOf(mine)),
    });
    const row: ReportRow = {
      family,
      params: s.params,
      label: s.label,
      ...stats(mine.run),
      total2x: stats(run2x).total,
      tax: mine.run.tax / mine.run.equity[0]!,
      trades: mine.run.trades.length,
      beatsCdi: beats(mine.run, choice.cdi),
      vault: "—",
      status: verdict.passed ? "Pronta para o cofre" : "Reprovada",
      reasons: verdict.reasons,
      missingCashShare: missingShare(mine.run.trades),
    };
    rows.push(withVault(row, store.vault(family)));
    details.set(family, { choice: curve(mine.run, choice.cdi, choice.hold), vault: store.detail(family)?.vault ?? null });
  }
  const report: Report = { created: d.now, dataUntil: last, attempts: store.attempts().length, pending: market.pending.length, rows: sorted(rows) };
  store.putReport(report, details);
  return { report, chosen };
}

/** Once opened, the vault has the last word. */
function withVault(row: ReportRow, entry: VaultEntry | null): ReportRow {
  if (!entry) return row;
  if (!entry.verdict) return { ...row, status: "Reprovada", reasons: ["o cofre foi aberto, mas o teste não terminou; esta família não pode ser testada de novo"] };
  const { passed, profit, reasons } = entry.verdict;
  return { ...row, vault: profit ? "lucro" : "prejuízo", status: passed ? "Aprovada" : "Reprovada", reasons: reasons.map((r) => `no cofre: ${r}`) };
}

export function openVault(store: DailyStore, family: string, d: LabDeps): Verdict {
  const before = store.vault(family);
  if (before) throw new Error(`O cofre de "${family}" já foi aberto em ${before.opened.slice(0, 10).split("-").reverse().join("/")}. Cada família tem uma única chance.`);
  const { report, chosen } = choose(store, d);
  const row = report.rows.find((r) => r.family === family);
  if (!row) throw new Error(`A família "${family}" não existe. Famílias: ${report.rows.map((r) => r.family).join(", ")}.`);
  if (row.status !== "Pronta para o cofre") throw new Error(`"${family}" não passou nas provas de 2019 a 2022: ${row.reasons.join("; ")}.`);

  const s = chosen.get(family)!;
  store.openVault(family, ruleId(s), d.now); // before looking: a crash from here on still spends the chance
  d.log("Cofre aberto. Testando de 2023 até hoje...");
  const { ctx } = load(store, VAULT.to, d.manual);
  const o: Options = { ...VAULT, costX: 1 };
  const [run, cdi, hold] = [simulate(s, ctx, o), cdiRun(ctx, o), buyAndHold(ctx, o)];
  const verdict = judgeVault({ run, run2x: simulate(s, ctx, { ...o, costX: 2 }), cdi, hold });
  store.closeVault(family, { ...verdict, profit: stats(run).total > 0 });

  const details = new Map(report.rows.map((r) => [r.family, store.detail(r.family)!]));
  details.get(family)!.vault = curve(run, cdi, hold);
  store.putReport({ ...report, rows: sorted(report.rows.map((r) => (r === row ? withVault(r, store.vault(family)) : r))) }, details);
  return verdict;
}
