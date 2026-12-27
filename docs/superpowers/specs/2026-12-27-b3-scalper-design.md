# Scalper B3: testar métodos curtos, mostrar sinais e operar em simulação

Data: 27/12/2026. Situação: desenho aprovado pelo dono em conversa ("pode seguir com as versões da tabela"); este documento
aguarda revisão. Marcado com **[nossa]** está o que as fontes não dizem e nós decidimos.

## 1. O que é e por quê

Três partes, nesta ordem: **testar** métodos de scalp no mini índice (WIN) e no mini dólar (WDO), **mostrar os sinais** ao vivo e
criar o **agente scalper**, com dinheiro fictício. Entendemos que os sinais apoiam as operações que o dono já faz à mão no Profit.

**Objetivos**
- Saber, com negócios reais e custos, quais métodos valem algo, e dizer quando nenhum vale.
- Sinal curto com entrada, stop, alvo, validade e o resultado histórico ao lado.
- Um agente que siga só regras fixas, com limite de perda.

**Fora do escopo:** enviar ordens (não haverá código para isso); livro de ofertas; ações; procurar os melhores números de cada método; IA nas decisões.

**Seria um fracasso:** aprovar método por sorte; preço de execução melhor que o real; sinal que muda depois de confirmado; vender como
"Fimathe oficial" o que é uma versão de terceiros.

## 2. O que medimos

Um pregão, 22/12/2026, com todos os negócios publicados pela B3:

| | WIN | WDO |
|---|---|---|
| Negócios | 5.659.213 | 549.837 |
| Candle de 1 min mais comum (mediana) | 85 pontos | 2,0 pontos |
| Candle de 5 min mais comum | 200 pontos | 4,0 pontos |
| Custo estimado de uma ida e volta | 17,5 pontos (R$ 3,50) | 1,74 ponto (R$ 17,40) |

No WDO em 1 minuto, um candle inteiro mal paga o custo. É provável que quase tudo seja reprovado ali. É um dia só; o
laboratório mostrará os outros.

## 3. Dados

| Fonte | Alcance | Serve para |
|---|---|---|
| Negócios da B3 (`arquivos.b3.com.br/rapinegocios/tickercsv/<contrato>/<data>`) | cerca de um mês; em 27/12, 17/11 já não existia | Triagem, com o caminho real do preço |
| Candles de 1 min do MT5, já gravados pela fase 1 | a medir no computador do dono; meta de 12 meses | Aprovação |

- **Coleta diária.** `pnpm b3:scalp baixar` guarda cada dia em `data/b3/negocios/`, resumido às mudanças de preço (cerca de 900 mil no WIN). Dia perdido não volta.
- A B3 recusa pedidos com uma página 403, às vezes um sim, um não. Espera de 8 s entre pedidos e de 30, 60 e 120 s após recusa; depois, "tente mais tarde". Não tentamos contornar o bloqueio.
- **Arquivo só com o cabeçalho** (aconteceu com o WDO de 23/12): não é dado nem feriado. Fica pendente e é pedido de novo.
- Arquivo cortado é detectado pelo tamanho e pelo CRC do ZIP, que é do tipo ZIP64.
- **Contrato do dia:** o de vencimento mais próximo que ainda tenha pelo menos um pregão seguinte de vida. WIN vence na quarta-feira mais próxima do dia 15 dos meses pares; WDO, no primeiro pregão do mês. Na troca de contrato os indicadores recomeçam; sem 50 candles, não há sinal **[nossa]**.
- O arquivo não traz compra e venda. O spread é estimado em 1 variação mínima.

## 4. Métodos

Todos em candles de **1, 2 e 5 minutos**, começando às 9h, decididos só com candle fechado. A venda é o espelho da compra. "Var." é a
variação mínima: 5 pontos no WIN, 0,5 no WDO. Números fixos, iguais nos dois ativos: não procuramos os que funcionaram no passado.

### Fimathe (Marcelo Ferreira)
Não achamos regra oficial aberta. As duas versões abaixo vêm de um indicador e de robôs de terceiros, e aparecem na tela como "versão pública".

