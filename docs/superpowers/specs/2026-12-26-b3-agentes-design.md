# Beebots B3: painel de sinais e agentes para mini índice, mini dólar e ações

Data: 26/12/2026. Situação: **aprovado; em planejamento da fase 1**. Nada foi programado.
O dono já escolheu o MT5 como fonte de dados e o painel de sinais antes dos agentes.

## 1. O que é e por quê

Uma versão do beebots para a bolsa brasileira, em duas partes:
1. **Painel de sinais:** 30 estratégias mostram compra, venda ou fora, em tempo real, em 1m, 5m, 15m, 30m e 1h. Não opera.
2. **Agentes simulados:** depois, três agentes usam as melhores estratégias do painel para operar com **dinheiro fictício**.

O dono opera manualmente no Profit Pro pela Clear. Nosso entendimento, a corrigir se estiver errado: o painel serve de apoio
a essas operações, e os agentes servem para descobrir se há algum valor em automatizar antes de sequer discutir dinheiro real.

**Objetivos**
- Cotações reais e ao vivo de WIN, WDO e cinco ações, pelo MetaTrader 5 da Clear.
- Ver num só lugar o que 30 estratégias indicam em cinco tempos, com o histórico de resultado de cada uma.
- Para cada sinal ou decisão: motivo, preço, stop e resultado, em português, reais e horário de Brasília.
- Resultado simulado pessimista, já com custos, para não iludir.
- Testar cada estratégia no histórico da B3 e mostrar o resultado no painel, bom ou ruim.

**Fora do escopo**
- Enviar ordens à Clear, ao Profit ou ao MT5. Não haverá código para isso, nem opção desligada.
- Opções, contratos cheios, FIIs, aluguel de ações e posições de um dia para o outro.
- Warren, Arena, Farmer, retratos e gamificação. Cálculo de imposto ou DARF.
- Acesso público ou por outras pessoas. Divulgar cotações ou recomendações a terceiros pode exigir licença ou registro.
- Aviso no celular ou por mensagem para cada sinal.

**O que seria um fracasso, mesmo funcionando**
- Lucro simulado que não existiria na vida real (preço bom demais, custo esquecido, dado futuro no teste).
- Mostrar sinal ou operar com cotação parada sem ninguém perceber.
- Um sinal confirmado sumir ou mudar depois, ou "20 de 30 em compra" parecer uma certeza que não existe.
- A versão de cripto mudar de comportamento por causa desta.

## 2. Como fica para quem usa

1. No Windows, abrir o MT5 conectado à Clear e iniciar o Beebots B3.
2. Abrir o painel no navegador do mesmo computador e entrar com a senha.
3. Acompanhar os sinais. Mais tarde, na mesma página, aparecem também os agentes.

## 3. Painel de sinais

```
 BEEBOTS B3    Pregão aberto · fecha em 3h12    Dados: ao vivo (0,8 s)
 [WIN] [WDO] [PETR4] [VALE3] [ITUB4] [BBDC4] [BBAS3]        [Som: desligado]
 ---------------------------------------------------------------------------
 TENDÊNCIA                    1m       5m       15m      30m      1h
 Cruzamento de médias         ▲ C ·    ▲ C +    ▲ C ·    fora     ▼ V −
 Supertrend                   ▼ V −    ▲ C NOVO ▲ C +    ▲ C ·    ▼ V ·
 VOLTA À MÉDIA
 Bandas de Bollinger          fora     ▼ V ·    fora     fora     fora
 ... 30 linhas, agrupadas em 5 famílias
 ---------------------------------------------------------------------------
 POR FAMÍLIA (5m)   Tendência 5C 1V 1F · Rompimento 2C 0V 3F · ...
 + positivo no histórico    − negativo no histórico    · sem prova suficiente
```
Os valores acima são só ilustração.

### O que cada célula mostra
- **▲ C** (compra), **▼ V** (venda) ou **fora**. É a posição que a estratégia teria agora, não uma ordem.
- **NOVO** até o fechamento do candle seguinte ao do sinal.
- **Confirmado** só com candle fechado. Depois disso o sinal não muda: fica gravado com hora e preço.
- **Prévia**, tracejada, enquanto o candle se forma. Só no ativo aberto na tela, a cada 5 s; não toca som nem entra em estatística.
- **Cinza**, sem seta, se a cotação estiver parada ou faltar histórico para os indicadores.
- Filtros por família, tempo, direção e resultado.

