// The tests on past data whose results the owner wants to keep at hand. They are written once, when each test ends.
export interface Study {
  id: string;
  date: string;
  test: string;
  market: string;
  who: string;
  period: string;
  trades: number;
  won: number;
  /** After every cost, in the currency said. */
  net: number;
  currency: "BRL" | "USD";
  /** The chance of a result as good by luck alone. Null when not measured. */
  luck: number | null;
  passed: boolean;
}
export const STUDIES: Study[] = [
  { id: "cripto-2026-12-bizzy-jev-1.13.0", date: "2026-12-31", test: "Abelhas de cripto com o Jev 1.13 e o 1.16", market: "Bizzy", who: "Jev 1.13", period: "2025-12 a 2026-11", trades: 91, won: 44, net: 157, currency: "USD", luck: null, passed: false },
  { id: "cripto-2026-12-bizzy-jev-1.16.0", date: "2026-12-31", test: "Abelhas de cripto com o Jev 1.13 e o 1.16", market: "Bizzy", who: "Jev 1.16", period: "2025-12 a 2026-11", trades: 211, won: 74, net: -335, currency: "USD", luck: null, passed: false },
  { id: "cripto-2026-12-bizzy-regra", date: "2026-12-31", test: "Abelhas de cripto com o Jev 1.13 e o 1.16", market: "Bizzy", who: "sem IA", period: "2025-12 a 2026-11", trades: 211, won: 76, net: -322, currency: "USD", luck: null, passed: false },
  { id: "cripto-2026-12-bizzy-sorteio", date: "2026-12-31", test: "Abelhas de cripto com o Jev 1.13 e o 1.16", market: "Bizzy", who: "sorteio", period: "2025-12 a 2026-11", trades: 202, won: 61, net: -260, currency: "USD", luck: null, passed: false },
  { id: "cripto-2026-12-breezy-jev-1.13.0", date: "2026-12-31", test: "Abelhas de cripto com o Jev 1.13 e o 1.16", market: "Breezy", who: "Jev 1.13", period: "2025-12 a 2026-11", trades: 153, won: 45, net: 65, currency: "USD", luck: null, passed: false },
  { id: "cripto-2026-12-breezy-jev-1.16.0", date: "2026-12-31", test: "Abelhas de cripto com o Jev 1.13 e o 1.16", market: "Breezy", who: "Jev 1.16", period: "2025-12 a 2026-11", trades: 154, won: 40, net: 109, currency: "USD", luck: null, passed: false },
  { id: "cripto-2026-12-breezy-regra", date: "2026-12-31", test: "Abelhas de cripto com o Jev 1.13 e o 1.16", market: "Breezy", who: "sem IA", period: "2025-12 a 2026-11", trades: 162, won: 43, net: -91, currency: "USD", luck: null, passed: false },
  { id: "cripto-2026-12-breezy-sorteio", date: "2026-12-31", test: "Abelhas de cripto com o Jev 1.13 e o 1.16", market: "Breezy", who: "sorteio", period: "2025-12 a 2026-11", trades: 1089, won: 436, net: -521, currency: "USD", luck: null, passed: false },
  { id: "cripto-2026-12-boozy-jev-1.13.0", date: "2026-12-31", test: "Abelhas de cripto com o Jev 1.13 e o 1.16", market: "Boozy", who: "Jev 1.13", period: "2025-12 a 2026-11", trades: 972, won: 693, net: -442, currency: "USD", luck: null, passed: false },
  { id: "cripto-2026-12-boozy-jev-1.16.0", date: "2026-12-31", test: "Abelhas de cripto com o Jev 1.13 e o 1.16", market: "Boozy", who: "Jev 1.16", period: "2025-12 a 2026-11", trades: 969, won: 698, net: -418, currency: "USD", luck: null, passed: false },
  { id: "cripto-2026-12-boozy-regra", date: "2026-12-31", test: "Abelhas de cripto com o Jev 1.13 e o 1.16", market: "Boozy", who: "sem IA", period: "2025-12 a 2026-11", trades: 959, won: 695, net: -546, currency: "USD", luck: null, passed: false },
  { id: "cripto-2026-12-boozy-sorteio", date: "2026-12-31", test: "Abelhas de cripto com o Jev 1.13 e o 1.16", market: "Boozy", who: "sorteio", period: "2025-12 a 2026-11", trades: 983, won: 662, net: -257, currency: "USD", luck: null, passed: false },
  { id: "cripto-2026-12-dozy-jev-1.13.0", date: "2026-12-31", test: "Abelhas de cripto com o Jev 1.13 e o 1.16", market: "Dozy", who: "Jev 1.13", period: "2025-12 a 2026-11", trades: 25, won: 9, net: -15, currency: "USD", luck: null, passed: false },
  { id: "cripto-2026-12-dozy-jev-1.16.0", date: "2026-12-31", test: "Abelhas de cripto com o Jev 1.13 e o 1.16", market: "Dozy", who: "Jev 1.16", period: "2025-12 a 2026-11", trades: 25, won: 9, net: -15, currency: "USD", luck: null, passed: false },
  { id: "cripto-2026-12-dozy-regra", date: "2026-12-31", test: "Abelhas de cripto com o Jev 1.13 e o 1.16", market: "Dozy", who: "sem IA", period: "2025-12 a 2026-11", trades: 25, won: 9, net: -15, currency: "USD", luck: null, passed: false },
  { id: "cripto-2026-12-dozy-sorteio", date: "2026-12-31", test: "Abelhas de cripto com o Jev 1.13 e o 1.16", market: "Dozy", who: "sorteio", period: "2025-12 a 2026-11", trades: 27, won: 7, net: -105, currency: "USD", luck: null, passed: false },
  { id: "cripto-2026-12-degen-jev-1.13.0", date: "2026-12-31", test: "Abelhas de cripto com o Jev 1.13 e o 1.16", market: "Degen", who: "Jev 1.13", period: "2026-09 a 2026-11", trades: 1375, won: 595, net: -339, currency: "USD", luck: null, passed: false },
  { id: "cripto-2026-12-degen-jev-1.16.0", date: "2026-12-31", test: "Abelhas de cripto com o Jev 1.13 e o 1.16", market: "Degen", who: "Jev 1.16", period: "2026-09 a 2026-11", trades: 1667, won: 730, net: -420, currency: "USD", luck: null, passed: false },
  { id: "cripto-2026-12-degen-regra", date: "2026-12-31", test: "Abelhas de cripto com o Jev 1.13 e o 1.16", market: "Degen", who: "sem IA", period: "2026-09 a 2026-11", trades: 1717, won: 751, net: -458, currency: "USD", luck: null, passed: false },
  { id: "cripto-2026-12-degen-sorteio", date: "2026-12-31", test: "Abelhas de cripto com o Jev 1.13 e o 1.16", market: "Degen", who: "sorteio", period: "2026-09 a 2026-11", trades: 1711, won: 691, net: -451, currency: "USD", luck: null, passed: false },
  { id: "indicadores-2026-12-WIN-F", date: "2026-12-31", test: "42 indicadores e padrões, decididos por IA", market: "WIN", who: "placar das famílias, sem IA", period: "2022-07 a 2023-10", trades: 1055, won: 481, net: -2844, currency: "BRL", luck: 0.352, passed: false },
  { id: "indicadores-2026-12-WDO-F", date: "2026-12-31", test: "42 indicadores e padrões, decididos por IA", market: "WDO", who: "placar das famílias, sem IA", period: "2019-08 a 2021-01", trades: 3061, won: 1344, net: -42136, currency: "BRL", luck: 0.018, passed: false },
  { id: "indicadores-2026-12-WIN-V", date: "2026-12-31", test: "42 indicadores e padrões, decididos por IA", market: "WIN", who: "situações parecidas, sem IA", period: "2022-07 a 2023-10", trades: 571, won: 270, net: -2970, currency: "BRL", luck: 0.851, passed: false },
  { id: "indicadores-2026-12-WDO-V", date: "2026-12-31", test: "42 indicadores e padrões, decididos por IA", market: "WDO", who: "situações parecidas, sem IA", period: "2019-08 a 2021-01", trades: 1764, won: 739, net: -30809, currency: "BRL", luck: 0.611, passed: false },
  { id: "indicadores-2026-12-WIN-L", date: "2026-12-31", test: "42 indicadores e padrões, decididos por IA", market: "WIN", who: "conta estatística, sem IA", period: "2022-07 a 2023-10", trades: 531, won: 245, net: -4812, currency: "BRL", luck: 0.949, passed: false },
  { id: "indicadores-2026-12-WDO-L", date: "2026-12-31", test: "42 indicadores e padrões, decididos por IA", market: "WDO", who: "conta estatística, sem IA", period: "2019-08 a 2021-01", trades: 1727, won: 774, net: -23035, currency: "BRL", luck: 0.107, passed: false },
  { id: "indicadores-2026-12-WIN-j1", date: "2026-12-31", test: "42 indicadores e padrões, decididos por IA", market: "WIN", who: "Jev 1.16, só leituras", period: "2022-07 a 2023-10", trades: 577, won: 249, net: -3276, currency: "BRL", luck: 0.431, passed: false },
  { id: "indicadores-2026-12-WDO-j1", date: "2026-12-31", test: "42 indicadores e padrões, decididos por IA", market: "WDO", who: "Jev 1.16, só leituras", period: "2019-08 a 2021-01", trades: 1745, won: 759, net: -23848, currency: "BRL", luck: 0.018, passed: false },
  { id: "indicadores-2026-12-WIN-j2", date: "2026-12-31", test: "42 indicadores e padrões, decididos por IA", market: "WIN", who: "Jev 1.16, com probabilidades", period: "2022-07 a 2023-10", trades: 566, won: 249, net: -6160, currency: "BRL", luck: 0.993, passed: false },
  { id: "indicadores-2026-12-WDO-j2", date: "2026-12-31", test: "42 indicadores e padrões, decididos por IA", market: "WDO", who: "Jev 1.16, com probabilidades", period: "2019-08 a 2021-01", trades: 1925, won: 825, net: -32320, currency: "BRL", luck: 0.658, passed: false },
  { id: "indicadores-2026-12-WIN-openai", date: "2026-12-31", test: "42 indicadores e padrões, decididos por IA", market: "WIN", who: "ChatGPT", period: "2022-07 a 2023-10", trades: 70, won: 31, net: -899, currency: "BRL", luck: 0.893, passed: false },
  { id: "indicadores-2026-12-WDO-openai", date: "2026-12-31", test: "42 indicadores e padrões, decididos por IA", market: "WDO", who: "ChatGPT", period: "2019-08 a 2021-01", trades: 177, won: 78, net: -3135, currency: "BRL", luck: 0.294, passed: false },
  { id: "indicadores-2026-12-WIN-zai", date: "2026-12-31", test: "42 indicadores e padrões, decididos por IA", market: "WIN", who: "GLM", period: "2022-07 a 2023-10", trades: 76, won: 41, net: 128, currency: "BRL", luck: 0.329, passed: false },
  { id: "indicadores-2026-12-WDO-zai", date: "2026-12-31", test: "42 indicadores e padrões, decididos por IA", market: "WDO", who: "GLM", period: "2019-08 a 2021-01", trades: 244, won: 113, net: -2226, currency: "BRL", luck: 0.134, passed: false },
  { id: "indicadores-2026-12-WIN-kimi", date: "2026-12-31", test: "42 indicadores e padrões, decididos por IA", market: "WIN", who: "Kimi", period: "2022-07 a 2023-10", trades: 69, won: 24, net: -1822, currency: "BRL", luck: 0.998, passed: false },
  { id: "indicadores-2026-12-WDO-kimi", date: "2026-12-31", test: "42 indicadores e padrões, decididos por IA", market: "WDO", who: "Kimi", period: "2019-08 a 2021-01", trades: 132, won: 58, net: -1772, currency: "BRL", luck: 0.311, passed: false },
];