- **Canal de abertura:** máxima e mínima dos 4 primeiros candles do dia, com pavio. A altura H se repete para cima e para baixo o dia todo.
- Subindo, o canal onde o preço estava vira a **zona neutra** e o de cima, o **canal de referência**.
- **Clássico:** compra quando um candle fecha acima do canal de referência. Stop 1 var. abaixo da base desse canal.
- **PCM:** compra um nível depois, quando o corpo fecha um canal inteiro acima. Stop meio canal abaixo da entrada **[nossa]**.
- Alvo curto: 1 H. Alvo longo: 2 H, com o stop indo para a entrada ao andar 1 H.
- Depois de sair, o canal em que o preço está vira a nova zona neutra e a contagem recomeça **[nossa]**.

### Demais

| Método | Condição | Entrada | Stop |
|---|---|---|---|
| **9.1** (Larry Williams) | Média exponencial de 9 caía e vira para cima | Rompe a máxima do candle que virou; vale enquanto a média sobe | Mínima desse candle |
| **9.2** (Larry Williams) | Média de 9 subindo; candle fecha abaixo da mínima do anterior | Rompe a máxima dele; se não romper, a do seguinte, enquanto a média sobe | Mínima do candle da ordem |
| **Ponto Contínuo** (Stormer e Palex) | Média exponencial de 21 subindo há 5 candles **[nossa]**, preço acima, recua e toca nela | Rompe a máxima do candle que tocou; se não romper, a do seguinte; cancela se a média virar | Mínima do candle que tocou |
| **Holy Grail** (Linda Raschke) | ADX(14) acima de 30 e subindo; preço recua até a média exponencial de 20 | Rompe a máxima do candle anterior | Mínima do recuo |
| **Segunda entrada** (Al Brooks) | Acima da média de 20 **[nossa]**; após nova máxima de 20 candles **[nossa]**, segunda tentativa de alta do recuo; candle de sinal fecha nos 30% de cima | Rompe a máxima do candle de sinal | Mínima do recuo |
| **Faixa de abertura** (Toby Crabel) | Faixa dos primeiros 15 min **[nossa]**; uma vez por dia por lado | Rompe a faixa | Meio da faixa **[nossa]** |
| **Recuo na VWAP** | Acima da VWAP do dia e média de 9 acima da de 21; toca a de 21 e fecha acima da de 9 | Mercado | Mínima do recuo; sai também se fechar do outro lado da VWAP |

- Entradas por rompimento e stops ficam 1 var. além do nível. A ordem vale por no máximo 5 candles **[nossa]**.
- **Alvos [nossa]**, porque as fontes não informam: curto, igual ao risco; longo, 2 vezes o risco, com o stop indo para a entrada ao andar 1 vez.
- Um candle sem negócio não existe; ele não conta para médias.

São 9 métodos × 3 tempos × 2 ativos × 2 alvos = **108 combinações**.

### Lucro curto e Surf (acrescentados e aprovados em 27/12/2026)
Duas outras saídas para as mesmas entradas, só no mini índice; no mini dólar o custo de R$ 17,40 passa do ganho buscado.

- **Lucro curto:** sai ao ganhar R$ 5, 10, 20, 30 ou 50, já descontadas as taxas. O stop é o do método e não anda. Aqui a regra do "custo alto demais" não se aplica, porque o alvo é escolha do dono.
- **Surf:** sem alvo e sem limite de 20 candles. Quando o preço já andou a favor a distância do stop inicial, o stop passa a ficar 1 var. atrás dos 2 últimos candles fechados. Só anda a favor, 1 s depois do fechamento do candle, e zera 15 min antes do fim do pregão. A regra de saída própria do método não vale.
- São 9 × 3 × 6 = **162 combinações** a mais, 270 no total, com as mesmas provas. Cada uma conta como tentativa.
- A tela mostra o resultado sem as 3 melhores operações, porque no surf poucas operações costumam trazer todo o lucro.
- Caminhos considerados: quatro formas de trailing foram medidas em um teste descartável; ficou só uma, para não aumentar a chance de uma parecer boa por sorte.

