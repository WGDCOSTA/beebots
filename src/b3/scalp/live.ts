// The signals, live. At the close of each candle that a rule is read on, the frozen rules are played with the lab's own
// simulator over the minutes received, so that a restart, or the night, finds the same ones. What it adds is when: a signal is confirmed only if its
// candle has just closed and the quote can be trusted; found later, it is written down as late. It cannot send an order.
import { b3Date, sessionOn } from "../calendar.js";
import type { AssetView, B3Market, B3Snapshot } from "../market.js";
import type { Dollar, Index } from "../night/agent.js";
import type { B3Store } from "../store.js";
import type { Bar } from "../types.js";
import { fromBars, type C, type Minutes } from "./candles.js";
import { methodOf } from "./change.js";
import type { DiaryDay } from "./diary-store.js";
import { BEFORE, closeBefore, Days, minutesOf } from "./diary.js";
import { ASSETS, contractOn, lastSession, type Asset } from "./download.js";
import { DEFAULTS, type Limits } from "../controls.js";
import { contractsFor, Follow, leaveOf, reaisAt, type Exit } from "./follow.js";
import { FROZEN, type Rule } from "./frozen.js";
import { fromStore } from "./lab.js";
import type { LiveSignal, LiveStore, Result } from "./live-store.js";
import { reasonOf } from "./reasons.js";
import { carry, COST, distanceTo, ENTRY_TICKS, EXIT_TICKS, HOLD, lastEntry, onTick, simulateDay } from "./sim.js";
import { hourAt } from "../here.js";

const MINUTE = 60_000;
/** The reader sends a minute one to three seconds after it ends. Later than this nobody should act on it. */
const ON_TIME_MS = 10_000;
/** Without a look at the quote for this long, a stop may have been missed: the minutes will tell. */
const BLIND_MS = 5_000;
/** For who enters by hand. A warning, not a tested rule. */
const INVITE_MS = 60_000;
const INVITE_MOVE = 0.25;
/** More minutes missing than this, and today's averages would be of another market. */
const MAX_MISSING = 5;
/** Earlier sessions of the same prices that the rules need. */
const NEED = 5;
const RETRY_MS = 5 * MINUTE;
/** After the close, for the last minutes to arrive. */
const SETTLED_MS = 2 * MINUTE;

const br = (iso: string) => iso.split("-").reverse().join("/");
const kindOf = (a: Asset) => (a === "WIN" ? "win" : "wdo");
const keyOf = (s: Pick<LiveSignal, "method" | "signalAt">) => `${s.method} ${s.signalAt}`;
const pause = () => new Promise<void>((done) => setImmediate(done));

type History = { past: Map<Minutes, C[]> } | { problem: string };

/** The candles that `date` starts from, joined as the diary joins them. A session at a time: prices keep arriving. */
async function history(days: Days, asset: Asset, date: string): Promise<History> {
  const dates: string[] = [];
  for (let d = lastSession(date); dates.length < BEFORE; d = lastSession(d)) dates.unshift(d);
  const sizes = minutesOf(asset);
  const past = new Map(sizes.map((m): [Minutes, C[]] => [m, []]));
  let symbol = "";
  let sessions = 0;
  let last = "";
  const join = (day: { symbol: string; date: string }) => {
    if (!symbol || day.symbol === symbol) return;
    const gap = days.gap(asset, day.date);
    if (gap === undefined) sessions = 0;
    for (const m of sizes) past.set(m, carry(past.get(m)!, symbol, { symbol: day.symbol, gap } as Parameters<typeof carry>[2]));
  };
  for (const d of dates) {
    await pause();
    const day = days.candles(asset, d);
    if (!day) continue;
    join(day);
    for (const m of sizes) past.set(m, past.get(m)!.concat(days.candles(asset, d, m)!.candles));
    [symbol, last] = [day.symbol, d];
    sessions++;
  }
  const eve = dates.at(-1)!;
  if (last !== eve) return { problem: `Falta o pregão de ${br(eve)}. Rode pnpm b3:scalp diario.` };
  join({ symbol: contractOn(asset, date), date });
  return sessions < NEED ? { problem: `As regras precisam de ${NEED} pregões seguidos do contrato, e há ${sessions}. Rode pnpm b3:scalp diario.` } : { past };
}

