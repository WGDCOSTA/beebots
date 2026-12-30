// How the bees learn alone, every night, by rules that they cannot change. An idea is one of the frozen rules with a single
// piece changed. The past gives its motive and can only reject it; what proves it are sessions that came after. It goes into
// the team only when a rule retires, never because it did best lately, and every idea tried stays counted.
import { b3Date, b3Time } from "../calendar.js";
import { luck } from "../daily/judge.js";
import { fromBars, type C, type Day, type Minutes } from "./candles.js";
import { childId, climateAt, climateOf, codeOf, labelOf, MENU, methodOf, parentOf, WINDOWS, type Change, type Climate } from "./change.js";
import type { DiaryDay, Entry } from "./diary-store.js";
import { BEFORE, closeBefore, Days, largestFall, seedOf } from "./diary.js";
import { ASSETS, lastSession, type Asset } from "./download.js";
import { ACTIVE, type Rule } from "./frozen.js";
import { beatsAll, chances, judgeOld, MIN_CONTROL, screen, stats } from "./judge.js";
import { inThePast, type Candles } from "./lab.js";
import type { Happened, Idea, LearnStore, Session } from "./learn-store.js";
import { Look } from "./look.js";
import { oldDays } from "./old.js";
import { carry, COST, roundTrip, simulate, simulateDay, type Method, type Run, type Trade } from "./sim.js";

export const PLACES = { stage: 6, team: 3, week: 5, talk: 2 } as const;
/** Days that a suggestion of the talk waits for a search. */
export const WAITS = 14;
export const STAGE = { sessions: 60, trades: 30, most: 250 } as const;
const VERDICTS = [250, 500, 750] as const;
/** Split among the three dates and the two assets and, for an idea, also among all that reached the stage. */
const LUCK = 0.05 / (VERDICTS.length * ASSETS.length);
const SAMPLES = 40_000;
/** Sessions of B3's trades that an idea is tested on. */
const RECENT = 60;
const YEAR = 252;
const SPARED = 0.95;
/** Trades that a motive needs: in the part that is left out, in the part that stays, and in all. */
const MOTIVE = { out: 20, in: 30, all: 50 } as const;
const PIECES = ["horario", "mercado", "stop", "saida"] as const satisfies ReadonlyArray<Change["piece"]>;
const RULES = ACTIVE;
const NAME: Record<Asset, string> = { WIN: "mini índice", WDO: "mini dólar" };

const sum = (a: number[]) => a.reduce((t, x) => t + x, 0);
const mean = (a: number[]) => sum(a) / a.length;
const reais = (x: number) => `R$ ${Math.round(Math.abs(x)).toString().replace(/\B(?=(\d{3})+$)/g, ".")}`;
const pct = (x: number, digits = 0) => `${(100 * x).toFixed(digits).replace(".", ",")}%`;
const total = (entries: Entry[]) => sum(entries.map((e) => e.trade.reais));

// ---- Where ideas come from

/** A trade of the past, and what was known at the close that decided it. */
export interface Seen {
  hour: number;
  climate: Climate[];
  reais: number;
  why: Trade["why"];
}
export interface Candidate {
  change: Change;
  /** The motive, with its numbers. */
  why: string;
  /** To choose among changes of the same piece only. */
  score: number;
}