### Ao clicar
Hora e preço do sinal, motivo com os números usados, stop sugerido (o da estratégia ou, se não tiver, 1,5 ATR), gráfico com os
últimos sinais e resultado no histórico e ao vivo: quantidade, acerto, média por operação após custos em pontos e em reais por
contrato, e fator de lucro. O acerto nunca aparece sozinho, pois se pode acertar muito e perder dinheiro.

### Resumo
Contagem por família e por tempo, **sem um voto único de compra ou venda**. Muitas estratégias usam contas parecidas e
concordam por construção; somá-las daria uma falsa certeza.

### Destaque e som
Só para sinais confirmados. O destaque visual vem ligado e o som, desligado. O dono escolhe ativos, tempos e estratégias que
tocam. Sinais do mesmo instante tocam uma vez só. O painel precisa estar aberto no navegador.

### As 30 estratégias

| Família | Estratégias |
|---|---|
| Tendência (7) | `sma_cross`, `ema_cross`, `triple_ema`, `macd_trend`, `supertrend`, `ft_adx_di_trend`, `bt_close_sma`* |
| Rompimento (5) | `donchian_turtle`, `bollinger_breakout`, `keltner_breakout`, `williams_vol_breakout`†, **rompimento da abertura** |
| Momento (4) | `roc_momentum`, `rsi_momentum`, `macd_zero_cross`, `ft_ema_volume_momentum`* |
| Volta à média (9) | `rsi_reversion`, `bollinger_reversion`, `zscore_reversion`, `stoch_reversion`, `connors_rsi2`, `ft_cci_reversal`, `ft_bb_rsi`*, `ft_mfi_volume`*, **volta à VWAP** |
| Mistas (5) | `trend_pullback`, `squeeze_breakout`, `supertrend_rsi`, `volatility_regime_trend`*, **recuo na VWAP** |

- Sem marca: 21 que já existem e já compram e vendem.
- \* 5 que hoje **só compram**; ganham a venda como espelho exato da compra.
- † Adaptada para usar o pregão anterior: a versão atual pula as segundas-feiras.
- **Negrito:** 3 novas, próprias para pregão com hora de abertura:
  - *Rompimento da abertura:* fecha fora da faixa dos primeiros 30 min, com volume acima da média de 20 candles; uma vez por dia
    por lado; sai se fechar de volta no meio da faixa. Não existe em 1h.
  - *Recuo na VWAP:* preço acima da VWAP e média de 9 acima da de 21; recuo até a de 21 e fechamento de volta acima da de 9; sai ao
    fechar do outro lado da VWAP. A venda é o espelho.
  - *Volta à VWAP:* ADX(14) abaixo de 20, preço a mais de 2 desvios (20 candles) abaixo da VWAP e RSI(14) abaixo de 30; sai na VWAP. A venda é
    o espelho.
- Ficam de fora comprar e segurar, `bt_sma_cross`, `golden_cross`, `bt_macd_atr`, `turtle_system2` e `ft_willr_stoch`, por serem referência ou quase repetidas.

Os parâmetros são os clássicos, **fixos e iguais em todos os ativos e tempos**, para não procurar números que só funcionaram no
passado. Limites em porcentagem, calibrados para cripto (alvos, stops e o `roc_momentum`), são trocados por múltiplos do ATR. A
versão B3 tem suas próprias definições; as estratégias de cripto não são alteradas.

### Regras do pregão
- Toda estratégia começa o dia em "fora" e volta a "fora" 15 min antes do fechamento. Os indicadores aproveitam dias anteriores;
  VWAP e faixa de abertura recomeçam a cada dia.
- Candles de 5m a 1h seguem o relógio (9h, 10h...). O último candle do dia, se incompleto, não gera sinal.
- A 1h gera poucos sinais e, em média, só aparece bem depois da abertura.

### Emenda de contratos
WIN e WDO vencem, e o contrato novo não tem candles suficientes para uma média de 200 em 1h (cerca de 21 pregões). Os
indicadores usam uma série emendada: os candles antigos são deslocados pela diferença entre os dois contratos no fechamento do
último pregão antes da troca. Preço, stop e resultado exibidos são sempre os do contrato vigente. Na troca, os indicadores são
recalculados, mas sinais já gravados não mudam.

## 4. Agentes simulados