/** A signal being followed. */
interface Held {
  signal: LiveSignal;
  entry: number;
  /** By the quotes, each second. */
  quotes: Follow;
  /** By the minutes, once closed: a touch between two quotes, or while nobody was watching. */
  minutes: Follow;
  /** The next minute to look at. */
  next: number;
}

interface Side {
  asset: Asset;
  history: History | null;
  /** Why the rules are quiet today. */
  note: string | null;
  /** The minutes last judged. */
  seen: string;
  signals: LiveSignal[];
  results: Map<string, Result>;
  held: Map<string, Held>;
  /** Signals that stopped inviting. */
  passed: Set<string>;
  /** Since when, and until when, the quotes were seen without a break. */
  since: number;
  until: number;
}


export interface SignalView {
  side: 1 | -1;
  signalAt: number;
  shownAt: number;
  late: boolean;
  entry: number | null;
  stop: number;
  target: number | null;
  /** From the entry, negative against. Times the value of a point, the result before costs. */
  stopPoints: number | null;
  targetPoints: number | null;
  /** Contracts that fit in the loss that the owner accepts in a trade, by the signal's own stop. The simulation always has one. */
  size: { loss: number; contracts: number } | null;
  /** Reais, fees paid. The stop also slips a tick. */
  atStop: number | null;
  atTarget: number | null;
  /** Points from the entry, positive in favour. */
  moved: number | null;
  now: number | null;
  /** Fresh, near and with a live quote: it can still be followed by hand. */
  invite: boolean;
  why: string;
  result: Result | null;
}
export interface LiveView {
  assets: Array<{ asset: Asset; symbol: string | null; gray: string | null; note: string | null; closesAt: number | null }>;
  rules: Array<{ method: string; name: string; asset: Asset; minutes: Minutes; watch: boolean; waiting: string; signal: SignalView | null }>;
  error: string | null;
}

interface Deps {
  dir: string;
  store: B3Store;
  market: B3Market;
  live: LiveStore;
  /** The rules that were born from others and are in the team since before a day. */
  born?(date: string): Rule[];
  /** In place of the frozen ones and of those: the owner's own strategies, which have a screen of their own. */
  rules?(date: string): Rule[];
  /** What the owner chose on the panel. */
  limits?(): Limits;
  now?: () => number;
  log(s: string): void;
}

export class LiveSignals {
  private date = "";
  private sides: Side[] = [];
  private days!: Days;
  private loading: Promise<void> = Promise.resolve();
  private retryAt = 0;
  private error: string | null = null;
  private rules: readonly Rule[] = FROZEN.rules;
  private now: () => number;

  constructor(private d: Deps) {
    this.now = d.now ?? Date.now;
    this.open(b3Date(this.now()));
  }

  /** Resolves when the earlier sessions were read. */
  ready(): Promise<void> {
    return this.loading;
  }

  /** The rules changed: today starts again, from what is written. */
  reload(): void {
    this.open(b3Date(this.now()));
  }

  private open(date: string): void {
    this.date = date;
    this.rules = this.d.rules?.(date) ?? [...FROZEN.rules, ...(this.d.born?.(date) ?? [])];
    this.days = new Days({ dir: this.d.dir, candles: fromStore(this.d.store) });
    this.sides = ASSETS.map((asset): Side => ({ asset, history: null, note: null, seen: "", signals: [], results: new Map(), held: new Map(), passed: new Set(), since: Infinity, until: -Infinity }));
    for (const s of this.d.live.signals(date)) {
      const side = this.sides.find((x) => x.asset === s.asset)!;
      side.signals.push(s);
      const r = this.d.live.result(s);
      if (r) side.results.set(keyOf(s), r);
    }
    this.load();
  }

