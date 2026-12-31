// What Jev is shown about a signal: the market at that moment and how the bee has done, all seen from the side of the
// trade. Nothing about the owner, and nothing that came after the signal.
import type { BeeFact, SightId, Tally } from "../hive/facts.js";
import type { C } from "../scalp/candles.js";
import { climateAt } from "../scalp/change.js";
import { reasonOf } from "../scalp/reasons.js";
import type { LiveSignal } from "../scalp/live-store.js";
import { COST, EXIT_TICKS } from "../scalp/sim.js";

export interface Around {
  candles: { past: C[]; today: C[] } | null;
  /** Contracts of the last five minutes, by who hit the market. */
  five: { buy: number; sell: number } | null;
  bee: BeeFact | null;
  closesAt: number | null;
}
const MINUTE = 60_000;
const LAST = 12;
const USUAL = 20;
const HOUR = 3_600_000;
const round = (x: number, d = 1) => Number(x.toFixed(d));
const tally = (t: Tally) => ({ trades: t.trades, won: t.won, points: round(t.points) });
const KIND = { agitado: "restless", calmo: "calm", tendencia: "trending", lateral: "sideways" } as const;

export function sceneOf(s: LiveSignal, { candles, five, bee, closesAt }: Around): Record<string, unknown> {
  const day = candles?.today.filter((c) => c.end <= s.signalAt) ?? [];
  const kinds = candles ? climateAt(s.signalAt, day, candles.past, COST[s.asset].tick) : [];
  const all = [...(candles?.past ?? []), ...day];
  const [last, before] = [all.at(-1), all.slice(-USUAL - 1, -1)];
  const usual = before.reduce((a, c) => a + c.vol, 0) / before.length;
  const hour = Math.floor(((s.signalAt - 3 * HOUR) % (24 * HOUR)) / HOUR);
  const sight = (id: SightId, yes: boolean) => (bee ? tally(bee.sights[id][yes ? "yes" : "no"]) : null);
  const withUs = five && (s.side > 0 ? five.buy - five.sell : five.sell - five.buy);
  const far = s.far === null ? null : Math.abs(s.far - s.entry!);
  return {
    market: s.asset === "WIN" ? "Brazilian mini index, in points" : "Brazilian mini dollar, in points",
    side: s.side > 0 ? "buy" : "sell",
    rule: reasonOf(s.method)[s.side > 0 ? "buy" : "sell"],
    brasilia_hour: hour,
    ...(closesAt !== null && { minutes_to_close: Math.round((closesAt - s.signalAt) / MINUTE) }),
    points_to_stop: round(Math.abs(s.entry! - s.stop)),
    ...(far !== null && { points_to_target: round(far) }),
    cost_in_points: round((2 * COST[s.asset].fee) / COST[s.asset].point + EXIT_TICKS * COST[s.asset].tick),
    ...(kinds.length && { market_kind: kinds.map((k) => KIND[k]) }),
    ...(day.length && { last_closes_in_points_from_entry_positive_is_in_favour: day.slice(-LAST).map((c) => round((c.c - s.entry!) * s.side)) }),
    ...(last && last.vwap > 0 && day.length && { points_in_favour_of_the_days_average_price: round((last.c - last.vwap) * s.side) }),
    ...(last && usual > 0 && day.length && { volume_of_last_candle_against_usual: round(last.vol / usual, 2) }),
    ...(five && { aggressors_last_5_minutes: { with_the_trade: s.side > 0 ? five.buy : five.sell, against_it: s.side > 0 ? five.sell : five.buy } }),
    ...(bee && bee.trades > 0 && {
      record_of_this_rule: {
        all: tally(bee),
        ...(kinds.length && { in_this_restlessness: sight("agitado", kinds.includes("agitado")), in_this_trend: sight("tendencia", kinds.includes("tendencia")) }),
        ...(withUs && { with_aggressors_like_now: sight("agressores", withUs > 0) }),
        at_this_time_of_day: sight("hora", hour < 12),
      },
    }),
  };
}
