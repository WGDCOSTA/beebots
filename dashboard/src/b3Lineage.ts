// Where each bee of #/b3 came from and what its rule looks at. Written by hand from own.ts, ideas.ts, stochastic.ts, decided.ts,
// gold/rules.ts, forex/rules.ts and indices/rules.ts; a test holds it against the frozen rules and the reasons they give.

export type ToolId = "ontem" | "dia" | "hora" | "candles" | "medias" | "macd" | "ifr" | "di" | "vwap" | "linhas" | "estocastico" | "volatilidade" | "volume" | "fora" | "redondo";
export const TOOLS: ReadonlyArray<{ id: ToolId; name: string; about: string }> = [
  { id: "ontem", name: "Dia anterior", about: "Se ontem subiu ou caiu, foi largo ou estreito, e onde ficaram a máxima, a mínima e o fechamento." },
  { id: "dia", name: "O dia até agora", about: "A abertura, a máxima e a mínima de hoje, e onde o preço está entre elas." },
  { id: "hora", name: "Horário", about: "A regra só entra em uma parte do pregão." },
  { id: "candles", name: "Últimos candles", about: "O desenho dos candles mais recentes, como um engolfo ou a perda da mínima de 6." },
  { id: "medias", name: "Médias", about: "Médias móveis do preço, de 5 a 200 candles." },
  { id: "macd", name: "MACD", about: "A distância entre uma média rápida e uma lenta, e quando ela vira." },
  { id: "ifr", name: "IFR", about: "A força das altas contra a das quedas, em 2, 3 ou 14 candles." },
  { id: "di", name: "DI", about: "Qual lado manda no movimento: compra ou venda." },
  { id: "vwap", name: "VWAP", about: "O preço médio do dia, pesado pelo volume, e o quanto o preço se afasta dele." },
  { id: "linhas", name: "Camarilla", about: "Linhas de preço calculadas com a máxima, a mínima e o fechamento de ontem." },
  { id: "estocastico", name: "Estocástico", about: "Onde o preço está entre a mínima e a máxima de 14 candles." },
  { id: "volatilidade", name: "Tamanho do movimento", about: "Se o mercado está calmo ou agitado, comparado com o comum." },
  { id: "volume", name: "Volume", about: "Quantos contratos foram negociados, comparado com o comum." },
  { id: "fora", name: "Noite do S&P", about: "Quanto o S&P 500 andou desde o fechamento do mini dólar." },
  { id: "redondo", name: "Preço redondo", about: "A passagem por um múltiplo de US$ 10 ou de US$ 50." },
];

export type GenerationId = "busca" | "segunda" | "largo" | "frequentes" | "publicas" | "refeitas" | "ouro" | "pagina" | "noite" | "forex" | "indices" | "propria";
/** In the order they came. */
export const GENERATIONS: ReadonlyArray<{ id: GenerationId; name: string; date: string; about: string }> = [
  { id: "busca", name: "Primeira busca", date: "2026-12-27", about: "Saíram de cerca de 1 milhão de combinações de entrada, filtro e saída. Ganharam também na parte dos anos que a busca não viu." },
  { id: "segunda", name: "Segunda busca", date: "2026-12-27", about: "Saíram de 22 milhões de combinações de médias e indicadores. O grupo não passou no limite fixado antes, por isso só treina." },
  { id: "largo", name: "Stop de R$ 1.000", date: "2026-12-27", about: "Uma regra do time com um stop mais largo, porque o dono aceita perder de R$ 500 a R$ 2.000." },
  { id: "frequentes", name: "Mais operações", date: "2026-12-27", about: "Regras mais frequentes, escolhidas para entrar em outros momentos que as anteriores." },
  { id: "publicas", name: "Métodos públicos", date: "2026-12-27", about: "Como os autores descrevem. Ganharam em dezembro de 2026 e perdem nos anos antigos." },
  { id: "refeitas", name: "Refeitas aqui", date: "2026-12-27", about: "Os métodos públicos refeitos com outros filtros e saídas, em 8,75 milhões de versões por mercado." },
  { id: "ouro", name: "Ouro", date: "2026-12-27", about: "Saíram de cerca de 700 mil combinações. Têm conta e limites próprios." },
  { id: "pagina", name: "Página Indicadores", date: "2026-12-28", about: "Uma leitura daquela página que parecia pagar o custo. Medida de novo em 30/12/2026, com entrada na abertura do candle seguinte, não paga." },
  { id: "noite", name: "Bolsa americana", date: "2026-12-28", about: "Do estudo de quanto a noite nos Estados Unidos mexe com o mini dólar." },
  { id: "forex", name: "Forex", date: "2026-12-28", about: "Saíram de cerca de 8 milhões de testes em 10 pares de moedas. Têm conta e limites próprios." },
  { id: "indices", name: "EUA e índices", date: "2026-12-29", about: "Sobrou uma só, de uma busca em oito bolsas. Ganhou pouco em todos os períodos, também em 2001-2010, que a busca não viu. Dura dias e tem conta própria." },
  { id: "propria", name: "Estratégia própria", date: "2026-12-30", about: "Cruza 13 leituras em uma só conta. Foi congelada antes de abrirmos 2014 a 2018, e ganhou neles. De 2021 a 2023 perdeu, por isso só treina." },
];