  private load(): void {
    const { date, days } = this;
    days.lookAgain();
    this.retryAt = this.now() + RETRY_MS;
    const work = async () => {
      for (const side of this.sides) {
        if (!this.rules.some((r) => r.asset === side.asset)) continue;
        if ((side.history && "past" in side.history) || sessionOn(kindOf(side.asset), date).status !== "open") continue;
        const h = await history(days, side.asset, date);
        if (this.date !== date) return;
        side.history = h;
      }
    };
    this.loading = work().catch((err: unknown) => {
      this.d.log(`sinais ao vivo: ${err instanceof Error ? err.message : String(err)}`);
      if (this.date === date) for (const side of this.sides) side.history ??= { problem: "Não foi possível ler os pregões anteriores. Veja a janela do programa." };
    });
  }

  /** After any news, and every second. True when a signal appeared or ended. Never throws: the prices must keep coming. */
  tick(): boolean {
    let changed = false;
    try {
      const now = this.now();
      const date = b3Date(now);
      if (date !== this.date) this.open(date);
      this.settle(now);
      const snap = this.d.market.snapshot();
      for (const side of this.sides) changed = this.step(side, snap, now) || changed;
      if (now >= this.retryAt && this.sides.some((x) => x.history && "problem" in x.history)) this.load();
      this.error = null;
    } catch (err) {
      if (!this.error) this.d.log(`sinais ao vivo: ${err instanceof Error ? err.message : String(err)}`);
      this.error = "Não foi possível gravar o sinal. Nada é confirmado enquanto isso.";
    }
    return changed;
  }

  private step(side: Side, snap: B3Snapshot, now: number): boolean {
    const session = sessionOn(kindOf(side.asset), this.date);
    if (session.status !== "open") return false;
    const quote = snap.assets.find((a) => a.root === side.asset)!;
    const live = grayOf(quote, snap) === null;
    // In an auction nobody trades at the bid or ask, but nothing is missed either.
    if (live || (snap.trusted && quote.state === "auction")) {
      if (now < side.until || now - side.until > BLIND_MS) side.since = now;
      side.until = now;
    }

    const symbol = contractOn(side.asset, this.date);
    side.note = side.history && "problem" in side.history ? side.history.problem : quote.symbol && quote.symbol !== symbol ? `O leitor acompanha ${quote.symbol}, e as regras usam ${symbol}. Hoje não há sinais deste ativo.` : null;
    if (!side.history || side.note || !quote.symbol) return false;

    const bars = this.d.store.bars(symbol, session.openMs, Math.min(now, session.closeMs));
    const known = side.signals.length;
    const ended = side.results.size;
    this.judge(side, bars, (side.history as { past: Map<Minutes, C[]> }).past, session, live ? quote : null, now);
    for (const h of [...side.held.values()]) this.follow(side, h, bars, live ? quote : null, now);
    return side.signals.length > known || side.results.size > ended;
  }

  /** The mini dollar, for the rule of the night: its earlier sessions, and its quote when it can be trusted. */
  dollar(): Dollar {
    const days = new Map<string, [high: number, low: number]>();
    for (const c of this.earlier("WDO")) {
      const date = b3Date(c.ts);
      const [h, l] = days.get(date) ?? [-Infinity, Infinity];
      days.set(date, [Math.max(h, c.h), Math.min(l, c.l)]);
    }
    return { symbol: contractOn("WDO", this.date), quote: this.trusted("WDO"), ranges: [...days.values()].map(([h, l]) => Math.log(h / l)), note: this.sides.find((x) => x.asset === "WDO")!.note };
  }

