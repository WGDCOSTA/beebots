# Beebots B3: agentes para mini índice, mini dólar e ações

Data: 26/12/2026. Situação: **aguardando aprovação**. Nada foi programado.

## 1. O que é e por quê

Uma versão do beebots para a bolsa brasileira. Três agentes acompanham o pregão com dados reais, dizem o que estão
vendo, decidem comprar, vender ou esperar, e operam com **dinheiro fictício**. O dono hoje opera manualmente no
Profit Pro pela Clear; o objetivo (entendimento nosso, a corrigir se estiver errado) é descobrir se os agentes têm
algum valor antes de sequer discutir dinheiro real.

**Objetivos**
- Cotações reais e ao vivo de WIN, WDO e cinco ações, pelo MetaTrader 5 da Clear.
- Para cada decisão: leitura do mercado, ação, motivo, stop e resultado, em português, reais e horário de Brasília.
- Resultado simulado pessimista, já com custos, para não iludir.
- Testar cada estratégia no histórico da B3 e mostrar o veredito no painel.

**Fora do escopo**
- Enviar ordens à Clear, ao Profit ou ao MT5. Não haverá código para isso, nem opção desligada.
- Opções, contratos cheios, FIIs, aluguel de ações e posições de um dia para o outro.
- Warren, Arena, Farmer, retratos e gamificação. Cálculo de imposto ou DARF.
- Acesso público ou por outras pessoas.

**O que seria um fracasso, mesmo funcionando**
- Lucro simulado que não existiria na vida real (preço bom demais, custo esquecido, dado futuro no teste).
- O agente operar com cotação parada sem ninguém perceber.
- A versão de cripto mudar de comportamento por causa desta.

## 2. Como fica para quem usa

1. No Windows, abrir o MT5 conectado à Clear e iniciar o Beebots B3.
2. Abrir o painel no navegador do mesmo computador e entrar com a senha.
3. Os agentes trabalham sozinhos durante o pregão e zeram antes do fechamento.

```
 BEEBOTS B3   Simulado   Pregão aberto · fecha em 3h12   Dados: ao vivo (0,8 s)
 ------------------------------------------------------------------------------
 ÍNDICE   WIN<contrato>         DÓLAR   WDO<contrato>       AÇÕES
 COMPRADO 4 contratos           ESPERANDO                   VENDIDO 300 VALE3
 Hoje  +R$ 212,00               Hoje  -R$ 148,00            Hoje  +R$ 0,00
 Stop  ...  Risco R$ 320        Sem sinal claro             Stop ...
 "Rompeu a máxima dos primeiros 30 min com volume acima da média."
 Estratégia: em teste           Estratégia: aprovada        Estratégia: em teste
 ------------------------------------------------------------------------------
 [Gráfico 5 min com entradas, saídas e stop]   [Decisões]  [Operações]  [Testes]
```
Os números acima são só ilustração.

## 3. Os agentes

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

### Como decidem
A cada candle de 5 minutos fechado:
1. **Código** calcula os indicadores e procura as configurações válidas (abaixo).
2. Sem configuração válida, o agente espera e a IA não é consultada.
3. Com uma ou mais, a **IA** (Jev, como hoje) escolhe entre elas ou `ESPERAR`, com um nível de confiança. Ela não
   pode criar uma operação que não esteja na lista.
4. O **código de risco** aprova, reduz ou veta. A decisão é gravada antes de ser executada.
5. A simulação executa.

O stop, o alvo e os limites são verificados a cada cotação, sem esperar o candle nem a IA. Se a IA falhar ou atingir o
limite de gasto, não há novas entradas, mas stops, alvos e zeragem continuam.

### Estratégias iniciais
Iguais para os três, com parâmetros próprios por ativo:

