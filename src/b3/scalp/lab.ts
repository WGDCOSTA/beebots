// Runs every combination of method, asset, candle and target. With B3's trades (about a month) it can only reject. With
// a year of candles it can approve, once a method also earns in the vault: months that nothing here looks at before.
import { readFileSync } from "node:fs";
import { luck } from "../daily/judge.js";
import { b3Time } from "../calendar.js";
import type { B3Store } from "../store.js";
import type { Bar } from "../types.js";
import { fromBars, fromTicks, type Day, type Minutes } from "./candles.js";
import { ASSETS, contractOn, days as savedDays, type Asset } from "./download.js";
import { approve, approveVault, beatsControl, judgeOld, screen, stats, type Old, type Stats, type Verdict } from "./judge.js";
import { oldDays } from "./old.js";
import { METHODS } from "./setups.js";
import { PROFITS, simulate, type Method, type Run, type Target, type Trade } from "./sim.js";
import type { Period, ScalpStore } from "./store.js";
import { unpack } from "./trades.js";

export type Source = "negocios" | "candles";
export type Status = "Reprovado" | "Poucos dados" | "Promissor" | "Pronto para o cofre" | "Aprovado";

export interface ScalpRow {
  id: string;
  method: string;
  name: string;
  asset: Asset;
  minutes: Minutes;
  target: Target;
  stats: Stats;
  /** Total without the 3 best trades: how much depends on a few. */
  withoutBest: number;
  /** Total with twice the costs. */
  total2x: number;
  /** Trades only: the same days simulated from one-minute bars, to show how much the candles hide. */
  fromBars: number | null;
  /** Trades only: the same test in past years. Null = without candles of this size, or already rejected. */
  old: Old | null;
  /** Share of random versions beaten. Null = not measured, because the method had already failed. */
  control: number | null;
  skippedCost: number;
  status: Status;
  reasons: string[];
}

export interface ScalpReport {
  source: Source;
  created: string;
  from: string;
  until: string;
  sessions: number;
  attempts: number;
  rows: ScalpRow[];
}

export interface ScalpDetail {
  days: Array<{ date: string; reais: number }>;
  hours: Array<{ hour: number; trades: number; reais: number }>;
  trades: Trade[];
}

/** One-minute bars by session, oldest first. */
export interface Candles {
  /** `series` is where the bars are, when not under the contract itself. */
  dates(asset: Asset): Array<{ date: string; symbol: string; series?: string }>;
  bars(symbol: string, date: string): Bar[];
}

interface Common {
  store: ScalpStore;
  log(s: string): void;
  now: string;
  methods?: Method[];
  targets?: readonly Target[];
}
type ApproveDeps = Common & { candles: Candles };

const MINUTES: readonly Minutes[] = [1, 2, 5];
const TARGETS: readonly Target[] = ["curto", "longo", "zero", "zerocedo"];
/** In the mini dollar the round trip costs more than most of these gains. */
const TARGETS_OF: Record<Asset, readonly Target[]> = { WIN: [...TARGETS, ...PROFITS.map((x) => `lucro${x}` as const), "surf"], WDO: TARGETS };
const BEST = 3;
const VAULT_MONTHS = 3;
const TRAIN_MONTHS = 9;
/** The longest stretch without a session is Carnival's, from Friday to Wednesday. */
const MAX_GAP_DAYS = 7;
/** On Ash Wednesday the market opens at 13:00 and still has over 300. */
export const MIN_BARS = 200;

const DAY_MS = 86_400_000;
const br = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const total = (r: Run) => r.trades.reduce((a, t) => a + t.reais, 0);
const withoutBest = (r: Run) => r.trades.map((t) => t.reais).sort((a, b) => b - a).slice(BEST).reduce((a, x) => a + x, 0);
/** As the owner reads it. */
export const targetName = (t: Target): string => (t === "surf" ? "surf" : t === "zero" ? "zero a zero ao ganhar o risco" : t === "zerocedo" ? "zero a zero assim que positivo" : t.startsWith("lucro") ? `lucro de R$ ${t.slice("lucro".length)}` : `alvo ${t}`);
const move = (iso: string, days: number) => new Date(Date.parse(iso) + days * DAY_MS).toISOString().slice(0, 10);
const months = (iso: string, n: number) => {
  const d = new Date(iso);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d.toISOString().slice(0, 10);
};
const ORDER: Status[] = ["Aprovado", "Pronto para o cofre", "Promissor", "Poucos dados", "Reprovado"];
const sorted = (rows: ScalpRow[]) => [...rows].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || b.stats.total - a.stats.total);