  /** The mini index, to tell whether its move comes from abroad. */
  index = (): Index => this.level("WIN");
  symbol = (asset: Asset): string | null => (this.date ? contractOn(asset, this.date) : null);
  /** Where a contract is, and where it closed on the eve. */
  level(asset: Asset): Index {
    return { quote: this.trusted(asset), close: this.earlier(asset).at(-1)?.c ?? null };
  }

  /** Where the stop of a signal is now. Null when it is not being followed. */
  stopNow = (s: LiveSignal): number | null => this.sides.find((x) => x.asset === s.asset)?.held.get(keyOf(s))?.quotes.stop ?? null;

  /** The candles before today, at the prices of today's contract. */
  earlier(asset: Asset): C[] {
    const { history } = this.sides.find((x) => x.asset === asset)!;
    return history && "past" in history ? (history.past.values().next().value ?? []) : [];
  }

  /** What a rule on candles of this size can see now. Null while the earlier sessions are missing. */
  candles(asset: Asset, minutes: Minutes): { past: C[]; today: C[] } | null {
    const { history } = this.sides.find((x) => x.asset === asset)!;
    const past = history && "past" in history ? history.past.get(minutes) : undefined;
    const session = sessionOn(kindOf(asset), this.date);
    if (!past) return null;
    if (session.status !== "open") return { past, today: [] };
    const symbol = contractOn(asset, this.date);
    const bars = this.d.store.bars(symbol, session.openMs, Math.min(this.now(), session.closeMs));
    const end = bars.length ? closeBefore(bars.at(-1)!.ts + MINUTE, minutes) : 0;
    return { past, today: fromBars(symbol, this.date, bars.filter((b) => b.ts < end), asset, minutes).candles };
  }

  private trusted(asset: Asset): { bid: number; ask: number } | null {
    const snap = this.d.market.snapshot();
    const quote = snap.assets.find((a) => a.root === asset)!;
    return quote.symbol === contractOn(asset, this.date) && grayOf(quote, snap) === null && quote.bid !== null && quote.ask !== null ? { bid: quote.bid, ask: quote.ask } : null;
  }

  /** Every rule over the candles closed so far. */
  private judge(side: Side, bars: Bar[], past: Map<Minutes, C[]>, session: { openMs: number; closeMs: number }, quote: AssetView | null, now: number): void {
    const last = bars.at(-1);
    if (!last) return;
    const missing = (last.ts + MINUTE - session.openMs) / MINUTE - bars.length;
    if (missing > MAX_MISSING) {
      side.note = `Faltam ${missing} minutos de hoje. Sem eles, as contas das regras sairiam erradas.`;
      return;
    }
    const seen = `${bars.length} ${bars.reduce((x, b) => (x * 31 + b.o + 2 * b.h + 3 * b.l + 5 * b.c + 7 * b.vol) % 1e12, 0)}`;
    if (seen === side.seen) return;

    // A rule may only decide on closed candles, but a stop is known as soon as its minute is.
    const symbol = contractOn(side.asset, this.date);
    const known = new Map(minutesOf(side.asset).map((m) => {
      const end = closeBefore(last.ts + MINUTE, m);
      return [m, { end, day: { ...fromBars(symbol, this.date, bars.filter((b) => b.ts < end), side.asset, m), bars } }];
    }));
    for (const rule of this.rules.filter((r) => r.asset === side.asset)) {
      const { end, day } = known.get(rule.minutes)!;
      for (const { at, order } of simulateDay(methodOf(rule.method), day, past.get(rule.minutes)!, rule.target).orders) {
        const signalAt = closeBefore(at, rule.minutes);
        if (side.signals.some((s) => s.method === rule.method && s.signalAt === signalAt)) continue;
        const entry = signalAt === end && now - end <= ON_TIME_MS ? ((order.side > 0 ? quote?.ask : quote?.bid) ?? null) : null;
        const far = distanceTo(rule.target, order, side.asset);
        const signal: LiveSignal = {
          asset: side.asset, date: this.date, symbol, method: rule.method, signalAt, side: order.side, shownAt: now, late: entry === null, entry,
          stop: onTick(order.stop, COST[side.asset].tick), far: Number.isFinite(far) ? far : null, breakeven: rule.target === "longo" && Number.isFinite(order.breakeven) ? order.breakeven : null,
        };
        // Written first: a signal that could not be kept is not shown.
        this.d.live.add(signal);
        side.signals.push(signal);
      }
    }
    if (quote) for (const { end } of known.values()) if (now - end <= ON_TIME_MS) this.d.live.close(side.asset, this.date, end, now - end);
    for (const s of side.signals)
      if (!side.results.has(keyOf(s)) && !side.held.has(keyOf(s))) {
        const h = this.hold(s, bars, session.closeMs);
        if (h) side.held.set(keyOf(s), h);
      }
    side.seen = seen;
  }

