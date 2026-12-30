// The signals that the AIs suggest with their opinion: a region to go in at, a stop and a target. The owner accepts the
// ones they like, and only those warn, when the price touches the region and when they end. All of them are followed the
// same way, accepted or not, so that the count of how they do is not of the chosen ones only. No order comes from here.
import type { DatabaseSync } from "node:sqlite";
import { b3Date } from "../calendar.js";
import { bothClocks } from "../here.js";
import type { Market } from "../indicators/past.js";
import { levelText, type Notice } from "../phone.js";
import { contractsFor } from "../scalp/follow.js";
import { flatAt, lastEntry } from "../scalp/sim.js";
import { DEFAULTS, type Limits } from "../controls.js";
import { BRAIN, VERSION, WHO, type Proposal, type Who } from "./brains.js";

export type { Proposal } from "./brains.js";

const MINUTE = 60_000;
/** To touch the region, and then to get somewhere. */
export const LIFE = 120 * MINUTE;
/** From each AI, in each opinion. */
export const MOST = 2;
/** After a longer silence nobody knows what the price did in between. */
const SILENCE = 2 * MINUTE;
/** After the time to leave, for as long the price still says it. */
const LATE = 5 * MINUTE;
export const TICK: Record<Market, number> = { WIN: 5, WDO: 0.5, XAU: 0.01 };
/** A price farther than this is a slip of the AI. */
export const FAR = 0.05;
/** The verdict comes once, on the first fifty: the average has to beat the cost by more than luck does once in twenty, for the four. */
export const ENOUGH = 50;
const SURE = 2.24;

export type Ending = "alvo" | "stop" | "tempo" | "não tocou" | "passou direto" | "sem dados";
export interface Suggestion {
  id: number;
  ask: number;
  brain: Who;
  /** Of the brain. */
  name: string;
  market: Market;
  at: number;
  side: 1 | -1;
  low: number;
  high: number;
  stop: number;
  target: number;
  why: string;
  /** Without a touch by then, it is over. */
  until: number;
  /** Whose loss at the stop fits in the limit, from the worst price of the region. Null: gold, that is not measured in reais. */
  contracts: number | null;
  /** When the owner accepted it. */
  accepted: number | null;
  touched: { at: number; price: number } | null;
  end: { at: number; price: number | null; why: Ending } | null;
  /** There was a time without prices: it goes on, but does not count. */
  gap: boolean;
}
export interface SignalScore {
  id: Who;
  proposed: number;
  /** Touched, ended, never without prices, and one at a time. */
  n: number;
  target: number;
  stop: number;
  /** On average, of the price, after the cost. */
  net: number;
  verdict: "paga" | "sem-prova" | null;
}
export interface Context {
  ask: number;
  brain: Who;
  market: Market;
  price: number;
  /** In points, to go in and out. */
  cost: number;
  closesAt: number | null;
}

const TABLE = `CREATE TABLE IF NOT EXISTS signals (id INTEGER PRIMARY KEY, version INTEGER NOT NULL, ask INTEGER NOT NULL, brain TEXT NOT NULL, market TEXT NOT NULL, at INTEGER NOT NULL, side INTEGER NOT NULL, low REAL NOT NULL, high REAL NOT NULL, stop REAL NOT NULL, target REAL NOT NULL, why TEXT NOT NULL, cost REAL NOT NULL, until INTEGER NOT NULL, closes INTEGER, contracts INTEGER, accepted INTEGER, touchedAt INTEGER, touchedPrice REAL, endAt INTEGER, endPrice REAL, endWhy TEXT, gap INTEGER NOT NULL)`;
interface Row {
  id: number;
  version: number;
  ask: number;
  brain: Who;
  market: Market;
  at: number;
  side: 1 | -1;
  low: number;
  high: number;
  stop: number;
  target: number;
  why: string;
  cost: number;
  until: number;
  closes: number | null;
  contracts: number | null;
  accepted: number | null;
  touchedAt: number | null;
  touchedPrice: number | null;
  endAt: number | null;
  endPrice: number | null;
  endWhy: Ending | null;
  gap: number;
}

const round = (x: number, m: Market) => Number((Math.round(x / TICK[m]) * TICK[m]).toFixed(2));
/** The price of the region that leaves the stop farthest. */
const worst = (s: { side: 1 | -1; low: number; high: number }) => (s.side > 0 ? s.high : s.low);
const sizeOf = (market: Market, points: number, limits: Limits) => (market === "XAU" ? null : Math.min(limits.contracts, contractsFor(market, points, limits.risk)));

export class SignalBook {
  private rows: Row[];
  /** The last price that each one was compared with. */
  private seen = new Map<number, { at: number; price: number }>();

  constructor(private d: { db: DatabaseSync; price(m: Market): number | null; now: () => number; tell(n: Notice): void; limits?(): Limits }) {
    d.db.exec(TABLE);
    this.rows = d.db.prepare("SELECT * FROM signals ORDER BY id").all() as unknown as Row[];
  }