| Nome | Compra (a venda é o espelho) | Stop inicial | Alvo |
|---|---|---|---|
| Rompimento da abertura | Candle de 5 min fecha acima da máxima dos primeiros 30 min, com volume acima da média de 20 candles; uma vez por dia por lado | O mais próximo entre o meio da faixa e 1,5 ATR | 2 vezes o risco |
| Recuo na tendência | Preço acima da VWAP, média de 9 acima da de 21, recuo até a média de 21 e fechamento de volta acima da de 9 | 1,5 ATR | 2 vezes o risco |
| Volta à média | Tendência fraca (ADX abaixo de 20), preço a mais de 2 desvios abaixo da VWAP e RSI abaixo de 30 | 1 ATR | A VWAP |

VWAP e faixa de abertura recomeçam a cada pregão. ATR, ADX e RSI usam 14 candles de 5 min, e o desvio, 20; esses podem
incluir candles do pregão anterior do mesmo contrato.
São pontos de partida conhecidos, **não estratégias comprovadas**.

### Aprovada ou em teste
Cada par ativo + estratégia é testado no histórico (seção 7). Quem passa recebe o selo **aprovada**. Quem não passa pode
operar no simulador com **metade do risco** e o selo **em teste**, pois ainda não há dinheiro real em jogo e queremos
observar. O painel separa o resultado dos dois grupos.

### Textos
O motivo de cada decisão é montado pelo código a partir dos números usados; assim ele nunca inventa uma justificativa.
Além disso, cada agente publica uma análise escrita por IA antes da abertura e outra após o fechamento (OpenAI ou Claude,
opcional: sem chave, só essa parte some). Essas análises não influenciam as operações.

## 4. Regras de risco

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

## 5. Simulação das operações

- Compra no preço de venda e vende no preço de compra, com mais 1 variação mínima contra o agente.
- Stop executa no pior valor entre o stop e o mercado, também com 1 variação contra.
- Alvo só executa quando o preço o **ultrapassa** em 1 variação; tocar não basta.
- Livro sem compra ou venda válida, leilão ou cotação velha: não executa.
- Custos iniciais por ponta: WIN R$ 0,25 por contrato, WDO R$ 1,20 por contrato, ações 0,023% do valor. Corretagem
  zero. São estimativas de fontes secundárias; **conferir numa nota de corretagem antes da fase 2**.
- Resultado exibido antes do imposto, com esse aviso no painel.

## 6. Dados e arquitetura

```
 Windows (um só computador)
 ┌──────────────┐    ┌──────────────────┐  HTTP local  ┌─────────────────────────┐
 │ MT5 da Clear │ →  │ Leitor (Python)  │ ───────────→ │ Beebots B3 (Node)       │ → painel
 └──────────────┘    │ só consulta      │  com token   │ agentes, risco, simulação│   localhost
                     └──────────────────┘              │ SQLite próprio           │
                                                       └─────────────────────────┘
```

Tudo roda no mesmo computador, acessível só nele. Isso dispensa servidor e mantém as cotações da B3 em uso próprio. O leitor
**envia** os dados; se um dia os agentes forem para um servidor, muda o endereço e passa a ser exigido HTTPS, sem reescrever.

### Leitor (`collector/b3-mt5/`)
- Python com o pacote oficial `MetaTrader5`, que só funciona no Windows.
- A cada 1 s envia compra, venda, último, volume e hora dos ativos; a cada minuto, os candles M1 fechados. Ao iniciar ou
  reconectar, completa os minutos que faltaram. Candles de 5 min são montados pelo motor.
- **Contrato vigente:** antes da abertura, escolhe entre os contratos não vencidos (`WIN`/`WDO` + letra do mês + ano) o de
  maior volume no pregão anterior. Não troca durante o dia. Como ninguém dorme posicionado, não há posição para rolar.
  Séries contínuas (`WIN$` e similares) servem só para histórico; há relatos de que não trazem compra e venda.
- **Relógio:** o MT5 informa a hora do servidor da corretora como se fosse UTC. O leitor converte a partir do fuso
  configurado (padrão `America/Sao_Paulo`) e, com o mercado aberto, compara com o relógio do computador. Diferença acima
  de 30 s: avisa e bloqueia entradas.