| | Índice | Dólar | Ações |
|---|---|---|---|
| Ativos | WIN, contrato vigente | WDO, contrato vigente | PETR4, VALE3, ITUB4, BBDC4, BBAS3 |
| Capital fictício | R$ 100 mil | R$ 100 mil | R$ 100 mil |
| Posições ao mesmo tempo | 1 | 1 | 1 |
| Quantidade mínima | 1 contrato | 1 contrato | lote de 100 |
| Valor do ponto | R$ 0,20 | R$ 10,00 | R$ 1,00 por ação |
| Variação mínima | 5 pontos | 0,5 ponto | R$ 0,01 |

Todos podem comprar ou vender e **todos zeram no mesmo dia**. Para as ações isso é decisão nossa: evita simular mal
dividendos, desdobramentos e aluguel.

### Quais sinais eles usam
Ao fim da fase 2B, cada agente recebe até 5 combinações de estratégia e tempo com selo **positivo**, de 5m a 1h, com no máximo
2 por família. O dono confirma a lista. Se houver menos de 3 positivas, a lista é completada até 3 com as melhores sem prova
suficiente, que operam com **metade do risco** e o selo **em teste**. Combinações negativas nunca entram. O painel separa os resultados dos dois grupos.

### Como decidem
1. Um sinal da lista é confirmado no fechamento do candle. Sem sinal novo, o agente espera e a IA não é consultada.
2. A **IA** (Jev, como hoje) escolhe entre os sinais novos ou `ESPERAR`, com um nível de confiança. Ela não pode criar uma
   operação fora da lista.
3. O **código de risco** aprova, reduz ou veta. A decisão é gravada antes de ser executada.
4. A simulação executa. A saída segue a regra da própria estratégia, o stop ou a zeragem.

O stop e os limites são verificados a cada cotação, sem esperar o candle nem a IA. Se a IA falhar ou atingir o limite de gasto,
não há novas entradas, mas as saídas continuam.

### Textos
O motivo de cada sinal e decisão é montado pelo código a partir dos números usados; assim ele nunca inventa uma justificativa.
Além disso, cada agente publica uma análise escrita por IA antes da abertura e outra após o fechamento (OpenAI ou Claude,
opcional: sem chave, só essa parte some). Essas análises não influenciam as operações.

## 5. Regras de risco dos agentes

| Regra | Valor inicial |
|---|---|
| Risco por operação (até o stop, com custos) | 0,5% do capital (R$ 500) |
| Exposição máxima | 2x o capital |
| Perda no dia, com posição aberta incluída | 1,5% (R$ 1.500): zera e para até o dia seguinte |
| Operações por dia | 6 por agente |
| Pausa após um stop | 15 min |
| Últimas entradas | até 45 min antes do fechamento |
| Zeragem obrigatória | 15 min antes do fechamento |
| Fim do experimento do agente | capital abaixo de 80% do inicial: para até o dono reiniciar |

Quantidade = o menor valor permitido entre risco e exposição, arredondado **para baixo**. Se der menos que o mínimo, não
opera e explica por quê. Exemplo: com WDO a 5.500, um contrato equivale a R$ 55 mil; 2x o capital permite 3
contratos, mesmo que o risco permitisse 5. Valores ficam em configuração; mudar um deles grava a data no histórico.

## 6. Simulação das operações

Vale para os agentes e, sem o livro de ofertas, para medir os sinais.

- Compra no preço de venda e vende no preço de compra, com mais 1 variação mínima contra o agente.
- Stop executa no pior valor entre o stop e o mercado, também com 1 variação contra.
- Saída por alvo só executa quando o preço o **ultrapassa** em 1 variação; tocar não basta.
- Livro sem compra ou venda válida, leilão ou cotação velha: não executa.
- Custos iniciais por ponta: WIN R$ 0,25 por contrato, WDO R$ 1,20 por contrato, ações 0,023% do valor. Corretagem
  zero. São estimativas de fontes secundárias; **conferir numa nota de corretagem antes da fase 2B**.
- Resultado exibido antes do imposto, com esse aviso no painel.

## 7. Dados e arquitetura

```
 Windows (um só computador)
 ┌──────────────┐    ┌──────────────────┐  HTTP local  ┌─────────────────────────┐
 │ MT5 da Clear │ →  │ Leitor (Python)  │ ───────────→ │ Beebots B3 (Node)       │ → painel
 └──────────────┘    │ só consulta      │  com token   │ sinais, agentes, risco  │   localhost
                     └──────────────────┘              │ SQLite próprio           │
                                                       └─────────────────────────┘
```