  private limits = () => this.d.limits?.() ?? DEFAULTS;

  /** How many made no sense, and were thrown away. */
  propose(c: Context, list: readonly Proposal[]): number {
    const now = this.d.now();
    const until = Math.min(now + LIFE, c.closesAt === null ? Infinity : lastEntry({ closeMs: c.closesAt }));
    let kept = 0;
    for (const p of list) {
      const s = kept < MOST && until > now ? clean(p, c) : null;
      if (!s) continue;
      kept++;
      const contracts = sizeOf(c.market, (worst(s) - s.stop) * s.side, this.limits());
      const id = Number(this.d.db.prepare("INSERT INTO signals (version, ask, brain, market, at, side, low, high, stop, target, why, cost, until, closes, contracts, gap) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)").run(VERSION, c.ask, c.brain, c.market, now, s.side, s.low, s.high, s.stop, s.target, p.why, c.cost, until, c.closesAt, contracts).lastInsertRowid);
      this.rows.push(this.d.db.prepare("SELECT * FROM signals WHERE id = ?").get(id) as unknown as Row);
      this.seen.set(id, { at: now, price: c.price });
    }
    return list.length - kept;
  }

  /** Why it cannot be, or null. */
  accept(id: number, yes: boolean): string | null {
    const r = this.rows.find((x) => x.id === id);
    if (!r) return "Este sinal não existe.";
    if (r.endWhy) return "Este sinal já terminou.";
    if (yes !== (r.accepted !== null)) this.save(r, { accepted: yes ? this.d.now() : null });
    return null;
  }

  /** Called every second. */
  tick(): void {
    const now = this.d.now();
    for (const r of this.rows) if (!r.endWhy) this.follow(r, now, this.d.price(r.market));
  }

  private follow(r: Row, now: number, price: number | null): void {
    const before = this.seen.get(r.id);
    if (!r.gap && (!before || now - before.at > SILENCE)) this.save(r, { gap: 1 });
    if (price !== null) this.seen.set(r.id, { at: now, price });

    if (r.touchedAt === null) {
      if (now >= r.until) return this.finish(r, now, null, "não tocou");
      if (price === null) return;
      const inside = price >= r.low && price <= r.high;
      const jumped = !!before && (before.price - r.low) * (price - r.low) < 0 && (before.price - r.high) * (price - r.high) < 0;
      if (!inside && !jumped) return;
      if ((price - r.stop) * r.side <= 0 || (r.target - price) * r.side <= 0) return this.finish(r, now, null, "passou direto");
      this.save(r, { touchedAt: now, touchedPrice: price });
      if (r.accepted !== null) this.d.tell(touchNotice(r, price, this.limits()));
      return;
    }
    const leave = Math.min(r.touchedAt + LIFE, r.closes === null ? Infinity : flatAt(r.closes));
    if (price === null) {
      if (now > leave + LATE) this.finish(r, now, null, "sem dados");
    } else if ((price - r.stop) * r.side <= 0) this.finish(r, now, price, "stop");
    else if ((price - r.target) * r.side >= 0) this.finish(r, now, r.target, "alvo");
    else if (now >= leave) this.finish(r, now, price, now > leave + LATE ? "sem dados" : "tempo");
  }

  private finish(r: Row, now: number, price: number | null, why: Ending): void {
    this.save(r, { endAt: now, endPrice: why === "sem dados" ? null : price, endWhy: why });
    this.seen.delete(r.id);
    if (r.accepted !== null && r.touchedPrice !== null) this.d.tell(endNotice(r, r.touchedPrice, this.limits()));
  }

  private save(r: Row, change: Partial<Row>): void {
    const names = Object.keys(change) as Array<keyof Row>;
    this.d.db.prepare(`UPDATE signals SET ${names.map((n) => `${n} = ?`).join(", ")} WHERE id = ?`).run(...names.map((n) => change[n]!), r.id);
    Object.assign(r, change);
  }

  all = (): Suggestion[] => this.rows.map(show);
  /** The accepted ones that are running, or ended today. */
  followed(): Suggestion[] {
    const today = b3Date(this.d.now());
    return this.rows.filter((r) => r.accepted !== null && (r.endAt === null || b3Date(r.endAt) === today)).map(show);
  }

  /** Of all time, whatever the version. */
  counts(): { written: number; accepted: number; running: number } {
    return { written: this.rows.length, accepted: this.rows.filter((r) => r.accepted !== null).length, running: this.rows.filter((r) => !r.endWhy).length };
  }

  /** Those that went in and ended, never without prices, and one at a time. */
  ran(brain: Who): Array<{ market: Market; at: number; side: 1 | -1; entry: number; exit: number; cost: number; why: Ending }> {
    let free = -Infinity;
    return this.rows.filter((r) => r.brain === brain && r.version === VERSION && r.touchedAt !== null && !r.gap && r.endPrice !== null).sort((a, b) => a.touchedAt! - b.touchedAt! || a.id - b.id).flatMap((r) => {
      // Two that ran at the same time saw the same movement: one case.
      if (r.touchedAt! < free) return [];
      free = r.endAt!;
      return [{ market: r.market, at: r.touchedAt!, side: r.side, entry: r.touchedPrice!, exit: r.endPrice!, cost: r.cost, why: r.endWhy! }];
    });
  }

