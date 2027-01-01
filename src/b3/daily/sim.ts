// The simulated portfolio. It decides at the close and trades at the next open, at real (unadjusted) prices.
import type { Ctx, Paper } from "./context.js";
import type { Strategy } from "./strategies.js";

export interface Trade {
  ticker: string;
  in: string;
  out: string;
  /** R$, after costs, with dividends. */
  pnl: number;
  ret: number;
  why: "sinal" | "saiu da bolsa" | "pendência" | "fim";
  /** Held across a dividend of unknown value: the real result was better. */
  missingCash: boolean;
}

export interface Run {
  dates: string[];
  /** At each close, in R$. */
  equity: Float64Array;
  trades: Trade[];
  /** Estimated income tax, not deducted from `equity`. */
  tax: number;
}

export interface Options {
  from: string;
  to: string;
  costX: 1 | 2;
}

const CAPITAL = 100_000;
const SLOTS = 10;
const VOLUME_SHARE = 0.01;
const FEE = 0.0003;
const SLIPPAGE = 0.001;
const SLIPPAGE_THIN = 0.002;
const LIQUID = 30;
const DELISTED = 0.8;
/** Silent for longer than this at the end of the data: it left the exchange. */
const SILENCE = 10;
const TAX = 0.15;

interface Held {
  paper: Paper;
  shares: number;
  last: number;
  in: number;
  spent: number;
  dividends: number;
  missingCash: boolean;
  selling: boolean;
}

class Desk {
  cash = CAPITAL;
  readonly held = new Map<string, Held>();
  readonly from: number;
  readonly to: number;
  private ranks = new Map<string, Map<string, number>>();

  constructor(
    readonly ctx: Ctx,
    readonly o: Options,
  ) {
    const { sessions } = ctx;
    const first = sessions.findIndex((d) => d >= o.from);
    this.from = first < 0 ? sessions.length : first;
    this.to = sessions.findLastIndex((d) => d <= o.to);
  }

  members(i: number): string[] {
    return this.ctx.uni.get(this.ctx.sessions[i]!.slice(0, 7)) ?? [];
  }

  cost(ticker: string, i: number): number {
    const month = this.ctx.sessions[i]!.slice(0, 7);
    let rank = this.ranks.get(month);
    if (!rank) this.ranks.set(month, (rank = new Map(this.members(i).map((t, k) => [t, k]))));
    return this.o.costX * (FEE + ((rank.get(ticker) ?? LIQUID) < LIQUID ? SLIPPAGE : SLIPPAGE_THIN));
  }

  equity(): number {
    let sum = this.cash;
    for (const h of this.held.values()) sum += h.shares * h.last;
    return sum;
  }

  /** What happens before the market opens: interest, splits, dividends and shares that are gone. */
  morning(i: number, close: (h: Held, price: number, why: Trade["why"]) => void): void {
    this.cash *= this.ctx.cdi[i]! / this.ctx.cdi[i - 1]!;
    for (const h of [...this.held.values()]) {
      const day = h.paper.days[h.paper.row[i]!];
      if (!day) {
        const end = h.paper.row.findLastIndex((j) => j >= 0);
        if (i > end && end < this.ctx.sessions.length - SILENCE) close(h, h.last * DELISTED, "saiu da bolsa");
        continue;
      }
      if (day.brk) {
        close(h, h.last, "pendência");
        continue;
      }
      this.cash += h.shares * day.cash;
      h.dividends += h.shares * day.cash;
      h.missingCash ||= day.missingCash;
      h.shares *= day.split;
      h.last /= day.split;
    }
  }

  mark(i: number): void {
    for (const h of this.held.values()) {
      const day = h.paper.days[h.paper.row[i]!];
      if (day) h.last = day.close;
    }
  }
}

