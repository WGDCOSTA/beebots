# Sinais ao vivo e agente que aprende: mini índice e mini dólar

Data: 27/12/2026. Situação: **aprovado pelo dono em 27/12/2026**, com as três recomendações da seção 12.
A **etapa 1 (diário) está pronta**. A **etapa 2 (tela ao vivo) está programada** e espera o aceite com o MetaTrader 5. A **etapa 3 (agente) também está programada**, a pedido do dono, antes do aceite da 2; as outras ainda não foram programadas. A seção 7A, dos marcadores, foi aprovada junto com o [plano do diário](../plans/2026-12-27-b3-diario-sinais.md).
Detalha as etapas 2 e 3 do [projeto do scalper](2026-12-27-b3-scalper-design.md). Com **[nossa]** está o que nós decidimos e o dono pode mudar.

## 1. O que é e por quê

Três partes, nesta ordem:
1. **Diário:** anota cada sinal das seis estratégias criadas aqui e o resultado dele, em dias que ninguém tinha visto.
2. **Tela de sinais:** mostra esses sinais ao vivo, com entrada, stop, alvo e validade.
3. **Agente:** opera os sinais com **1 contrato fictício** e aprende com o diário, dentro de limites que ele não pode mudar.

As seis são **candidatas, não aprovadas**. Ganharam nos anos antigos em que foram encontradas, mas cinco perderam em dezembro de 2026,
com 1 a 7 operações cada. O diário existe para descobrir se elas prestam.

**Objetivos**
- Saber, com dias novos e custos, se as seis ganham dinheiro.
- Um sinal claro a tempo de o dono decidir, com o histórico real ao lado, bom ou ruim.
- Um agente que largue o que não funciona, teste ideias novas e explique cada mudança em português.
- Guardar quem agride o mercado, para testar se isso melhora os sinais.

**Fora do escopo:** enviar ordens (não haverá código para isso); dinheiro real; mais de 1 contrato; ações; IA decidindo operações; aviso no celular.

**Seria um fracasso, mesmo funcionando**
- O agente trocar de estratégia toda semana atrás do último resultado.
- Um sinal sumir ou mudar depois de confirmado, ou aparecer com cotação parada.
- Chamar de "aprendizado" o que é sorte, ou esconder quantas ideias foram tentadas.

## 2. O que medimos antes de desenhar

Simulação de 1 contrato, após custos, em candles de 5 minutos dos anos antigos (WIN: 385 pregões; WDO: 914).

### As seis dão poucos sinais
| Estratégia | Ativo | Sinais executados por pregão | Média por operação | Perda comum no stop |
|---|---|---|---|---|
| `recuo-dia-estreito` | WIN | 0,34 | +R$ 39 | R$ 76 |
| `engolfo-manha` | WIN | 0,60 | +R$ 17 | R$ 128 |
| `varrida-queda` | WIN | 0,55 | +R$ 13 | R$ 74 |
| `varrida-abaixo` | WDO | 0,20 | +R$ 72 | R$ 330 |
| `macd-manha` | WDO | 0,23 | +R$ 60 | R$ 350 |
| `ifr2-topo` | WDO | 0,38 | +R$ 28 | R$ 340 |

São cerca de **2 operações por dia, somando as seis**. A tela ficará quase sempre em "esperando". A perda no stop é a mediana das 60
operações mais recentes de cada uma, sem as taxas. As médias favorecem as seis, porque são dos mesmos dados em que elas foram escolhidas.

### A prova demora
| Grupo | Pregões até provar, se a vantagem for a do passado | Se for metade dela |
|---|---|---|
| As três do WIN | cerca de 275 (pouco mais de 1 ano) | cerca de 1.100 |
| As três do WDO | cerca de 600 (2 anos e meio) | cerca de 2.400 |

Considera as regras da seção 6 e 80% de chance de reconhecer uma vantagem que exista. Separadas, demoram ainda mais. Reprovar costuma ser mais rápido.

### Seguir quem ganhou há pouco não funcionou
Simulamos um agente que, a cada dia, usa as 3 melhores combinações dos últimos pregões, entre os métodos públicos já testados:

| Memória do agente | WDO 5 min | WIN 5 min | WIN 2 min |
|---|---|---|---|
| 10 pregões | −R$ 40 | −R$ 22 | −R$ 23 |
| 20 pregões | −R$ 25 | −R$ 9 | −R$ 12 |
| 60 pregões | −R$ 11 | −R$ 12 | −R$ 10 |
| 120 pregões | −R$ 15 | +R$ 3 | −R$ 10 |