Tudo roda no mesmo computador, acessível só nele. Isso dispensa servidor e mantém as cotações da B3 em uso próprio. O leitor
**envia** os dados; se um dia os agentes forem para um servidor, muda o endereço e passa a ser exigido HTTPS, sem reescrever.

### Leitor (`collector/b3-mt5/`)
- Python com o pacote oficial `MetaTrader5`, que só funciona no Windows.
- A cada 1 s envia compra, venda, último, volume e hora dos ativos; a cada minuto, os candles M1 fechados. Ao iniciar ou
  reconectar, completa os minutos que faltaram. Os candles de 5m a 1h são montados pelo motor.
- **Contrato vigente:** antes da abertura, escolhe entre os contratos não vencidos (`WIN`/`WDO` + letra do mês + ano) o de
  maior volume no pregão anterior. Não troca durante o dia. Como ninguém dorme posicionado, não há posição para rolar.
  O histórico vem dos contratos vencidos, emendados como na seção 3. Se a Clear não os fornecer, usa a série contínua do MT5
  (`WIN$` e similares), só para histórico; há relatos de que ela não traz compra e venda.
- **Relógio:** o MT5 informa a hora do servidor da corretora como se fosse UTC. O leitor converte a partir do fuso
  configurado (padrão `America/Sao_Paulo`) e, com o mercado aberto, compara com o relógio do computador. Diferença acima
  de 30 s: avisa e bloqueia entradas.
- **Somente leitura:** não usa nenhuma função de ordem, e um teste automático falha se alguma aparecer. O botão "Algo
  Trading" do MT5 fica desligado. O login é feito no próprio MT5; o Beebots nunca pede nem guarda a senha da Clear.

### Cálculo dos sinais
São 30 estratégias × 5 tempos × 7 ativos: 1.050 combinações (menos o rompimento da abertura em 1h). O motor recalcula só o tempo
cujo candle fechou, uma vez, a partir da série gravada; assim, reiniciar produz o mesmo resultado. Meta: sinais na tela em até 3 s
após o fechamento do candle, inclusive às horas cheias, quando os cinco tempos fecham juntos.

### Contrato entre leitor e motor
`POST /b3/ingest`, com token gerado na instalação. Mensagens com versão, número de sequência e um dos tipos:
`instruments` (símbolo, valor do ponto, variação e lote mínimos, vencimento), `quotes`, `bars_m1`, `status`. Horários em UTC,
em milissegundos. Mensagem repetida não duplica dado. Trocar para ProfitDLL ou Cedro significa escrever outro leitor com
este mesmo contrato.

### Motor (`src/b3/`)
Processo próprio, como a Arena já é hoje, com banco próprio (`data/b3/b3.sqlite`).

| Parte | Responsabilidade |
|---|---|
| `main.ts`, `config.ts` | Início e configurações `B3_*` |
| `types.ts`, `store.ts` | Tipos em reais e pontos; gravação e retenção |
| `ingest.ts`, `market.ts` | Validar e receber dados; cotações, candles e idade do dado |
| `calendar.ts` | Pregões, feriados e horários por data e por tipo de ativo |
| `strategies.ts` | As 30 estratégias, funções puras usadas **pelo teste e ao vivo** |
| `signals.ts` | Calcular a cada fechamento, gravar sinais confirmados, prévia, resumo e resultado ao vivo |
| `decider.ts` | Pergunta à IA e limite de gasto |
| `risk.ts`, `sim.ts` | Regras da seção 5; execução da seção 6 |
| `runner.ts` | Ciclo dos três agentes e recuperação após queda |
| `lab.ts` | Teste histórico |
| `server.ts` | Painel, login e eventos ao vivo |

**Reaproveitado sem alterar:** cliente da IA (`src/jev.ts`, `src/brains/llm.ts`), indicadores (`src/lab/series.ts`), tipo e
linguagem das estratégias (`src/lab/skills/`), agrupamento de candles (`src/lab/resample.ts`), fusos (`src/lab/gold/time.ts`), senha (`src/gate.ts`), alertas, registros e ocultação de chaves.
**Não reaproveitado:** simulador do laboratório, motor, risco e livro-caixa de cripto, presos a dólar, *funding*, dia UTC e regras que forçam entrada.

