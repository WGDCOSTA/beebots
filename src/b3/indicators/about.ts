// The indicators in words, for the page and for whoever is asked to read them.
import type { Family, Id } from "./calc.js";

export const FAMILY: Record<Family, { name: string; asks: string }> = {
  tendencia: { name: "Tendência", asks: "Para que lado o preço vem andando?" },
  forca: { name: "Força do movimento", asks: "O movimento esticou demais?" },
  volatilidade: { name: "Volatilidade", asks: "O preço está agitado ou quieto?" },
  volume: { name: "Volume", asks: "O volume acompanha o preço?" },
  niveis: { name: "Níveis de preço", asks: "O preço está em algum lugar importante?" },
};

export interface About {
  name: string;
  full: string;
  /** What it shows, by side: 1 the books expect a rise, or a restless market; -1 the other way. */
  says: Record<"1" | "0" | "-1", string>;
  /** One for each line that it draws. */
  lines: readonly string[];
  /** Digits; null as the prices have. */
  d: number | null;
  range?: readonly [number, number];
  bands?: readonly number[];
  unit?: string;
  what: string;
  how: string;
}
const OVER = { "1": "Sobrevendido", "0": "Neutro", "-1": "Sobrecomprado" };
const SIGNAL = { "1": "Acima do sinal", "0": "Em cima do sinal", "-1": "Abaixo do sinal" };
const ZERO = { "1": "Acima de zero", "0": "Em zero", "-1": "Abaixo de zero" };
const PRICE = { "1": "Preço acima", "0": "Preço em cima", "-1": "Preço abaixo" };
const TREND = { "1": "Tendência de alta", "0": "Sem tendência", "-1": "Tendência de baixa" };
const STIR = { "1": "Agitado", "0": "Normal", "-1": "Quieto" };
const BREAK = { "1": "Rompeu para cima", "0": "Dentro da faixa", "-1": "Rompeu para baixo" };