Resultado médio por pregão de cada combinação usada. O único positivo cabe na sorte. Um segundo resultado foi útil: quem vinha perdendo em 60 pregões
perdeu **3 a 8 vezes mais** nos 20 seguintes do que quem vinha ganhando. Por isso, neste projeto o agente **larga o que vai mal, mas não corre atrás do que foi bem**.

## 3. Tela de sinais

Dentro da aba **Scalper**, acima dos resultados do laboratório:

```
 SINAIS AO VIVO     Dados: ao vivo (0,8 s)     Pregão fecha em 3h12     [Som: desligado]
 ------------------------------------------------------------------------------------------
 ▲ COMPRA  WIN  Recuo do dia estreito   5m    NOVO · há 12 s
   Entrada a mercado, 168.420   Stop 168.040 (−R$ 79,50)   Alvo 169.940 (+R$ 300,50)
   Por quê: ontem foi estreito; o preço encostou na média de 21 e fechou acima da de 9.
   Candidata · dias novos: 7 operações, −R$ 41 · anos antigos: 132 operações, +R$ 5.211
 ------------------------------------------------------------------------------------------
 WIN  Engolfo da manhã       esperando · só entra até 11h
 WDO  Varrida abaixo         em operação desde 10:35 · agora +R$ 45
 WDO  IFR2 no topo           stop às 11:20 · −R$ 352,40
 ------------------------------------------------------------------------------------------
 DIÁRIO   38 pregões novos · WIN 57 operações · WDO 31 · próximo veredito em 212 pregões
```
Os valores e textos acima são só ilustração.

### Regras do sinal
- Só nasce com o **candle de 5 minutos fechado** e aparece em até 3 s. Depois de confirmado, não muda: fica gravado com hora, preço e versão da regra.
- Passa por estes estados: **novo → em operação → alvo, stop ou zeragem**. As seis entram **a mercado** e a simulação executa 1 s depois do candle.
- **Validade para quem opera à mão [nossa]:** 60 s. A tela mostra quanto o preço já andou desde o sinal; se andar mais de um quarto da distância do stop, ou passar
  o tempo, muda para **"passou"**. Isso não altera o diário. É um aviso, não uma regra testada.
- Mostra **quanto se perde no stop e se ganha no alvo**, em reais e já com as taxas. O acerto nunca aparece sozinho.
- **Cinza**, sem direção, se a cotação parar por 10 s, houver leilão ou o relógio estiver errado.
- Sinal descoberto depois de uma queda do programa entra como **atrasado**, sem som e sem convite para entrar.
- Som desligado de início. Não há voto único de compra ou venda somando as estratégias.
- Só as seis aparecem **[nossa]**. As 12 combinações promissoras do laboratório ficam fora até terem a prova dos 12 meses: das 32 que
  pareceram boas em dezembro, 20 puderam ser testadas nos anos antigos e **todas perderam**.

### Decidido ao programar a etapa 2
- **Candle completo ou nada.** O sinal espera o último minuto do candle chegar, em vez de decidir sem ele depois de 3 s. Passando de 10 s do fechamento, entra como atrasado. O atraso de cada candle fica gravado, para conferir o aceite dos 3 s.
- **Mais de 5 minutos faltando hoje**, ou o último pregão ausente: nenhum sinal, com o motivo na tela.
- **O fim da operação** vem das cotações de cada segundo e, quando o minuto fecha, da máxima e da mínima dele: um toque rápido no alvo ou no stop pode cair entre duas cotações.
- **As regras em observação** (cinco na versão 3, onze na 4, dezoito na 5, dezenove na 6, vinte na 7, 21 desde a 8, quando as três do mini dólar saíram do time e duas se aposentaram) também são gravadas ao vivo, sem convite nem som.
- **Contrato diferente:** se o leitor acompanhar outro contrato que não o do diário, não há sinais daquele ativo no dia. Pode ocorrer no último dia de um contrato do dólar.
- **Arquivos:** `live.ts` (motor e conferência), `follow.ts` (saída), `live-store.ts` (banco), `reasons.ts` (textos), `dashboard/src/B3Live.tsx` (tela).

## 4. Diário

