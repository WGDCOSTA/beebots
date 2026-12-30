// What the engine knows, once a second, for the pages of #/b3 that show the present. Nothing old is handed over: without
// news for five seconds `live` is null.
import { useCallback, useEffect, useRef, useState } from "react";
import { useAlarm } from "./B3Alarm";
import type { Asset } from "./B3Shell";
import type { Turns } from "./b3Front";
import type { Suggestion } from "../../src/b3/opinion/signals.js";
import type { IndexView } from "../../src/b3/indices/agent.js";
import type { PairId } from "../../src/b3/forex/pairs.js";

export type AssetState = "live" | "auction" | "stale" | "waiting" | "closed" | "no_rule";

export interface AssetView {
  root: string;
  symbol: string | null;
  state: AssetState;
  last: number | null;
  bid: number | null;
  ask: number | null;
  quoteTs: number | null;
  ageMs: number | null;
  lastBarTs: number | null;
  closesAt: number | null;
}

export interface B3Snapshot {
  now: number;
  reader: { connected: boolean; lastSeenAt: number | null; mt5: "ok" | "not_running" | "not_connected" | null; clockSkewMs: number | null; clockOk: boolean };
  assets: AssetView[];
  latency: { n: number; p50: number; p95: number } | null;
  rejectsToday: number;
  trusted: boolean;
  warnings: string[];
  /** When each one closes, or opens again. */
  turns: Turns;
  signals: Signals;
  team: TeamView;
  news: NewsView;
  room: RoomView;
  critic: CriticView;
  gold: GoldView;
  forex: ForexView;
  indices: IndexView;
  night: NightView;
  stats: StatsView[];
  /** Signals of the AIs that the owner accepted. */
  suggested: Suggestion[];
}

/** Of `n` old days; `low` and `high`: in the worse and in the better of the two periods. */
export interface Share {
  n: number;
  share: number;
  low: number;
  high: number;
}
export type AbroadSide = "igual" | "calmo" | "contra";
export interface OutlookView {
  move: number;
  side: 1 | -1 | 0;
  from: string;
  abroad: AbroadSide | null;
  day: Share | null;
  rest: Share | null;
}
export type After = 1 | 5 | 15 | 30;
export interface PressureView {
  gray: string | null;
  until: number | null;
  five: { buy: number; sell: number; points: number } | null;
  day: { buy: number; sell: number };
  blocks: Array<{ at: number; net: number }>;
  moves: Array<{ kind: string; name: string; bet: "a favor" | "contra"; at: number; side: 1 | -1; price: number; after: Record<After, number | null> }>;
  coverage: number | null;
}
/** Price, contracts, and orders when the source counts them. */
export type Level = [price: number, quantity: number, orders: number | null];
export interface OrderView {
  id: number;
  ts: number;
  side: 1 | -1 | 0;
  quantity: number;
  from: number;
  to: number;
  trades: number;
  broker: string | null;
}
export interface TapeView {
  gray: string | null;
  /** Best price first; `buy`: share of the contracts waiting near the price. */
  book: { bids: Level[]; asks: Level[]; spread: number; buy: number } | null;
  auction: boolean;
  note: string | null;
  orders: OrderView[];
  big: OrderView[];
  bigFrom: number;
  pace: { minute: number; usual: number | null };
  readings: Array<{ id: string; name: string; text: string; side: 1 | -1 | 0 }>;
  brokers: { since: number; rows: Array<{ code: number; name: string; buy: number; sell: number }> } | null;
}
export interface StatsView {
  asset: Asset;
  outlook: OutlookView | null;
  pressure: PressureView;
  tape: TapeView;
}

export interface NightTradeView {
  date: string;
  signalAt: number;
  side: 1 | -1;
  strength: number;
  entry: number | null;
  stop: number | null;
  contracts: number;
  skipped: string | null;
  atStop: number;
  result: { at: number; price: number; why: string; reais: number } | null;
}
export interface NightView {
  markets: Array<{ id: "sp500" | "petroleo" | "ouro" | "cobre" | "coreia" | "taiwan"; price: number | null; change: number | null }>;
  since: number;
  cause: { index: number; expected: number; from: "fora" | "misto" | "daqui" | "calmo" } | null;
  bee: { position: (NightTradeView & { now: number | null }) | null; waiting: string | null; retired: boolean; account: Account; last: NightTradeView[] };
  error: string | null;
}

type ForexRule = "elastico-20h" | "elastico-4h";
export interface ForexTradeView {
  pair: string;
  date: string;
  signalAt: number;
  side: 1 | -1;
  entry: number;
  stop: number;
  risk: number;
  lots: number;
  cost: number;
  spread: number | null;
  skipped: string | null;
  atStop: number;
  result: { at: number; price: number; gross: number; why: string; reais: number } | null;
}
export interface ForexBeeView {
  rule: ForexRule;
  name: string;
  positions: Array<ForexTradeView & { now: number | null }>;
  retired: boolean;
  paused: boolean;
  account: Account;
  last: ForexTradeView[];
}
export interface ForexPairView {
  id: PairId;
  price: number | null;
  spread: number | null;
  usualSpread: number;
  usual: number | null;
  stretch: Partial<Record<ForexRule, number>>;
}
export interface ForexView extends Account {
  bees: ForexBeeView[];
  pairs: ForexPairView[];
  rates: Partial<Record<string, number>>;
  window: { on: boolean; at: number };
  gray: string | null;
  error: string | null;
  today: number;
  room: number;
  since: number | null;
  limits: { risk: number; day: number };
}

