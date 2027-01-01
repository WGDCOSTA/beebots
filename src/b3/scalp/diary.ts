// The diary of the frozen rules. Every night it plays the new sessions again with the lab's own simulator, on B3's
// trades, and writes down what each rule would have done, what the market looked like and how price answered to those who
// hit. It proves or disproves a rule with days that nobody had seen when the rule was made.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { b3Time } from "../calendar.js";
import { fromBars, fromTicks, type C, type Day, type Minutes } from "./candles.js";
import type { DiaryDay, DiaryStore, Entry } from "./diary-store.js";
import { climateAt, methodOf } from "./change.js";
import { ASSETS, contractOn, days as savedDays, flowOf, gapBefore, lastReady, lastSession, nextSession, type Asset } from "./download.js";
import { ACTIVE, FROZEN } from "./frozen.js";
import { MIN_BARS, type Candles, type ScalpReport, type Source } from "./lab.js";
import { MARKERS, snapshot } from "./markers.js";
import { chances } from "./judge.js";
import { AFTER, KINDS, reactions, type Kind } from "./reactions.js";
import { carry, COST, roundTrip, simulateDay } from "./sim.js";
import { unpack } from "./trades.js";

/** The candles of the markers, whichever the rule's. */
const MARKED = 5;
const RULES = ACTIVE;
/** The candles that an asset's rules, and the markers, are read on. */
export const minutesOf = (asset: Asset): Minutes[] => [...new Set<Minutes>([MARKED, ...RULES.filter((r) => r.asset === asset).map((r) => r.minutes)])];
/** The last close at or before `at`. */
export const closeBefore = (at: number, minutes: number): number => Math.floor(at / (minutes * 60_000)) * minutes * 60_000;
/** Sessions that a missing file is waited for. B3 keeps it for about a month, and what is written here stays. */
const WAIT = 7;
/** Earlier sessions that a day is given: more than any of the rules looks at. */
export const BEFORE = 25;
const USUAL = 20;
const VERDICTS = [250, 500, 750] as const;

export const seedOf = (s: string) => [...s].reduce((x, c) => (Math.imul(x, 31) + c.charCodeAt(0)) >>> 0, 7);
const otherOf = (a: Asset): Asset => (a === "WIN" ? "WDO" : "WIN");

interface Deps {
  dir: string;
  store: DiaryStore;
  /** From the live reader, when there is one: for the days whose trades never came. */
  candles: Candles | null;
  now: number;
  log(s: string): void;
}

export class Days {
  private light = new Map<string, Day | null>();
  private bars = new Map<Asset, Map<string, { symbol: string; series?: string }>>();
  constructor(private d: Pick<Deps, "dir" | "candles">) {}

  private path = (asset: Asset, date: string) => join(this.d.dir, "negocios", `${contractOn(asset, date)}_${date}.gz`);
  hasTrades = (asset: Asset, date: string) => existsSync(this.path(asset, date));

  /** With every price, from the trades, or with one-minute bars. In any candles, with the session read once. */
  full(asset: Asset, date: string): { day(minutes: Minutes): Day; source: Source } | null {
    if (this.hasTrades(asset, date)) {
      const trades = unpack(readFileSync(this.path(asset, date)));
      return { day: (minutes) => fromTicks(trades, asset, minutes), source: "negocios" };
    }
    const c = this.d.candles;
    if (!c) return null;
    let known = this.bars.get(asset);
    if (!known) this.bars.set(asset, (known = new Map(c.dates(asset).map((x) => [x.date, x]))));
    const at = known.get(date);
    const bars = at && at.symbol === contractOn(asset, date) ? c.bars(at.series ?? at.symbol, date) : [];
    return bars.length < MIN_BARS ? null : { day: (minutes) => fromBars(at!.symbol, date, bars, asset, minutes), source: "candles" };
  }

  /** Days that were not there may have come. */
  lookAgain(): void {
    for (const [key, day] of this.light) if (!day) this.light.delete(key);
    this.bars.clear();
  }

  /** Only its candles, which is all that later days need. */
  candles(asset: Asset, date: string, minutes: Minutes = MARKED): Day | null {
    const key = (m: Minutes) => `${asset} ${date} ${m}`;
    if (!this.light.has(key(minutes))) {
      const f = this.full(asset, date);
      for (const m of minutesOf(asset)) this.light.set(key(m), f && { ...f.day(m), ts: new Float64Array(), price: new Float64Array(), bars: null });
    }
    return this.light.get(key(minutes)) ?? null;
  }