O diário acompanha **cada estratégia separadamente**, mesmo quando o agente está parado ou ocupado com outra. Assim os limites do agente não distorcem a prova.

**Duas medidas de cada sinal**

| Medida | Como | Serve para |
|---|---|---|
| **Refeita à noite** (oficial) | O mesmo simulador do laboratório, sobre os negócios publicados pela B3; sem eles, sobre os candles de 1 min, com o stop antes do alvo | Vereditos |
| **Ao vivo** | Compra e venda recebidas a cada segundo, a partir do momento em que o sinal apareceu | Saber quanto se perde entre a teoria e a tela |

- **Saída usada:** a que cada uma tinha na busca: alvo longo para `varrida-abaixo` e `macd-manha`, alvo curto para as outras. Não muda.
- **O que conta:** só pregões posteriores ao commit que congelar as seis regras. Mudar uma regra cria outra estratégia, com contagem do zero.
- **Dezembro de 2026 não conta**, mesmo refeito com os contratos emendados: já foi visto.
- **Funciona sem o MT5.** Os arquivos da B3 bastam para a medida oficial. O diário pode começar antes da tela ao vivo, e um dia com o computador
  desligado é completado depois, se o arquivo ainda existir (cerca de um mês).
- **Conferência diária:** os sinais ao vivo devem ser iguais aos refeitos. Cada diferença aparece na tela com o motivo provável, como candle corrigido.
- Nada é apagado. Correções entram como linha nova, com data.

## 5. Agente

- **1 contrato fictício e uma posição por ativo.** Regras fixas; a IA não participa.
- Começa com as seis marcadas **"em teste"**. É uma exceção à regra do projeto do scalper, que pede selo promissor: elas têm poucos dados em
  dezembro. **Precisa do aval do dono.**
- Dois sinais no mesmo instante: vale a ordem da tabela da seção 2 **[nossa]**. Sinal com posição aberta é ignorado e anotado.
- Entra, sai e zera como no simulador, com os preços ao vivo. O stop é verificado a cada cotação.

**Limites que o agente nunca muda**

| Limite | Valor |
|---|---|
| Perda no dia | R$ 500 por ativo: não entra mais naquele dia |
| Stops seguidos | 3 por ativo: para até o dia seguinte |
| Operações por dia | 20 por ativo |
| Fim do pregão | sem entradas nos 30 min finais; zera 15 min antes |
| Quantidade | 1 contrato |

**Por que R$ 500:** em 27/12/2026 o dono informou que aceita perder de R$ 500 a R$ 2.000. O limite impede a *próxima* entrada, mas não corta a operação
aberta: nos anos antigos, com as três regras do dólar e uma posição por vez, o pior dia foi de −R$ 990.

| Limite por dia | WIN, 385 pregões | WDO, 914 pregões |
|---|---|---|
| R$ 150 | +R$ 7.030 | +R$ 23.158 |
| R$ 500 | +R$ 8.909 | +R$ 24.952 |
| R$ 1.000 e R$ 2.000 | +R$ 8.909 | +R$ 24.684 |

**O stop de cada operação não muda.** Com alvo igual e stop de 1,5 a 3 vezes mais longe, ou fixo em R$ 500, R$ 1.000 e R$ 2.000, a taxa de acerto das
seis subiu (WIN: de 50% para até 64%), mas a maior queda acumulada quase sempre cresceu (WIN: de R$ 1.395 para até R$ 2.994; WDO: de R$ 3.126 para até
R$ 6.174). O total do WDO caiu em todos os casos; o do WIN ficou entre −22% e +10%. São os mesmos dados em que as regras foram escolhidas.
A `varrida-queda` com stop de R$ 1.000 foi a exceção e entrou no diário **só em observação**, a pedido do dono (`varrida-queda-larga`, limite de queda R$ 1.950).

### Quais regras juntas: o que medimos antes de programar
A meta do dono é de R$ 500 a R$ 2.000 por dia. Testamos 1.455 combinações dos 62 métodos, com até 8 saídas, em 5 min nos dois ativos e também em 2 min no WIN.
A carteira, de até 6 regras, foi escolhida nos primeiros 60% dos pregões e conferida nos 40% finais. Valores por dia, 1 contrato, uma posição por ativo, com os limites acima:

