# Especialista em ouro (XAUUSD)

Duas abelhas, **Garimpeira** e **Pepita**, acompanham o ouro ao vivo e operam com dinheiro fictício. Elas aparecem no fim da aba
**Início** e têm conta separada do time do mini índice e do mini dólar. **Nada aqui envia ordens.**

Não é preciso instalar nem contratar nada: com o Beebots B3 aberto e internet, o programa lê os preços públicos do contrato de ouro da
corretora OKX. Ele não usa conta nem senha, e não depende do MetaTrader 5. Na primeira vez, leva cerca de 20 segundos para baixar 50 dias
de candles. O programa só vê sinais enquanto está aberto; o que perdeu aparece como "atrasado" e não entra na conta.

## O que elas fazem

As duas só operam **depois de um dia calmo**: ontem o ouro andou menos do que a mediana dos últimos 20 dias. O dia do ouro vai das 18h às
17h de Nova York.

| | Garimpeira | Pepita |
|---|---|---|
| Entra quando um candle de 5 minutos fecha do outro lado de um múltiplo de | US$ 10 | US$ 50 |
| Direção | a do movimento | a do movimento |
| Só entra se | o dia ainda andou menos da metade do normal | — |
| Stop | 20% do que o ouro anda num dia normal | 35% |
| Saída | stop, ou 16h45 de Nova York | stop, ou 16h45 de Nova York |

"Dia normal" é a média dos últimos 20 dias. No fim de 2026 ela estava perto de US$ 100, o que dá stops de cerca de US$ 20 e US$ 35 por onça.

**Limites, que as abelhas nunca mudam:**

- até R$ 500 de risco por entrada, com custos. O tamanho sai do stop: onças = R$ 500 ÷ perda de 1 onça no stop. Uma onça é 0,01 lote;
- até R$ 2.000 de perda no dia, somando o risco das posições abertas. Se o preço saltar o stop, a perda pode passar um pouco disso;
- ninguém entra perto dos números de emprego e de inflação dos EUA nem da decisão do Fed;
- a abelha se aposenta se cair mais de 62 vezes o risco de uma entrada (Garimpeira) ou 29 vezes (Pepita). Numa sequência sorteada de 250
  operações do passado, isso acontece de 2 a 3 vezes em 100 com o custo real.

Esses valores vieram do limite de perda usado no mini índice e no mini dólar. Se o do ouro for outro, mude `LIMITS` em
`src/b3/gold/agent.ts`.

## Como foram treinadas

Usamos candles de 5 minutos do ouro de 2006 a dezembro de 2026. Os critérios de aprovação foram escritos antes de olhar os resultados.

1. **Busca**, de 2006 a 2019: 143 sinais, com filtros, stops e saídas diferentes, em 696.696 combinações. Rompimentos, médias, aberturas de
   Londres e Nova York, números redondos, faixa da Ásia e outros.
2. **Congelamento** das 12 melhores, sem poder mexer mais.
3. **Prova** em 2020-22 e em 2023 até abril de 2026: 3 das 12 lucraram nos dois períodos, também com custo em dobro.
4. **Prova final**, de maio a dezembro de 2026, olhada uma única vez: 2 das 3 lucraram. São estas duas.

Resultado médio por operação, em múltiplos do risco (0,10 é ganhar R$ 10 a cada R$ 100 arriscados), já com US$ 0,65 por onça de custos:

| | 2006-12 | 2013-19 | 2020-22 | 2023 a abr/26 | mai a dez/26 |
|---|---|---|---|---|---|
| Garimpeira | +0,12 (873) | +0,11 (675) | +0,01 (510) | +0,07 (620) | +0,12 (163) |
| Pepita | +0,14 (335) | +0,13 (285) | +0,07 (212) | +0,11 (318) | +0,20 (114) |

Entre parênteses, o número de operações. Os dois primeiros períodos foram usados na escolha, então contam menos.

A busca foi feita com um custo de US$ 0,35. Em 29/12/2026 ele subiu para US$ 0,65: US$ 0,55 é o spread médio do ouro na conta Standard da XM,
medido por três fontes entre julho e dezembro de 2026, e o resto é a folga na entrada e na saída. As regras não mudaram; todas as contas deste
guia já usam o custo novo.

