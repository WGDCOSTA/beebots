// Why each rule gives a signal, in the owner's language. The words must say what `own.ts` checks, and no more.
import { labelOf, parentOf } from "./change.js";

interface Reason {
  buy: string;
  sell: string;
  /** Hours in which it may enter; without them, the whole session. */
  from?: number;
  until?: number;
}

const SWEPT_AFTER_FALL: Reason = {
  buy: "Ontem caiu. O preço furou a mínima de ontem e fechou de volta acima dela, com a média de 80 caindo.",
  sell: "Ontem subiu. O preço furou a máxima de ontem e fechou de volta abaixo dela, com a média de 80 subindo.",
};
const REASONS: Record<string, Reason> = {
  "recuo-dia-estreito": {
    from: 11, until: 14,
    buy: "Ontem foi estreito. O preço encostou na média de 21, que sobe, e fechou acima da de 9, com o MACD para cima.",
    sell: "Ontem foi estreito. O preço encostou na média de 21, que cai, e fechou abaixo da de 9, com o MACD para baixo.",
  },
  "varrida-queda": SWEPT_AFTER_FALL,
  "varrida-queda-larga": SWEPT_AFTER_FALL,
  "engolfo-manha": {
    until: 11,
    buy: "O dia ainda é curto e está abaixo do fechamento de ontem. Depois de um candle de baixa, este fechou acima da máxima dele.",
    sell: "O dia ainda é curto e está acima do fechamento de ontem. Depois de um candle de alta, este fechou abaixo da mínima dele.",
  },
  "varrida-abaixo": {
    buy: "O preço furou a mínima de ontem e fechou de volta acima dela, com o dia subindo e ainda abaixo do fechamento de ontem.",
    sell: "O preço furou a máxima de ontem e fechou de volta abaixo dela, com o dia caindo e ainda acima do fechamento de ontem.",
  },
  "ifr2-topo": {
    buy: "Ontem caiu. O preço está perto da máxima do dia, e o IFR de 2 caiu abaixo de 10: um recuo curto.",
    sell: "Ontem subiu. O preço está perto da mínima do dia, e o IFR de 2 passou de 90: um repique curto.",
  },
  "macd-manha": {
    until: 11,
    buy: "Ontem foi estreito. O MACD acabou de virar para cima, com o preço perto da máxima do dia.",
    sell: "Ontem foi estreito. O MACD acabou de virar para baixo, com o preço perto da mínima do dia.",
  },
  "di-meio-dia": {
    from: 11, until: 14,
    buy: "Ontem foi estreito, e o DI de 21 acabou de virar a favor da compra.",
    sell: "Ontem foi estreito, e o DI de 21 acabou de virar a favor da venda.",
  },
  "vwap-contra": {
    buy: "Ontem foi largo. A média de 5 acabou de perder a VWAP, com o preço abaixo do fechamento de ontem.",
    sell: "Ontem foi largo. A média de 5 acabou de passar da VWAP, com o preço acima do fechamento de ontem.",
  },
  "macd-topo": {
    buy: "O MACD rápido acabou de virar para cima perto da máxima do dia, com as médias de 20 e 80 apontando para baixo.",
    sell: "O MACD rápido acabou de virar para baixo perto da mínima do dia, com as médias de 20 e 80 apontando para cima.",
  },
  "di-contra": {
    buy: "O DI de 8 acabou de virar para a venda acima da VWAP, com as médias de 20 e 80 apontando para baixo.",
    sell: "O DI de 8 acabou de virar para a compra abaixo da VWAP, com as médias de 20 e 80 apontando para cima.",
  },
  "ifr3-topo": {
    buy: "Ontem foi estreito. O preço está perto da máxima do dia, e o IFR de 3 acabou de recuar de 95: uma pausa na alta.",
    sell: "Ontem foi estreito. O preço está perto da mínima do dia, e o IFR de 3 acabou de voltar de 5: uma pausa na queda.",
  },
  "repique-21": {
    from: 11, until: 14,
    buy: "Ontem foi estreito. O preço caía, abaixo da média de 50, e acabou de voltar até a de 21: aposta que a queda acabou.",
    sell: "Ontem foi estreito. O preço subia, acima da média de 50, e acabou de voltar até a de 21: aposta que a alta acabou.",
  },
  "macd-contra": {
    buy: "O MACD rápido, acima de zero, acabou de virar para baixo, com o preço entre a VWAP e o fechamento de ontem: compra o recuo.",
    sell: "O MACD rápido, abaixo de zero, acabou de virar para cima, com o preço entre o fechamento de ontem e a VWAP: vende o repique.",
  },
  "repique-200": {
    buy: "O dia sobe, acima da VWAP. Abaixo da média de 200, que cai, o preço acabou de voltar até a de 9: aposta na virada para cima.",
    sell: "O dia cai, abaixo da VWAP. Acima da média de 200, que sobe, o preço acabou de voltar até a de 9: aposta na virada para baixo.",
  },
  "minima-contra": {
    buy: "O dia sobe, com as médias de 20 e 80 apontando para baixo. O preço acabou de perder a mínima de 6 candles: compra o recuo.",
    sell: "O dia cai, com as médias de 20 e 80 apontando para cima. O preço acabou de passar a máxima de 6 candles: vende o repique.",
  },
  "macd-vwap": {
    buy: "O MACD acabou de virar para cima acima da VWAP, com as médias de 20 e 80 apontando para baixo.",
    sell: "O MACD acabou de virar para baixo abaixo da VWAP, com as médias de 20 e 80 apontando para cima.",
  },
  camarilla: {
    buy: "O preço furou a terceira linha da Camarilla, abaixo do fechamento de ontem, e fechou de volta acima dela. Sai em 20 minutos se nada acontecer.",
    sell: "O preço furou a terceira linha da Camarilla, acima do fechamento de ontem, e fechou de volta abaixo dela. Sai em 20 minutos se nada acontecer.",
  },
  "vwap-2dp": {
    buy: "O preço estava a mais de 2 desvios abaixo da VWAP e começou a voltar para ela. Sai em 40 minutos se nada acontecer.",
    sell: "O preço estava a mais de 2 desvios acima da VWAP e começou a voltar para ela. Sai em 40 minutos se nada acontecer.",
  },
  "camarilla-vwap": {
    buy: "O preço, a mais de 1 desvio abaixo da VWAP, começou a voltar ao lado da terceira linha da Camarilla, com o MACD ainda para baixo.",
    sell: "O preço, a mais de 1 desvio acima da VWAP, começou a voltar ao lado da terceira linha da Camarilla, com o MACD ainda para cima.",
  },
  "vwap-aperto": {
    buy: "Mercado apertado, com a média de 80 subindo. Perto da máxima do dia, o preço recuou do segundo desvio acima da VWAP: compra o recuo.",
    sell: "Mercado apertado, com a média de 80 caindo. Perto da mínima do dia, o preço recuou do segundo desvio abaixo da VWAP: vende o repique.",
  },
  "camarilla-volume": {
    buy: "Ontem caiu. O preço furou uma linha curta da Camarilla, abaixo do fechamento de ontem, e voltou, com volume alto e o DI para baixo.",
    sell: "Ontem subiu. O preço furou uma linha curta da Camarilla, acima do fechamento de ontem, e voltou, com volume alto e o DI para cima.",
  },
  "vwap-topo": {
    buy: "Ontem caiu. Acima da VWAP e perto da máxima do dia, o preço recuou do primeiro desvio: compra o recuo.",
    sell: "Ontem subiu. Abaixo da VWAP e perto da mínima do dia, o preço recuou do primeiro desvio: vende o repique.",
  },
  "estocastico-topo": {
    buy: "Esta regra só vende.",
    sell: "O estocástico de 14 candles acabou de passar de 80: preço perto da máxima recente. Sai em 30 minutos, com stop de R$ 1.000 por contrato e sem alvo.",
  },
  "dia-decidido": {
    from: 10, until: 16,
    buy: "O dia se decidiu para cima. A soma de 13 leituras, como a alta desde a abertura, a distância do preço médio do dia, das médias de 21 e 200 e o IFR de 14, está entre as mais fortes. Depois de ontem estreito, ou à tarde, algumas pesam mais. Confere a cada meia hora, até 15h30, e fica até o fim do dia.",
    sell: "O dia se decidiu para baixo. A soma de 13 leituras, como a queda desde a abertura, a distância do preço médio do dia, das médias de 21 e 200 e o IFR de 14, está entre as mais fortes. Depois de ontem estreito, ou à tarde, algumas pesam mais. Confere a cada meia hora, até 15h30, e fica até o fim do dia.",
  },
  "vwap-macd": {
    buy: "O dia sobe, com o MACD para cima e as médias de 20 e 80 para baixo. O preço recuou de 1,5 desvio acima da VWAP: compra o recuo.",
    sell: "O dia cai, com o MACD para baixo e as médias de 20 e 80 para cima. O preço recuou de 1,5 desvio abaixo da VWAP: vende o repique.",
  },
};

const TOLD = new Map<string, Reason>();
/** Of a strategy of the owner's. */
export const explain = (id: string, reason: Reason): void => void TOLD.set(id, reason);

export function reasonOf(method: string): Reason {
  const told = TOLD.get(method);
  if (told) return told;
  const born = parentOf(method);
  if (!born) return REASONS[method]!;
  const parent = REASONS[born.parent]!;
  const { change } = born;
  const add = ` Versão com ${labelOf(change).replace(/^só com /, "").replace(/^só /, "entrada ")}.`;
  const hours = change.piece === "horario" ? { from: Math.max(parent.from ?? 0, change.from), until: Math.min(parent.until ?? 24, change.until) } : {};
  return { ...parent, buy: parent.buy + add, sell: parent.sell + add, ...hours };
}