| Carteira | Escolha | Conferência |
|---|---|---|
| WIN, só métodos públicos | +R$ 14 | **−R$ 23** |
| WIN, todos os métodos | +R$ 37 | +R$ 5 |
| WDO, só métodos públicos | +R$ 2 | R$ 0 |
| WDO, todos os métodos | +R$ 24 | +R$ 31 |
| **As três do WIN, já congeladas** | | **+R$ 23** (todos os anos: +R$ 23) |
| **As três do WDO, já congeladas** | | **+R$ 35** (todos os anos: +R$ 27) |

Os métodos criados aqui, inclusive as seis, já conheciam parte dos dias da conferência, por isso os números deles são otimistas. **Conclusão:** escolher de novo entre tudo não melhora; o
agente usa as seis. Somar as em observação levou o WIN a +R$ 29 e deixou o WDO igual, com queda maior; elas seguem só anotadas.

**Distância até a meta.** WIN e WDO juntos dão cerca de R$ 50 por dia, com 5% dos dias acima de R$ 500. Sorteando dias dos anos antigos, supondo que a vantagem se repita e que mais contratos não piorem o preço:

| Contratos por operação | Ganho médio por dia | Maior queda comum em 1 ano | Queda nos 5% piores casos | Dias com perda acima de R$ 2.000 |
|---|---|---|---|---|
| 1 | R$ 50 | R$ 1.700 | R$ 3.100 | 0% |
| 3 | R$ 150 | R$ 5.200 | R$ 9.100 | 0,3% |
| 10 | R$ 500 | R$ 17.000 | R$ 31.000 | 11% |

Aumentar contratos fica fora do escopo até haver prova em dias novos. Em 13 pregões de dezembro de 2026, repetidos ao vivo, o agente fez 19 operações e perdeu R$ 548.

### Decidido ao programar a etapa 3
- O agente decide uma vez por sinal, em até 10 s, e grava a decisão antes de abrir a posição. A saída é a mesma da tela ao vivo.
- "Stops seguidos" conta as 3 últimas operações encerradas do ativo no dia, todas com saída por stop.
- A aposentadoria é avaliada uma vez por dia, antes da primeira decisão, e só com pregões a partir de 04/01/2027.
- Operação sem dados do fim não entra no saldo.

### Mudança do dono: vários agentes e até 5 contratos
O dono pediu, em 27/12/2026, várias operações por pregão, até 5 contratos e uma página inicial com avatares. Isto substitui a posição única por ativo, o contrato único e os limites por ativo descritos acima:
- Um agente por regra, com conta e posição próprias: seis no time e as em observação em treino, fora da conta.
- Desde a versão 5, cada regra diz em que candle é lida: 1, 2 ou 5 minutos. As duas públicas em treino saem depois de 20 candles; as nossas, no stop, no alvo ou no fechamento.
- Contratos = R$ 500 / risco até o stop, arredondado para baixo, de 1 a 5. Depois, só os que cabem no que resta do limite do dia.
- Limite de R$ 2.000 por dia para o time inteiro, contando as posições abertas no stop. Lucro do dia não aumenta esse limite. O treino tem um limite igual, separado.
- Pausa por notícia, a pedido do dono (`news.ts`): só impede entradas novas dos agentes. As regras congeladas, os sinais e o diário não mudam.
- 3 stops seguidos param só aquele agente. O limite de 20 operações saiu, porque o risco já limita.

Medido em 4.000 dias sorteados dos anos antigos, um dia de WIN com um de WDO, porque os períodos não coincidem:

| Seis agentes | Média por dia | Dias de R$ 500 ou mais | Pior dia | Queda comum em 1 ano | Queda nos 5% piores casos |
|---|---|---|---|---|---|
| Sempre 1 contrato | R$ 77 | 9% | −R$ 1.147 | R$ 1.900 | R$ 3.400 |
| Risco de R$ 300, limite de R$ 2.000 | R$ 136 | 21% | −R$ 1.805 | R$ 3.100 | R$ 5.300 |
| Risco de R$ 500, limite de R$ 1.000 | R$ 149 | 27% | −R$ 998 | R$ 4.700 | R$ 8.300 |
| **Risco de R$ 500, limite de R$ 2.000** | **R$ 189** | **29%** | **−R$ 1.991** | **R$ 5.000** | **R$ 8.700** |

São cerca de 2,3 operações por dia, com 3,4 contratos em média. As regras nasceram nesses mesmos anos, então os números são otimistas. Em 13 pregões de dezembro de 2026, repetidos ao vivo: 25 operações, −R$ 1.378.