interface Combination {
  key: string;
  m: Method;
  asset: Asset;
  minutes: Minutes;
  target: Target;
}
function combinations(d: Common, asset: Asset): Combination[] {
  const methods = d.methods ?? METHODS;
  const targets = TARGETS_OF[asset].filter((t) => !d.targets || d.targets.includes(t));
  return MINUTES.flatMap((minutes) => methods.flatMap((m) => targets.map((target) => ({ key: `${asset}-${m.id}-${minutes}m-${target}`, m, asset, minutes, target }))));
}

function detail(run: Run, dates: string[]): ScalpDetail {
  const days = new Map(dates.map((d) => [d, 0]));
  const hours = new Map<number, { trades: number; reais: number }>();
  for (const t of run.trades) {
    days.set(t.date, days.get(t.date)! + t.reais);
    const hour = Math.floor((t.in - b3Time(t.date, "00:00")) / 3_600_000);
    const h = hours.get(hour) ?? { trades: 0, reais: 0 };
    hours.set(hour, { trades: h.trades + 1, reais: h.reais + t.reais });
  }
  return { days: [...days].map(([date, reais]) => ({ date, reais })), hours: [...hours].sort((a, b) => a[0] - b[0]).map(([hour, h]) => ({ hour, ...h })), trades: run.trades };
}

const base = (c: Combination, source: Source) => ({ id: `${source}-${c.key}`, method: c.m.id, name: c.m.name, asset: c.asset, minutes: c.minutes, target: c.target });
const unique = (all: string[][]) => [...new Set(all.flat())].sort();

export function screenAll(d: Common & { dir: string }): ScalpReport {
  // Once the vault is fixed, a day inside it that arrives late must not be seen here.
  const hidden = d.store.vaultPeriod()?.to;
  const files = new Map(ASSETS.map((a) => [a, savedDays(d.dir, a).filter((x) => !hidden || x.date > hidden)]));
  const dates = unique([...files.values()].map((f) => f.map((x) => x.date)));
  if (!dates.length) throw new Error("Ainda não há negócios guardados. Rode primeiro: pnpm b3:scalp baixar");
  const rows: ScalpRow[] = [];
  const details = new Map<string, ScalpDetail>();
  for (const asset of ASSETS) {
    const ticks = files.get(asset)!.map((f) => unpack(readFileSync(f.path)));
    const all = combinations(d, asset);
    d.store.putAttempts(all.map((c) => c.key), d.now);
    for (const minutes of MINUTES) {
      d.log(`${asset}, candles de ${minutes} min: ${ticks.length} pregões...`);
      const days = ticks.map((t) => fromTicks(t, asset, minutes));
      const past = oldDays(d.dir, asset, minutes);
      const coarse = past.length ? days.map((x) => fromBars(x.symbol, x.date, x.candles.map((c) => ({ ...c, trades: 0 })), asset, minutes, minutes)) : [];
      const bars = ticks.map((t, i) => fromBars(t.symbol, t.date, minuteBars(days[i]!), asset, minutes));
      for (const c of all.filter((x) => x.minutes === minutes)) {
        const run = simulate(c.m, days, c.target);
        const s = stats(run, days.length);
        const control = beatsControl(run, days, c.target, 1);
        const first = screen(s, control);
        const old = first.status === "Reprovado" ? null : inThePast(c, past, coarse, s);
        const row = { ...base(c, "negocios"), stats: s, withoutBest: withoutBest(run), total2x: total(simulate(c.m, days, c.target, 2)), fromBars: total(simulate(c.m, bars, c.target)), control, skippedCost: run.skippedCost, old, ...judgeOld(first, old) };
        rows.push(row);
        details.set(row.id, detail(run, days.map((x) => x.date)));
      }
    }
  }
  const report: ScalpReport = { source: "negocios", created: d.now, from: dates[0]!, until: dates[dates.length - 1]!, sessions: dates.length, attempts: d.store.attempts(), rows: sorted(rows) };
  d.store.putReport(report, details);
  return report;
}