  score(): SignalScore[] {
    return WHO.map((id) => {
      const mine = this.rows.filter((r) => r.brain === id && r.version === VERSION);
      const ran = this.ran(id).map((x) => ({ net: ((x.exit - x.entry) * x.side - x.cost) / x.entry, why: x.why }));
      const count = (why: Ending) => ran.filter((x) => x.why === why).length;
      const first = ran.slice(0, ENOUGH).map((x) => x.net);
      const [mean, spread] = [average(first), Math.sqrt(first.reduce((a, x) => a + (x - average(first)) ** 2, 0) / Math.max(1, first.length - 1))];
      return { id, proposed: mine.length, n: ran.length, target: count("alvo"), stop: count("stop"), net: average(ran.map((x) => x.net)), verdict: first.length < ENOUGH ? null : mean > (SURE * spread) / Math.sqrt(ENOUGH) ? "paga" : "sem-prova" };
    });
  }
}

const average = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : 0);

const show = (r: Row): Suggestion => ({
  id: r.id, ask: r.ask, brain: r.brain, name: BRAIN[r.brain].label, market: r.market, at: r.at, side: r.side, low: r.low, high: r.high, stop: r.stop, target: r.target, why: r.why, until: r.until, contracts: r.contracts, accepted: r.accepted,
  touched: r.touchedAt === null ? null : { at: r.touchedAt, price: r.touchedPrice! }, end: r.endAt === null ? null : { at: r.endAt, price: r.endPrice, why: r.endWhy! }, gap: !!r.gap,
});

/** At prices that exist, with the stop on one side of the region and the target on the other. */
function clean(p: Proposal, { market, price, cost }: Context) {
  const side: 1 | -1 = p.side === "compra" ? 1 : -1;
  const [low, high] = [round(Math.min(p.from, p.to), market), round(Math.max(p.from, p.to), market)];
  const [stop, target] = [round(p.stop, market), round(p.target, market)];
  const s = { side, low, high, stop, target };
  if ([low, high, stop, target].some((x) => Math.abs(x / price - 1) > FAR)) return null;
  const near = side > 0 ? low : high;
  // A region wider than its own stop is not a region. And what the target pays has to be more than the cost.
  if ((near - stop) * side <= 0 || high - low > (near - stop) * side || (target - worst(s)) * side <= cost) return null;
  return s;
}

const nameOf = (r: Row) => `${r.market === "XAU" ? "Ouro" : r.market} · sinal do ${BRAIN[r.brain].label}`;
/** Of the contracts that were on the page, or fewer if the price went in worse than that. */
const sized = (r: Row, entry: number, limits: Limits) => (r.contracts === null ? null : Math.min(r.contracts, sizeOf(r.market, (entry - r.stop) * r.side, limits)!));

function touchNotice(r: Row, price: number, limits: Limits): Notice {
  const [n, digits] = [sized(r, price, limits), r.market === "WIN" ? 0 : r.market === "WDO" ? 1 : 2];
  const text = (x: number) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(x);
  const line = (label: string, at: number) => levelText(r.market, label, at, (at - price) * r.side, n && Math.max(1, n));
  return {
    title: `${r.side > 0 ? "▲ COMPRA" : "▼ VENDA"} · ${nameOf(r)}`, urgent: true,
    message: [
      `O preço tocou a região de ${text(r.low)} a ${text(r.high)}: agora em ${text(price)}`,
      line("Stop", r.stop), line("Alvo", r.target),
      ...(n === 0 ? [`Cuidado: 1 contrato já arrisca mais de R$ ${limits.risk}.`] : []),
      `Sinal das ${bothClocks(r.at)}, que você aceitou. Valores antes dos custos. Sinal ainda sem prova. Nenhuma ordem foi enviada.`,
    ].join("\n"),
  };
}

function endNotice(r: Row, entry: number, limits: Limits): Notice {
  const n = sized(r, entry, limits);
  const [head, label] = r.endWhy === "alvo" ? ["● Alvo", "Saída"] : r.endWhy === "stop" ? ["■ Stop", "Saída"] : [r.endWhy === "tempo" ? "○ Prazo" : "○ Sem dados", "Preço agora"];
  return {
    title: `${head} · ${nameOf(r)}`, urgent: true,
    message: r.endPrice === null ? "Fiquei sem preço e não sei como este sinal terminou. Confira no Profit." : `${levelText(r.market, label, r.endPrice, (r.endPrice - entry) * r.side, n && Math.max(1, n))}\n${r.endWhy === "tempo" ? "O prazo deste sinal acabou. " : ""}Contado desde o toque na região, antes dos custos. Nenhuma ordem foi enviada.`,
  };
}