/** What the past of a rule suggests changing. It proves nothing: it was found by looking. */
export function candidates(rule: Rule, seen: Seen[]): Candidate[] {
  if (seen.length < MOTIVE.all) return [];
  const out: Candidate[] = [];
  const cut = (change: Change, where: string, stays: (x: Seen) => boolean) => {
    const [kept, lost] = [seen.filter(stays).map((x) => x.reais), seen.filter((x) => !stays(x)).map((x) => x.reais)];
    if (kept.length < MOTIVE.in || lost.length < MOTIVE.out) return;
    const [good, bad] = [mean(kept), mean(lost)];
    if (good <= 0 || bad >= 0) return;
    const spread = Math.sqrt(mean(lost.map((x) => (x - bad) ** 2))) || 1;
    out.push({ change, score: (-bad / spread) * Math.sqrt(lost.length), why: `No que já passou, fora ${where} a regra perdeu ${reais(bad)} por operação, em ${lost.length}; dentro dele, ganhou ${reais(good)}, em ${kept.length}.` });
  };
  for (const [from, until] of WINDOWS) cut({ piece: "horario", from, until }, "desse horário", (x) => x.hour >= from && x.hour < until);
  for (const kind of ["agitado", "calmo", "tendencia", "lateral"] as const) cut({ piece: "mercado", kind }, "desse mercado", (x) => x.climate.includes(kind));

  const share = (of: Array<Trade["why"]>) => seen.filter((x) => of.includes(x.why)).length / seen.length;
  const [stop, target, clock] = [share(["stop"]), share(["alvo"]), share(["tempo", "fechamento"])];
  const all = `das ${seen.length} operações que já passaram`;
  if (stop >= 0.55) for (const times of [1.5, 2]) out.push({ change: { piece: "stop", times }, score: stop, why: `${pct(stop)} ${all} terminaram no stop: talvez ele esteja perto demais.` });
  if (stop <= 0.3) for (const times of [0.75, 0.5]) out.push({ change: { piece: "stop", times }, score: 1 - stop, why: `${stop < 0.005 ? "Quase nenhuma" : `Só ${pct(stop)}`} ${all} terminaram no stop: talvez dê para arriscar menos.` });
  const exits: Array<Rule["target"]> = target >= 0.4 ? [...(rule.target === "curto" ? (["longo"] as const) : []), "surf"] : clock >= 0.35 ? [...(rule.target === "longo" ? (["curto"] as const) : []), "lucro50", "lucro30", "lucro20"] : [];
  const why = target >= 0.4 ? `${pct(target)} ${all} chegaram ao alvo: talvez o preço vá mais longe.` : `${pct(clock)} ${all} terminaram pelo relógio, sem chegar ao alvo: talvez ele esteja longe demais.`;
  for (const x of exits) out.push({ change: { piece: "saida", target: x }, score: Math.max(target, clock), why });
  return out;
}

export interface Born extends Candidate {
  id: string;
  rule: Rule;
}
/** What an AI said in the hive's talk that is worth testing. */
export interface Suggestion {
  id: string;
  why: string;
  by: string;
  /** The session they talked about. */
  date: string;
}
export interface Heard extends Born {
  from: NonNullable<Idea["from"]>;
}
export const stillWaits = (date: string, until: string): boolean => (Date.parse(until) - Date.parse(date)) / 86_400_000 <= WAITS;

/** At most two, one per rule: first what more AIs suggested, then what was said first. Only changes that the search could make too. */
export function heard(all: Suggestion[], tried: Set<string>, until: string): Heard[] {
  const groups = new Map<string, Suggestion[]>();
  for (const s of all) if (!tried.has(s.id) && stillWaits(s.date, until)) groups.set(s.id, [...(groups.get(s.id) ?? []), s]);
  const votes = (g: Suggestion[]) => new Set(g.map((s) => s.by)).size;
  const out: Heard[] = [];
  for (const [id, group] of [...groups].sort((a, b) => votes(b[1]) - votes(a[1]))) {
    const born = parentOf(id);
    const rule = born && RULES.find((r) => r.method === born.parent);
    if (!rule || out.length >= PLACES.talk || out.some((x) => x.rule === rule)) continue;
    if (!MENU.some((c) => codeOf(c) === codeOf(born.change)) || (born.change.piece === "saida" && born.change.target === rule.target)) continue;
    const { by, date, why } = group[0]!;
    out.push({ id, rule, change: born.change, score: 0, why: `${by}, na conversa do pregão de ${date.split("-").reverse().join("/")}: “${why}”`, from: { by: [...new Set(group.map((s) => s.by))], date } });
  }
  return out;
}

/** What was found in the results goes first, then one of each in turn: with few places left, a measured motive is worth more. */
export const inTurn = (found: Born[], talked: Heard[]): Array<Born | Heard> => [0, 1, 2, 3, 4].flatMap((i) => [found[i], talked[i]].filter((x) => x !== undefined));