### Painel
Página própria no projeto `dashboard/` (rota `#/b3`), só em português, servida pelo motor B3. **Leitura também exige
senha**, ao contrário do painel atual: login cria um cookie de sessão (`HttpOnly`, `SameSite=Strict`, 12 h). Por padrão
escuta só em `127.0.0.1`. Ações do dono: escolher filtros e sons; na
fase 3, pausar e retomar entradas, zerar um agente e reiniciar seu capital.

### Calendário
Um arquivo de dados com feriados, dias especiais e horários válidos por intervalo de datas, com a fonte e a data de cada
regra. Referência a conferir na fase 1: WIN 9h–18h25, WDO 9h–18h30, ações 10h–17h55; Quarta-feira de Cinzas, 10/02/2027,
abre às 13h. A B3 muda horários quando muda o horário de verão nos EUA. Data sem regra: não opera e avisa com 15 dias de antecedência.

## 8. Resultado no histórico

Cada combinação de estratégia, tempo e ativo é medida com 1 contrato (ou 100 ações), nos mesmos candles e com o mesmo código do painel:
- Entra na abertura do candle seguinte ao sinal; sai pela regra, pelo stop ou na zeragem. Os custos são os da seção 6.
- Dentro de um candle M1, se stop e saída couberem, vale o stop.
- Mínimo de 12 meses. A profundidade que a Clear oferece é **desconhecida** e será medida na fase 1. Pode ser pequena no M1.

| Selo | Exige |
|---|---|
| **+ Positivo** | Ao menos 100 operações; lucro após custos na primeira **e** na segunda metade do período; fator de lucro de 1,15 ou mais; ainda positivo com o dobro da perda de execução; e resultado significativo após corrigir pela quantidade de combinações testadas (até 10% de falsos positivos esperados) |
| **− Negativo** | Ao menos 100 operações e prejuízo após custos |
| **· Sem prova** | Todo o resto, inclusive histórico curto |

A correção é necessária porque, entre cerca de 1.050 tentativas, dezenas pareceriam boas por pura sorte. O resultado é recalculado todo mês.
O desempenho ao vivo desde o início fica ao lado, nunca misturado ao histórico.

É esperado que poucas combinações, talvez nenhuma, recebam o selo positivo, principalmente em 1m, onde os custos pesam mais. Isso é um
resultado útil, e o painel o mostrará sem maquiagem.

## 9. Quando algo dá errado

| Situação | O que acontece |
|---|---|
| Cotação sem atualização por 10 s (WIN/WDO) ou 60 s (ações) no pregão | Selo vermelho, células cinza, nenhum sinal novo ou entrada |
| Queda do painel ou do leitor | Ao voltar, busca os candles que faltaram e grava os sinais perdidos como "atrasados", sem som |
| Queda com posição aberta | Ao voltar, o motor percorre os candles M1 perdidos e aplica stop, alvo ou zeragem no ponto em que teriam ocorrido, no pior caso |
| Esses candles não existem | Fecha no primeiro preço válido e marca a operação como "estimada", fora das estatísticas |
| Computador desligado no fechamento | Mesma recuperação, na próxima abertura |
| Candle ou cotação absurda (fora do limite do dia, zero, hora futura) | Descartado e registrado |
| IA fora do ar ou limite de US$ 2/dia | Sinais continuam normais; agentes sem entradas; proteção continua |
| Erro no banco | Não opera nem confirma sinais, porque nada vale sem registro |

Alertas usam o endereço de avisos que o projeto já aceita, se configurado, e aparecem no painel.

## 10. Etapas

Cada etapa tem seu próprio plano e só começa quando a anterior for aceita.

**Fase 1 — Dados.** Leitor, recebimento, calendário e uma tela simples de cotações.
Aceite, em 3 pregões: atraso mediano abaixo de 2 s; 99% dos candles M1 iguais aos exportados do Profit, com tolerância de 1
variação; reconexão sem buracos; contrato vigente correto; relatório de quanto histórico existe.

**Fase 2A — Painel de sinais ao vivo.** As 30 estratégias nos cinco tempos, detalhes, filtros e som. Todas marcadas "sem prova".
Aceite, em 3 pregões: sinais em até 3 s após o fechamento; nenhum sinal confirmado muda; ao reiniciar, o painel volta igual;
valores de 5 indicadores conferem com o Profit em 20 candles sorteados.