## 6. Como ele aprende

```
 Ideia ──→ Triagem ──→ Estágio ──→ Titular em teste ──→ Comprovada
            (passado)   (dias novos,   (o agente opera)     (veredito)
                         sem operar)          └──→ Aposentada
```

**Depois do fechamento:** compara cada estratégia com o esperado e aplica a regra de saída.
**Uma vez por semana:** cria e testa **até 5 ideias** **[nossa]**. Antes propusemos 5 por noite; seriam mais de 1.200 tentativas por ano, e a sorte aprovaria várias.
**Antes da abertura:** publica quem está ativo, o que mudou e por quê.

### De onde vêm as ideias
Só de peças que já existem: horário, tipo de mercado, distância do stop, saída (alvo, Lucro curto ou Surf) e, na etapa 5, o filtro de agressores.
Cada ideia muda **uma peça de uma estratégia** e registra o motivo **antes** do teste. Todas contam como tentativa, inclusive as reprovadas.

### Regras para subir e cair
| Passagem | Exige |
|---|---|
| Ideia → Estágio | Não ser reprovada na triagem nem nos anos antigos, quando houver dados do mesmo tempo. O passado só reprova |
| Estágio → Titular em teste | Existir vaga (3 por ativo); 60 pregões e 30 operações em dias novos; lucro também com o dobro dos custos; ganhar de 95% das entradas aleatórias |
| Titular → Comprovada | Veredito positivo, abaixo |
| Titular → Aposentada | Queda desde o ponto mais alto maior que o limite dela |

- **Titular não é trocada por outra que rendeu mais recentemente.** Vaga só abre com aposentadoria. No máximo 6 em estágio ao mesmo tempo **[nossa]**.
- Sem titulares em um ativo, o agente fica **de fora** dele.
- "Comprovada" vale para este diário. O selo **Aprovado** do laboratório continua exigindo os 12 meses de candles e o cofre, que só o dono abre.

### Quando uma titular sai
Limite de queda por contrato, calculado para tirar por engano só 5% das estratégias em um ano, se a vantagem do passado for real:

| Estratégia | Limite de queda | Sem vantagem nenhuma, sai em até 1 ano |
|---|---|---|
| `recuo-dia-estreito` | R$ 1.050 | 80% das vezes |
| `engolfo-manha` | R$ 2.350 | 43% |
| `varrida-queda` | R$ 1.650 | 45% |
| `varrida-abaixo` | R$ 2.100 | 67% |
| `macd-manha` | R$ 2.800 | 53% |
| `ifr2-topo` | R$ 2.750 | 56% |

Esses valores também mostram quanto se poderia perder, por contrato, **antes** de concluir que não funciona. O limite de uma estratégia nova é calculado do mesmo modo, com os resultados do estágio.

### Vereditos
- Só em datas marcadas: **250, 500 e 750 pregões novos**. Olhar todo dia e parar quando estiver bonito engana.
- O principal é por grupo: as três originais do WIN e as três do WDO, somadas, mesmo que alguma já tenha sido aposentada. Uma sozinha tem poucas operações.
- **Positivo:** lucro após custos com menos de 5% de chance de ser sorte, já dividida entre as 3 datas e os 2 grupos. Para uma estratégia isolada ou nascida no estágio, divide-se também pela quantidade de estratégias que já chegaram ao estágio.
- Até lá, a tela diz **"ainda não dá para saber"**, com a quantidade que falta.

### O que o agente nunca pode mudar
Os limites da seção 5, os custos, as regras desta seção, a contagem de tentativas, os registros antigos e o cofre.

## 7. Quem agride o mercado

**O que já vimos (19 pregões):** no WIN, o preço costuma seguir as agressões da UBS (+4,8 pontos em 5 min) e voltar contra as de XP (−2,8), BTG (−2,4) e Toro
(−4,3). Tudo menor que o custo de 17,5 pontos. Por isso serve, no máximo, como **filtro** dos sinais. O código é da corretora: não identifica a pessoa nem o fundo.

| Fonte | O que traz | Uso |
|---|---|---|
| Arquivo noturno da B3 | Corretora compradora e vendedora. Quem agrediu é deduzido, com clareza em 70% a 77% do volume | Estatística e testes |
| ProfitDLL | Corretoras e tipo de cada negócio, ao vivo. O significado do tipo será conferido na documentação | Mostrar e filtrar durante o pregão |
| MT5 | Não traz corretoras | Não serve |

