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
  operações do passado, isso acontece 1 vez em 100.

Esses valores vieram do limite de perda usado no mini índice e no mini dólar. Se o do ouro for outro, mude `LIMITS` em
`src/b3/gold/agent.ts`.

## Como foram treinadas

Usamos candles de 5 minutos do ouro de 2006 a dezembro de 2026. Os critérios de aprovação foram escritos antes de olhar os resultados.

1. **Busca**, de 2006 a 2019: 143 sinais, com filtros, stops e saídas diferentes, em 696.696 combinações. Rompimentos, médias, aberturas de
   Londres e Nova York, números redondos, faixa da Ásia e outros.
2. **Congelamento** das 12 melhores, sem poder mexer mais.
3. **Prova** em 2020-22 e em 2023 até abril de 2026: 3 das 12 lucraram nos dois períodos, também com custo em dobro.
4. **Prova final**, de maio a dezembro de 2026, olhada uma única vez: 2 das 3 lucraram. São estas duas.

Resultado médio por operação, em múltiplos do risco (0,10 é ganhar R$ 10 a cada R$ 100 arriscados), já com US$ 0,35 por onça de custos:

| | 2006-12 | 2013-19 | 2020-22 | 2023 a abr/26 | mai a dez/26 |
|---|---|---|---|---|---|
| Garimpeira | +0,21 (842) | +0,20 (675) | +0,07 (510) | +0,11 (620) | +0,14 (163) |
| Pepita | +0,19 (333) | +0,19 (285) | +0,11 (212) | +0,13 (318) | +0,21 (114) |

Entre parênteses, o número de operações. Os dois primeiros períodos foram usados na escolha, então contam menos.

**A ideia se sustenta?** Com custo em dobro, as duas ainda lucram nos cinco períodos. Dez versões vizinhas (múltiplos de US$ 5 a US$ 100, stops
maiores e menores) lucram no total. Depois de dias agitados, o ganho some. Já o número redondo em si importa menos do que parece: níveis
deslocados também lucram no total, embora em geral menos.

## O que esperar

Com esses limites e o dólar a R$ 5,50, de 2020 a dezembro de 2026:

| | Custo normal | Custo em dobro |
|---|---|---|
| Média por pregão | R$ 52 | R$ 30 |
| Dias com R$ 500 ou mais | 13% | 13% |
| Dias com perda de R$ 500 ou mais | 16% | 16% |
| Dias sem operação | 51% | 51% |
| Pior dia | −R$ 1.990 | −R$ 1.988 |
| Maior queda da conta | R$ 25 mil | R$ 38 mil |

- **Está longe da meta de R$ 500 por dia.** Dobrar o risco dobra a média (R$ 103) e leva a queda a R$ 44 mil.
- 2023 fechou no prejuízo. Três quartos do ganho vieram de 2025 e 2026.
- A Garimpeira acerta 1 em cada 3 operações e já perdeu 18 seguidas. A Pepita acerta quase metade.
- Entre 2020 e 2026 a Garimpeira caiu 67 vezes o risco, mais do que o limite de aposentadoria. Ela pode parar mesmo com a regra boa.
- Os resultados de cada período novo, sozinhos, ainda podem ser sorte. **É promissor, não provado.**

## O que não funcionou

- **Aprender sozinha trocando de regra.** Simulamos um agente que, a cada ano, escolhia as 6 melhores regras dos anos anteriores. De 2020 em
  diante perdeu 57 vezes o risco, e com custo em dobro perdeu 387 desde 2010. Por isso as regras são fixas: a abelha mede a si mesma e se
  aposenta, mas não troca de regra.
- **Seguir a manhã às 8h de Nova York**, a terceira das 12: lucrou de 2020 a abril de 2026, mas perdeu na prova final (17 operações).
- **O motor de rompimento de ouro que já existia no projeto** (`pnpm gold`): perdeu nos quatro períodos em que foi testado, sem ajuste.

## Diferenças para a sua corretora

O preço da OKX fica em média a US$ 4 do ouro à vista, e os dois se movem quase juntos (correlação de 0,98). Perto de um número redondo, um
pode passar e o outro não. Custos também mudam: com spread de US$ 0,60 em vez de US$ 0,25, a conta fica perto da coluna "custo em dobro". A taxa
de virada do dia não entra, porque ninguém fica posicionado de um dia para o outro.