  /** How much higher the contract of `date` was than the one before it, on the eve of the change. */
  gap(asset: Asset, date: string): number | undefined {
    const now = contractOn(asset, date);
    let first = date;
    while (contractOn(asset, lastSession(first)) === now) first = lastSession(first);
    const eve = lastSession(first);
    const close = (symbol: string) => this.d.candles?.bars(symbol, eve).at(-1)?.c;
    const [to, from] = [close(now), close(contractOn(asset, eve))];
    return gapBefore(this.d.dir, asset, first) ?? (to === undefined || from === undefined ? undefined : to - from);
  }
}

/** Contracts in the last whole five minutes at `at`, in earlier sessions. */
function usualVolume(at: number, date: string, before: Day[]): number[] {
  const clock = closeBefore(at, MARKED) - b3Time(date, "00:00");
  return before.slice(-USUAL).flatMap((d) => d.candles.find((c) => c.end - b3Time(d.date, "00:00") === clock)?.vol ?? []);
}

export function updateDiary(d: Deps): { added: number; waiting: string[] } {
  const all = new Days(d);
  const until = lastReady(d.now);
  const waiting: string[] = [];
  let added = 0;
  /** December proves nothing, and is not compared with chance. */
  const undrawn = (asset: Asset, date: string) => date >= FROZEN.from && !d.store.drawn(asset, date);
  for (const asset of ASSETS) {
    const dates: string[] = [];
    for (let date = savedDays(d.dir, asset)[0]?.date ?? FROZEN.from; date <= until; date = nextSession(date)) dates.push(date);
    const recent = (i: number) => dates.length - 1 - i <= WAIT;
    // What is written is not worked out again, except the last days, to find out if anything under them changed.
    const missing = dates.findIndex((date) => !d.store.has(asset, date) || undrawn(asset, date));
    const start = Math.max(0, Math.min(missing < 0 ? Infinity : missing, dates.length - 1 - WAIT));

    const before: Day[] = [];
    const sizes = minutesOf(asset);
    const past = new Map(sizes.map((m): [Minutes, C[]] => [m, []]));
    const cut: Array<Map<Minutes, number>> = [];
    for (let i = Math.max(0, start - BEFORE); i < dates.length; i++) {
      const date = dates[i]!;
      const known = d.store.has(asset, date);
      const flow = i < start ? null : flowOf(d.dir, contractOn(asset, date), date);
      const light = all.candles(asset, date);
      const last = before.at(-1);
      const gap = light && last && last.symbol !== light.symbol ? all.gap(asset, date) : undefined;
      const joined = !light || !last || last.symbol === light.symbol || gap !== undefined;
      // Also for the price that joins two contracts: written without it, the rules would lose five sessions for good.
      if (i >= start && !known && recent(i) && !(all.hasTrades(asset, date) && flow && joined)) {
        waiting.push(`${asset} ${date}`);
        break;
      }
      if (light && last) for (const m of sizes) past.set(m, carry(past.get(m)!, last.symbol, { ...light, gap }));

      const full = i < start ? null : all.full(asset, date);
      if (i >= start && (full || !known)) {
        const day: DiaryDay = { asset, date, state: full ? "ok" : "sem dados", example: date < FROZEN.from, joined, source: full?.source ?? null, skippedCost: 0, entries: [], reactions: full?.source === "negocios" && flow ? reactions(full.day(MARKED), flow) : null };
        const [draws, draw]: [Record<string, number[]>, boolean] = [{}, undrawn(asset, date)];
        const played = new Map(full ? sizes.map((m) => [m, full.day(m)]) : []);
        if (full)
          for (const rule of RULES.filter((r) => r.asset === asset)) {
            const run = simulateDay(methodOf(rule.method), played.get(rule.minutes)!, past.get(rule.minutes)!, rule.target);
            day.skippedCost += run.skippedCost;
            if (draw && run.trades.length) draws[rule.method] = chances(run, played.get(rule.minutes)!, rule.target, seedOf(`${rule.method} ${date}`));
            for (const trade of run.trades) {
              const signalAt = closeBefore(trade.in, rule.minutes);
              const markers = snapshot(asset, signalAt, trade.side, { past: past.get(MARKED)!, day: played.get(MARKED)!, flow, usual: usualVolume(signalAt, date, before), other: all.candles(otherOf(asset), date) });
              day.entries.push({ method: rule.method, signalAt, trade, reais2x: trade.reais - roundTrip(asset) * COST[asset].point, markers, climate: climateAt(signalAt, played.get(rule.minutes)!.candles, past.get(rule.minutes)!, COST[asset].tick) });
            }
          }
        day.entries.sort((a, b) => a.signalAt - b.signalAt);
        const answer = d.store.put(day, new Date(d.now).toISOString());
        if (draw) d.store.putDraws(asset, date, draws);
        if (answer === "new") {
          added++;
          d.log(`${asset} ${date}: ${full ? `${day.entries.length} operações, ${day.reactions?.length ?? "sem"} reações` : "sem dados"}`);
        }
        if (answer === "different") d.log(`${asset} ${date}: refeito, deu outro resultado. O primeiro continua valendo, e a diferença ficou anotada.`);
      }
      // Its trades never came: without this, every night would start again from here.
      if (i >= start && known && !full && undrawn(asset, date)) d.store.putDraws(asset, date, {});
      if (!light) continue;
      cut.push(new Map(sizes.map((m) => {
        const { candles } = all.candles(asset, date, m)!;
        past.set(m, past.get(m)!.concat(candles));
        return [m, candles.length];
      })));
      before.push(light);
      if (before.length <= BEFORE) continue;
      before.shift();
      for (const [m, n] of cut.shift()!) past.set(m, past.get(m)!.slice(n));
    }
  }
  return { added, waiting };
}