- **Somente leitura:** não usa nenhuma função de ordem, e um teste automático falha se alguma aparecer. O botão "Algo
  Trading" do MT5 fica desligado. O login é feito no próprio MT5; o Beebots nunca pede nem guarda a senha da Clear.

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
| `setups.ts` | As três estratégias, funções puras usadas **pelo teste e ao vivo** |
| `decider.ts` | Pergunta à IA e limite de gasto |
| `risk.ts`, `sim.ts` | Regras da seção 4; execução da seção 5 |
| `runner.ts` | Ciclo dos três agentes e recuperação após queda |
| `lab.ts` | Teste histórico |
| `server.ts` | Painel, login e eventos ao vivo |

**Reaproveitado sem alterar:** cliente da IA (`src/jev.ts`, `src/brains/llm.ts`), indicadores (`src/lab/series.ts`), agrupamento
de candles (`src/lab/resample.ts`), fusos (`src/lab/gold/time.ts`), senha (`src/gate.ts`), alertas, registros e ocultação de chaves.
**Não reaproveitado:** motor, risco e livro-caixa de cripto, presos a dólar, *funding*, dia UTC e regras que forçam entrada.

### Painel
Página própria no projeto `dashboard/` (rota `#/b3`), só em português, servida pelo motor B3. **Leitura também exige
senha**, ao contrário do painel atual: login cria um cookie de sessão (`HttpOnly`, `SameSite=Strict`, 12 h). Por padrão
escuta só em `127.0.0.1`. Ações do dono: pausar e retomar entradas, zerar um agente e reiniciar seu capital.

### Calendário
Um arquivo de dados com feriados, dias especiais e horários válidos por intervalo de datas, com a fonte e a data de cada
regra. Referência a conferir na fase 1: WIN 9h–18h25, WDO 9h–18h30, ações 10h–17h55; Quarta-feira de Cinzas, 10/02/2027,
abre às 13h. A B3 muda horários quando muda o horário de verão nos EUA. Data sem regra: não opera e avisa com 15 dias de antecedência.

## 7. Teste no histórico

- Usa os mesmos candles M1, estratégias, risco, custos e execução do modo ao vivo. A IA não participa: mede-se a regra pura.
- Janelas móveis: escolhe parâmetros em 6 meses, testa nos 2 seguintes, avança 2. Só o período de teste conta.
- Dentro do candle M1, se stop e alvo couberem, vale o stop. Entrada sempre no candle seguinte ao sinal.
- Um dia de rolagem não usa indicadores calculados com o contrato anterior.
- Histórico mínimo de 12 meses. A profundidade que a Clear oferece é **desconhecida** e será medida na fase 1; se
  faltar, a estratégia fica "em teste" até haver dados.

**Aprovada** exige, no período de teste somado: ao menos 100 operações, lucro após custos, fator de lucro de 1,15 ou mais,
queda máxima de até 10% e resultado ainda positivo com o dobro da perda de execução. O veredito vale 90 dias.

É esperado que várias, talvez todas, **não passem**. Esse é um resultado útil, e o painel o mostrará sem maquiagem.

## 8. Quando algo dá errado

| Situação | O que acontece |
|---|---|
| Cotação sem atualização por 10 s (WIN/WDO) ou 60 s (ações) no pregão | Selo vermelho, nenhuma entrada |
| Queda com posição aberta | Ao voltar, o motor percorre os candles M1 perdidos e aplica stop, alvo ou zeragem no ponto em que teriam ocorrido, no pior caso |
| Esses candles não existem | Fecha no primeiro preço válido e marca a operação como "estimada", fora das estatísticas |
| Computador desligado no fechamento | Mesma recuperação, na próxima abertura |
| Candle ou cotação absurda (fora do limite do dia, zero, hora futura) | Descartado e registrado |
| IA fora do ar ou limite de US$ 2/dia | Sem entradas; proteção continua |
| Erro no banco | Não opera, porque nada pode ser executado sem registro |