/** `coarse`: this month's sessions, as if only candles of the old years' size were known. */
export function inThePast(c: Pick<Combination, "m" | "target">, past: Day[], coarse: Day[], now: Stats): Old | null {
  if (!past.length) return null;
  const { trades, perTrade, total } = stats(simulate(c.m, past, c.target), past.length);
  const month = stats(simulate(c.m, coarse, c.target), coarse.length);
  return { from: past[0]!.date, until: past[past.length - 1]!.date, sessions: past.length, trades, perTrade, total, hidden: month.trades ? Math.max(0, now.perTrade - month.perTrade) : 0, seen: c.m.fromOld ?? false };
}

/** What MT5 would have given for the same day. */
function minuteBars(day: Day): Bar[] {
  const out: Bar[] = [];
  for (let i = 0; i < day.ts.length; i++) {
    const ts = Math.floor(day.ts[i]! / 60_000) * 60_000;
    const p = day.price[i]!;
    const b = out[out.length - 1];
    if (b?.ts === ts) {
      b.h = Math.max(b.h, p);
      b.l = Math.min(b.l, p);
      b.c = p;
      b.vol++;
    } else out.push({ ts, o: p, h: p, l: p, c: p, vol: 1, trades: 1 });
  }
  return out;
}

type Session = { date: string; symbol: string; bars: Bar[] };

/** The sessions of a period, or an error that says what is missing. */
function sessions(c: Candles, asset: Asset, p: Period): Session[] {
  const all = c.dates(asset).filter((x) => x.date >= p.from && x.date <= p.to).map((x) => ({ ...x, bars: c.bars(x.series ?? x.symbol, x.date) }));
  let before = p.from;
  for (const x of [...all.filter((s) => s.bars.length >= MIN_BARS).map((s) => s.date), p.to]) {
    if (Date.parse(x) - Date.parse(before) > MAX_GAP_DAYS * DAY_MS) throw new Error(`Faltam candles de ${asset} de ${br(before)} a ${br(x)}. Baixe o histórico com o leitor e tente de novo.`);
    before = x;
  }
  const short = all.find((s) => s.bars.length < MIN_BARS);
  if (short) throw new Error(`Faltam candles de ${asset} em ${br(short.date)}: só ${short.bars.length} minutos. Baixe o histórico com o leitor e tente de novo.`);
  return all;
}

const toDays = (s: Session[], asset: Asset, minutes: Minutes) => s.map((x) => fromBars(x.symbol, x.date, x.bars, asset, minutes));

/** The months just before the first day screened. The first approval fixes them for good. */
function vaultPeriod(store: ScalpStore): Period {
  const fixed = store.vaultPeriod();
  if (fixed) return fixed;
  const screened = store.report("negocios")?.from;
  if (!screened) throw new Error("Faça primeiro a triagem: pnpm b3:scalp testar");
  return { from: months(screened, VAULT_MONTHS), to: move(screened, -1) };
}

/** Whether the minutes that the approval and the vault need are here, in plain text. It only counts them. */
export function historyCheck(d: { store: ScalpStore; candles: Candles }): { ok: boolean; lines: string[] } {
  const { from: vaultFrom, to } = vaultPeriod(d.store);
  const from = months(vaultFrom, TRAIN_MONTHS);
  const checks = ASSETS.map((asset) => {
    const have = d.candles.dates(asset).filter((x) => x.date <= to);
    if (!have.length) return { ok: false, line: `■ ${asset}: nenhum candle antigo guardado. Baixe o histórico com o leitor.` };
    try {
      return { ok: true, line: `● ${asset}: completo, ${sessions(d.candles, asset, { from, to }).length} pregões.` };
    } catch (err) {
      return { ok: false, line: `■ ${asset}: ${(err as Error).message}` };
    }
  });
  return { ok: checks.every((c) => c.ok), lines: [`São precisos os candles de 1 minuto de ${br(from)} a ${br(to)}.`, ...checks.map((c) => c.line)] };
}