type Numbers = Record<(typeof AFTER)[number], { points: number; days: number } | null>;
export interface DiaryReport {
  from: string;
  /** The last day written. */
  until: string | null;
  sessions: { new: number; example: number; empty: number };
  nextVerdict: (typeof VERDICTS)[number] | null;
  rules: Array<{
    method: string;
    name: string;
    asset: Asset;
    target: string;
    watch: boolean;
    trades: number;
    hit: number;
    perTrade: number;
    total: number;
    total2x: number;
    /** The largest one, from the highest point. */
    fall: number;
    limit: number;
    over: boolean;
    example: { trades: number; total: number };
    old: { trades: number; total: number } | null;
  }>;
  last: Array<Omit<Entry, "markers"> & { name: string; asset: Asset; example: boolean }>;
  /** Medians at the signals that won and at the ones that lost. */
  markers: Array<{ asset: Asset; id: string; name: string; family: string; won: number | null; lost: number | null; n: number; example: boolean }>;
  /** `points`: all cases together. `days`: share of the sessions whose mean was positive. */
  reactions: Array<{ asset: Asset; kind: Kind; name: string; bet: "a favor" | "contra"; n: number; perDay: number; after: Numbers; cost: number; example: boolean }>;
  corrections: number;
  /** Days in which the rules started from nothing, because the contracts could not be joined. */
  restarts: string[];
}

export const KIND: Record<Kind, [name: string, bet: "a favor" | "contra"]> = {
  impulso: ["Impulso", "a favor"],
  absorcao: ["Absorção", "contra"],
  "absorcao-extremo": ["Absorção no topo ou fundo de 30 min", "contra"],
  exaustao: ["Exaustão", "contra"],
  divergencia: ["Divergência do saldo", "contra"],
  varrida: ["Varrida de 6 ou mais níveis", "a favor"],
  "onda-xp-btg-toro": ["Onda de XP, BTG e Toro", "contra"],
  "onda-ubs": ["Onda da UBS", "a favor"],
};
const LAST = 20;

