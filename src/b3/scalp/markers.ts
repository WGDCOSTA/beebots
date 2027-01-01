// A picture of the market at the moment of a signal: who is hitting, how much it moves, where price is. In the diary it
// only watches: no signal is dropped or made because of it.
import type { C, Day } from "./candles.js";
import type { Asset } from "./download.js";
import type { Flow, Step } from "./flow.js";
import { Look } from "./look.js";
import { COST } from "./sim.js";

export interface Marker {
  id: string;
  name: string;
  family: "Fluxo" | "Tamanho" | "Tendência" | "Momento" | "Níveis";
  /** Its sign says a side. */
  sided: boolean;
}
/** What was known when the signal came. */
export interface Seen {
  /** Earlier sessions, at today's contract prices. */
  past: C[];
  day: Day;
  flow: Flow | null;
  /** Contracts in the same five minutes of up to 20 earlier sessions. */
  usual: number[];
  /** The other asset, on the same day. */
  other: Day | null;
}

/** Brokers with thousands of small clients. */
export const RETAIL: readonly number[] = [3, 85, 4090];
export const UBS = 8;
const FIVE_MIN = 300_000;

const list = (...rows: Array<[id: string, name: string, family: Marker["family"], sided?: false]>): Marker[] => rows.map(([id, name, family, sided = true]) => ({ id, name, family, sided }));
const BALANCE = ["saldo5", "Saldo de agressão, 5 min", "Fluxo"] as const;
const ATR = ["atr", "ATR contra a faixa dos últimos dias", "Tamanho", false] as const;
const VOLUME = ["volume-hora", "Volume para o horário", "Tamanho", false] as const;
const VWAP = ["vwap", "Desvios da VWAP", "Níveis"] as const;
/** Fixed: another list would be version 2 of the diary, counted from zero. */
export const MARKERS: Record<Asset, readonly Marker[]> = {
  WIN: list(
    [...BALANCE], ["saldo-dia", "Saldo de agressão no dia", "Fluxo"], ["esforco", "Quanto o preço andou para esse saldo", "Fluxo", false],
    ["grandes", "Ordens de 100 ou mais", "Fluxo"], ["varridas", "Varridas", "Fluxo"], ["xp-btg-toro", "Saldo de XP, BTG e Toro", "Fluxo"], ["ubs", "Saldo da UBS", "Fluxo"],
    ["maior", "Peso do maior agressor", "Fluxo", false], [...VOLUME], [...ATR], [...VWAP], ["outro", "Dólar nos últimos 15 min", "Fluxo"],
  ),
  WDO: list(
    [...ATR], [...VOLUME], ["bollinger", "Largura de Bollinger", "Tamanho", false],
    ["vol-stop", "Volatility Stop", "Tendência"], ["tenkan-kijun", "Tenkan-Kijun", "Tendência"], ["alligator", "Alligator", "Tendência"], ["adx", "ADX com direção", "Tendência"],
    ["squeeze", "Squeeze Momentum", "Momento"], ["awesome", "Awesome Oscillator", "Momento"], ["ifr14", "IFR 14", "Momento"],
    ["abertura", "Distância da abertura", "Níveis"], [...VWAP], ["td", "Contagem TD", "Níveis"], ["posicao", "Posição no dia", "Níveis"],
    [...BALANCE], ["outro", "Índice nos últimos 15 min", "Fluxo"],
  ),
};

const net = (s: Step) => s.buyHit - s.sellHit;
const hit = (s: Step) => s.buyHit + s.sellHit;
const sum = <T>(a: T[], f: (x: T) => number) => a.reduce((t, x) => t + f(x), 0);
const middle = (c: C) => (c.h + c.l) / 2;

/** The balances of the five minutes that end at `at`, as a share of their contracts. */
function balances(at: number, flow: Flow, today: C[]): Record<string, number> {
  const now = flow.steps.filter((s) => s.at >= at - FIVE_MIN && s.at < at);
  const day = flow.steps.filter((s) => s.at >= today[0]!.ts && s.at < at);
  const all = sum(now, hit);
  const brokers = new Map<number, number>();
  for (const s of now) brokers.set(s.broker, (brokers.get(s.broker) ?? 0) + hit(s));
  const moves = today.map((c) => c.c - c.o);
  return {
    saldo5: sum(now, net) / all,
    "saldo-dia": sum(day, net) / sum(day, hit),
    esforco: all ? (moves.at(-1)! * Math.sign(sum(now, net))) / (sum(moves, Math.abs) / moves.length) : NaN,
    grandes: sum(now, (s) => s.bigBuy - s.bigSell) / all,
    varridas: sum(flow.sweeps.filter((s) => s.ts >= at - FIVE_MIN && s.ts < at), (s) => s.side * s.q) / all,
    "xp-btg-toro": sum(now.filter((s) => RETAIL.includes(s.broker)), net) / all,
    ubs: sum(now.filter((s) => s.broker === UBS), net) / all,
    maior: Math.max(...brokers.values()) / all,
  };
}