export function approveAll(d: ApproveDeps): ScalpReport {
  const vault = vaultPeriod(d.store);
  const train: Period = { from: months(vault.from, TRAIN_MONTHS), to: move(vault.from, -1) };
  const rows: ScalpRow[] = [];
  const details = new Map<string, ScalpDetail>();
  const seen: string[][] = [];
  const data = ASSETS.map((asset) => {
    const first = d.candles.dates(asset)[0]?.date;
    if (!first || first > move(train.from, MAX_GAP_DAYS))
      throw new Error(`Para aprovar são precisos 12 meses de candles de ${asset}, desde ${br(train.from)}. ${first ? `Os que temos começam em ${br(first)}` : "Ainda não há nenhum"}. Baixe o histórico com o leitor.`);
    return { asset, period: sessions(d.candles, asset, train) };
  });
  d.store.setVaultPeriod(vault);
  const runs: Array<{ c: Combination; run: Run; days: Day[]; dates: string[] }> = [];
  for (const { asset, period } of data) {
    const all = combinations(d, asset);
    d.store.putAttempts(all.map((c) => c.key), d.now);
    const dates = period.map((x) => x.date);
    seen.push(dates);
    for (const minutes of MINUTES) {
      d.log(`${asset}, candles de ${minutes} min: ${period.length} pregões...`);
      const days = toDays(period, asset, minutes);
      for (const c of all.filter((x) => x.minutes === minutes)) runs.push({ c, run: simulate(c.m, days, c.target), days, dates });
    }
  }
  const dates = unique(seen);
  const daily = runs.map(({ run }) => {
    const sum = new Map<string, number>();
    for (const t of run.trades) sum.set(t.date, (sum.get(t.date) ?? 0) + t.reais);
    return Float64Array.from(dates, (x) => sum.get(x) ?? 0);
  });
  runs.forEach(({ c, run, days, dates: own }, i) => {
    const run2x = simulate(c.m, days, c.target, 2);
    // The slow proofs are for those that pass the quick ones.
    const quick = approve({ run, run2x, control: null, luck: null, dates: own });
    const control = quick.passed ? beatsControl(run, days, c.target, 1) : null;
    const { passed, reasons } = quick.passed ? approve({ run, run2x, control, luck: luck(daily, i, { block: 5 }), dates: own }) : quick;
    const row: ScalpRow = { ...base(c, "candles"), stats: stats(run, own.length), withoutBest: withoutBest(run), total2x: total(run2x), fromBars: null, old: null, control, skippedCost: run.skippedCost, status: passed ? "Pronto para o cofre" : "Reprovado", reasons };
    rows.push(withVault(row, d.store));
    details.set(row.id, detail(run, own));
  });
  const report: ScalpReport = { source: "candles", created: d.now, from: dates[0]!, until: dates[dates.length - 1]!, sessions: dates.length, attempts: d.store.attempts(), rows: sorted(rows) };
  d.store.putReport(report, details);
  return report;
}

/** Approved = passed the vault and, with the attempts of today, still passes everything before it. */
function withVault(row: ScalpRow, store: ScalpStore): ScalpRow {
  const v = store.vault(row.method, row.asset);
  if (!v) return row;
  if (!v.verdict) return { ...row, status: "Reprovado", reasons: ["o cofre foi aberto, mas o teste não terminou; este método não pode ser testado de novo"] };
  if (v.combination !== row.id) return { ...row, status: "Reprovado", reasons: [...row.reasons, "a única chance deste método no cofre foi usada com outro tempo ou alvo"] };
  const reasons = [...v.verdict.reasons.map((r) => `no cofre: ${r}`), ...row.reasons];
  return { ...row, status: reasons.length ? "Reprovado" : "Aprovado", reasons };
}