const sum = (a: number[]) => a.reduce((t, x) => t + x, 0);
const mean = (a: number[]) => sum(a) / a.length;
function median(a: number[]): number | null {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
export function largestFall(reais: number[]): number {
  let [total, top, fall] = [0, 0, 0];
  for (const x of reais) {
    total += x;
    top = Math.max(top, total);
    fall = Math.max(fall, top - total);
  }
  return fall;
}

/** `lab`: the last screening, for what each rule did in the old years. */
export function diaryReport(store: DiaryStore, lab: ScalpReport | null): DiaryReport {
  const days = store.days();
  const entries = days.flatMap((d) => d.entries.map((e) => ({ ...e, asset: d.asset, example: d.example })));
  const dates = (keep: (d: DiaryDay) => boolean) => new Set(days.filter(keep).map((d) => d.date));
  const ok = (asset: Asset) => dates((d) => !d.example && d.state === "ok" && d.asset === asset);
  const wdo = ok("WDO");
  const counted = [...ok("WIN")].filter((x) => wdo.has(x)).length;

  const rules = RULES.map((r) => {
    const mine = entries.filter((e) => e.method === r.method && e.asset === r.asset);
    const reais = mine.filter((e) => !e.example).map((e) => e.trade.reais);
    const seen = mine.filter((e) => e.example).map((e) => e.trade.reais);
    const old = lab?.rows.find((x) => x.method === r.method && x.asset === r.asset && x.minutes === r.minutes && x.target === r.target)?.old;
    const fall = largestFall(reais);
    return {
      method: r.method, name: methodOf(r.method).name, asset: r.asset, target: r.target, watch: r.watch,
      trades: reais.length, hit: reais.length ? reais.filter((x) => x > 0).length / reais.length : 0, perTrade: reais.length ? mean(reais) : 0, total: sum(reais),
      total2x: sum(mine.filter((e) => !e.example).map((e) => e.reais2x)), fall, limit: r.fall, over: fall > r.fall,
      example: { trades: seen.length, total: sum(seen) }, old: old ? { trades: old.trades, total: old.total } : null,
    };
  });

  const groups = ASSETS.flatMap((asset) => [false, true].map((example) => ({ asset, example })));
  const markers = groups.flatMap(({ asset, example }) => {
    const mine = entries.filter((e) => e.asset === asset && e.example === example);
    return MARKERS[asset].flatMap(({ id, name, family }) => {
      const values = (won: boolean) => mine.filter((e) => e.trade.reais > 0 === won).flatMap((e) => e.markers[id] ?? []);
      const [won, lost] = [values(true), values(false)];
      return won.length + lost.length ? [{ asset, id, name, family, won: median(won), lost: median(lost), n: won.length + lost.length, example }] : [];
    });
  });
  const answers = groups.flatMap(({ asset, example }) => {
    const mine = days.filter((d) => d.asset === asset && d.example === example && d.reactions);
    return KINDS.flatMap((kind) => {
      const byDay = mine.map((d) => d.reactions!.filter((r) => r.kind === kind));
      const n = sum(byDay.map((r) => r.length));
      if (!n) return [];
      const after = Object.fromEntries(AFTER.map((m) => {
        const known = byDay.map((r) => r.flatMap((x) => x.after[m] ?? [])).filter((x) => x.length);
        return [m, known.length ? { points: mean(known.flat()), days: known.filter((x) => mean(x) > 0).length / known.length } : null];
      })) as Numbers;
      return [{ asset, kind, name: KIND[kind][0], bet: KIND[kind][1], n, perDay: n / mine.length, after, cost: roundTrip(asset), example }];
    });
  });

  return {
    from: FROZEN.from, until: days.at(-1)?.date ?? null,
    sessions: { new: counted, example: dates((d) => d.example && d.state === "ok").size, empty: dates((d) => !d.example && d.state !== "ok").size },
    nextVerdict: VERDICTS.find((v) => counted < v) ?? null,
    rules, markers, reactions: answers,
    last: entries.slice(-LAST).reverse().map(({ markers: _, ...e }) => ({ ...e, name: methodOf(e.method).name })),
    corrections: store.corrections().length,
    restarts: days.filter((d) => !d.joined).map((d) => `${d.asset} ${d.date}`),
  };
}

const br = (iso: string) => iso.split("-").reverse().join("/");
const money = (x: number) => `${x < 0 ? "−" : "+"}R$ ${Math.abs(x).toFixed(2).replace(".", ",")}`;
const whole = (x: number) => Math.round(x).toString().replace(/\B(?=(\d{3})+$)/g, ".");

/** What the command says every night. */
export function diarySummary(r: DiaryReport, waiting: string[]): string[] {
  const { new: counted, example, empty } = r.sessions;
  const out = ["", `Diário dos sinais: ${counted} pregões novos, ${example} de exemplo${empty ? `, ${empty} sem dados` : ""}. 1 contrato, já com custos e antes do imposto.`];
  if (!counted) out.push(`A contagem começa em ${br(r.from)}. O que veio antes é só exemplo: esses dias já tinham sido vistos.`);
  out.push(r.nextVerdict === null ? "Os três vereditos já podem ser lidos." : `Ainda não dá para saber: faltam ${r.nextVerdict - counted} pregões para o ${{ 250: "primeiro", 500: "segundo", 750: "último" }[r.nextVerdict]} veredito.`, "");
  out.push(`${"Ativo".padEnd(6)}${"Regra".padEnd(47)}${"Oper.".padStart(6)}${"Acerto".padStart(8)}${"Por oper.".padStart(13)}${"Total".padStart(15)}  Maior queda`);
  const rules = [...r.rules].sort((a, b) => Number(a.watch) - Number(b.watch));
  for (const x of rules) {
    if (x === rules.find((y) => y.watch)) out.push("Em observação, com conta separada:");
    const numbers = x.trades ? [`${Math.round(100 * x.hit)}%`, money(x.perTrade), money(x.total)] : ["-", "-", "-"];
    out.push(`${x.asset.padEnd(6)}${x.name.padEnd(47)}${String(x.trades).padStart(6)}${numbers[0]!.padStart(8)}${numbers[1]!.padStart(13)}${numbers[2]!.padStart(15)}  R$ ${whole(x.fall)} de ${whole(x.limit)}${x.over ? "  passou do limite" : ""}`);
  }
  out.push("");
  if (waiting.length) out.push(`Esperando os arquivos da B3: ${waiting.map((w) => `${w.slice(0, 3)} ${br(w.slice(4))}`).join(", ")}. Rode de novo mais tarde.`);
  out.push("Reações do mercado e marcadores estão na aba Scalper. Nada disto é recomendação.");
  return out;
}