**A ideia se sustenta?** Com o custo real, as duas ainda lucram nos cinco períodos, mas a Garimpeira quase empatou em
2020-22. Dez versões vizinhas (múltiplos de US$ 5 a US$ 100, stops
maiores e menores) lucram no total. Depois de dias agitados, o ganho some. Já o número redondo em si importa menos do que parece: níveis
deslocados também lucram no total, embora em geral menos.

## O que esperar

Com esses limites e o dólar a R$ 5,50, de 2020 a dezembro de 2026:

| | Conta Standard | Conta Ultra Low |
|---|---|---|
| Média por pregão | R$ 32 | R$ 51 |
| Dias com R$ 500 ou mais | 13% | 13% |
| Dias com perda de R$ 500 ou mais | 16% | 16% |
| Dias sem operação | 51% | 51% |
| Pior dia | −R$ 1.984 | −R$ 1.996 |
| Maior queda da conta | R$ 35 mil | R$ 26 mil |

- **Está longe da meta de R$ 500 por dia.**
- Na conta Standard, 2021 e 2023 fecharam no prejuízo e 2024 ficou no zero a zero. Sem 2025 e 2026, a conta teria perdido um pouco.
- A Garimpeira acerta 1 em cada 3 operações e já perdeu 18 seguidas. A Pepita acerta quase metade.
- Entre 2020 e 2026 a Garimpeira caiu 96 vezes o risco, mais do que o limite de aposentadoria. Ela pode parar mesmo com a regra boa.
- Os resultados de cada período novo, sozinhos, ainda podem ser sorte. **É promissor, não provado.**

## O que não funcionou

- **Aprender sozinha trocando de regra.** Simulamos um agente que, a cada ano, escolhia as 6 melhores regras dos anos anteriores. De 2020 em
  diante perdeu 57 vezes o risco, e com custo em dobro perdeu 387 desde 2010. Por isso as regras são fixas: a abelha mede a si mesma e se
  aposenta, mas não troca de regra.
- **Seguir a manhã às 8h de Nova York**, a terceira das 12: lucrou de 2020 a abril de 2026, mas perdeu na prova final (17 operações).
- **O motor de rompimento de ouro que já existia no projeto** (`pnpm gold`): perdeu nos quatro períodos em que foi testado, sem ajuste.

## Calcular a sua operação

A página do ouro (`#/b3/ouro`) tem uma calculadora para ouro, prata, petróleo e os pares de moedas: escolha o ativo, a conta, o stop e o risco em
reais. No ouro e na prata o stop é em dólares por onça; no petróleo, por barril. Ela mostra o tamanho em lotes,
a perda no stop já com custo, quanto do stop o custo leva e a margem presa.

| Ativo (nome na XM) | Um lote | Custo na Standard | Custo na Ultra Low | Alavancagem máxima |
|---|---|---|---|---|
| Ouro (GOLD) | 100 onças | US$ 0,65 | US$ 0,36 | 1:1000 |
| Prata (SILVER) | 5.000 onças | US$ 0,10 | US$ 0,07 | 1:400 |
| Petróleo WTI (OILCash) | 100 barris | US$ 0,074 | US$ 0,054 | 1:200 |

O custo é por onça ou por barril: o spread médio de 29/11 a 28/12/2026 medido pela [TR-MATE](https://tr-mate.com/en/xm-spread/) (US$ 0,080 e
US$ 0,050 na prata, US$ 0,054 e US$ 0,034 no petróleo), mais uma pequena folga. A alavancagem máxima vem de
[TLG](https://tlg.co.jp/kaigaifx/xm-leverage/) e [FXFan](https://fxfan.club/en/xm_margin/); vale a menor entre ela e a da conta. Com mais de
US$ 40 mil na conta, a XM reduz a dos metais. Nenhuma abelha opera prata ou petróleo: não há regra testada para eles.

## Diferenças para a sua corretora

O preço da OKX fica em média a US$ 4 do ouro à vista, e os dois se movem quase juntos (correlação de 0,98). Perto de um número redondo, um
pode passar e o outro não. O spread muda com a conta: na Ultra Low da XM ele fica perto de US$ 0,26, menos da metade da Standard. A taxa
de virada do dia não entra, porque ninguém fica posicionado de um dia para o outro.