export function simulate(s: Strategy, ctx: Ctx, o: Options): Run {
  const desk = new Desk(ctx, o);
  const signals = s.prepare(ctx);
  const trades: Trade[] = [];
  const gains = new Map<string, number>();
  const equity = new Float64Array(Math.max(0, desk.to - desk.from + 1));
  let today = desk.from;

  const sell = (h: Held, price: number, why: Trade["why"]) => {
    const { ticker } = h.paper;
    const proceeds = h.shares * price * (1 - desk.cost(ticker, today));
    desk.cash += proceeds;
    desk.held.delete(ticker);
    const pnl = proceeds + h.dividends - h.spent;
    const out = ctx.sessions[today]!;
    trades.push({ ticker, in: ctx.sessions[h.in]!, out, pnl, ret: pnl / h.spent, why, missingCash: h.missingCash });
    gains.set(out.slice(0, 7), (gains.get(out.slice(0, 7)) ?? 0) + proceeds - h.spent);
  };

  let orders: string[] = [];
  for (let i = desk.from; i <= desk.to; i++) {
    today = i;
    if (i > desk.from) {
      const worth = desk.equity();
      desk.morning(i, sell);
      for (const h of [...desk.held.values()]) {
        const day = h.paper.days[h.paper.row[i]!];
        if (h.selling && day) sell(h, day.open, "sinal");
      }
      for (const ticker of orders) {
        if (desk.held.size >= SLOTS) break;
        const paper = ctx.papers.get(ticker)!;
        const day = paper.days[paper.row[i]!];
        if (!day) continue; // the order lapses
        const price = day.open * (1 + desk.cost(ticker, i));
        const budget = Math.min(worth / SLOTS, desk.cash, VOLUME_SHARE * paper.days[paper.row[i - 1]!]!.volume);
        const shares = Math.floor(budget / price);
        if (shares < 1) continue;
        desk.cash -= shares * price;
        desk.held.set(ticker, { paper, shares, last: day.open, in: i, spent: shares * price, dividends: 0, missingCash: false, selling: false });
      }
    }
    desk.mark(i);
    if (i === desk.to) for (const h of [...desk.held.values()]) sell(h, h.last, "fim");
    equity[i - desk.from] = desk.equity();

    for (const [ticker, h] of desk.held) h.selling ||= signals.exit(ticker, i) || (s.maxDays !== undefined && i - h.in + 1 >= s.maxDays);
    orders = desk
      .members(i)
      .flatMap((ticker) => {
        const score = desk.held.has(ticker) ? null : signals.score(ticker, i);
        return score === null ? [] : [{ ticker, score }];
      })
      .sort((a, b) => b.score - a.score)
      .map((x) => x.ticker);
  }

  let tax = 0;
  let losses = 0;
  for (const month of [...gains.keys()].sort()) {
    losses += gains.get(month)!;
    if (losses > 0) {
      tax += TAX * losses;
      losses = 0;
    }
  }
  return { dates: ctx.sessions.slice(desk.from, desk.to + 1), equity, trades, tax };
}

/** Holds the month's universe in equal weights, with the same costs. This is what a strategy has to beat. */
export function buyAndHold(ctx: Ctx, o: Options): Run {
  const desk = new Desk(ctx, o);
  const equity = new Float64Array(Math.max(0, desk.to - desk.from + 1));
  for (let i = desk.from; i <= desk.to; i++) {
    const close = (h: Held, price: number) => {
      desk.cash += h.shares * price * (1 - desk.cost(h.paper.ticker, i));
      desk.held.delete(h.paper.ticker);
    };
    if (i > desk.from) desk.morning(i, close);
    if (i === desk.from || ctx.sessions[i]!.slice(0, 7) !== ctx.sessions[i - 1]!.slice(0, 7)) rebalance(desk, i);
    desk.mark(i);
    equity[i - desk.from] = desk.equity();
  }
  return { dates: ctx.sessions.slice(desk.from, desk.to + 1), equity, trades: [], tax: 0 };
}

function rebalance(desk: Desk, i: number): void {
  const members = new Set(desk.members(i));
  const open = (p: Paper) => p.days[p.row[i]!]?.open;
  // What does not trade today stays as it is until next month.
  let worth = desk.cash;
  const moves: Array<{ paper: Paper; price: number; has: number; target: boolean }> = [];
  for (const ticker of new Set([...members, ...desk.held.keys()])) {
    const paper = desk.ctx.papers.get(ticker)!;
    const price = open(paper);
    if (price === undefined) continue;
    const has = (desk.held.get(ticker)?.shares ?? 0) * price;
    worth += has;
    moves.push({ paper, price, has, target: members.has(ticker) });
  }
  const targets = moves.filter((m) => m.target).length;
  if (!targets) return;
  let cost = 0;
  for (let round = 0; round < 20; round++) {
    const each = (worth - cost) / targets;
    cost = moves.reduce((s, m) => s + Math.abs((m.target ? each : 0) - m.has) * desk.cost(m.paper.ticker, i), 0);
  }
  const each = (worth - cost) / targets;
  desk.cash = 0;
  for (const m of moves) {
    if (!m.target) desk.held.delete(m.paper.ticker);
    else desk.held.set(m.paper.ticker, { paper: m.paper, shares: each / m.price, last: m.price, in: i, spent: 0, dividends: 0, missingCash: false, selling: false });
  }
}