export interface GoldTradeView {
  date: string;
  signalAt: number;
  side: 1 | -1;
  entry: number;
  stop: number;
  ounces: number;
  rate: number;
  skipped: string | null;
  atStop: number;
  result: { at: number; price: number; gross: number; why: string; reais: number } | null;
}
export interface GoldBeeView {
  rule: string;
  name: string;
  position: (GoldTradeView & { now: number | null }) | null;
  waiting: string | null;
  retired: boolean;
  account: Account;
  last: GoldTradeView[];
}
export interface GoldView extends Account {
  bees: GoldBeeView[];
  price: number | null;
  silver: number | null;
  rate: number | null;
  day: { calm: boolean; usual: number; moved: number } | null;
  gray: string | null;
  error: string | null;
  today: number;
  room: number;
  since: number | null;
  limits: { risk: number; day: number };
}

interface Source {
  outlet: string;
  title: string;
  link: string;
  at: number | null;
}
interface NewsAlert {
  at: number;
  until: number;
  name: string;
  markets: Array<"WIN" | "WDO" | "XAU">;
  why: string;
  sources: Source[];
  /** What each price did in the fifteen minutes after. */
  after: Partial<Record<"WIN" | "WDO" | "XAU", number>> | null;
}
type Moves = NonNullable<NewsAlert["after"]>;
export interface CriticView {
  on: boolean;
  error: string | null;
  latest: Array<{ at: number; name: string; outlet: string; title: string; link: string; notes: Moves; why: string; after: Moves | null }>;
  score: Record<keyof Moves, { n: number; hits: number; mean: number; verdict: "acerta" | "acaso" | null }>;
  needs: { notes: number; hits: number };
}
export interface RoomView {
  alert: NewsAlert | null;
  today: NewsAlert[];
  headlines: Array<Source & { topic: string }>;
  latest: Source[];
  checkedAt: number | null;
  silent: string[];
  finnhub: { error: string | null } | null;
}
export interface NewsView {
  now: { name: string; until: number } | null;
  today: Array<{ name: string; at: number | null; pauses: boolean }>;
  next: { name: string; at: number } | null;
  warning: string | null;
}
export interface SignalView {
  side: 1 | -1;
  signalAt: number;
  shownAt: number;
  late: boolean;
  entry: number | null;
  stop: number;
  target: number | null;
  stopPoints: number | null;
  targetPoints: number | null;
  size: { loss: number; contracts: number } | null;
  atStop: number | null;
  atTarget: number | null;
  moved: number | null;
  now: number | null;
  invite: boolean;
  why: string;
  result: { at: number; price: number; why: string; reais: number; estimated: boolean } | null;
}
export interface RuleView {
  method: string;
  name: string;
  asset: Asset;
  /** Of the candles it is read on. */
  minutes: number;
  watch: boolean;
  waiting: string;
  signal: SignalView | null;
}
interface Account {
  balance: number;
  trades: number;
  wins: number;
  fall: number;
}
export interface TradeView {
  date: string;
  signalAt: number;
  side: 1 | -1;
  contracts: number;
  entry: number | null;
  skipped: string | null;
  example: boolean;
  result: { at: number; price: number; why: string; points: number; gross: number; reais: number } | null;
}
export interface BeeView {
  method: string;
  name: string;
  asset: Asset;
  training: boolean;
  position: { side: 1 | -1; entry: number; stop: number; contracts: number; signalAt: number } | null;
  today: { reais: number; trades: number };
  stopped: string | null;
  /** `fall`: null when it was the owner's decision. */
  retired: { date: string; fall: number | null } | null;
  account: Account;
  rehearsal: Account;
  last: TradeView[];
}
export interface TeamView extends Account {
  bees: BeeView[];
  today: number;
  room: number;
  sessions: number;
  best: number;
  worst: number;
  goal: number;
  reached: number;
  rehearsal: Account;
  limits: { contracts: number; risk: number; day: number; stops: number };
  from: string;
  error: string | null;
}
export interface Signals {
  assets: Array<{ asset: Asset; symbol: string | null; gray: string | null; note: string | null; closesAt: number | null }>;
  rules: RuleView[];
  error: string | null;
}

const SILENCE_MS = 5000;

export function useFeed() {
  const [view, setView] = useState<"starting" | "login" | "data">("starting");
  const [snap, setSnap] = useState<B3Snapshot | null>(null);
  const [offline, setOffline] = useState(false);
  const lastAt = useRef(0);

  const show = useCallback((s: B3Snapshot) => {
    lastAt.current = performance.now();
    setSnap(s);
    setOffline(false);
    setView("data");
  }, []);

  /** Asks once. A 401 means the session ended (12 h, or the engine restarted). */
  const ask = useCallback(async () => {
    try {
      const r = await fetch("/b3/snapshot", { cache: "no-store" });
      if (r.status === 401) {
        setSnap(null);
        setOffline(false);
        setView("login");
      } else if (r.ok) show((await r.json()) as B3Snapshot);
      else setOffline(true);
    } catch {
      setOffline(true);
    }
  }, [show]);

  useEffect(() => void ask(), [ask]);

  useEffect(() => {
    if (view === "login") return;
    let feed: EventSource | null = null;
    const open = () => {
      feed?.close();
      feed = new EventSource("/b3/events");
      feed.onmessage = (e) => show(JSON.parse(e.data as string) as B3Snapshot);
    };
    if (view === "data") open();
    const t = setInterval(() => {
      if (performance.now() - lastAt.current <= SILENCE_MS) return;
      setOffline(true);
      void ask();
      // After an HTTP error the browser gives up on the stream; start a new one.
      if (view === "data" && feed?.readyState === EventSource.CLOSED) open();
    }, 2000);
    return () => {
      clearInterval(t);
      feed?.close();
    };
  }, [view, ask, show]);

  const live = snap && !offline ? snap : null;
  useAlarm(live?.signals, live?.suggested);
  return { view, live, offline, ask };
}