- **Hoje jogamos fora as corretoras** ao guardar os negócios. O primeiro passo é guardá-las: a cada 10 segundos e por corretora, contratos comprados e vendidos na agressão, contratos parados que foram agredidos, número de ordens e ordens grandes. Os arquivos somem da B3 em cerca de um mês.
- **Perfil na tela:** por corretora, parte das agressões, tamanho médio, horários e o que o preço fez 1, 5 e 15 minutos depois.
- **Duas hipóteses registradas agora**, testadas só em dias novos e contadas como tentativas:
  1. Não comprar quando XP, BTG e Toro, somadas, compram forte nos 5 minutos antes do sinal (e o espelho para venda).
  2. Só entrar se a UBS não estiver agredindo forte no sentido contrário.
- "Forte" é o saldo entre os 20% maiores dos últimos 20 pregões, no mesmo horário **[nossa]**.
- Com o MT5 como fonte, o filtro só pode ser avaliado à noite. Para o agente usá-lo ao vivo, é preciso a ProfitDLL.

## 7A. Marcadores e reações do mercado

O dono pediu para usar mais marcadores e indicadores: no **mini índice**, para entender como quem agride move o preço; no **mini dólar**, mais métricas.

### O que medimos antes de escolher
**Mini dólar, 173 indicadores de direção em 914 pregões de 2017 a 2021.** A primeira parte (548 pregões) escolheu; a segunda conferiu.
- **Direção:** nenhum passou do que a sorte alcança: em mercados sorteados, o melhor de 692 testes chega a esse resultado em mais de 5% das vezes. Nove pareciam pagar o custo na primeira parte; na segunda, o ganho médio caiu de 2,3 para 0,7 ponto, abaixo do custo de 1,74.
- **Uma pista:** os nove só funcionavam segurando **até o fim do dia**, e oito apostavam a favor do movimento (Tenkan-Kijun, Alligator, Squeeze Momentum, distância da abertura e outros). Seis continuaram pagando o custo, sem prova.
- **Tamanho do movimento: isso, sim, dá para prever.** Com o ATR entre os 20% mais altos, a hora seguinte andou **3,2 vezes mais** do que com ele entre os 20% mais baixos, já descontado o horário. Volume relativo ao horário (2,2 vezes) e largura de Bollinger (2,2) também ajudam. Serve para stop, alvo e para evitar horas paradas, não para escolher o lado.

**Mini índice, padrões de agressão em 19 pregões de dezembro.** Movimento a favor do padrão, antes do custo de 17,5 pontos:

| Padrão | Vezes | 1 min | 5 min | 30 min | Leitura |
|---|---|---|---|---|---|
| Absorção no topo ou fundo de 30 min, apostando na volta | 77 | 0 | +30 | +69 | O mais interessante; ainda cabe na sorte |
| Varrida de 6 ou mais níveis, a favor | 424 | −1 | +2 | +11 | Abaixo do custo |
| Impulso, a favor | 212 | +7 | −1 | +3 | Quase nada depois do primeiro minuto |
| Onda da UBS, a favor | 132 | +3 | +12 | +8 | Abaixo do custo |
| Onda de XP, BTG e Toro, contra | 286 | −2 | +2 | −15 | Nada |
| Divergência do saldo de agressão, contra | 35 | −23 | −18 | −77 | Falhou |

**Correção.** A primeira versão desta tabela trazia 97 varridas (−16, −2 e +34 pontos), porque a exploração tinha um filtro que não estava escrito. Os números acima seguem a definição desta seção, conferida nos arquivos brutos da B3. Os outros padrões refeitos pelo programa ficaram com quase o mesmo número de vezes. O ganho da absorção no extremo caiu para +14 em 5 min e +29 em 30 min, com 82 vezes: mais um sinal de que cabe na sorte.

Nenhum padrão passou do custo com segurança, e um mês é pouco. O caminho é **observar todos os dias**: as reações acontecem várias vezes por pregão, então ensinam mais rápido que os nossos 2 sinais diários.

### O que o diário passa a guardar
1. **Reações:** cada vez que um padrão de agressão ocorre, em qualquer hora, o que o preço fez 1, 5, 15 e 30 minutos depois. Vale para os dois ativos.
2. **Fotografia do sinal:** o valor de cada marcador no momento de cada sinal das seis, para comparar os que ganharam com os que perderam.