export function openVault(method: string, asset: Asset, d: ApproveDeps): Verdict {
  const before = d.store.vault(method, asset);
  if (before) throw new Error(`O cofre de "${method}" em ${asset} já foi aberto em ${br(before.opened)}. Cada método tem uma única chance por ativo.`);
  const m = (d.methods ?? METHODS).find((x) => x.id === method);
  if (!m) throw new Error(`O método "${method}" não existe. Métodos: ${(d.methods ?? METHODS).map((x) => x.id).join(", ")}.`);
  const report = d.store.report("candles");
  if (!report) throw new Error("Faça primeiro a prova com 12 meses: pnpm b3:scalp aprovar");
  const mine = report.rows.filter((r) => r.method === method && r.asset === asset);
  const row = mine.find((r) => r.status === "Pronto para o cofre");
  if (!row) throw new Error(`"${method}" em ${asset} não passou nas provas antes do cofre: ${mine[0]?.reasons.join("; ") ?? "não foi testado"}.`);
  const period = sessions(d.candles, asset, vaultPeriod(d.store));

  d.store.openVault(method, asset, row.id, d.now); // before testing: a crash from here on still spends the chance
  d.log("Cofre aberto. Testando...");
  const days = toDays(period, asset, row.minutes);
  const verdict = approveVault(simulate(m, days, row.target), simulate(m, days, row.target, 2));
  d.store.closeVault(method, asset, verdict);
  d.store.putReport({ ...report, rows: sorted(report.rows.map((r) => withVault(r, d.store))) });
  return verdict;
}

/** The candles that the program keeps: from the live reader, and from the history it downloads, where expired contracts may
 * exist only inside MT5's continuous series without adjustment. */
export function fromStore(store: B3Store): Candles {
  const live = new Map(store.activeHistory().map((x) => [`${x.root} ${x.date}`, x.symbol]));
  return {
    dates: (asset) => {
      const minutes = store.minutesPerDay(asset);
      const series = `${asset}$N`;
      const dates = unique([...minutes.values()].map((x) => [...x.keys()])).filter((x) => ![0, 6].includes(new Date(x).getUTCDay()));
      return dates.flatMap((date) => {
        const symbol = live.get(`${asset} ${date}`) ?? contractOn(asset, date);
        const [own, joined] = [minutes.get(symbol)?.get(date) ?? 0, minutes.get(series)?.get(date) ?? 0];
        if (!own && !joined) return [];
        return [own >= MIN_BARS || own >= joined ? { date, symbol } : { date, symbol, series }];
      });
    },
    bars: (symbol, date) => store.bars(symbol, b3Time(date, "00:00"), b3Time(move(date, 1), "00:00")),
  };
}

const clock = (ts: number) => new Date(ts).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour12: false });

/** Some trades of the screening, drawn at random, for the owner to find on Profit's chart. */
export function checklist(store: ScalpStore, n: number, random: () => number = Math.random): string {
  const report = store.report("negocios");
  if (!report) throw new Error("Faça primeiro a triagem: pnpm b3:scalp testar");
  const all = report.rows.flatMap((r) => store.detail(r.id)!.trades.map((t) => ({ r, t })));
  const lines = ["data;ativo;metodo;tempo;saida;lado;entrada_hora;entrada_preco;saida_hora;saida_preco;motivo;pontos;resultado_reais"];
  const number = (x: number) => String(Number(x.toFixed(2))).replace(".", ",");
  while (all.length && lines.length <= n) {
    const [{ r, t }] = all.splice(Math.floor(random() * all.length), 1) as [(typeof all)[number]];
    lines.push([br(t.date), r.asset, r.name, `${r.minutes} min`, targetName(r.target), t.side > 0 ? "compra" : "venda", clock(t.in), number(t.entry), clock(t.out), number(t.exit), t.why, number(t.points), number(t.reais)].join(";"));
  }
  return `${lines.join("\r\n")}\r\n`;
}
