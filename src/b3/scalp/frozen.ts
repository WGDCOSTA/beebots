// The rules that the diary counts, as they were on 27 December 2026. A test holds what they decide on made-up days: to
// change a rule, add a version here and start counting again. Results seen before `from` prove nothing.
import type { Asset } from "./download.js";

export interface Rule {
  method: string;
  asset: Asset;
  target: "curto" | "longo";
  /** Reais per contract. A larger fall from the highest point retires the rule. */
  fall: number;
}

const rule = (asset: Asset, method: string, target: Rule["target"], fall: number): Rule => ({ asset, method, target, fall });

export const FROZEN = {
  version: 1,
  /** The first session that counts. December 2026 was already looked at while the rules were chosen. */
  from: "2027-01-04",
  rules: [
    rule("WIN", "recuo-dia-estreito", "curto", 1050),
    rule("WIN", "engolfo-manha", "curto", 2350),
    rule("WIN", "varrida-queda", "curto", 1650),
    rule("WDO", "varrida-abaixo", "longo", 2100),
    rule("WDO", "macd-manha", "longo", 2800),
    rule("WDO", "ifr2-topo", "curto", 2750),
  ],
} as const satisfies { version: number; from: string; rules: readonly Rule[] };
