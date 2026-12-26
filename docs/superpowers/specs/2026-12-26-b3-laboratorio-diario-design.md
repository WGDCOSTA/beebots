# Laboratório diário B3: testar estratégias de ações com o COTAHIST

Data: 26/12/2026 · Status: **aguardando aprovação do dono**

## 1. Objetivo
Responder, com dados oficiais e sem autoengano: **quais estratégias de ações, no gráfico diário, teriam ganhado dinheiro depois dos
custos, e quais só parecem boas por acaso?** Também permite criar estratégias novas e submetê-las às mesmas provas.

O resultado é um ranking em uma aba **Diário** da tela do Beebots B3. Nada aqui envia ordens.

**Não faz parte:** WIN, WDO e tempos de 1m a 1h (o COTAHIST não os tem; ficam no laboratório da fase 2, com dados do MT5);
venda a descoberto; opções; carteira automática; promessa de resultado.

**O que seria um fracasso:** aprovar uma estratégia que só funcionou porque testamos centenas, porque ignoramos empresas que
quebraram ou porque um dividendo apareceu como queda de preço.

## 2. O que foi verificado
| Fonte | O que entrega | Limite encontrado |
|---|---|---|
| COTAHIST (B3, download livre) | Abertura, máxima, mínima, fechamento e volume por dia, inclusive de empresas que já saíram da bolsa | Preços **sem ajuste**: BBAS3 "caiu" 50,6% em 16/04/2024 por causa do desdobramento. Avisa que houve provento, mas não o valor |
| Página de empresas da B3 | Desdobramentos, grupamentos e bonificações antigos (PETR4 desde 1994) | Dividendos **só dos últimos meses**; lista de desdobramentos incompleta (faltam os de MGLU3 em 2017 e 2019); às vezes recusa o acesso |
| Yahoo Finance (não oficial) | Dividendos desde 2005 e desdobramentos | Não tem empresas que saíram da bolsa (SMLS3) |
| Banco Central, série 12 | CDI diário | Nenhum relevante |

Consequência: **nenhuma fonte gratuita entrega dividendos antigos de empresas que saíram da bolsa.** O projeto trata isso às claras (seção 5).

## 3. Caminhos avaliados
| Caminho | Vantagem | Problema |
|---|---|---|
| A. Só Yahoo | Rápido; já ajustado | Exclui quem saiu da bolsa, o que infla os resultados; fonte não oficial |
| **B. COTAHIST + eventos cruzados (recomendado)** | Preço oficial, todas as empresas, ajuste conferido em mais de uma fonte | Mais trabalho no ajuste |
| C. Base paga | Pronta e completa | Custo mensal; dispensável enquanto B não falhar |

## 4. Como funciona
1. **Baixar.** Um arquivo por ano, de 2010 a hoje; depois, o arquivo de cada pregão, à noite. Baixar de novo não duplica nada.
2. **Ler.** Mercado à vista, lote padrão, ações e units. BDRs, ETFs, FIIs, opções e termo ficam fora.
3. **Ajustar** os preços pelos proventos (seção 5).
4. **Escolher as ações de cada época.** Em cada mês, as 100 com maior volume mediano nos 6 meses **anteriores**, e só as que
   negociaram em pelo menos 95% dos dias. Assim o teste de 2012 usa as ações que eram líquidas em 2012, e não as de hoje.
5. **Testar** (seção 6) e **mostrar** (seção 8).

Tudo em TypeScript, no motor B3 atual, com um arquivo próprio (`data/b3/diario.sqlite`). O laboratório roda em processo separado,
para não atrasar as cotações ao vivo.

## 5. Ajuste de proventos
- **Desdobramentos, grupamentos e bonificações:** aplicados quando o salto de preço no COTAHIST concorda com o fator informado pela
  B3 ou pelo Yahoo. O número de distribuição do COTAHIST, que muda a cada evento, aponta os que faltarem.
- **Dividendos e JCP:** creditados como dinheiro na data "ex"; JCP com 15% de imposto na fonte. A regra de tributação de dividendos
  será conferida ano a ano no plano.
- **Sinais** usam a série ajustada **só com o que se sabia até aquele dia**. **Compra e venda** usam o preço real do dia.
- **Evento sem valor conhecido:** o período da ação é marcado "dividendo ausente". O retorno fica menor que o real, nunca
  maior. O ranking mostra quanto do resultado vem desses períodos.