Alertas usam o endereço de avisos que o projeto já aceita, se configurado, e aparecem no painel.

## 9. Etapas

Cada etapa tem seu próprio plano e só começa quando a anterior for aceita.

**Fase 1 — Dados.** Leitor, recebimento, calendário e uma tela simples de cotações.
Aceite, em 3 pregões: atraso mediano abaixo de 2 s; 99% dos candles M1 iguais aos exportados do Profit, com tolerância de 1
variação; reconexão sem buracos; contrato vigente correto; relatório de quanto histórico existe.

**Fase 2 — Estratégias.** Simulador, três estratégias e teste histórico.
Aceite: relatório por ativo e estratégia; testes provam que não há uso de dado futuro e que os custos batem com uma nota real.

**Fase 3 — Agentes e painel.** Decisão com IA, risco, recuperação e painel completo.
Aceite: 5 pregões sem intervenção, nenhuma posição após o fechamento e soma das operações igual ao saldo, ao centavo.

**Fase 4 — Observação.** 40 pregões sem mudar regras. No fim, comparar cada agente com não operar e com a regra pura, sem
IA. Só então decidir se continua, muda ou para.

**Testes automáticos:** estratégias, risco, execução, calendário, relógio e recuperação com dados gravados, sem MT5 nem
rede. O leitor é testado com um MT5 falso. A suíte de cripto continua passando sem alterações.

## 10. Caminhos considerados

| Caminho | A favor | Contra |
|---|---|---|
| **Processo B3 separado, reaproveitando módulos (escolhido)** | Não arrisca a versão de cripto; regras e moeda próprias; segue o modelo da Arena | Painel e ciclo dos agentes são novos |
| Adaptar o motor atual | Aproveita o painel e os agentes prontos | Dólar, *funding*, dia UTC e entrada forçada espalhados por todo o motor; alto risco de quebrar cripto |
| Projeto novo só em Python | Um programa só, perto do MT5 | Refaz IA, segurança, laboratório e painel |

Fonte de dados: **MT5 pela Clear, escolhido pelo dono**. Alternativas: ProfitDLL e Cedro, pagas ou de custo não confirmado.

## 11. A confirmar pelo dono

Para começar a fase 1:
1. MT5 ativo na Clear, com WIN, WDO e as cinco ações ao vivo, além do custo e da regra de isenção.
2. Um computador com Windows que possa ficar ligado das 8h45 às 18h45 nos pregões.

Antes da fase 2: uma nota de corretagem recente, só com os custos e **sem dados pessoais**.
Antes da fase 3: chave da Jev; opcionalmente, da OpenAI ou do Claude para as análises escritas.

## 12. Decisões deixadas para quem programar

Formato interno das tabelas, detalhes visuais do painel, biblioteca de gráfico (preferir a já usada), empacotamento da
inicialização no Windows (um único atalho) e grade de parâmetros do teste, de no máximo 24 combinações por estratégia.

## Fontes

Informações externas vieram de resultados de busca e precisam da conferência indicada no texto.
- [Plataformas da Clear](https://corretora.clear.com.br/plataformas/)
- [Horário do mini índice e mini dólar](https://kitdotrader.site/horario-mini-indice-mini-dolar-b3/) e [mudança de novembro de 2026](https://www.infomoney.com.br/mercados/b3-amplia-horario-de-funcionamento-3-novembro-2026-entenda/)
- [Feriados da B3 em 2027](https://rankia.com.br/feriados-b3/)
- [Custos de minicontratos](https://atomeducacional.com.br/atom-noticias/taxa-b3-mini-indice-mini-dolar-emolumentos-quanto-custa-por-contrato-tabela-mes/) e [emolumentos de ações](https://blog.nelogica.com.br/emolumentos/)
- [Hora do servidor no MT5](https://www.mql5.com/en/forum/517653) e [séries contínuas sem compra e venda](https://www.mql5.com/pt/forum/273884)