export interface Origin {
  id: string;
  market: "WIN" | "WDO" | "XAU" | "FX" | "IDX";
  from: GenerationId;
  /** The bees whose idea it was made from. */
  parents: string[];
  uses: ToolId[];
  /** One contract, with costs, played by the lab's simulator on the years at hand: June 2021 to October 2023 in the mini
   * index, May 2017 to January 2021 in the mini dollar. Most rules were chosen on these same years. */
  old: { trades: number; hit: number; total: number } | null;
  /** What the number does not tell, or what there is in its place. */
  note: string | null;
}
const bee = (market: Origin["market"], from: GenerationId, id: string, uses: string, old: [trades: number, hit: number, total: number] | null, parents: string[] = [], note: string | null = null): Origin => ({
  id, market, from, parents, uses: uses.split(" ") as ToolId[], old: old && { trades: old[0], hit: old[1], total: old[2] }, note,
});

/** By generation. */
export const BEES: readonly Origin[] = [
  bee("WIN", "busca", "recuo-dia-estreito", "ontem hora medias macd", [131, 0.45, 4964]),
  bee("WIN", "busca", "engolfo-manha", "ontem hora dia candles", [229, 0.568, 3892]),
  bee("WIN", "busca", "varrida-queda", "ontem medias", [208, 0.447, 2761]),
  bee("WDO", "busca", "varrida-abaixo", "ontem dia", [186, 0.532, 13384]),
  bee("WDO", "busca", "macd-manha", "ontem hora dia macd", [199, 0.477, 11997]),
  bee("WDO", "busca", "ifr2-topo", "ontem dia ifr", [351, 0.527, 9918]),
  bee("WIN", "segunda", "di-meio-dia", "ontem hora di", [92, 0.5, 3168]),
  bee("WIN", "segunda", "vwap-contra", "ontem medias vwap", [151, 0.517, 4061]),
  bee("WDO", "segunda", "macd-topo", "dia medias macd", [231, 0.519, 12076]),
  bee("WDO", "segunda", "di-contra", "medias di vwap", [393, 0.527, 18962]),
  bee("WIN", "largo", "varrida-queda-larga", "ontem medias", [152, 0.651, 4578], ["varrida-queda"]),
  bee("WIN", "frequentes", "ifr3-topo", "ontem dia ifr", [145, 0.448, 1846]),
  bee("WIN", "frequentes", "repique-21", "ontem hora medias", [165, 0.376, 4316]),
  bee("WIN", "frequentes", "macd-contra", "ontem macd vwap", [189, 0.508, 2720]),
  bee("WDO", "frequentes", "repique-200", "dia medias vwap", [365, 0.485, 13159]),
  bee("WDO", "frequentes", "minima-contra", "dia candles medias", [336, 0.488, 14049]),
  bee("WDO", "frequentes", "macd-vwap", "medias macd vwap", [588, 0.398, 11579]),
  bee("WIN", "publicas", "camarilla", "linhas", [763, 0.457, -3632], [], "Medida em candles de 2 minutos: não há anos antigos em 1 minuto, que é o tempo dela."),
  bee("WDO", "publicas", "vwap-2dp", "vwap", [2344, 0.407, -50956], [], "Medida em candles de 5 minutos: não há anos antigos em 2 minutos, que é o tempo dela."),
  bee("WIN", "refeitas", "camarilla-vwap", "linhas macd vwap", [132, 0.447, 2805], ["camarilla", "vwap-2dp"]),
  bee("WIN", "refeitas", "vwap-aperto", "dia medias vwap volatilidade", [122, 0.41, 2630], ["vwap-2dp"]),
  bee("WDO", "refeitas", "camarilla-volume", "ontem linhas di volume", [197, 0.553, 11897], ["camarilla"]),
  bee("WDO", "refeitas", "vwap-topo", "ontem dia vwap", [350, 0.54, 11235], ["vwap-2dp"]),
  bee("WDO", "refeitas", "vwap-macd", "dia medias macd vwap", [272, 0.504, 10387], ["vwap-2dp"]),
  bee("XAU", "ouro", "redondo-10", "redondo volatilidade dia", null, [], "De 2020 a abril de 2026, ganhou em média 4% do valor arriscado por operação, já com custos, em 1.130 operações."),
  bee("XAU", "ouro", "redondo-50", "redondo volatilidade", null, [], "De 2020 a abril de 2026, ganhou em média 10% do valor arriscado por operação, já com custos, em 530 operações."),
  bee("WIN", "pagina", "estocastico-topo", "estocastico", [1241, 0.488, -1413]),
  bee("WDO", "noite", "noite-sp500", "fora volatilidade", null, [], "Rendeu cerca de 0,1% do preço por operação em cada um de dois períodos antigos, já com custos. Perdeu nas 8 operações de dezembro de 2026."),
  bee("FX", "forex", "elastico-20h", "medias volatilidade ontem hora", null, [], "De 2019 a novembro de 2026, ficou no zero a zero em 474 operações, já com custos. O ganho visto antes vinha de um erro de horário nos dados."),
  bee("FX", "forex", "elastico-4h", "volatilidade hora", null, [], "De 2019 a novembro de 2026, ficou no zero a zero em 383 operações, já com custos. O ganho visto antes vinha de um erro de horário nos dados."),
  bee("IDX", "indices", "ifr2-diario", "medias ifr", null, [], "De 2001 a 2026, em 1.464 operações nos futuros do S&P 500, do Nasdaq e do Nikkei, ganhou em média 3,6% do valor arriscado, já com custos."),
  bee("WIN", "propria", "dia-decidido", "ontem dia hora medias ifr", [148, 0.466, -1927], [], "De julho de 2014 a outubro de 2018, anos que nenhuma busca tinha visto, ganhou R$ 12.911 em 418 operações, já com custos e com os preços no nível de hoje."),
];
export const usersOf = (tool: ToolId) => BEES.filter((b) => b.uses.includes(tool));

const TURN = 2 * Math.PI;
/** Angles from the top, clockwise. `gap`: between generations, in places of a bee. */
export function ring(gap: number): Map<string, number> {
  const step = TURN / (BEES.length + gap * GENERATIONS.length);
  let at = (gap * step) / 2;
  return new Map(BEES.map((b, i) => {
    if (i) at += b.from === BEES[i - 1]!.from ? step : (1 + gap) * step;
    return [b.id, at];
  }));
}

/** The indicators evenly around, in the order and turned to where their bees are. */
export function spread(bees: Map<string, number>): Map<ToolId, number> {
  const middle = (angles: number[]) => Math.atan2(angles.reduce((s, a) => s + Math.sin(a), 0), angles.reduce((s, a) => s + Math.cos(a), 0));
  const wanted = TOOLS.map((t) => ({ id: t.id, at: (middle(usersOf(t.id).map((b) => bees.get(b.id)!)) + TURN) % TURN })).sort((a, b) => a.at - b.at);
  const step = TURN / wanted.length;
  const turn = middle(wanted.map((w, i) => w.at - i * step));
  return new Map(wanted.map((w, i) => [w.id, turn + i * step]));
}
