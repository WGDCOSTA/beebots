// A reading of the page of indicators that beat luck and seemed to pay the costs in both old periods: the stochastic of the
// mini index entering overbought on candles of five minutes, six candles later. It was the best of 690 combinations looked
// at, measured from the close of the candle. From the open of the next one, the first price that can be had, it does not pay
// in both periods, and played one trade at a time, at the prices of those years, it lost. It is written down as it was
// measured: only the sale, no target, out by time. The stop is the owner's and was not in the measure; it is so far away that
// it should seldom matter. Only watched.
import { read } from "../indicators/calc.js";
import type { C } from "./candles.js";
import { COST, type Method } from "./sim.js";

/** Candles of the last two values: 14 for the first one, two more for its mean of 3, and one more. */
const SEEN = 17;
/** Reais lost by one contract at the stop. */
const STOP = 1000;

export const stochasticTop: Method = {
  id: "estocastico-topo",
  name: "Estocástico sobrecomprado, 30 minutos (nosso)",
  warmup: SEEN,
  hold: 6,
  fromOld: true,
  start(past, tick) {
    let seen: C[] = past.slice(-SEEN);
    const away = STOP / Object.values(COST).find((c) => c.tick === tick)!.point;
    return {
      next(c) {
        seen = [...seen, c].slice(-SEEN);
        const { side, lines } = read(seen, "estocastico");
        // Without a value before, nobody saw it enter.
        if (seen.length < SEEN || side.at(-1) !== -1 || side.at(-2) === -1 || Number.isNaN(lines[0]!.at(-2)!)) return null;
        return { side: -1, level: null, stop: c.c + away, target: { short: Infinity, long: Infinity }, breakeven: Infinity, candles: 1 };
      },
    };
  },
};
