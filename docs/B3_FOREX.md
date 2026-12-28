# Equipe forex

Duas abelhas, **Elástica** e **Bumerangue**, acompanham dez pares de moedas ao vivo e operam com dinheiro fictício. Elas têm conta separada
do time do mini índice, do mini dólar e do ouro. A página delas é `#/b3/forex`; o resumo fica no fim da aba **Início**.
**Nada aqui envia ordens.**

Não é preciso instalar nem contratar nada: com o Beebots B3 aberto e internet, o programa lê os preços públicos do Yahoo e o spread público
da Swissquote. Ele não usa conta nem senha de corretora. O programa só vê sinais enquanto está aberto; o que perdeu aparece como
"atrasado" e não entra na conta.

Pares: EUR/USD, GBP/USD, USD/JPY, AUD/USD, USD/CAD, USD/CHF, NZD/USD, EUR/JPY, GBP/JPY e EUR/GBP.

## O que elas fazem

A ideia das duas é a mesma: **na noite calma de Nova York, um par que esticou demais costuma devolver parte do caminho**. Elas entram contra
o movimento.

| | Elástica | Bumerangue |
|---|---|---|
| Entra quando o preço | se afasta 3 desvios da média das últimas 20 horas | anda em 4 horas mais de 2,5 vezes o normal |
| Só entra se | ontem foi um dia agitado | — |
| Horário de entrada | 19h às 2h de Nova York | 19h às 2h de Nova York |
| Stop | 35% do que o par anda num dia comum | 60% |
| Saída | stop, ou 16h45 de Nova York | stop, ou 16h45 de Nova York |

As telas e os avisos no celular mostram esses horários no fuso do computador. Não há alvo: nos testes, esperar rendeu mais. Como tudo fecha
antes da virada do dia (17h de Nova York), não há juros de um dia para o outro.

**Limites, que as abelhas nunca mudam:**

- até R$ 500 de risco por entrada, com custos. O tamanho sai do stop;
- até R$ 2.000 por dia, somando a perda e o risco aberto. Na prática, no máximo 4 operações juntas. Se o preço saltar o stop, a perda pode
  passar disso;
- ninguém entra com spread acima do dobro do comum, nem perto de notícia forte dos EUA;
- a abelha se aposenta se cair mais de 57 vezes o risco de uma entrada (Elástica) ou 45 vezes (Bumerangue). Numa sequência sorteada de 250
  operações do passado, isso acontece 1 vez em 100.

Para mudar os valores em reais, altere `LIMITS` em `src/b3/forex/agent.ts`.

## Como foram treinadas

Candles de 5 minutos dos dez pares, de 2008 a novembro de 2026: cerca de 14 milhões. Os critérios de aprovação foram escritos antes de olhar
os resultados.

1. **Operações de dias a semanas:** 1.512 versões. Nenhuma passou: o ganho some com spread e juros.
2. **Operações dentro do dia, 2008 a 2018:** cerca de 8 milhões de testes por tipo de conta, para os dez pares juntos e para cada um.
3. **Prova em 2019-2021 e 2022-2024**, com custo normal e 1,5 vez maior. Regras feitas para um par só: **0 de 24 passaram**. Regras para os dez
   pares juntos: 2 de 7. Grupos de controle, com a direção sorteada: 0 de 79.
4. **Prova final, 2025 a novembro de 2026**, olhada uma única vez: as duas lucraram, também com custo em dobro.

Resultado médio por operação, em múltiplos do risco (0,10 é ganhar R$ 10 a cada R$ 100 arriscados), já com custos:

| | 2008-18 | 2019-21 | 2022-24 | 2025-26 |
|---|---|---|---|---|
| Elástica | +0,15 (709) | +0,17 (152) | +0,10 (169) | +0,23 (126) |
| Bumerangue | +0,14 (479) | +0,09 (115) | +0,19 (168) | +0,15 (111) |

Entre parênteses, o número de operações. O primeiro período foi usado na escolha, então conta menos.

## O que esperar

Com os limites acima, em R$ 500 de risco por entrada:

| | 2008-18 | 2019-26 |
|---|---|---|
| Operações por mês | 7 | 6,5 |
| Média por dia útil | R$ 28 | R$ 43 |
| Maior queda da conta | R$ 8.500 | R$ 9.500 |
| Pior dia | −R$ 1.700 | −R$ 1.750 |
| Meses com lucro | 51% | 52% |

Olhando os 19 anos seguidos, a maior queda foi de R$ 12.500. Dois anos fecharam um pouco no prejuízo: 2018 e 2023.

**Por que ainda não está provado:**

- as duas acertam menos da metade das vezes, e poucos dias fazem boa parte do ganho. Sem os 10 melhores dias dos 19 anos, a Elástica fica com
  um terço do ganho e a Bumerangue com um quinto;
- a maior parte do ganho está na primeira hora, das 19h às 20h de Nova York. Fora dela, a Bumerangue ficou no zero a zero em 2025-26;
- a busca foi grande. Escolher entre milhões de versões sempre encontra algumas que só tiveram sorte;
- os preços antigos trazem só a compra; o spread usado é o comum de hoje, e o de cada noite antiga não é conhecido;
- o Yahoo às vezes difere do preço da corretora em alguns pips. Comparado ao preço de mercado, ele encontrou 96% dos sinais da Elástica e 84%
  dos da Bumerangue.

## O que reduz as perdas

Isto vale para qualquer operação sua em forex, não só para as abelhas:

- **Fuja do stop muito curto.** Com stop de 5% do dia comum (3 a 7 pips), o custo leva de 50% a 95% do risco. Entradas sorteadas com esse stop
  perderam em média 76% do valor arriscado; com stop de 60% do dia, 6%.
- **Não entre na virada do dia de Nova York**, às 17h. O spread do USD/CAD foi a 44 pips minutos depois, contra 2,7 no comum.
- **Conte os pares parecidos como uma aposta só.** AUD/USD e NZD/USD andam quase juntos (correlação 0,88); EUR/JPY e GBP/JPY também (0,76);
  EUR/USD e USD/CHF andam ao contrário (−0,75).
- **Limite as operações abertas.** Com no máximo 4, a maior queda de 2019-26 caiu de 41 para 19 vezes o risco, e o pior dia, de 21 para 3,5.

A **calculadora** no fim da página mostra o tamanho em lotes, a perda no stop em reais e quanto do stop o custo leva.

## Os custos usados

O programa cobra o maior entre o spread comum da conta e o do momento, mais 0,2 pip. O comum vem de comparações publicadas por terceiros em
outubro e novembro de 2026 para a XM. Os de NZD/USD, EUR/GBP e quase todos os da conta de spread baixo são estimativas. **Confira o spread da
sua conta no MetaTrader** e corrija em `src/b3/forex/pairs.ts` se for diferente.

## Se algo der errado

| Aparece | O que fazer |
|---|---|
| "Sem a cotação das moedas" | Confira a internet. O programa tenta de novo sozinho. |
| "spread largo demais" num sinal | Nada: a abelha evitou uma entrada cara. |
| "atrasado" num sinal | O programa estava fechado, ou viu o sinal mais de 3 minutos depois. |
| "Forex fechado agora" | Fim de semana, ou a pausa das 17h às 18h de Nova York. |