### Mais 41 métodos (pedidos e aprovados em 27/12/2026)
O dono pediu uma pesquisa de estratégias e a simulação das 50 melhores. As 9 existentes ficam; entram 41, com as mesmas entradas, custos e provas.
São 50 métodos × 3 tempos × 8 saídas no WIN e 2 no WDO = **1.500 combinações** (1.200 WIN, 300 WDO). Com os 6 métodos criados aqui, são 56 métodos e **1.680**; a prova dos anos antigos está em [B3_SCALPER.md](../../B3_SCALPER.md#a-prova-dos-anos-antigos).

- **Critério:** regra pública, que se escreve sem interpretação e cabe em um mês de dados. Ficaram de fora as que precisam de 10 a 20 pregões anteriores do mesmo contrato, de ordens limitadas, do livro de ofertas ou de leitura visual (Elliott, Gann, harmônicos).
- **Alvo próprio do autor** (média, VWAP, fechamento de ontem) vira o alvo curto; o longo é o maior entre ele e 2 vezes o risco. Sem alvo do autor, vale a regra acima.
- Os números que faltam nas fontes foram escolhidos **antes** do primeiro teste e não mudam depois dele **[nossa]**.
- **Confluência:** resume o protocolo de indicadores enviado pelo dono. ADX e Choppiness classificam o mercado; cada família tem um voto, para não contar a mesma informação duas vezes; exige 4 de 6.
- A tela mostra uma linha por método, a melhor, e um botão para todas.

### Controle
Cada combinação é comparada com 200 versões aleatórias dela: mesmas quantidades, distâncias de stop e alvo e hora do dia (até 30 min de diferença), mas
dia e lado sorteados. Um método que não ganha de pelo menos 95% delas não acrescenta nada.

## 5. Simulação

- 1 contrato, uma posição por vez em cada combinação. Sinal com posição aberta é ignorado.
- **Atraso:** a ordem existe 1 s depois do fechamento do candle. Se o preço já passou, entra no preço daquele momento.
- **Preço:** entrada, 2 var. contra (spread e execução). Saída por stop ou a mercado, 1 var. contra o pior entre o stop e o negócio. Alvo só executa se o preço o **ultrapassar** em 1 var.
- **Taxas por ponta:** WIN R$ 0,25, conferida em duas notas de corretagem de dezembro de 2026; WDO R$ 1,20, estimativa até haver uma nota com mini dólar.
- **Custo alto demais:** se o alvo for menor que 2 vezes o custo da ida e volta, não entra; é contado e mostrado **[nossa]**.
- **Tempo:** sai após 20 candles **[nossa]**. Sem entradas nos 30 min finais. Zera 15 min antes do fechamento.
- **Com candles do MT5** o caminho dentro do minuto é desconhecido: o stop sempre vem antes do alvo. No mês em que há as duas fontes, o relatório mostra a diferença entre elas.
- Todo teste roda também com o dobro de variações e taxas. Resultado antes do imposto, com aviso.

## 6. Provas

**Triagem, com os negócios da B3.** Só reprova.

| Selo | Exige |
|---|---|
| ○ Reprovado | 30 operações ou mais, e prejuízo após custos ou não ganha do controle |
| · Poucos dados | Menos de 30 operações, ou menos de 15 pregões |
| ◆ Promissor | O resto. Um mês não prova que funciona |

**Aprovação, com 12 meses de candles do MT5.** Os 3 meses mais recentes ficam no **cofre** e não aparecem em nenhum resultado. No restante:
200 operações ou mais; lucro após custos, também com o dobro deles; lucro nas duas metades; fator de lucro de 1,15 ou mais; ganha do controle;
nenhum dia responde por mais de 25% do lucro; e menos de 5% de chance de ser sorte entre todas as combinações já tentadas (método do laboratório
diário, com dias no lugar de meses). Depois disso o dono pode abrir o cofre, **uma vez por método e ativo**. Aprovado só quem dá lucro ali, também com o dobro dos custos.

É esperado que poucos passem, talvez nenhum.

## 7. Como fica para quem usa

Aba **Scalper**, ao lado de Dados e Diário:

```
 SCALPER   negócios de 24/11 a 22/12 · 20 pregões · 108 testes         [WIN] [WDO]
 Método                Tempo Alvo  Operações Acerto Empata em  Por operação  No mês   Situação
 Fimathe clássico      5m    curto     ...     ...     ...        ...          ...    ○ Reprovado
 [sinais ao vivo: etapa 2]
```
Os valores são ilustração. "Empata em" é o acerto necessário para não perder; ao lado do acerto, impede a ilusão de "acerta 60%". Ao clicar: motivo da
reprovação, resultado por dia, por hora, com o dobro dos custos, comparação com o controle e a lista de operações.

**Etapa 2, sinais:** método, ativo, tempo, direção, entrada, stop, alvo, validade em segundos, selo e resultado histórico. Som desligado de início. Sinal
confirmado não muda. Cinza se a cotação parar por 10 s.

As etapas 2 e 3 estão detalhadas em [Sinais ao vivo e agente que aprende](2026-12-27-b3-sinais-agente-design.md), que aguarda aprovação.

**Etapa 3, agente:** 1 contrato fictício por ativo; só regras fixas. Usa os aprovados; sem nenhum, até 3 promissores, marcados "em teste". Reprovado
nunca entra. Para no dia ao perder R$ 150 por ativo ou após 3 stops seguidos **[nossa]**; no máximo 20 operações por dia **[nossa]**.

## 8. Etapas

1. **Laboratório scalper** (plano junto deste documento). Coleta, 9 métodos, provas e aba com resultados. Não depende do computador do dono.
   Aceite: relatório com todos os pregões disponíveis e 5 operações sorteadas conferidas pelo dono no gráfico do Profit.
2. **Sinais ao vivo.** Depois do aceite da fase 1 de dados. Aceite: sinal na tela em até 3 s; ao vivo e teste geram os mesmos sinais.
3. **Agente.** Aceite: 5 pregões sem intervenção e sem posição após o fechamento.

Cada etapa tem plano próprio.

## 9. Caminhos considerados

| Caminho | A favor | Contra |
|---|---|---|
| **Teste, sinais, agente (escolhido)** | Sinal já nasce com número | Tela ao vivo demora mais |
| Sinais e teste juntos | Algo na tela antes | Sinal sem saber se funciona |
| Só o agente | Mais curto | Não mostra qual método presta |

O simulador de scalp de cripto (`src/lab/scalp.ts`) não é reaproveitado: usa taxas em porcentagem, *maker* e mercado de 24 horas. Reaproveitamos os indicadores (`src/lab/series.ts`) e a prova de sorte (`src/b3/daily/judge.ts`).

## 10. Fontes das regras

- Fimathe: [canal de 4 velas e zona neutra](https://nossotrader.com.br/indicador-fimathe-gratis/), [encomenda de robô para mini índice](https://www.mql5.com/en/job/105091), [Fimathe Robot, clássico e PCM](https://www.mql5.com/en/market/product/151946), [Fimathe PCM](https://www.mql5.com/en/market/product/165102)
- [Setups 9.x](https://www.tradingview.com/script/z4ElukQB/), [Ponto Contínuo](https://www.tradingview.com/script/eTPQ4WOY/), [Holy Grail](https://www.ebc.com/forex/holy-grail-trading-setup), [segunda entrada](https://www.tradingview.com/script/YUixSlPL-Al-Brooks-Second-Entry/)
- Crabel: só resumos de busca; a página consultada saiu do ar. Os livros dele, de Raschke e de Brooks não foram consultados.
- [Day trading for a living?](https://econpapers.repec.org/paper/spawpaper/2019wpecon47.htm): 97% de quem persistiu no mini índice perdeu dinheiro.