/** A stop 2.5 ranges away that only moves with the price, and turns when the price crosses it. */
function volatilityStop(k: Look, atr: number[]): number {
  let side = 1;
  let stop = -Infinity;
  k.s.forEach((c, i) => {
    const room = 2.5 * atr[i]!;
    stop = side > 0 ? Math.max(stop, c.c - room) : Math.min(stop, c.c + room);
    if ((c.c - stop) * side < 0) {
      side = -side;
      stop = c.c - side * room;
    }
  });
  return k.at().c - stop;
}

/** The last value of the straight line through these points. */
function line(y: number[]): number {
  const n = y.length;
  const mx = (n - 1) / 2;
  const my = sum(y, (v) => v) / n;
  const slope = y.reduce((t, v, x) => t + (x - mx) * (v - my), 0) / y.reduce((t, _, x) => t + (x - mx) ** 2, 0);
  return my + slope * mx;
}

/** Closes in a row over (+) or under (-) the close of four candles before. */
function countdown(k: Look): number {
  let n = 0;
  let side = 0;
  for (let i = k.s.length - 1; i >= 4; i--) {
    const s = Math.sign(k.s[i]!.c - k.s[i - 4]!.c);
    if (!s || (side && s !== side)) break;
    side = s;
    n += s;
  }
  return n;
}

function chart(k: Look): Record<string, number> {
  const atrs = k.s.map((_, i) => k.atr(14, k.s.length - 1 - i));
  const atr = atrs.at(-1)!;
  const now = k.at();
  const slow = (n: number, back: number) => k.series(`mid${n}`, (i, b) => (b === undefined ? middle(k.s[i]!) : b + (middle(k.s[i]!) - b) / n))[k.s.length - 1 - back] ?? NaN;
  const centre = (n: number, back = 0) => (k.high(n, back) + k.low(n, back)) / 2;
  const { adx, ahead } = k.adx();
  const [h, l] = [Math.max(...k.today.map((c) => c.h)), Math.min(...k.today.map((c) => c.l))];
  return {
    atr: atr / k.dayRange(5, 10),
    vwap: (now.c - now.vwap) / k.spread(),
    bollinger: (4 * k.deviation(20)) / atr,
    "vol-stop": volatilityStop(k, atrs) / atr,
    "tenkan-kijun": (centre(9) - centre(26)) / atr,
    alligator: (slow(5, 3) - slow(13, 8)) / atr,
    adx: adx * Math.sign(ahead),
    squeeze: k.s.length < 39 ? NaN : line(Array.from({ length: 20 }, (_, i) => k.at(19 - i).c - (centre(20, 19 - i) + k.mean(20, 19 - i)) / 2)) / atr,
    awesome: (k.mean(5, 0, middle) - k.mean(34, 0, middle)) / atr,
    ifr14: k.rsi(14) - 50,
    abertura: (now.c - k.today[0]!.o) / atr,
    td: countdown(k),
    posicao: (2 * (now.c - l)) / (h - l) - 1,
  };
}

function lookAt(day: Day, past: C[], at: number): Look {
  const k = new Look(past, COST[day.asset].tick);
  for (const c of day.candles) if (c.end <= at) k.add(c);
  return k;
}

/** Values at the close `at`, by marker. The ones that say a side are turned so that positive favours `side`. Null = not known. */
export function snapshot(asset: Asset, at: number, side: 1 | -1, s: Seen): Record<string, number | null> {
  const k = lookAt(s.day, s.past, at);
  const known: Record<string, number> = k.n ? { ...chart(k), ...(s.flow ? balances(at, s.flow, k.today) : {}) } : {};
  if (k.n && s.usual.length >= 5) known["volume-hora"] = k.at().vol / (sum(s.usual, (v) => v) / s.usual.length);
  const other = s.other && lookAt(s.other, [], at);
  if (other && other.n > 3) known["outro"] = (other.at().c - other.at(3).c) / other.atr();
  return Object.fromEntries(MARKERS[asset].map(({ id, sided }) => {
    const v = known[id];
    return [id, v === undefined || !Number.isFinite(v) ? null : sided ? v * side : v];
  }));
}