/** The week's ideas, the strongest motive of each piece in turn, one per rule. `tried`: ids that already were. `talked`: they hold their rules and places. */
export function weekly(seen: Map<string, Seen[]>, tried: Set<string>, talked: Born[] = []): Born[] {
  const all = RULES.filter((r) => !talked.some((x) => x.rule === r)).flatMap((rule) => candidates(rule, seen.get(rule.method) ?? []).map((c): Born => ({ ...c, rule, id: childId(rule.method, c.change) }))).filter((x) => !tried.has(x.id));
  const out: Born[] = [];
  const free = (piece: Change["piece"]) => all.filter((x) => x.change.piece === piece && !out.some((y) => y.rule === x.rule)).sort((a, b) => b.score - a.score)[0];
  for (let round = true; round; ) {
    round = false;
    for (const piece of PIECES) {
      const next = out.length + talked.length < PLACES.week ? free(piece) : undefined;
      if (next) round = out.push(next) > 0;
    }
  }
  return out;
}

// ---- What decides

export interface Judged {
  date: string;
  passed: boolean;
  reasons: string[];
  numbers: { sessions: number; trades: number; reais: number; reais2x: number; beats: number };
}

/** Once, on the first day with sessions and trades enough: looking every day until it looks good would fool us. */
export function judgeStage(days: Session[]): Judged | null {
  let trades = 0;
  const n = days.findIndex((d, i) => {
    trades += d.entries.length;
    return (i + 1 >= STAGE.sessions && trades >= STAGE.trades) || i + 1 >= STAGE.most;
  }) + 1;
  if (!n) return null;
  const seen = days.slice(0, n);
  const entries = seen.flatMap((d) => d.entries);
  const [made, made2x] = [total(entries), sum(entries.map((e) => e.reais2x))];
  const beats = beatsAll(made, seen.map((d) => d.chance).filter((c) => c.length)) ?? 0;
  const reasons: string[] = [];
  if (trades < STAGE.trades) reasons.push(`só ${trades} operações em ${n} pregões (mínimo: ${STAGE.trades})`);
  else {
    if (made2x <= 0) reasons.push("não deu lucro com o dobro dos custos");
    if (beats < MIN_CONTROL) reasons.push(`ganhou de só ${pct(beats)} das entradas aleatórias (mínimo: ${pct(MIN_CONTROL)})`);
  }
  return { date: seen.at(-1)!.date, passed: !reasons.length, reasons, numbers: { sessions: n, trades, reais: made, reais2x: made2x, beats } };
}