  /** Null while a late signal has no minute to enter at. */
  private hold(s: LiveSignal, bars: Bar[], closeMs: number): Held | null {
    const { tick } = COST[s.asset];
    const first = bars.find((b) => b.ts >= s.signalAt);
    if (s.entry === null && !first) return null;
    const entry = s.entry ?? first!.o + s.side * ENTRY_TICKS * tick;
    const away = (d: number | null) => (d === null ? null : onTick(entry + s.side * d, tick));
    const { minutes = 5, target } = this.rules.find((r) => r.method === s.method) ?? {};
    const surf = target === "surf";
    const leave = leaveOf(s.signalAt, surf ? Infinity : (methodOf(s.method).hold ?? HOLD), minutes, closeMs);
    const follow = () => new Follow({ asset: s.asset, side: s.side, entry, stop: s.stop, target: away(s.far), breakeven: away(s.breakeven), leave, ...(surf && { trail: { minutes, before: bars.filter((b) => b.ts < s.signalAt && b.ts >= s.signalAt - minutes * MINUTE) } }) });
    return { signal: s, entry, quotes: follow(), minutes: follow(), next: s.signalAt };
  }

  private follow(side: Side, h: Held, bars: Bar[], quote: AssetView | null, now: number): void {
    const { signal } = h;
    const seen = !signal.late && side.since <= signal.shownAt;
    let exit = this.replay(h, bars);
    // After a time without quotes, the minutes of that time speak first.
    if (!exit && quote && (seen || h.next >= side.since)) exit = h.quotes.quote(quote.bid!, quote.ask!, now);
    if (exit) this.finish(signal, { ...exit, estimated: !seen }, side);
  }

  private replay(h: Held, bars: Bar[]): Exit | null {
    for (const b of bars) {
      if (b.ts < h.next) continue;
      h.next = b.ts + MINUTE;
      const exit = h.minutes.bar(b);
      if (exit) return exit;
    }
    h.quotes.learn(h.minutes);
    return null;
  }

  private finish(s: LiveSignal, r: Result, side: Side | undefined): void {
    this.d.live.finish(s, r);
    side?.results.set(keyOf(s), r);
    side?.held.delete(keyOf(s));
  }

  /** Signals left open by a session that is over: from its minutes, up to the last one there is. */
  private settle(now: number): void {
    for (const s of this.settled === this.date ? this.today() : this.d.live.open()) {
      const session = sessionOn(kindOf(s.asset), s.date);
      const closeMs = session.status === "open" ? session.closeMs : 0;
      if (now < closeMs + SETTLED_MS) continue;
      const side = s.date === this.date ? this.sides.find((x) => x.asset === s.asset) : undefined;
      const bars = this.d.store.bars(s.symbol, s.signalAt, closeMs);
      const h = this.hold(s, bars, closeMs);
      const exit = h && (this.replay(h, bars) ?? (bars.length ? h.minutes.last(bars.at(-1)!) : null));
      this.finish(s, exit ? { ...exit, estimated: true } : { at: closeMs, price: 0, reais: 0, why: "sem dados", estimated: true }, side);
    }
    this.settled = this.date;
  }
  /** Earlier days are looked at once a day. */
  private settled = "";
  private today = () => this.sides.flatMap((x) => x.signals.filter((s) => !x.results.has(keyOf(s))));

