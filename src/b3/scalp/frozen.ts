// The rules that the diary counts, as they were on 27 December 2026. A test holds what they decide on made-up days: to
// change a rule, add a version here and start counting again. Results seen before `from` prove nothing.
import type { Minutes } from "./candles.js";
import type { Asset } from "./download.js";
import type { Target } from "./sim.js";

export interface Rule {
  method: string;
  asset: Asset;
  /** Of each candle. */
  minutes: Minutes;
  target: Target;
  /** Reais per contract. A larger fall from the highest point retires the rule. */
  fall: number;
  /** Written down like the others, but it is not a candidate for signals. */
  watch: boolean;
  /** The day the owner retired it. It is played no more, and stays here for its history. */
  out?: string;
}

const rule = (asset: Asset, method: string, target: Rule["target"], fall: number, watch = false, minutes: Minutes = 5): Rule => ({ asset, minutes, method, target, fall, watch });

export const FROZEN = {
  /** 2: four more to watch; 3: a fifth; 4: six more; 5: seven more, four of them on candles of 1 or 2 minutes; 6: one reading of the page of indicators; 7: one of our own that adds thirteen measures; 8: after the check on 2014-2018, the owner moved the three of the mini dollar out of the team and retired two. All before the first session that counts. What each rule does has never changed. */
  version: 8,
  /** The first session that counts. December 2026 was already looked at while the rules were chosen. */
  from: "2027-01-04",
  rules: [
    rule("WIN", "recuo-dia-estreito", "curto", 1050),
    rule("WIN", "engolfo-manha", "curto", 2350),
    rule("WIN", "varrida-queda", "curto", 1650),
    rule("WDO", "varrida-abaixo", "longo", 2100, true),
    rule("WDO", "macd-manha", "longo", 2800, true),
    rule("WDO", "ifr2-topo", "curto", 2750, true),
    rule("WIN", "di-meio-dia", "longo", 1450, true),
    rule("WIN", "vwap-contra", "curto", 1550, true),
    rule("WDO", "macd-topo", "curto", 3200, true),
    rule("WDO", "di-contra", "longo", 3250, true),
    rule("WIN", "varrida-queda-larga", "curto", 1950, true),
    rule("WIN", "ifr3-topo", "curto", 1100, true),
    rule("WIN", "repique-21", "longo", 1250, true),
    { ...rule("WIN", "macd-contra", "longo", 2400, true), out: "2026-12-30" },
    rule("WDO", "repique-200", "longo", 4150, true),
    rule("WDO", "minima-contra", "longo", 3500, true),
    rule("WDO", "macd-vwap", "longo", 4850, true),
    // As their authors wrote them. They gained in December 2026 and lose in the old years: their falls are of that good month.
    rule("WIN", "camarilla", "longo", 700, true, 1),
    rule("WDO", "vwap-2dp", "curto", 1700, true, 2),
    rule("WIN", "camarilla-vwap", "curto", 1450, true, 2),
    rule("WIN", "vwap-aperto", "longo", 1250, true, 2),
    rule("WDO", "camarilla-volume", "curto", 2200, true),
    rule("WDO", "vwap-topo", "curto", 3300, true),
    rule("WDO", "vwap-macd", "longo", 3700, true),
    { ...rule("WIN", "estocastico-topo", "longo", 5500, true), out: "2026-12-30" },
    rule("WIN", "dia-decidido", "longo", 3350, true),
  ],
} as const satisfies { version: number; from: string; rules: readonly Rule[] };

/** Those that are still played. */
export const ACTIVE: readonly Rule[] = FROZEN.rules.filter((r) => !(r as Rule).out);
