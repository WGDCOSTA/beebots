// The owner's panel, for Brazil: is everything running, who works, what the AIs cost, the limits and the signals.
import type { Copier } from "./backup.js";
import type { Controls } from "./controls.js";
import type { CryptoBridge } from "./crypto-bridge.js";
import type { ForexAgent } from "./forex/agent.js";
import { flexStats } from "./flex/stats.js";
import type { Workshop } from "./flex/workshop.js";
import { fxMetrics, PERIODS, type Bee, type Deal, type Period } from "./fx-metrics.js";
import type { GoldAgent } from "./gold/agent.js";
import type { Hive } from "./hive/hive.js";
import type { IndexAgent } from "./indices/agent.js";
import type { Journal } from "./journal.js";
import { b3Date, b3Time } from "./calendar.js";
import type { B3Market } from "./market.js";
import type { Critic } from "./news/critic.js";
import type { NewsKey } from "./news/finnhub.js";
import { NIGHT, type NightAgent } from "./night/agent.js";
import type { SecondVote } from "./jev/second.js";
import type { Who } from "./opinion/brains.js";
import type { Panel } from "./opinion/panel.js";
import type { Phone } from "./phone.js";
import { methodOf } from "./scalp/change.js";
import type { DiaryDay } from "./scalp/diary-store.js";
import type { Asset } from "./scalp/download.js";
import { FROZEN } from "./scalp/frozen.js";
import type { LiveSignals } from "./scalp/live.js";
import { reasonOf } from "./scalp/reasons.js";
import { COST } from "./scalp/sim.js";
import type { Team } from "./scalp/team.js";

export { NIGHT };
export const TEAMS = { minis: "Mini índice e mini dólar", ouro: "Ouro", forex: "Forex", indices: "EUA e índices", fora: "Mercado de fora" } as const;
export interface AgentRow {
  id: string;
  team: keyof typeof TEAMS;
  /** Of its rule. */
  name: string;
  state: "equipe" | "treino" | "aposentada";
  paused: boolean;
  /** Made-up trades that are open now. */
  open: number;
  /** Of the sessions that count, in reais with costs. */
  account: { balance: number; trades: number; wins: number };
  /** The AI that speaks for it in the hive's talk: the owner's choice, and who it is now. Only the minis have one. */
  voice?: { chosen: Who | null; now: Who | null };
}

export interface AdminDeps {
  controls: Controls;
  journal: Journal;
  crypto: CryptoBridge;
  market: B3Market;
  team: Team;
  gold: GoldAgent;
  forex: ForexAgent;
  indices: IndexAgent;
  night: NightAgent;
  critic: Critic;
  panel: Panel;
  hive: Hive;
  jev: SecondVote;
  claudeKey: NewsKey;
  phone: Phone;
  copier: Copier;
}
const accountOf = ({ balance, trades, wins }: AgentRow["account"]) => ({ balance, trades, wins });

export function agentsOf(d: Pick<AdminDeps, "controls" | "team" | "gold" | "forex" | "indices" | "night">): AgentRow[] {
  const row = (team: AgentRow["team"], id: string, name: string, retired: boolean, open: number, account: AgentRow["account"], training = true): AgentRow => ({ id, team, name, state: retired ? "aposentada" : training ? "treino" : "equipe", paused: !retired && d.controls.paused(id), open, account: accountOf(account) });
  const { bee } = d.night.view();
  return [
    ...d.team.view().bees.map((b) => row("minis", b.method, b.name, b.retired !== null, b.position ? 1 : 0, b.account, b.training)),
    row("fora", NIGHT, "Segue a noite do S&P 500", bee.retired, bee.position ? 1 : 0, bee.account),
    ...d.gold.view().bees.map((b) => row("ouro", b.rule, b.name, b.retired, b.position ? 1 : 0, b.account)),
    ...d.forex.view().bees.map((b) => row("forex", b.rule, b.name, b.retired, b.positions.length, b.account)),
    ...d.indices.view().bees.map((b) => row("indices", b.rule, b.name, b.retired, b.positions.length, b.account)),
  ];
}