  view(): LiveView {
    const now = this.now();
    const snap = this.d.market.snapshot();
    const assets = this.sides.map((side) => {
      const quote = snap.assets.find((a) => a.root === side.asset)!;
      const open = quote.closesAt !== null && quote.state !== "closed";
      return { asset: side.asset, symbol: quote.symbol, gray: grayOf(quote, snap), note: side.note ?? (side.history && "problem" in side.history ? side.history.problem : open && !side.history ? "Lendo os pregões anteriores." : null), closesAt: quote.closesAt };
    });
    return {
      assets, error: this.error,
      rules: this.rules.map((r) => {
        const side = this.sides.find((x) => x.asset === r.asset)!;
        const quote = snap.assets.find((a) => a.root === r.asset)!;
        const last = side.signals.findLast((s) => s.method === r.method);
        return { method: r.method, name: methodOf(r.method).name, asset: r.asset, minutes: r.minutes, watch: r.watch, waiting: this.waiting(r.method, r.asset, now), signal: last ? this.show(side, last, grayOf(quote, snap) === null ? quote : null, now) : null };
      }),
    };
  }

  private waiting(method: string, asset: Asset, now: number): string {
    const session = sessionOn(kindOf(asset), this.date);
    if (session.status !== "open" || now >= session.closeMs) return "pregão fechado";
    const { from, until } = reasonOf(method);
    const start = Date.parse(`${this.date}T00:00:00-03:00`);
    const hour = (now - start) / (60 * MINUTE);
    const here = (h: number) => hourAt(start + h * 60 * MINUTE);
    if (now >= lastEntry(session) || (until && hour >= until)) return "sem novas entradas hoje";
    if (from && hour < from) return `esperando · entra das ${here(from)} às ${here(until ?? 24)}`;
    return until ? `esperando · só entra até ${here(until)}` : "esperando";
  }

  private show(side: Side, s: LiveSignal, quote: AssetView | null, now: number): SignalView {
    const key = keyOf(s);
    const h = side.held.get(key);
    const result = side.results.get(key) ?? null;
    const { asset, entry } = s;
    const { tick, point } = COST[asset];
    const price = quote && (s.side > 0 ? quote.bid : quote.ask);
    const base = entry ?? h?.entry ?? null;
    const { risk: loss } = this.d.limits?.() ?? DEFAULTS;
    const [stop, target] = [h?.quotes.stop ?? s.stop, base === null || s.far === null ? null : onTick(base + s.side * s.far, tick)];
    // How far who enters now would be from the signal's own entry, whichever the side.
    const entering = quote && (s.side > 0 ? quote.ask : quote.bid);
    if (!s.late && !this.fresh(s, entering, now)) side.passed.add(key);
    return {
      side: s.side, signalAt: s.signalAt, shownAt: s.shownAt, late: s.late, entry: base, stop, target,
      stopPoints: base === null ? null : (stop - base) * s.side, targetPoints: base === null || target === null ? null : (target - base) * s.side,
      size: base === null ? null : { loss, contracts: contractsFor(asset, (base - s.stop) * s.side, loss) },
      atStop: base === null ? null : reaisAt(asset, s.side, base, stop) - EXIT_TICKS * tick * point, atTarget: base === null || target === null ? null : reaisAt(asset, s.side, base, target),
      moved: base === null || price === null ? null : (price - base) * s.side, now: result || base === null || price === null ? null : reaisAt(asset, s.side, base, price),
      invite: !s.late && !result && !!quote && !side.passed.has(key), why: reasonOf(s.method)[s.side > 0 ? "buy" : "sell"], result,
    };
  }

  private fresh = (s: LiveSignal, price: number | null, now: number) => now - s.signalAt <= INVITE_MS && (price === null || Math.abs(price - s.entry!) <= INVITE_MOVE * Math.abs(s.entry! - s.stop));
}