| Ativo | Marcadores |
|---|---|
| **WIN (12)** | Saldo de agressão em 5 min e no dia; esforço (quanto o preço andou para esse saldo); ordens de 100+; varridas; saldo de XP+BTG+Toro; saldo da UBS; peso do maior agressor; volume para o horário; ATR; desvios da VWAP; dólar nos últimos 15 min |
| **WDO (16)** | *Tamanho:* ATR, volume para o horário, largura de Bollinger. *Tendência:* Volatility Stop, Tenkan-Kijun, Alligator, ADX com direção. *Momento:* Squeeze Momentum, Awesome, IFR 14. *Níveis:* distância da abertura, desvios da VWAP, contagem TD, posição no dia. *Fluxo:* saldo de agressão, índice nos últimos 15 min |

### Reações: definições fixas **[nossa]**
Avaliadas a cada 10 s, das 9h30 às 17h30, no máximo uma vez a cada 5 min por padrão. "Forte" compara com o próprio dia até ali. O resultado conta a partir do passo seguinte.

| Reação | Quando | Aposta medida |
|---|---|---|
| Impulso | Saldo de 5 min entre os 5% maiores e avanço acima do usual | A favor |
| Absorção | Saldo entre os 20% maiores e avanço de no máximo metade do usual | Contra |
| Absorção no extremo | Saldo entre os 10% maiores, último minuto sem avanço, no topo ou fundo de 30 min | Contra |
| Exaustão | Após um impulso, o último minuto agride para o outro lado | Contra |
| Divergência | Topo ou fundo de 30 min com o saldo já recuado em mais de 40% da faixa | Contra |
| Varrida | Uma agressão atravessa 6 níveis de preço ou mais | A favor |
| Onda XP+BTG+Toro | Saldo das três entre os 5% maiores | Contra |
| Onda UBS | Saldo da UBS entre os 5% maiores | A favor |

### Como isso vira aprendizado, sem enganar
- Na etapa 1, marcadores e reações são **só observação**: não filtram nem criam sinais.
- Dezembro já foi visto. As contagens de dezembro aparecem separadas, como "exemplo".
- Com **60 pregões novos**, um marcador ou uma reação pode virar uma das 5 ideias semanais. A ideia nasce olhando esses dias e **só é provada nos seguintes**.
- São 28 marcadores e 8 reações, fixos nesta versão. Cada um a mais aumenta a chance de um parecer bom por sorte; trocar a lista cria a versão 2, com contagem própria.

## 8. Como se encaixa no que existe

| Parte | Responsabilidade |
|---|---|
| `src/b3/scalp/live.ts` | Montar os candles de 5 min com os de 1 min gravados e chamar as **mesmas funções** do laboratório (`start` e `next` de cada método) |
| `src/b3/scalp/diary.ts` | Gravar sinais e resultados, refazer à noite, comparar as duas medidas |
| `src/b3/scalp/agent.ts` | Posição fictícia, limites e recuperação após queda |
| `src/b3/scalp/learn.ts` | Ideias, estágio, aposentadoria e vereditos |
| `src/b3/scalp/flow.ts` | Agressão por corretora |
| `src/b3/scalp/markers.ts`, `reactions.ts` | Fotografia do sinal; reações |
| `data/b3/sinais.sqlite` | Banco próprio, separado do laboratório, que pode ser refeito a qualquer momento |

- Reiniciar relê os candles gravados e chega aos mesmos sinais.
- **Troca de contrato.** As seis medem o tamanho dos últimos dias e precisam de pelo menos 5 pregões anteriores. Hoje o laboratório recomeça do zero a cada
  contrato; elas ficariam mudas por 5 pregões todo mês no WDO e a cada dois meses no WIN. Nos anos antigos do WDO isso não acontecia, porque a série era contínua.
  O diário e a tela vão **emendar** os contratos: os candles do anterior são deslocados pela diferença entre os dois no fechamento do último pregão antes da troca
  (o valor do meio nos últimos 10 minutos: no WDO de 27/11, o último negócio sozinho errava 5 pontos).
  Vale só para os indicadores; preço, stop e resultado são sempre os do contrato do dia. Para isso baixamos também o contrato seguinte naquele pregão.
- A tela continua só em `127.0.0.1` e com senha. O leitor de dados atual basta para os sinais; só o filtro ao vivo de agressores pede mensagem nova da ProfitDLL.
- `pnpm b3:scalp diario` baixa o dia, refaz os sinais e atualiza o diário. Pode ser agendado no Windows.