- **Salto acima de 25% sem evento conhecido:** a ação sai do teste nesse trecho e entra em uma lista de pendências visível.
- **Empresa que sai da bolsa com posição aberta:** venda no último preço negociado, com desconto de 20%.

## 6. Provas que a estratégia precisa passar
**Regras da simulação**
- Decide com o fechamento de um dia e compra na abertura do **dia seguinte**.
- Custo por operação: tarifas da B3 vigentes, corretagem zero e 0,10% de escorregamento por lado (0,20% fora das 30 mais líquidas).
  Todo resultado aparece também com o **dobro** dos custos.
- Carteira de R$ 100 mil, até 10 ações, no máximo 10% em cada; no máximo 1% do volume diário da ação. Dinheiro parado rende CDI.
- Imposto de renda em linha separada, sem contar a isenção de vendas até R$ 20 mil por mês.

**Três períodos**
| Período | Uso |
|---|---|
| 2010 a 2018 | Criar e ajustar livremente |
| 2019 a 2022 | Escolher as melhores |
| 2023 a hoje | **Cofre:** cada estratégia é testada uma única vez, e o programa registra e recusa a segunda |

**Para ser aprovada**, precisa de tudo isto:
- lucro no cofre depois dos custos, também com o dobro deles;
- ganhar do CDI **e** de comprar e segurar as mesmas ações, com queda máxima não maior que a delas;
- pelo menos 100 operações no período de escolha e 30 no cofre;
- nenhuma ação responde por mais de 25% do lucro e nenhum ano por mais de 50%;
- parâmetros vizinhos (±20%) também dão lucro;
- chance de ser sorte menor que 5%, **corrigida pelo número total de tentativas**. Cada variação testada conta, inclusive as descartadas.

É esperado que poucas ou nenhuma passem. Isso é um resultado válido.

## 7. Estratégias
**Primeira leva, 12 famílias com poucos parâmetros:** cruzamento de médias; preço acima da média de 200; rompimento de 20 e 55 dias;
momento de 6 e 12 meses; momento entre ações; IFR 2; IFR 14; bandas de Bollinger; retorno à média de 5 dias; contração de
volatilidade; volume anormal; força relativa contra o índice.

**Criar novas:** combinar blocos prontos (tendência, gatilho, filtro, saída) em um arquivo de regras, sem programar. O programa
não procura combinações sozinho nesta versão: a busca automática multiplica os falsos positivos.

O índice de comparação é uma cesta das próprias 100 ações, com pesos iguais, porque o COTAHIST não traz o Ibovespa.

## 8. Aba "Diário"
```
Diário                     dados até 23/12/2026 · 212 testes feitos · 3 pendências
Estratégia              Resultado   Ano     Queda máx.  CDI     Cofre     Situação
Momento 12 meses        +142%       +11,7%  −24%        ganha   lucro     ● Aprovada
Rompimento 55 dias      +88%        +8,2%   −31%        perde   —         ○ Reprovada: perde do CDI
(números de exemplo)
```
Ao tocar em uma linha: curva do dinheiro contra CDI e "comprar e segurar", resultado por ano, piores quedas, lista de operações e o
motivo de cada reprovação. Aprovada não significa recomendada: o passo seguinte é o acompanhamento simulado, ao vivo.

## 9. Entregas
1. **Dados:** baixar, ler e ajustar. *Aceite:* 20 ações conferidas contra o gráfico ajustado do Profit em 5 datas cada, com diferença
   de até 1%; BBAS3 sem queda falsa em 16/04/2024.
2. **Provas:** simulador e as 12 famílias. *Aceite:* sinais aleatórios são reprovados em pelo menos 95% dos casos; "comprar e segurar" no
   simulador bate com a conta feita à parte.
3. **Tela:** aba Diário e criação por blocos.

## 10. Riscos
- **A página da B3 e o Yahoo podem mudar ou bloquear o acesso.** Cópias ficam guardadas, e há importação manual por CSV.
- **2010 a hoje são poucos ciclos de mercado.** O laboratório reduz o autoengano; não o elimina.
- **Passado não garante futuro.** Nada aprovado aqui opera dinheiro real.

## 11. Decisões minhas, para você confirmar
1. Começar em 2010.
2. Carteira de R$ 100 mil com até 10 ações.
3. As 100 ações mais líquidas de cada época.
4. Usar o Yahoo para dividendos antigos, sempre cruzado com o COTAHIST.
5. Cofre de 2023 em diante, com uma única tentativa por estratégia.
