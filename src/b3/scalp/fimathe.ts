// Fimathe, by Marcelo Ferreira, as other people describe and automate it: we found no open official rules, and the
// sources disagree. The day's opening channel is repeated up and down. Going one way, the channel where the price was is
// the neutral zone, and the next one is the reference channel.
import type { C } from "./candles.js";
import type { Method, Order } from "./sim.js";

const OPENING = 4;

interface Version {
  /** Channels to leave behind, counting the neutral zone, before entering. */
  channels: number;
  /** Where the stop goes for a buy at `close`: `edge` is the far side of the last channel left behind. */
  stop(close: number, edge: number, height: number, side: 1 | -1, tick: number): number;
}

function fimathe(id: string, name: string, v: Version): Method {
  return {
    id, name, warmup: 0,
    start(_past, tick) {
      let low = Infinity;
      let high = -Infinity;
      /** The neutral zone goes from low + z * height to low + (z + 1) * height. */
      let z = 0;
      let traded = false;
      return {
        next(c: C, i: number, flat: boolean): Order | null | undefined {
          if (i < OPENING) {
            low = Math.min(low, c.l);
            high = Math.max(high, c.h);
            return null;
          }
          const height = high - low;
          if (height <= 0) return null;
          if (!flat) {
            traded = true;
            return undefined;
          }
          if (traded) {
            // The trade may also have begun and ended since the last close.
            traded = false;
            z = Math.floor((c.c - low) / height);
            return null;
          }
          const top = low + (z + v.channels) * height;
          const bottom = low + (z + 1 - v.channels) * height;
          const side = c.c > top ? 1 : c.c < bottom ? -1 : 0;
          if (!side) return null;
          traded = true;
          const edge = side > 0 ? top - height : bottom + height;
          return { side, level: null, stop: v.stop(c.c, edge, height, side, tick), target: { short: height, long: 2 * height }, breakeven: height, candles: 1 };
        },
      };
    },
  };
}

export const classic = fimathe("fimathe", "Fimathe clássico (versão pública)", { channels: 2, stop: (_close, edge, _height, side, tick) => edge - side * tick });
export const pcm = fimathe("fimathe-pcm", "Fimathe PCM (versão pública)", { channels: 3, stop: (close, _edge, height, side) => close - (side * height) / 2 });