/** Why no direction may be shown, or null. */
function grayOf(a: AssetView, snap: B3Snapshot): string | null {
  if (a.state === "closed") return "Pregão fechado";
  if (a.state === "no_rule") return "Sem calendário da B3 para hoje";
  if (!snap.reader.connected) return "Leitor parado";
  if (snap.reader.mt5 !== "ok") return "Leitor sem conexão com o mercado";
  if (!snap.reader.clockOk) return "Relógio do computador errado";
  if (a.state === "auction") return "Em leilão";
  if (a.state === "stale") return "Cotação parada";
  if (a.state === "waiting") return "Aguardando a primeira cotação";
  return null;
}

export interface LiveCheck {
  sessions: number;
  /** Candles judged on time, and how long after their close: the middle one and the worst. */
  candles: { onTime: number; middleMs: number; worstMs: number };
  same: number;
  /** Mean of what the live prices gave less what the simulator gave, in the signals watched from start to end. */
  slip: { n: number; reais: number } | null;
  differences: Array<{ asset: Asset; date: string; name: string; signalAt: number; side: 1 | -1; where: "só ao vivo" | "só à noite" | "atrasado"; reason: string }>;
}

/** What the screen showed against what the night found, in the days that have both. */
export function checkLive(days: DiaryDay[], live: LiveStore): LiveCheck | null {
  const [signals, closes] = [live.signals(), live.closes()];
  const of = (d: { asset: Asset; date: string }) => `${d.asset} ${d.date}`;
  const on = new Set([...signals, ...closes].map(of));
  const both = days.filter((d) => d.state === "ok" && on.has(of(d)));
  if (!both.length) return null;
  const heard = new Set(closes.map((c) => `${of(c)} ${c.end}`));
  const differences: LiveCheck["differences"] = [];
  const slips: number[] = [];
  let same = 0;
  for (const d of both) {
    const mine = signals.filter((s) => of(s) === of(d));
    const key = (x: { method: string; signalAt: number }, side: 1 | -1) => `${x.method} ${x.signalAt} ${side}`;
    const night = new Map(d.entries.map((e) => [key(e, e.trade.side), e]));
    const say = (x: { method: string; signalAt: number }, side: 1 | -1, where: LiveCheck["differences"][number]["where"], reason: string) => differences.push({ asset: d.asset, date: d.date, name: methodOf(x.method).name, signalAt: x.signalAt, side, where, reason });
    for (const s of mine) {
      const e = night.get(key(s, s.side));
      night.delete(key(s, s.side));
      if (!e) say(s, s.side, "só ao vivo", s.late ? "Só apareceu quando os candles foram recebidos de novo." : "Os candles ao vivo e os negócios da B3 deram contas diferentes.");
      else if (s.late) say(s, s.side, "atrasado", "O programa estava desligado, ou a cotação, parada.");
      else {
        same++;
        const r = live.result(s);
        if (r && !r.estimated) slips.push(r.reais - e.trade.reais);
      }
    }
    for (const e of night.values()) say(e, e.trade.side, "só à noite", heard.has(`${of(d)} ${e.signalAt}`) ? "Os candles ao vivo e os negócios da B3 deram contas diferentes." : "O programa estava desligado, ou a cotação, parada.");
  }
  const delays = closes.filter((c) => both.some((d) => of(d) === of(c))).map((c) => c.delayMs).sort((a, b) => a - b);
  return {
    sessions: new Set(both.map((d) => d.date)).size, candles: { onTime: delays.length, middleMs: delays[delays.length >> 1] ?? 0, worstMs: delays.at(-1) ?? 0 }, same,
    slip: slips.length ? { n: slips.length, reais: slips.reduce((a, x) => a + x, 0) / slips.length } : null, differences: differences.sort((a, b) => b.signalAt - a.signalAt),
  };
}