export async function adminView(d: AdminDeps, now: number) {
  const { assets, reader, latency, rejectsToday, trusted, warnings } = d.market.snapshot();
  const { topic, last } = d.phone.view();
  const { brains, left, daily } = d.panel.view();
  return {
    now,
    /** `open`: some market is trading now. */
    health: { open: assets.some((a) => a.state !== "closed" && a.state !== "no_rule"), reader, latency, rejectsToday, trusted, warnings, copies: d.copier.view(), phone: { on: topic !== null, last }, journal: d.journal.view() },
    teams: TEAMS,
    agents: agentsOf(d).map((a): AgentRow => (a.team === "minis" ? { ...a, voice: { chosen: d.controls.voice(a.id), now: d.hive.voice(a.id) } } : a)),
    brains: brains.map((b) => ({ ...b, spent: d.panel.spent(b.id), talk: d.hive.spent(b.id) })),
    analyses: { left, daily },
    jev: { on: d.jev.view().on, error: d.jev.errorNow(), spent: d.jev.spent() },
    note: { on: d.claudeKey.get() !== null, error: d.critic.view().error, spent: d.critic.spent() },
    controls: d.controls.view(),
    signals: d.panel.signals(),
    crypto: await d.crypto.health(),
  };
}
/** The panel of gold and forex, over a period. */
export function fxView(d: Pick<AdminDeps, "gold" | "forex" | "night">, period: Period, now: number) {
  const [gold, forex] = [d.gold.view(), d.forex.view()];
  const bees = [...gold.bees.map((b) => ({ id: b.rule, team: "ouro" as const, name: b.name, since: gold.since })), ...forex.bees.map((b) => ({ id: b.rule, team: "forex" as const, name: b.name, since: forex.since }))];
  return { ...fxMetrics([...d.gold.deals(), ...d.forex.deals()], bees, period, now), live: { gold, forex, night: d.night.view() }, feeds: { gold: d.gold.feeds(), forex: d.forex.feeds() } };
}
export type FxView = ReturnType<typeof fxView>;
/** The panel of the American market and the indices, over a period. */
export function indicesView(d: Pick<AdminDeps, "indices">, period: Period, now: number) {
  const live = d.indices.view();
  return { ...fxMetrics(d.indices.deals(), live.bees.map((b) => ({ id: b.rule, team: "indices" as const, name: b.name, since: live.since })), period, now), live: { indices: live }, feeds: { indices: d.indices.feeds() } };
}
export type IndicesView = ReturnType<typeof indicesView>;

/** `treino` holds the bee of the night too. */
export const GROUPS = ["equipe", "treino", "minhas", "todas"] as const;
export type Group = (typeof GROUPS)[number];
/** `diario`: what the nights found on B3's own trades, with one contract; nobody followed it live. */
export const SOURCES = ["vivo", "diario"] as const;
export type Source = (typeof SOURCES)[number];
interface FlexDeps extends Pick<AdminDeps, "team" | "night"> {
  signals: LiveSignals;
  workshop: Workshop;
  /** What the nights wrote down. */
  diary(): DiaryDay[];
}
const fromDiary = (days: DiaryDay[]): Deal[] =>
  days.flatMap((d) => d.entries.map(({ method, signalAt, trade: t }): Deal => ({ bee: method, market: d.asset, signalAt, side: t.side, entry: t.entry, stop: t.entry, lots: 1, cost: 2 * COST[d.asset].fee, atStop: 0, skipped: null, now: null, result: { at: t.out, price: t.exit, why: t.why, reais: t.reais, counts: true } })));

/** The panel of the mini index and the mini dollar, over a period. */
export function flexView(d: FlexDeps, { period, group, source }: { period: Period; group: Group; source: Source }, now: number) {
  const [team, signals, night, mine] = [d.team.view(), d.signals.view(), d.night.view(), d.workshop.team.view()];
  const price = (asset: Asset, side: 1 | -1) => {
    const { quote } = d.signals.level(asset);
    return quote && (side > 0 ? quote.bid : quote.ask);
  };
  // Before the first session that counts everything is a rehearsal, and is shown as one; from it on, only what counts.
  const starts = b3Time(FROZEN.from, "00:00");
  const rehearsal = source === "vivo" && now < starts;
  const own = d.team.deals(price).filter((x) => rehearsal || x.signalAt >= starts);
  const [diary, nights] = source === "diario" ? [fromDiary(d.diary()), []] : [own, d.night.deals()];
  const deals = [...diary, ...nights, ...(source === "vivo" ? d.workshop.deals(price) : [])];
  const first = (id: string) => deals.filter((x) => x.bee === id).reduce((a: number | null, x) => Math.min(a ?? Infinity, x.signalAt), null);
  const all: Bee[] = [
    ...team.bees.map((b): Bee => ({ id: b.method, team: b.training ? "treino" : "equipe", name: b.name, since: source === "vivo" && !rehearsal ? starts : first(b.method) })),
    ...(source === "vivo" ? [{ id: NIGHT, team: "fora" as const, name: "Segue a noite do S&P 500", since: first(NIGHT) }] : []),
    ...(source === "vivo" ? d.workshop.followed().map((s): Bee => ({ id: s.id, team: "minhas", name: methodOf(s.id).name, since: b3Time(s.from!, "00:00") })) : []),
  ];
  const bees = all.filter((b) => group === "todas" || b.team === group || (group === "treino" && b.team === "fora"));
  const shown = deals.filter((x) => bees.some((b) => b.id === x.bee));
  const metrics = fxMetrics(shown, bees, period, now);
  return {
    ...metrics, group, source, rehearsal, from: FROZEN.from, hours: PERIODS[period].hours,
    stats: flexStats(shown, metrics.buckets[0]!),
    live: { signals, team, night, mine: { signals: d.workshop.signals.view(), team: mine } },
    levels: (["WIN", "WDO"] as const).map((asset) => {
      const { quote, close } = d.signals.level(asset);
      const last = quote && (quote.bid + quote.ask) / 2;
      return { asset, price: last, change: last !== null && close ? last / close - 1 : null };
    }),
    /** What makes each one buy and sell. */
    says: Object.fromEntries([...signals.rules, ...d.workshop.signals.view().rules].map((r) => [r.method, reasonOf(r.method)])),
    today: b3Date(now),
  };
}
export type FlexView = ReturnType<typeof flexView>;
export type AdminView = Awaited<ReturnType<typeof adminView>>;