export const ABOUT: Record<Id, About> = {
  medias: { name: "Médias 9 e 21", full: "Médias exponenciais, rápida e lenta", says: { "1": "Rápida por cima", "0": "Juntas", "-1": "Rápida por baixo" }, lines: ["Média rápida", "Média lenta"], d: null, what: "Duas médias do preço: uma segue de perto, a outra devagar.", how: "Com a rápida por cima, os livros esperam alta. Por baixo, queda." },
  media: { name: "Média de 200", full: "Média simples longa", says: PRICE, lines: ["Média"], d: null, what: "O preço médio de muitos candles, usado para ver a direção de fundo.", how: "Com o preço acima dela, os livros esperam alta. Abaixo, queda." },
  hull: { name: "Hull", full: "Média de Hull", says: { "1": "Subindo", "0": "Parada", "-1": "Caindo" }, lines: ["Hull"], d: null, what: "Uma média montada para virar mais cedo que as comuns.", how: "Quando ela sobe, os livros esperam alta. Quando cai, queda." },
  vwma: { name: "VWMA", full: "Média ponderada pelo volume", says: PRICE, lines: ["VWMA"], d: null, what: "Uma média em que os candles com mais volume pesam mais.", how: "Com o preço acima dela, os livros esperam alta. Abaixo, queda." },
  macd: { name: "MACD", full: "MACD", says: SIGNAL, lines: ["MACD", "Sinal"], d: 2, bands: [0], what: "A distância entre uma média rápida e uma lenta do preço. A linha de sinal é a média dessa distância.", how: "Quando o MACD cruza o sinal para cima, os livros esperam alta. Para baixo, queda." },
  adx: { name: "ADX", full: "ADX e DI", says: { "1": "Tendência de alta", "0": "Sem tendência forte", "-1": "Tendência de baixa" }, lines: ["ADX", "+DI, força da alta", "−DI, força da baixa"], d: 1, range: [0, 100], bands: [25], what: "Mede a força da tendência, sem dizer o lado. O lado vem de qual linha está por cima: +DI, alta; −DI, baixa.", how: "Com ADX de 25 ou mais, os livros esperam que a tendência continue." },
  ichimoku: { name: "Ichimoku", full: "Ichimoku", says: { "1": "Acima da nuvem", "0": "Sem definição", "-1": "Abaixo da nuvem" }, lines: ["Tenkan", "Kijun", "Senkou A", "Senkou B"], d: null, what: "Quatro linhas tiradas de máximas e mínimas. Duas delas formam a nuvem.", how: "Com o preço acima da nuvem e a Tenkan sobre a Kijun, os livros esperam alta. O contrário, queda." },
  sar: { name: "SAR", full: "SAR parabólico", says: { "1": "Pontos por baixo", "0": "Sem leitura", "-1": "Pontos por cima" }, lines: ["SAR"], d: null, what: "Um ponto que persegue o preço e se aproxima a cada candle, como um stop que anda.", how: "Com o ponto por baixo do preço, os livros esperam alta. Por cima, queda." },
  supertrend: { name: "SuperTrend", full: "SuperTrend", says: { "1": "Linha por baixo", "0": "Sem leitura", "-1": "Linha por cima" }, lines: ["SuperTrend"], d: null, what: "Uma linha a alguns ATR do preço, que só muda de lado quando o preço fecha além dela.", how: "Com a linha por baixo, os livros esperam alta. Por cima, queda." },
  aroon: { name: "Aroon", full: "Aroon", says: TREND, lines: ["Aroon de alta", "Aroon de baixa"], d: 0, range: [0, 100], bands: [30, 70], what: "Há quanto tempo foi a última máxima e a última mínima. 100 é agora.", how: "Com a alta acima de 70 e a baixa abaixo de 30, os livros esperam alta. O contrário, queda." },
  vortex: { name: "Vortex", full: "Vortex", says: { "1": "VI+ por cima", "0": "Juntas", "-1": "VI− por cima" }, lines: ["VI+", "VI−"], d: 3, bands: [1], what: "Compara o quanto os candles avançam para cima e para baixo.", how: "Com a VI+ por cima, os livros esperam alta. Com a VI−, queda." },
  trix: { name: "TRIX", full: "TRIX", says: SIGNAL, lines: ["TRIX", "Sinal"], d: 4, bands: [0], what: "Quanto anda, por candle, uma média suavizada três vezes.", how: "Acima do sinal, os livros esperam alta. Abaixo, queda." },

  ifr: { name: "IFR", full: "IFR (RSI)", says: OVER, lines: ["IFR"], d: 1, range: [0, 100], bands: [30, 70], what: "Compara a força das altas com a das quedas nos últimos candles, de 0 a 100.", how: "Acima de 70, os livros dizem que subiu demais e esperam queda. Abaixo de 30, que caiu demais e esperam alta." },
  ifrest: { name: "IFR estocástico", full: "IFR estocástico", says: OVER, lines: ["%K", "%D"], d: 1, range: [0, 100], bands: [20, 80], what: "Onde o IFR está entre o menor e o maior valor recente dele mesmo. Muda depressa.", how: "Acima de 80, os livros esperam queda. Abaixo de 20, alta." },
  estocastico: { name: "Estocástico", full: "Estocástico lento", says: OVER, lines: ["%K", "%D"], d: 1, range: [0, 100], bands: [20, 80], what: "Onde o preço está entre a mínima (0) e a máxima (100) dos últimos candles.", how: "Acima de 80 está perto da máxima, e os livros esperam queda. Abaixo de 20, perto da mínima, e esperam alta." },
  williams: { name: "Williams %R", full: "Williams %R", says: OVER, lines: ["%R"], d: 1, range: [-100, 0], bands: [-80, -20], what: "O estocástico sem suavizar, contado de −100 a 0.", how: "Acima de −20, os livros esperam queda. Abaixo de −80, alta." },
  cci: { name: "CCI", full: "CCI", says: OVER, lines: ["CCI"], d: 0, range: [-300, 300], bands: [-100, 100], what: "Quanto o preço se afastou da própria média, comparado com o afastamento comum.", how: "Acima de 100, os livros dizem que esticou demais e esperam queda. Abaixo de −100, alta." },
  roc: { name: "ROC", full: "ROC, variação", says: { "1": "Subindo", "0": "Parado", "-1": "Caindo" }, lines: ["ROC"], d: 2, bands: [0], unit: "%", what: "Quanto por cento o preço andou nos últimos candles.", how: "Acima de zero, os livros esperam que a alta continue. Abaixo, que a queda continue." },
  ultimate: { name: "Ultimate", full: "Oscilador Ultimate", says: OVER, lines: ["Ultimate"], d: 1, range: [0, 100], bands: [30, 70], what: "Junta a força compradora de três prazos num número só.", how: "Acima de 70, os livros esperam queda. Abaixo de 30, alta." },
  awesome: { name: "Awesome", full: "Oscilador Awesome", says: ZERO, lines: ["Awesome"], d: 2, bands: [0], what: "A média curta menos a longa do meio dos candles.", how: "Acima de zero, os livros esperam alta. Abaixo, queda." },
  tsi: { name: "TSI", full: "TSI, força verdadeira", says: SIGNAL, lines: ["TSI", "Sinal"], d: 1, bands: [0], what: "A variação do preço suavizada duas vezes, comparada com o tamanho dela.", how: "Acima do sinal, os livros esperam alta. Abaixo, queda." },

  bollinger: { name: "Bollinger", full: "Bandas de Bollinger", says: { "1": "Na banda de baixo", "0": "Entre as bandas", "-1": "Na banda de cima" }, lines: ["Média", "Banda de cima", "Banda de baixo"], d: null, what: "Uma média e duas bandas que se abrem quando o preço fica agitado.", how: "Na banda de cima, os livros esperam volta para baixo. Na de baixo, volta para cima." },
  keltner: { name: "Keltner", full: "Canal de Keltner", says: BREAK, lines: ["Média", "Canal de cima", "Canal de baixo"], d: null, what: "Uma média e um canal com a largura do ATR.", how: "Fechar fora do canal é sinal de força: os livros esperam que continue." },
  donchian: { name: "Donchian", full: "Canal de Donchian", says: BREAK, lines: ["Meio", "Maior máxima", "Menor mínima"], d: null, what: "A maior máxima e a menor mínima dos candles anteriores.", how: "Romper a máxima, os livros esperam alta. Romper a mínima, queda." },
  atr: { name: "ATR", full: "ATR, tamanho médio dos candles", says: STIR, lines: ["ATR", "O comum (100 candles)"], d: null, what: "Quanto o preço costuma andar em cada candle. Ajuda a escolher o tamanho do stop.", how: "Não diz o lado. Acima de 125% do comum, o mercado está agitado. Abaixo de 80%, quieto." },
  desvio: { name: "Desvio padrão", full: "Desvio padrão do preço", says: STIR, lines: ["Desvio", "O comum (100 candles)"], d: null, what: "Quanto o preço se espalha em volta da própria média.", how: "Não diz o lado. Acima de 125% do comum, agitado. Abaixo de 80%, quieto." },
  choppiness: { name: "Choppiness", full: "Choppiness, de lado ou andando", says: { "1": "Andando", "0": "Sem definição", "-1": "De lado" }, lines: ["Choppiness"], d: 1, range: [0, 100], bands: [38.2, 61.8], what: "Compara o caminho andado com a distância percorrida.", how: "Não diz para onde. Abaixo de 38, o preço anda numa direção. Acima de 62, vai e volta no mesmo lugar." },
  aperto: { name: "Aperto", full: "Aperto: Bollinger dentro do Keltner", says: { "1": "Apertado", "0": "Solto", "-1": "Solto" }, lines: ["Largura, em % do Keltner"], d: 0, bands: [100], unit: "%", what: "Quando as bandas de Bollinger cabem dentro do canal de Keltner, o preço está comprimido.", how: "Não diz o lado. Os livros esperam um movimento grande depois do aperto." },

  mfi: { name: "MFI", full: "MFI, fluxo de dinheiro", says: OVER, lines: ["MFI"], d: 1, range: [0, 100], bands: [20, 80], what: "Um IFR que também conta o volume: compara o dinheiro das altas com o das quedas.", how: "Acima de 80, os livros esperam queda. Abaixo de 20, alta." },
  obv: { name: "OBV", full: "OBV, saldo de volume", says: { "1": "Acima da média", "0": "Na média", "-1": "Abaixo da média" }, lines: ["OBV", "Média do OBV"], d: 0, what: "Soma o volume dos candles de alta e tira o dos de baixa.", how: "Acima da própria média, os livros esperam alta. Abaixo, queda." },
  cmf: { name: "CMF", full: "Chaikin Money Flow", says: { "1": "Compra domina", "0": "Equilibrado", "-1": "Venda domina" }, lines: ["CMF"], d: 3, bands: [-0.05, 0.05], what: "Se os candles fecham perto da máxima ou da mínima, contando o volume.", how: "Acima de 0,05, os livros esperam alta. Abaixo de −0,05, queda." },
  ad: { name: "Acumulação", full: "Acumulação e distribuição", says: { "1": "Acima da média", "0": "Na média", "-1": "Abaixo da média" }, lines: ["A/D", "Média da A/D"], d: 0, what: "Soma o volume conforme o lugar em que cada candle fechou.", how: "Acima da própria média, os livros esperam alta. Abaixo, queda." },
  vwap: { name: "VWAP", full: "VWAP do dia, com desvios", says: { "1": "Longe, por baixo", "0": "Perto da VWAP", "-1": "Longe, por cima" }, lines: ["VWAP", "Desvio de cima", "Desvio de baixo"], d: null, what: "O preço médio de tudo o que foi negociado hoje, com uma faixa em volta.", how: "Fora da faixa, os livros esperam que o preço volte para a VWAP." },
  forcaindex: { name: "Force Index", full: "Force Index", says: ZERO, lines: ["Force Index"], d: 0, bands: [0], what: "A variação do preço vezes o volume, suavizada.", how: "Acima de zero, os livros esperam alta. Abaixo, queda." },
  perfil: { name: "Perfil de volume", full: "Perfil de volume do dia", says: { "1": "Acima da área de valor", "0": "Na área de valor", "-1": "Abaixo da área de valor" }, lines: ["Preço mais negociado", "Topo da área", "Fundo da área"], d: null, what: "O preço em que mais se negociou hoje e a área com 70% do volume. É uma conta aproximada, feita com candles.", how: "Aceitar preços fora da área, para os livros, é sinal de que continua." },
  volrel: { name: "Volume relativo", full: "Volume comparado com o comum", says: { "1": "Volume alto", "0": "Volume normal", "-1": "Volume baixo" }, lines: ["% do comum"], d: 0, bands: [50, 200], unit: "%", what: "O volume do candle comparado com a média dos anteriores.", how: "Não diz o lado. Com o dobro do comum, o volume está alto. Com a metade, baixo." },

  pivos: { name: "Pivôs", full: "Pivôs clássicos", says: { "1": "No suporte", "0": "Entre os níveis", "-1": "Na resistência" }, lines: ["Pivô", "Resistência 1", "Suporte 1", "Resistência 2", "Suporte 2"], d: null, what: "Níveis calculados com a máxima, a mínima e o fechamento de ontem.", how: "Da resistência 1 para cima, os livros esperam queda. Do suporte 1 para baixo, alta." },
  camarilla: { name: "Camarilla", full: "Camarilla", says: { "1": "Compra pelos níveis", "0": "Entre os níveis", "-1": "Venda pelos níveis" }, lines: ["H3", "L3", "H4", "L4"], d: null, what: "Quatro níveis em volta do fechamento de ontem.", how: "Entre a terceira e a quarta linha, os livros esperam volta. Além da quarta, esperam que rompa e continue." },
  fibonacci: { name: "Fibonacci", full: "Retração de Fibonacci", says: { "1": "Recuo numa alta", "0": "Fora da zona", "-1": "Recuo numa queda" }, lines: ["50%", "38,2%", "61,8%"], d: null, what: "Quanto o preço devolveu do último movimento grande.", how: "Entre 38,2% e 61,8% de devolução, os livros esperam que o movimento de antes volte." },
  ontem: { name: "Ontem", full: "Máxima, mínima e fechamento de ontem", says: { "1": "Acima da máxima", "0": "Dentro da faixa de ontem", "-1": "Abaixo da mínima" }, lines: ["Fechamento de ontem", "Máxima de ontem", "Mínima de ontem"], d: null, what: "Os três preços de ontem que muita gente olha.", how: "Romper a máxima, os livros esperam alta. Romper a mínima, queda." },
  abertura: { name: "Abertura do dia", full: "Faixa da abertura", says: BREAK, lines: ["Abertura", "Máxima da faixa", "Mínima da faixa"], d: null, what: "O preço de abertura e a faixa dos primeiros minutos do dia.", how: "Sair da faixa para cima, os livros esperam alta. Para baixo, queda." },
  redondos: { name: "Números redondos", full: "Números redondos", says: { "1": "Cruzou para cima", "0": "Sem cruzar", "-1": "Cruzou para baixo" }, lines: ["Mais próximo"], d: null, what: "Múltiplos de 1.000 no índice, 50 no dólar e US$ 10 no ouro.", how: "Ao cruzar um deles, os livros esperam que o preço continue." },
};