/** xorshift32 */
function dice(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

/** The fall that only one in twenty would pass in a year, if it went on as in `days`: reais of each session. */
export function fallLimit(days: number[]): number {
  const random = dice(1);
  const falls = Array.from({ length: 4000 }, () => largestFall(Array.from({ length: YEAR }, () => days[Math.floor(random() * days.length)]!))).sort((a, b) => a - b);
  return Math.max(50, Math.ceil(falls[Math.floor(SPARED * falls.length)]! / 50) * 50);
}

/** The chance of doing this well without any edge. */
export const luckOf = (days: number[]): number => luck([Float64Array.from(days)], 0, { samples: SAMPLES });

// ---- The night

interface Deps {
  dir: string;
  /** The diary, up to the last session written. */
  diary: DiaryDay[];
  store: LearnStore;
  candles: Candles | null;
  /** The rules that the team already left. */
  retired: string[];
  /** The end of the vault, whose days nobody looks at. */
  hidden: string | null;
  now: number;
  /** What the AIs suggested in the hive's talk. */
  suggested?: Suggestion[];
  log(s: string): void;
}

/** Played as the diary plays the frozen ones. */
function played(id: string, asset: Asset, run: Run, day: Day, past: C[], minutes: Minutes, target: Rule["target"]): Session {
  const entries = run.trades.map((trade): Entry => {
    const signalAt = closeBefore(trade.in, minutes);
    return { method: id, signalAt, trade, reais2x: trade.reais - roundTrip(asset) * COST[asset].point, markers: {}, climate: climateAt(signalAt, day.candles, past, COST[asset].tick) };
  });
  return { date: day.date, entries, chance: chances(run, day, target, seedOf(`${id} ${day.date}`)) };
}

/** The candles that `date` starts from, joined as the diary joins them. */
function pastOf(all: Days, asset: Asset, date: string, minutes: Minutes): C[] {
  const dates: string[] = [];
  for (let d = lastSession(date); dates.length < BEFORE; d = lastSession(d)) dates.unshift(d);
  let [past, symbol]: [C[], string] = [[], ""];
  for (const d of [...dates, date]) {
    const day = all.candles(asset, d, minutes);
    if (!day) continue;
    if (symbol && symbol !== day.symbol) past = carry(past, symbol, { ...day, gap: all.gap(asset, d) } as Day);
    symbol = day.symbol;
    if (d !== date) past = past.concat(day.candles);
  }
  return past;
}

const mondayOf = (date: string) => {
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
};

export type Phase = "triagem" | "reprovada" | "estagio" | "fila" | "time" | "comprovada" | "aposentada";
interface Standing extends Idea {
  phase: Phase;
  events: Happened[];
  /** The last session before it went into the team. */
  after: string | null;
  fall: number | null;
}
function standings(store: LearnStore): Standing[] {
  const events = store.events();
  return store.ideas().map((x) => {
    const mine = events.filter((e) => e.id === x.id);
    const [tested, stage, team, out] = (["triagem", "estagio", "titular", "saida"] as const).map((w) => mine.find((e) => e.what === w));
    const proven = mine.some((e) => e.what.startsWith("veredito") && e.passed);
    const phase: Phase = out ? "aposentada" : team ? (proven ? "comprovada" : "time") : !tested ? "triagem" : !tested.passed || stage?.passed === false ? "reprovada" : stage ? "fila" : "estagio";
    return { ...x, phase, events: mine, after: team?.date ?? null, fall: team?.fall ?? null };
  });
}
const inTeam = (x: Standing) => x.phase === "time" || x.phase === "comprovada";

/** Sessions that count: written, new, and with prices. */
const counted = (diary: DiaryDay[], asset: Asset) => diary.filter((d) => d.asset === asset && d.state === "ok" && !d.example);

/** Those of the team that came first and are still in it. */
function firstSix(diary: DiaryDay[], retired: string[], asset: Asset): Rule[] {
  return RULES.filter((r) => r.asset === asset && !r.watch && !retired.includes(r.method) && largestFall(counted(diary, asset).flatMap((d) => d.entries.filter((e) => e.method === r.method).map((e) => e.trade.reais))) <= r.fall);
}

/** The new sessions, for those that are on trial or in the team. */
function play(d: Deps, all: Days, stamp: string): void {
  for (const asset of ASSETS) {
    const going = standings(d.store).filter((x) => x.asset === asset && (x.phase === "estagio" || x.phase === "fila" || inTeam(x)));
    const have = new Map(going.map((x) => [x.id, new Set(d.store.sessions(x.id).map((s) => s.date))]));
    for (const { date } of counted(d.diary, asset)) {
      const missing = going.filter((x) => date > x.seen && !have.get(x.id)!.has(date));
      const full = missing.length ? all.full(asset, date) : null;
      if (!full) continue;
      for (const x of missing) {
        const [day, past] = [full.day(x.minutes), pastOf(all, asset, date, x.minutes)];
        d.store.play(x.id, played(x.id, asset, simulateDay(methodOf(x.id), day, past, x.target), day, past, x.minutes, x.target), stamp);
      }
    }
  }
}

/** Who leaves, who passes, who goes in, and the verdicts that are due. */
function decide(d: Deps, until: string, stamp: string): string[] {
  const { store, diary, retired } = d;
  /** The last word on each. */
  const said = new Map<string, string>();
  const note = (x: { id: string }, what: Happened["what"], rest: Omit<Happened, "id" | "what" | "date">) => store.note({ id: x.id, what, date: until, ...rest }, stamp);
  const nameOf = (x: Idea) => methodOf(x.id).name;

  for (const x of standings(store).filter(inTeam)) {
    const fall = largestFall(store.sessions(x.id).filter((s) => s.date > x.after!).flatMap((s) => s.entries.map((e) => e.trade.reais)));
    if (fall <= x.fall! && !retired.includes(x.id)) continue;
    const reason = `caiu ${reais(fall)} por contrato, e o limite é ${reais(x.fall!)}`;
    note(x, "saida", { passed: false, reasons: [reason] });
    said.set(x.id, `${nameOf(x)}: saiu do time: ${reason}.`);
  }

  for (const x of standings(store).filter((x) => x.phase === "estagio")) {
    const j = judgeStage(store.sessions(x.id));
    if (!j) continue;
    note(x, "estagio", j);
    said.set(x.id, j.passed ? `${nameOf(x)}: passou no estágio e espera uma vaga no ${NAME[x.asset]}.` : `${nameOf(x)}: saiu do estágio: ${j.reasons.join("; ")}.`);
  }

  for (const x of standings(store).filter((x) => x.phase === "fila")) {
    const days = store.sessions(x.id);
    const { numbers } = x.events.find((e) => e.what === "estagio")!;
    const fall = fallLimit(days.slice(0, numbers!["sessions"]).map((s) => total(s.entries)));
    const now = standings(store);
    const lost = largestFall(days.flatMap((s) => s.entries.map((e) => e.trade.reais)));
    if (lost > fall) {
      note(x, "saida", { passed: false, reasons: [`caiu ${reais(lost)} enquanto esperava uma vaga`] });
      said.set(x.id, `${nameOf(x)}: saiu da fila: caiu ${reais(lost)} enquanto esperava.`);
    } else if (firstSix(diary, retired, x.asset).length + now.filter((y) => y.asset === x.asset && inTeam(y)).length < PLACES.team) {
      note(x, "titular", { passed: true, reasons: [], fall });
      said.set(x.id, `${nameOf(x)}: entrou no time do ${NAME[x.asset]}. Sai se cair mais de ${reais(fall)} por contrato.`);
    }
  }
  return [...said.values(), ...verdicts(d, note)];
}

function verdicts({ store, diary }: Deps, note: (x: { id: string }, what: Happened["what"], rest: Omit<Happened, "id" | "what" | "date">) => void): string[] {
  const said: string[] = [];
  const events = store.events();
  const due = (id: string, name: string, days: number[], limit: number) => {
    for (const n of VERDICTS) {
      if (days.length < n || events.some((e) => e.id === id && e.what === `veredito${n}`)) continue;
      const seen = days.slice(0, n);
      const made = sum(seen);
      const chance = made > 0 ? luckOf(seen) : 1;
      const passed = made > 0 && chance < limit;
      const reasons = passed ? [] : [made <= 0 ? "deu prejuízo depois dos custos" : `pode ser sorte: chance de ${pct(chance, 2)} (máximo: ${pct(limit, 2)})`];
      note({ id }, `veredito${n}`, { passed, reasons, numbers: { sessions: n, reais: made, luck: chance, limit } });
      said.push(passed ? `${name}: comprovado em ${n} pregões novos.` : `${name}, ${n} pregões: ainda não dá para saber. ${reasons[0]}.`);
    }
  };
  for (const asset of ASSETS) {
    const first = new Set<string>(RULES.filter((r) => r.asset === asset && !r.watch).map((r) => r.method));
    if (first.size) due(asset, `As três primeiras do ${NAME[asset]}`, counted(diary, asset).map((x) => total(x.entries.filter((e) => first.has(e.method)))), LUCK);
  }
  const reached = events.filter((e) => e.what === "triagem" && e.passed).length;
  for (const x of standings(store).filter(inTeam)) due(x.id, methodOf(x.id).name, store.sessions(x.id).filter((s) => s.date > x.after!).map((s) => total(s.entries)), LUCK / reached);
  return said;
}

/** The parent, with the market of each candle written down. */
function watched(m: Method, climates: Map<number, Climate[]>): Method {
  return {
    ...m,
    start(past, tick) {
      const [step, look] = [m.start(past, tick), new Look(past, tick)];
      return { ...(step.exit && { exit: (c, side) => step.exit!(c, side) }), next(c, i, flat) { look.add(c); climates.set(c.end, climateOf(look)); return step.next(c, i, flat); } };
    },
  };
}

/** Once a week: up to five ideas, each with its motive written before its test. */
function think(d: Deps, all: Days, until: string, stamp: string): string[] {
  const week = mondayOf(b3Date(d.now));
  if ((d.store.lastWeek() ?? "") >= week) return [];
  /** Also an idea whose test was cut short holds a place. */
  const free = () => PLACES.stage - standings(d.store).filter((x) => ["triagem", "estagio", "fila"].includes(x.phase)).length;
  if (free() <= 0) return ["Nenhuma ideia nova nesta semana: os 6 lugares do estágio estão ocupados."];

  const recent = (asset: Asset) => d.diary.filter((x) => x.asset === asset && x.state === "ok" && x.date > (d.hidden ?? "")).slice(-RECENT).map((x) => x.date);
  const olds = new Map<string, Day[]>();
  const old = (asset: Asset, minutes: Minutes) => {
    const key = `${asset}${minutes}`;
    if (!olds.has(key)) olds.set(key, oldDays(d.dir, asset, minutes));
    return olds.get(key)!;
  };
  const seen = new Map<string, Seen[]>(RULES.map((r) => [r.method, []]));
  const see = (rule: Rule, run: (m: Method) => Trade[]) => {
    const climates = new Map<number, Climate[]>();
    for (const t of run(watched(methodOf(rule.method), climates))) {
      const at = closeBefore(t.in, rule.minutes);
      seen.get(rule.method)!.push({ hour: (at - b3Time(t.date, "00:00")) / 3_600_000, climate: climates.get(at) ?? [], reais: t.reais, why: t.why });
    }
  };
  d.log("Ideias da semana: lendo o que já passou...");
  for (const rule of RULES) see(rule, (m) => simulate(m, old(rule.asset, rule.minutes), rule.target).trades);
  for (const asset of ASSETS)
    for (const date of recent(asset)) {
      const full = all.full(asset, date);
      if (full) for (const rule of RULES.filter((r) => r.asset === asset)) see(rule, (m) => simulateDay(m, full.day(rule.minutes), pastOf(all, asset, date, rule.minutes), rule.target).trades);
    }
  if (![...seen.values()].some((x) => x.length)) return [];

  const said: string[] = [];
  const tried = new Set(d.store.ideas().map((x) => x.id));
  const talked = heard(d.suggested ?? [], tried, until);
  for (const { id, rule, change, why, ...more } of inTurn(weekly(seen, tried, talked), talked).slice(0, free())) {
    d.store.add({ ...("from" in more && { from: more.from }), id, parent: rule.method, change, asset: rule.asset, minutes: rule.minutes, target: change.piece === "saida" ? change.target : rule.target, why, week, seen: until }, stamp);
  }
  for (const x of standings(d.store).filter((x) => x.phase === "triagem")) {
    const m = methodOf(x.id);
    const days: Session[] = [];
    const light: Day[] = [];
    for (const date of recent(x.asset).filter((r) => r <= x.seen)) {
      const day = all.full(x.asset, date)?.day(x.minutes);
      if (!day) continue;
      const past = pastOf(all, x.asset, date, x.minutes);
      days.push(played(x.id, x.asset, simulateDay(m, day, past, x.target), day, past, x.minutes, x.target));
      light.push(fromBars(day.symbol, day.date, day.candles.map((c) => ({ ...c, trades: 0 })), x.asset, x.minutes, x.minutes));
    }
    const trades = days.flatMap((s) => s.entries.map((e) => e.trade));
    const s = stats({ trades, orders: [], skippedCost: 0, hold: 0 }, days.length);
    const random = days.map((s) => s.chance).filter((c) => c.length);
    const beats = random.length ? random[0]!.filter((_, v) => s.total > sum(random.map((c) => c[v]!))).length / random[0]!.length : 0;
    const past = inThePast({ m, target: x.target }, old(x.asset, x.minutes), light, s);
    const { status, reasons } = judgeOld(screen(s, beats), past);
    const passed = status !== "Reprovado";
    d.store.note({ id: x.id, what: "triagem", date: until, passed, reasons, numbers: { trades: s.trades, reais: s.total, ...(past && { oldTrades: past.trades, oldReais: past.total }) } }, stamp);
    said.push(`Ideia nova: ${m.name}. ${x.why} ${passed ? "Vai para o estágio." : `Reprovada: ${reasons.join("; ")}.`}`);
  }
  // Last, so that a week cut short by an error is finished on the next night.
  d.store.week(week, stamp);
  return said.length ? said : ["Nenhuma ideia nova nesta semana: o que já passou não deu motivo para outra."];
}

/** What changed, in the owner's words. */
export function learn(d: Deps): string[] {
  const until = d.diary.filter((x) => x.state === "ok").at(-1)?.date;
  if (!until) return [];
  const stamp = new Date(d.now).toISOString();
  const all = new Days(d);
  play(d, all, stamp);
  return [...decide(d, until, stamp), ...think(d, all, until, stamp)];
}

// ---- What the page shows

export interface LearnReport {
  week: string | null;
  tried: number;
  reached: number;
  places: { talk: number; stage: { used: number; of: number }; team: Record<Asset, { used: number; of: number }> };
  needs: typeof STAGE;
  ideas: Array<{
    id: string; name: string; parent: string; label: string; asset: Asset; why: string; from: Idea["from"] | null; week: string; phase: Phase; reasons: string[];
    /** What happened to it, in order. */
    path: Array<Pick<Happened, "what" | "date" | "passed" | "reasons" | "numbers">>;
    /** On the days after it was born. */
    sessions: number; trades: number; reais: number; reais2x: number;
    /** Sessions in the team, and what it has fallen in them. */
    inTeam: number; fall: { is: number; limit: number } | null;
  }>;
  verdicts: Array<{ id: string; name: string; sessions: number; passed: boolean; reasons: string[] }>;
}

export function learnReport(store: LearnStore, diary: DiaryDay[], retired: string[]): LearnReport {
  const all = standings(store);
  const events = store.events();
  const used = (asset: Asset) => firstSix(diary, retired, asset).length + all.filter((x) => x.asset === asset && inTeam(x)).length;
  return {
    week: store.lastWeek(), tried: all.length, reached: events.filter((e) => e.what === "triagem" && e.passed).length, needs: STAGE,
    places: { talk: PLACES.talk, stage: { used: all.filter((x) => x.phase === "estagio" || x.phase === "fila").length, of: PLACES.stage }, team: { WIN: { used: used("WIN"), of: PLACES.team }, WDO: { used: used("WDO"), of: PLACES.team } } },
    ideas: all.map((x) => {
      const days = store.sessions(x.id);
      const entries = days.flatMap((s) => s.entries);
      const own = x.after === null ? [] : days.filter((s) => s.date > x.after!);
      return {
        id: x.id, name: methodOf(x.id).name, parent: x.parent, label: labelOf(x.change), asset: x.asset, why: x.why, from: x.from ?? null, week: x.week, phase: x.phase, reasons: x.events.at(-1)?.reasons ?? [],
        path: x.events.map(({ what, date, passed, reasons, numbers }) => ({ what, date, passed, reasons, ...(numbers && { numbers }) })),
        sessions: days.length, trades: entries.length, reais: total(entries), reais2x: sum(entries.map((e) => e.reais2x)),
        inTeam: own.length, fall: x.fall === null ? null : { is: largestFall(own.flatMap((s) => s.entries.map((e) => e.trade.reais))), limit: x.fall },
      };
    }).reverse(),
    verdicts: events.flatMap((e) => (e.what.startsWith("veredito") ? [{ id: e.id, name: e.id in NAME ? `As três primeiras do ${NAME[e.id as Asset]}` : methodOf(e.id).name, sessions: e.numbers!["sessions"]!, passed: e.passed, reasons: e.reasons }] : [])),
  };
}
