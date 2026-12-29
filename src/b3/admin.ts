// The owner's panel, for Brazil: is everything running, who works, what the AIs cost, the limits and the signals.
import type { Copier } from "./backup.js";
import type { Controls } from "./controls.js";
import type { CryptoBridge } from "./crypto-bridge.js";
import type { ForexAgent } from "./forex/agent.js";
import { fxMetrics, type Period } from "./fx-metrics.js";
import type { GoldAgent } from "./gold/agent.js";
import type { IndexAgent } from "./indices/agent.js";
import type { Journal } from "./journal.js";
import type { B3Market } from "./market.js";
import type { Critic } from "./news/critic.js";
import type { NewsKey } from "./news/finnhub.js";
import type { NightAgent } from "./night/agent.js";
import type { Panel } from "./opinion/panel.js";
import type { Phone } from "./phone.js";
import type { Team } from "./scalp/team.js";

export const NIGHT = "noite-sp500";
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
    agents: agentsOf(d),
    brains: brains.map((b) => ({ ...b, spent: d.panel.spent(b.id) })),
    analyses: { left, daily },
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
export type AdminView = Awaited<ReturnType<typeof adminView>>;