## 9. Quando algo dá errado

| Situação | O que acontece |
|---|---|
| Cotação parada, leilão, leitor desligado ou relógio errado | Tela cinza; nenhum sinal novo ou entrada |
| Falta um candle de 1 min no fechamento dos 5 min | Espera até 3 s. Se chegar depois e mudar a conta, o sinal original fica gravado e a diferença é apontada |
| Queda com posição fictícia aberta | Ao voltar, percorre os candles perdidos e aplica stop, alvo ou zeragem no pior caso |
| Esses candles não existem | Fecha no primeiro preço válido, marca "estimada" e deixa fora das estatísticas |
| Arquivo da B3 indisponível | Tenta de novo nos dias seguintes; se sumir, usa os candles de 1 min; sem ambos, o pregão fica como "sem dados" e não conta |
| Erro ao gravar | Não confirma sinal nem opera |
| Aprendizado semanal falha | O agente segue com as mesmas titulares |

## 10. Etapas

| Etapa | Entrega | Depende do seu Windows? | Aceite |
|---|---|---|---|
| **1. Diário** | Contratos emendados, seis regras congeladas, corretoras guardadas, marcadores e reações, resultado refeito à noite e resumo na aba Scalper | Não do MT5; só de rodar um comando por dia | Rodar duas vezes dá o mesmo resultado; sem a emenda, dezembro refeito bate com o laboratório; com ela, há sinais também logo após a troca |
| **2. Tela ao vivo** | Seção 3 | Sim: aceite da fase 1 de dados, previsto a partir de 04/01/2027 | 5 pregões: sinal em até 3 s, nenhum muda, e ao vivo igual ao refeito, com toda diferença explicada |
| **3. Agente** | Seção 5 e regra de saída | Sim | 5 pregões sem intervenção, nenhuma posição após o fechamento, saldo igual à soma das operações |
| **4. Aprendizado** | Ideias, estágio e vereditos | Não | Com dados sorteados, sem vantagem nenhuma, o processo completo declara "comprovada" em menos de 5% das simulações |
| **5. Agressores** | Perfil por corretora na tela e as duas hipóteses como filtro | Só o uso ao vivo, com ProfitDLL | Deduções da B3 conferidas com a ProfitDLL em 1 pregão |

Cada etapa tem plano próprio e só começa com a anterior aceita, menos a 1, que pode começar já. **Quanto antes o diário começar, antes chega o veredito.**

## 11. Caminhos considerados

| Caminho | A favor | Contra |
|---|---|---|
| **Diário, tela, agente e aprendizado com regras fixas (proposto)** | Começa sem o MT5; cada mudança é explicável; mede a própria chance de erro | Lento: o primeiro veredito leva cerca de 1 ano |
| Agente que troca toda semana para as melhores recentes | Parece mais vivo | Perdeu em quase todas as simulações da seção 2 |
| IA criando regras ou decidindo operações | Mais ideias | Custo por uso; pode já conhecer o passado; difícil de provar. Pode ser reavaliada depois |
| Só a tela, sem agente | Mais curto | Ninguém mede o resultado |

## 12. Confirmado pelo dono em 27/12/2026

As três recomendações abaixo foram aceitas: seis "em teste", R$ 150 por dia também no dólar (depois trocado por R$ 500), MT5 ao vivo.

1. **As seis podem entrar no agente "em teste"**, mesmo com poucos dados em dezembro? *Recomendamos sim: é dinheiro fictício.*
2. **Limite diário no mini dólar:** manter R$ 150, que na prática para após a primeira perda, ou subir para R$ 400? *Recomendamos manter.* **Substituído no mesmo dia:** o dono informou perda máxima de R$ 500 a R$ 2.000; o limite passou a R$ 500 por ativo (seção 5).
3. **Fonte ao vivo:** MT5 ou ProfitDLL? *O MT5 basta para as etapas 2 a 4; a ProfitDLL só é necessária para usar os agressores ao vivo.*

## 13. Decisões deixadas para quem programar

Formato das tabelas, detalhes visuais, textos dos motivos, como sortear as ideias da semana e forma exata de calcular a chance de sorte (reaproveitar `src/b3/daily/judge.ts`).

Resultado simulado, antes do imposto. Não é recomendação de compra ou venda.