**Fase 2B — Resultado no histórico.** Medição, selos e detalhe por combinação.
Aceite: testes provam que não há uso de dado futuro, que ao vivo e histórico geram os mesmos sinais e que os custos batem com uma nota real.
Até aqui, os sinais não devem ser vistos como recomendação: ninguém sabe ainda se funcionam na B3.

**Fase 3 — Agentes simulados.** Lista confirmada pelo dono, decisão com IA, risco e recuperação.
Aceite: 5 pregões sem intervenção, nenhuma posição após o fechamento e soma das operações igual ao saldo, ao centavo.

**Fase 4 — Observação.** 40 pregões sem mudar regras. No fim, comparar cada agente com não operar e com os mesmos sinais sem
IA. Só então decidir se continua, muda ou para.

**Testes automáticos:** estratégias, risco, execução, calendário, relógio e recuperação com dados gravados, sem MT5 nem
rede. O leitor é testado com um MT5 falso. A suíte de cripto continua passando sem alterações.

## 11. Caminhos considerados

| Caminho | A favor | Contra |
|---|---|---|
| **Processo B3 separado, reaproveitando módulos (escolhido)** | Não arrisca a versão de cripto; regras e moeda próprias; segue o modelo da Arena | Painel e ciclo dos agentes são novos |
| Adaptar o motor atual | Aproveita o painel e os agentes prontos | Dólar, *funding*, dia UTC e entrada forçada espalhados por todo o motor; alto risco de quebrar cripto |
| Projeto novo só em Python | Um programa só, perto do MT5 | Refaz IA, segurança, laboratório e painel |

Ordem: **painel antes dos agentes, escolhido pelo dono**. Ele fica útil mais cedo, e seus resultados definem o que os agentes usam.
A alternativa era terminar no painel, sem agentes; isso continua possível ao fim da fase 2B.

Fonte de dados: **MT5 pela Clear, escolhido pelo dono**. Alternativas: ProfitDLL e Cedro, pagas ou de custo não confirmado.

## 12. A confirmar pelo dono

Para começar a fase 1:
1. MT5 ativo na Clear, com WIN, WDO e as cinco ações ao vivo, além do custo e da regra de isenção.
2. Um computador com Windows que possa ficar ligado das 8h45 às 18h45 nos pregões.

Antes da fase 2B: uma nota de corretagem recente, só com os custos e **sem dados pessoais**.
Antes da fase 3: chave da Jev; opcionalmente, da OpenAI ou do Claude para as análises escritas.

## 13. Decisões deixadas para quem programar

Formato interno das tabelas, detalhes visuais do painel, biblioteca de gráfico (preferir a já usada), nomes em português das
estratégias, método estatístico da correção (sugestão: Benjamini-Hochberg) e inicialização no Windows por um único atalho.

## Fontes

Informações externas vieram de resultados de busca e precisam da conferência indicada no texto.
- [Plataformas da Clear](https://corretora.clear.com.br/plataformas/)
- [Horário do mini índice e mini dólar](https://kitdotrader.site/horario-mini-indice-mini-dolar-b3/) e [mudança de novembro de 2026](https://www.infomoney.com.br/mercados/b3-amplia-horario-de-funcionamento-3-novembro-2026-entenda/)
- [Feriados da B3 em 2027](https://rankia.com.br/feriados-b3/)
- [Custos de minicontratos](https://atomeducacional.com.br/atom-noticias/taxa-b3-mini-indice-mini-dolar-emolumentos-quanto-custa-por-contrato-tabela-mes/) e [emolumentos de ações](https://blog.nelogica.com.br/emolumentos/)
- [Hora do servidor no MT5](https://www.mql5.com/en/forum/517653) e [séries contínuas sem compra e venda](https://www.mql5.com/pt/forum/273884)

## Adendo (26/12/2026): ProfitDLL como fonte alternativa
O dono pediu o leitor da ProfitDLL além do MT5. É outra fonte para o mesmo leitor e o mesmo formato de mensagens; motor e tela
não mudam. Usa só o modo Market Data, sem declarar funções de ordem. A senha da Nelogica é digitada na janela do leitor a cada
abertura e não é gravada; a regra de nunca pedir a senha da Clear continua valendo. O servidor limita o histórico a 30 dias,
então a DLL não substitui o MT5 para os 12 meses de candles. Guia: [docs/B3_PROFITDLL.md](../../B3_PROFITDLL.md).
