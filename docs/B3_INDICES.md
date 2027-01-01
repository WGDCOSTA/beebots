# EUA e índices

Uma abelha, **Trampolim**, acompanha o S&P 500, o Nasdaq 100 e o Nikkei 225 e opera com dinheiro fictício, em conta separada das outras. O painel
é `#/admin/indices`, no **Painel geral**. Ele também mostra as bolsas do mundo, só para consulta. **Nada aqui envia ordens.**

Não é preciso instalar nem contratar nada: com o Beebots B3 aberto e internet, o programa lê os preços públicos dos futuros no Yahoo, com cerca de
10 minutos de atraso. Para operações que duram dias, isso pesa pouco.

## O que ela faz

A ideia: **depois de uma queda forte de poucos dias, um índice que vinha subindo costuma voltar um pouco**.

| | Regra |
|---|---|
| Compra | o dia fechou acima da média de 200 dias, e o IFR de 2 dias está abaixo de 20 |
| Vende | o contrário: abaixo da média de 200 dias, com o IFR de 2 dias acima de 80 |
| Quando entra | depois do fechamento de Nova York (18h de lá) até as 9h30 do dia seguinte |
| Stop | 3 vezes o que o índice anda num dia comum |
| Saída | na abertura depois que o preço cruza a média de 5 dias; ou depois de 10 dias; ou no stop |

**Limites:** os mesmos do Painel geral, de início R$ 500 por entrada, com custos, e R$ 2.000 por dia. Uma operação por índice de cada vez. Ela espera
passar as notícias fortes dos EUA, e se aposenta se cair mais de 14 vezes o risco de uma entrada, o que 250 operações sorteadas do passado
fazem 1 vez em 100. Se o índice abrir além do stop, a perda pode passar de R$ 500.

O programa só vê sinais enquanto está aberto. Se você abrir depois das 9h30 de Nova York, o sinal aparece como "atrasado" e não entra na conta.

## Como foi treinada

Os critérios foram escritos antes de olhar os resultados.

1. **Operações dentro do dia**, em oito bolsas, de 2011 a 2018: 7,8 milhões de testes. 22 de 60 regras passaram em 2019-21 e 2022-24, e 5 dessas
   em 2025-26. Com a direção sorteada, passaram 15 a 18, e depois 5 ou 6: **igual à sorte. Nenhuma entrou.**
2. **Operações de alguns dias:** sobrou só esta regra. As que seguem a tendência perderam para uma compra feita em dia sorteado.
3. **Prova extra:** 2001 a 2010 nos futuros, anos que a busca não viu. Ganhou +0,040 por operação (507 operações), mais do que 98% das entradas sorteadas.

Resultado médio por operação, em múltiplos do risco (0,05 é ganhar R$ 5 a cada R$ 100 arriscados), já com custos e juros:

| | 2001-10 | 2011-18 | 2019-21 | 2022-24 | 2025-26 |
|---|---|---|---|---|---|
| Futuros (Yahoo) | +0,040 | +0,032 | +0,048 | +0,029 | +0,027 |
| Índice da corretora (HistData) | — | +0,049 | +0,026 | +0,052 | +0,051 |

## O que esperar

De 2001 a 2026, com R$ 500 por entrada: 56 operações por ano, 66% com lucro, cerca de 3 dias e meio cada uma, **R$ 18 de média por operação, ou perto de
R$ 1.000 por ano**. A maior queda foi de R$ 4.900 e o pior dia, de −R$ 1.500. É um ganho pequeno: serve para treinar, não para a meta diária.

**Por que ainda não está provado:**

- o ganho é menor do que o susto: a pior queda levou quase cinco anos de ganho médio;
- nove anos fecharam no prejuízo: 2006, 2007, 2010, 2011, 2012, 2018, 2020, 2023 e 2026;
- o ganho veio do S&P 500 e do Nasdaq. O Nikkei ficou perto de zero, e as vendas também;
- em 2019-21 ela não foi melhor do que entradas sorteadas nos preços da corretora;
- ela foi escolhida entre muitas regras, e escolher sempre traz um pouco de sorte;
- a busca foi feita duas vezes. Na primeira, o relógio dos preços estava uma hora errado no verão, e os anos de prova já tinham sido vistos quando ela foi refeita.
  Só 2001-2010 é prova limpa.

## Os custos usados

| | Spread e derrapagem | Fonte |
|---|---|---|
| S&P 500 | 1,1 ponto | 0,8 em [Kaigai FX Academy](https://kaigaifx-academy.jp/xm/spread/) |
| Nasdaq 100 | 4 pontos | 2,98 em [TR-MATE](https://tr-mate.com/en/xm-spread/), de 29/11 a 28/12/2026 |
| Nikkei 225 | 11 pontos | 8,2 em Kaigai FX Academy |

Os juros de deixar uma compra aberta foram estimados em 6,2% ao ano, cobrados por noite; vendas não pagam nem recebem. A corretora não publica esse
valor. Um contrato aqui vale 1 dólar por ponto, ou 1 iene no Nikkei. **Confira no MetaTrader**, em *Especificação* de cada símbolo, o valor do ponto, o menor
lote e o swap: se o menor lote for grande demais, uma entrada de R$ 500 não cabe. Para corrigir, altere `src/b3/indices/markets.ts`.

Nas primeiras horas de cada sessão, o Yahoo troca os números do dia que acabou de fechar pelos da sessão nova. Por isso o programa refaz o último dia a partir
dos candles de 5 minutos; se eles não chegarem, a abelha espera.

O futuro troca de contrato a cada três meses, com um pequeno salto no preço do Yahoo. Nesses dias, a média e o resultado podem diferir um pouco dos da
corretora.

## Se algo der errado

| Aparece | O que fazer |
|---|---|
| "Sem a cotação dos índices" | Confira a internet. O programa tenta de novo sozinho. |
| "atrasado" num sinal | O programa abriu depois das 9h30 de Nova York. |
| "stop grande demais para o limite" | O índice anda muito, e nem o menor tamanho cabe no limite. |
| "sem dados" numa saída | O programa ficou quase dois meses fechado com a operação aberta. Ela não entra na conta. |
| "Índices fechados agora" | Fim de semana, ou a pausa das 17h às 18h de Nova York. |
