// The rules that the diary counts, as they were on 27 December 2026. A test holds what they decide on made-up days: to
// change a rule, add a version here and start counting again. Results seen before `from` prove nothing.
import type { Asset } from "./download.js";

export interface Rule {
  method: string;
  asset: Asset;
  target: "curto" | "longo";
  /** Reais per contract. A larger fall from the highest point retires the rule. */
  fall: number;
  /** Written down like the others, but it is not a candidate for signals. */
  watch: boolean;
}

const rule = (asset: Asset, method: string, target: Rule["target"], fall: number, watch = false): Rule => ({ asset, method, target, fall, watch });

export const FROZEN = {
  /** 2: four more to watch; 3: a fifth; 4: six more. All before the first session that counts. The six are the same as in version 1. */
  version: 4,
  /** The first session that counts. December 2026 was already looked at while the rules were chosen. */
  from: "2027-01-04",
  rules: [
    rule("WIN", "recuo-dia-estreito", "curto", 1050),
    rule("WIN", "engolfo-manha", "curto", 2350),
    rule("WIN", "varrida-queda", "curto", 1650),
    rule("WDO", "varrida-abaixo", "longo", 2100),
    rule("WDO", "macd-manha", "longo", 2800),
    rule("WDO", "ifr2-topo", "curto", 2750),
    rule("WIN", "di-meio-dia", "longo", 1450, true),
    rule("WIN", "vwap-contra", "curto", 1550, true),
    rule("WDO", "macd-topo", "curto", 3200, true),
    rule("WDO", "di-contra", "longo", 3250, true),
    rule("WIN", "varrida-queda-larga", "curto", 1950, true),
    rule("WIN", "ifr3-topo", "curto", 1100, true),
    rule("WIN", "repique-21", "longo", 1250, true),
    rule("WIN", "macd-contra", "longo", 2400, true),
    rule("WDO", "repique-200", "longo", 4150, true),
    rule("WDO", "minima-contra", "longo", 3500, true),
    rule("WDO", "macd-vwap", "longo", 4850, true),
  ],
} as const satisfies { version: number; from: string; rules: readonly Rule[] };
