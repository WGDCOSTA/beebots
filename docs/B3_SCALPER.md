# Laboratório scalper: mini índice e mini dólar

Testa operações curtas, de segundos a minutos, com os negócios reais publicados pela B3. Reprova os métodos que perdem dinheiro depois
dos custos ou que não ganham de entradas aleatórias. Não envia ordens e não recomenda compra ou venda.

## Primeira vez

Abra o PowerShell na pasta do projeto e rode, um de cada vez:

```
pnpm b3:scalp baixar
pnpm b3:scalp antigos
pnpm b3:scalp testar
```

Depois abra o atalho **Beebots B3** e entre na aba **Scalper**.

O `baixar` pode levar meia hora ou mais: a B3 recusa pedidos rápidos, então ele espera entre um arquivo e outro. Se parar no meio, rode de
novo; o que já veio está guardado. O `antigos` leva menos de um minuto e só precisa
rodar uma vez. O `testar` leva cerca de 10 minutos.

## O time de agentes

Fica na página **Início** e começa sozinho quando o programa abre. **É dinheiro fictício: nenhuma ordem é enviada.**

A página mostra, de cima para baixo:

1. o resultado de hoje e quanto falta para a meta, o risco livre, o saldo e o cronômetro até a B3 abrir ou fechar (os horários estão em `src/b3/calendar-data.ts`; sem regra para a data, aparece "—");
2. **Agora**: sinais novos e operações abertas, também as do treino e do ouro, com stop e alvo em pontos e reais. Ao lado, a direção provável do dia;
3. as abelhas do time e as últimas operações delas;
4. **Em treino**: uma linha por abelha, com quem está em operação no alto. Clique para ver a regra, a conta e os sinais;
5. notícias, mercados lá fora e ouro em resumo. Tudo de cada um está em `#/b3/noticias`, `#/b3/exterior` e `#/b3/ouro`.

Um alerta da Gazeta e um erro do programa aparecem no alto. Os avisos de manutenção ficam juntos em uma linha.

- São **26 abelhas**, uma por regra, cada uma com avatar, conta e operações próprias. Três formam o time, todas do mini índice (Mola, Aurora e Faísca); 21 estão **em treino**, e o dinheiro delas não entra na conta do time; duas estão **aposentadas** (Rebelde e Gangorra).
  - Em 30/12/2026, depois da [prova de 2014 a 2018](#a-prova-de-2014-a-2018), o dono tirou do time as três do mini dólar (Trovão, Serena e Pico) e aposentou as duas. As aposentadas não dão mais sinais nem entram no diário.
- Cada entrada usa de **1 a 5 contratos**: quantos couberem em R$ 500 de risco até o stop, e pelo menos 1.
- O time pode ter várias posições ao mesmo tempo. A perda do dia, somada ao risco das posições abertas, **não passa de R$ 2.000**, a não ser que o preço salte o stop.
- Cada abelha para no dia depois de 3 stops seguidos. **Larga para sempre** a regra que cair mais que o limite dela, contado por contrato com os números do `diario` da noite.
- Só entra em sinal visto na hora. Quando não entra, anota o motivo.
- **Pausa por notícia:** ninguém entra de 5 minutos antes a 15 minutos depois do IPCA, do IPCA-15, do PIB e do emprego e da inflação dos EUA, nem até 1 hora
  depois da decisão do Fed. Vale para o time e para o treino. Quem já está em operação continua, com o stop. O Copom aparece no dia, sem pausa, porque decide
  depois do fechamento. Os sinais continuam na tela e no diário, então dá para comparar depois.
  - As datas do IBGE são buscadas pelo `diario` da noite. As dos EUA e do Copom estão no programa até 31/12/2027. Se faltarem, a página Início avisa.
  - Nos anos antigos a pausa **quase não mudou o resultado**: ela evitaria 138 de cerca de 8.300 operações, que somadas perderam R$ 149 com 1 contrato. Essa conta não
    inclui a inflação dos EUA e usa a primeira sexta-feira do mês para o emprego. É proteção contra preço ruim na hora da notícia, que o teste não enxerga.
- O saldo começa em **04/01/2027**. Antes disso, as operações aparecem como **ensaio**.

**Sobre a meta de R$ 500 a R$ 2.000 por dia:** na prova de 2014 a 2018, com 1 contrato e já com custos, as três do time renderam juntas em média R$ 33 por dia, bem longe da meta. Em dezembro de 2026, perderam.
Só os dias novos dirão se funciona.

## Toda noite: não pule

Depois das 21h, rode:

```
pnpm b3:scalp diario
```

Ele baixa o pregão do dia e anota o que as regras criadas aqui teriam feito. Substitui o antigo `baixar`. **A B3 só mantém esses arquivos no ar por
cerca de um mês**, e o dia que ninguém baixou nesse prazo se perde. Se a B3 recusar ou ainda não tiver publicado, ele avisa; rode de novo mais tarde
ou no dia seguinte. Rodar duas vezes não repete nada.

Para o Windows rodar sozinho às 21h40, cole no PowerShell, trocando `C:\beebots` pela pasta do projeto. O computador precisa estar ligado nessa hora.

```
schtasks /create /tn "Beebots diario" /sc daily /st 21:40 /tr "cmd /c cd /d C:\beebots && pnpm b3:scalp diario > data\b3\diario.log 2>&1"
```

Guarde uma cópia da pasta `data\b3` de vez em quando: o diário não pode ser refeito depois que a B3 apaga os arquivos.

Para atualizar o laboratório, com todos os métodos, rode `pnpm b3:scalp testar` quando quiser.

## Sinais ao vivo

Ficam no alto da aba **Scalper**. As regras do diário são avaliadas a cada candle de 5 minutos, com os preços do leitor. **São candidatas, ainda sem
prova**, e a tela não envia ordens.

Para funcionar, precisa de duas coisas:
1. O **Beebots B3** e o **leitor** ligados (veja [B3_FASE1.md](B3_FASE1.md)).
2. Os **pregões anteriores**: rode `pnpm b3:scalp diario` toda noite. As regras precisam de pelo menos 5 pregões seguidos, incluindo o último.

| A tela mostra | Quer dizer |
|---|---|
| **NOVO** | O candle acabou de fechar. Vale por 60 segundos, ou até o preço andar um quarto da distância do stop |
| **PASSOU** | Não entre mais. A simulação continua, para medir o resultado |
| **ATRASADO** | O sinal foi descoberto tarde, porque o programa estava desligado ou a cotação, parada. Só para registro |
| ■ **Cotação parada**, **Em leilão**, **Leitor parado** | Sem direção e sem sinal novo até os preços voltarem |
| **estimado** | O fim da operação foi refeito com os candles de 1 minuto, porque a tela não viu os preços |

- Stop e alvo vêm em **pontos** e em **reais**, para 1 contrato: o valor bruto (pontos × R$ 0,20 no WIN, × R$ 10 no WDO) e o valor com custos.
- **Tamanho máximo** é quantos contratos cabem em R$ 500 de risco até o stop, sempre arredondado para baixo e pelo valor bruto. É só a conta: a simulação usa 1.
- O **som** começa desligado. Ligado, toca só nos sinais novos do time.
- As 21 regras em observação ficam recolhidas, sem convite e sem som.
- O que apareceu não muda nem é apagado. Depois do `diario` da noite, a **Conferência** compara os sinais da tela com os negócios da B3 e explica cada diferença.
- **Uma vez por mês**, no último dia de um contrato do dólar, o leitor pode acompanhar um contrato e as regras usarem o seguinte. Nesse dia a tela avisa e fica sem sinais do dólar.

Conferido com 13 pregões reais de dezembro de 2026, repetidos segundo a segundo no programa: 170 sinais das 24 regras de então foram os mesmos do diário da noite, e 5 anotações não bateram: 2 só ao vivo e 3 só à noite, todas de regras que usam a VWAP, que ao vivo é calculada por minuto. **Ainda falta conferir com o MetaTrader 5 de verdade.**

## A direção provável e a página de estatísticas

Na página inicial, **Direção provável do dia** mostra, para o mini índice e o mini dólar, em quantos dias antigos parecidos com hoje o pregão fechou do lado em que já está. "Parecido" é a mesma hora e a mesma distância do fechamento anterior. Abaixo de 0,3% de distância, aparece "Sem direção". O S&P 500 aparece ao lado, para saber se aponta para o mesmo lado.

Leia sempre a segunda linha, **Daqui até o fim do pregão**. Às 12h, com o mini índice entre 0,7% e 1,2% longe do fechamento anterior, o dia fechou desse lado em 83% das vezes, mas o preço só andou mais para esse lado em 46%. A direção descreve o dia. Não é sinal de entrada, e nenhuma abelha a usa.

O S&P 500 quase não muda essa conta: com ele a favor, o mini índice fechou do mesmo lado em 85% das vezes; com ele contra, em 83%. O preço daqui já contém o que houve lá fora.

Em **Estatísticas** (`#/b3/estatisticas`) há duas visões para cada um dos dois. Com o leitor ligado, a página abre em **Ao vivo**; sem ele, em **Probabilidades**.

| Ao vivo | O que mostra |
|---|---|
| O que está chegando | Cotação, agressão, book, fita e corretoras: ● chegando, ○ esperando |
| Preço e saldo dos agressores | Os dois minuto a minuto, na mesma linha do tempo |
| Saldo a cada 15 minutos | Compra menos venda agressoras em cada bloco |
| Contratos por preço | Quanto foi comprado e vendido agredindo em cada faixa de preço |
| Book de ofertas | Os 10 melhores preços de cada lado |
| Fita | As últimas 40 ordens agressoras, com pausa e filtro de lotes grandes (100 no mini índice, 20 no mini dólar) |
| Leituras do book e da fita | Fila mais cheia de um lado, lote muito acima dos outros, ritmo acelerado, lotes grandes de um lado só, varrida |
| Sinais das regras | As regras candidatas do ativo, com entrada, stop e alvo quando há sinal |
| Corretoras agredindo | Só com a ProfitDLL |

As leituras descrevem o momento, e nenhuma abelha as usa. **Cada uma é gravada com o que o preço fez 1, 5, 15 e 30 minutos depois**, para descobrir se alguma acerta mais que o acaso. A gravação é automática com o leitor ligado, fica em `data/b3/b3.sqlite` e nunca é apagada. Como a conta é feita:

- O preço de partida é o do meio entre compra e venda, 2 segundos depois da leitura. O movimento que já aconteceu não conta.
- Uma leitura que pisca vale um caso; ela só conta de novo depois de 1 minuto sem aparecer.
- Em cada tempo, um caso só entra depois que o anterior da mesma leitura terminou, para o mesmo movimento não contar duas vezes.
- Sem preço confiável na hora certa, o resultado fica vazio. Ele não é adivinhado.
- **Antes de 20 pregões, a página não conclui nada.** Depois, um ● exige 30 casos e 3 desvios, contando também que os casos de um mesmo dia andam juntos.
- Se um limite de leitura mudar no programa, a contagem recomeça.

| Probabilidades | O que mostra |
|---|---|
| O dia fecha do lado em que já está? | A conta completa da direção provável, por hora e distância |
| O que o preço fez depois de cada agressão | Em quantos por cento das vezes o preço foi para o lado esperado em 1, 5, 15 e 30 minutos, ao lado da faixa do acaso |
| O que o preço fez depois de cada leitura do book e da fita | A mesma conta, com as leituras gravadas ao vivo no seu computador |
| Quanto o preço costuma andar em cada hora | Da mínima à máxima, em pontos e reais por contrato |
| Mercado americano a favor ou contra | O mesmo fechamento, separado pelo S&P 500 |
| Abriu longe | Em quantos dias o gap de abertura fechou |
| O estilo de cada corretora ao agredir | Parte da agressão, tamanho das ordens e saldo do último pregão |

**O que as reações dizem hoje:** nos pregões de 27/11 a 23/12/2026, nenhuma das 8 reações, em nenhum dos 4 tempos, se afasta do acaso. Quando o seu diário tiver tantos pregões quanto essa amostra (19 no mini índice, 18 no mini dólar), a página passa a usar o seu diário. Um ● marca o que se afastar do acaso: 3 desvios ou mais, porque são 32 contas olhadas juntas.

**Os agressores ao vivo** vêm do leitor, somados de 10 em 10 segundos desde a abertura. O book e a fita chegam a cada segundo e não são guardados, só as leituras feitas com eles: a fita começa quando o leitor abre. Limites:

- O MetaTrader 5 não diz a corretora de cada negócio. A ProfitDLL manda o código dela, mas falta confirmar com a sua assinatura que ele vem nos minis. Entre as reações ao vivo, faltam a varrida e as ondas de XP, BTG, Toro e UBS.
- O book depende de a corretora liberá-lo no MetaTrader 5. No leilão, a página diz que é leilão e não mostra os preços.
- Em algumas corretoras, o MetaTrader 5 marca todo negócio como compra. Se for o caso da Clear, a página diz "A corretora não informa quem agrediu" em vez de mostrar números falsos, e a fita fica sem lado.
- Se os agressores somarem menos de 90% ou mais de 110% dos contratos do dia, a página avisa.
- Isso foi testado com um MetaTrader 5 simulado e com negócios reais da B3. Falta ver com a sua conta: no primeiro dia, compare o saldo de agressão, o book e a fita com os do Profit. Com a ProfitDLL, confira também no manual que o negócio de tipo 2 é compra agressora e o 3, venda agressora.

**De onde vêm as contas antigas:** mini índice de dez/2010 a 2014 e de 2021 a 2023; mini dólar de 2017 a jan/2021. A página mostra quanto cada número muda entre as duas épocas. São dias passados: o mercado de hoje pode ser diferente.

### A página dos agressores

`#/b3/agressores` acompanha, no mini índice e no mini dólar, quem agride o mercado. Precisa do MetaTrader 5 ou da ProfitDLL. Sem eles, mostra só as estatísticas.

- **Cenários agora:** cinco cenários conhecidos (impulso, absorção, absorção no topo ou fundo, exaustão e divergência), com cada condição, quanto falta e desde quando. "Montando" é quando todas as condições foram atingidas ou estão perto. Os totais ao vivo não dizem a corretora, então as outras três reações do diário ficam de fora.
- **Sinal em observação:** quando um cenário fica completo, a página abre uma operação fictícia 10 segundos depois. Stop e alvo ficam à mesma distância, 2 vezes o que o preço costuma andar em 5 minutos, e ela sai sozinha em 30 minutos. Mostra pontos, reais e contratos para arriscar até R$ 500, com no máximo 5 contratos. Nenhuma abelha usa esses sinais e nenhuma ordem é enviada. Com o som ligado, a página toca quando surge um.
- **O dia deles:** saldo minuto a minuto com os cenários marcados, contratos por preço, fita, corretoras ao vivo (só ProfitDLL) e o resultado de cada cenário de hoje.
- **Como eles se comportam:** no que cada cenário deu, o hábito de cada corretora e as horas de mais agressão. "Insiste no lado" e "troca de lado" só aparecem quando a diferença passa do acaso.

**O que os pregões de 27/11 a 23/12/2026 mostraram** (19 do mini índice, 16 do mini dólar):

| Cenário | WIN: completou | WIN: ganhas | WIN: média com custo | WDO: completou | WDO: ganhas | WDO: média com custo |
|---|---|---|---|---|---|---|
| Impulso | 34% | 51% de 213 | −16 pontos | 43% | 50% de 125 | −1,5 |
| Absorção | 6% | 61% de 31 | +125 | 20% | 47% de 104 | −1,8 |
| Absorção no topo ou fundo | 18% | 52% de 82 | −12 | 24% | 52% de 97 | −1,6 |
| Exaustão | 33% | 52% de 203 | −12 | 39% | 51% de 115 | −1,5 |
| Divergência | 16% | 35% de 34 | −83 | 39% | 48% de 109 | −1,8 |

Nenhum sai da faixa do acaso. A absorção no mini índice é a mais promissora, mas 31 casos são poucos. Os pregões gravados pelo leitor entram no lugar destes quando chegarem ao mesmo número. Só contam os vistos quase inteiros.

### A página de indicadores

`#/b3/indicadores` lê **42 indicadores** do mini índice, do mini dólar e do ouro (33 no ouro), em candles de 1, 5, 15, 30 e 60 minutos. No lugar de uma "confiança", cada um mostra **quantas vezes a mesma leitura deu certo em dias antigos**.

| Família | Indicadores |
|---|---|
| Tendência | Médias 9 e 21, média de 200, Hull, VWMA, MACD, ADX, Ichimoku, SAR, SuperTrend, Aroon, Vortex, TRIX |
| Força do movimento | IFR, IFR estocástico, estocástico, Williams %R, CCI, ROC, Ultimate, Awesome, TSI |
| Volatilidade | Bollinger, Keltner, Donchian, ATR, desvio padrão, Choppiness, aperto |
| Volume | MFI, OBV, CMF, acumulação e distribuição, VWAP, Force Index, perfil de volume, volume relativo |
| Níveis de preço | Pivôs, Camarilla, Fibonacci, máxima e mínima de ontem, faixa da abertura, números redondos |

- **Placar das famílias:** cada família tem um voto. Ela vota quando um lado passa o outro em pelo menos um terço dos membros. Há maioria com 2 votos de diferença. ATR, desvio, Choppiness, aperto e volume relativo não votam: dizem quanto o preço anda, não o lado.
- **Sua escolha:** desmarque o que não usa e mude os períodos. Fica guardado no navegador. Com outro período, ou com indicadores desmarcados no placar, a página diz que o acerto não foi medido.
- **Por que o preço está andando:** compara os últimos 6 candles com o comum e lista o que aconteceu junto: níveis cruzados, agressores, notícias, agenda e mercado de fora. Acontecer junto não prova a causa. Sem nada, a página diz "Sem causa visível".
- **Marcações:** quem entrou numa leitura em cada candle, as reações dos agressores e as operações simuladas, da mais nova para a mais antiga.
- **Os agressores** aparecem ao lado do placar, sem votar: não há anos antigos de agressão para medir.
- As leituras usam só candles fechados. Quando o candle em formação mudaria uma delas, o cartão avisa.
- **Para acrescentar um indicador:** a conta vai em `src/b3/indicators/calc.ts`, as palavras em `about.ts` e o acerto contado em `counts.ts`.

**O gráfico** é de candles e guarda até 300. Cabem 3 indicadores sobre o preço, mais o que está em exame, sobre o preço ou embaixo. Bolinhas marcam onde ele entrou numa leitura. Arraste para ver o passado, use + e − (ou dois dedos no celular) para aproximar e **Agora** para voltar. Com a cotação ao vivo, o
último candle se mexe a cada segundo; o indicador só usa candles fechados. O mesmo gráfico está na aba Scalper, em 1, 5 e 15 minutos.

- Ele marca as operações **simuladas** do time. Ao escolher uma na lista, aparecem a entrada, o stop e o alvo. As regras em observação só aparecem quando escolhidas.
- Sem cotação ao vivo, as operações abertas saem do gráfico, como nos cartões.
- Um stop longe demais fica fora do desenho, para não achatar os candles, mas vem escrito embaixo.
- O desenho usa a biblioteca gratuita Lightweight Charts™, da TradingView. **Os preços são os do Beebots**, não os da TradingView.

**Como foi contado:** um caso é o candle em que o indicador entra na leitura. A entrada é na abertura do candle seguinte, e o preço é seguido até o fechamento do 1º, 3º e 6º candle, dentro do mesmo dia. O acerto é comparado com o de um candle qualquer. A faixa do acaso tem 3 desvios e considera que os casos de um mesmo dia andam juntos. Um ● pede sair dessa faixa e ficar do mesmo lado nas duas épocas. "Pagou o custo" pede também ganho médio maior que entrar e sair nas duas.

| Ativo | 1 minuto | 5 minutos a 1 hora |
|---|---|---|
| Mini índice | 19 pregões, de 27/11 a 23/12/2026 | dez/2010 a jun/2014 (contrato cheio) e jun/2021 a out/2023 |
| Mini dólar | 18 pregões, de 27/11 a 22/12/2026 | mai/2017 a jan/2021 |
| Ouro | 2018, 2019 e jan/2025 a mai/2026 | 2006 a abr/2026 |

**O que a conta diz**, com os preços e custos de 28/12/2026:

| Ativo | Combinações | No acaso | Acertou mais, sem pagar o custo | Errou mais | Pagou o custo |
|---|---|---|---|---|---|
| Mini índice | 1.140 | 1.112 | 11 | 15 | 2 |
| Mini dólar | 1.140 | 1.120 | 12 | 8 | 0 |
| Ouro | 900 | 341 | 180 | 379 | 0 |

- Com mais de mil casos, o acerto ficou entre 43% e 58%. Nenhuma leitura chega perto dos 85% que alguns aplicativos anunciam.
- Duas pagaram, ambas no mini índice, 6 candles depois: SuperTrend virando para baixo em 30 minutos (61,1% de 252 casos) e ADX de alta em 60 minutos (64,9% de 94). São poucos casos, e em 3.180 combinações isso pode ser sorte.
- **Medição refeita em 30/12/2026.** Antes a conta partia do fechamento do candle, um preço que não se consegue na prática. O estocástico e o Ultimate sobrecomprados em 5 minutos apareciam como "pagou o custo". Com a entrada na abertura do candle seguinte, o ganho médio deles fica em 16,1 e 18,4 pontos, e em 10,5 e 13,5, contra 17,5 de custo: não pagam nas duas épocas.
- No ouro, seguir a tendência costumou errar mais que o acaso, e apostar na volta acertou um pouco mais, mas o ganho médio é menor que o custo de US$ 0,65 por onça.
- O placar das famílias não acertou mais que o acaso no mini índice. Juntar indicadores não criou uma vantagem.
- **O que funcionou foi medir a agitação:** com o ATR alto, o preço andou depois de 1,03 a 1,48 vez o comum, quase sempre acima de 1,15, nos três ativos. Isso ajuda no tamanho do stop, não no lado.

**Correção:** no mini índice, os candles de 2010 a 2014 não trazem o volume de verdade. O MFI tinha sido medido com eles. Agora, tudo o que usa volume no mini índice, e também o placar, conta só de jun/2021 a out/2023, em duas metades.

**Limites:** o ouro não tem os indicadores de volume, porque o histórico não o traz. O preço do ouro ao vivo é o da OKX, que difere alguns dólares do da corretora. O mini índice de 2010 a 2014 é o contrato cheio, com menos negócios. Em 1 minuto a amostra dos minis é pequena. Só a Gangorra, em treino, segue uma leitura desta página.

### O parecer das IAs

O botão **Analisar**, na página de indicadores, manda os mesmos dados do ativo a até quatro IAs ao mesmo tempo: Claude, ChatGPT, Kimi e GLM. Nenhuma vê a resposta das outras. Cada uma diz alta, queda ou "sem vantagem" para os próximos 30 minutos, o porquê, o que pesa contra e o preço que a faria mudar de ideia. A tela mostra também se mais da metade aponta para o mesmo lado.

**Para ligar:** cole em **Dados** a chave de API de cada empresa. Funciona com uma só, e a do Claude é a mesma da nota de impacto. A assinatura do aplicativo (ChatGPT Plus, Claude Pro) não serve: a API tem crédito próprio. Coloque um limite de gasto baixo em cada conta.

**O que vai para elas:** os últimos 40 candles, os indicadores escolhidos com o acerto medido de cada um, o placar das famílias, os agressores, o book e a fita, as manchetes, a agenda e os mercados de fora. Nada da sua conta. As chaves ficam em arquivos só deste computador e não entram na cópia de segurança.

**Custo:** no máximo 12 análises por dia, só quando você clica. A tela mostra o custo aproximado de cada uma, pelos preços de dezembro de 2026 em `src/b3/opinion/brains.ts`. O do Kimi veio de sites de terceiros, porque a tabela oficial não abriu. Vale o que cada empresa cobrar.

**Como é conferido:** a regra foi fixada antes do primeiro parecer.

- O preço conta a partir da hora em que a resposta chega, e é conferido 30 minutos depois, descontado o custo de entrar e sair.
- Pareceres com menos de 30 minutos entre um e outro contam uma vez só, mesmo de ativos diferentes.
- O veredito sai com 50 pareceres com lado de cada IA. São precisos 34 acertos; menos que isso, a sorte explica.
- Trocar o modelo, os dados ou a pergunta recomeça a conta (`VERSION`, em `src/b3/opinion/brains.ts`).

**Os sinais das IAs.** Junto com o parecer, cada IA pode sugerir até dois sinais, com a estratégia que ela mesma escolheu: região de entrada, stop, alvo e o porquê. Ela pode sugerir mesmo quando não vê vantagem nos próximos 30 minutos.

- **Aceitar e me avisar:** o programa avisa quando o preço toca a região e, depois, quando chega ao alvo, ao stop ou ao fim do prazo. O aviso sai em qualquer página, com o som ligado, e no celular. A região, o stop e o alvo aparecem no gráfico de candles.
- **Pontos, reais e contratos:** calculados pelo programa, não pela IA. São até 5 contratos, com no máximo R$ 500 de perda no stop, contados do pior preço da região. No ouro aparecem só dólares por onça.
- **Prazo:** 2 horas para tocar a região e mais 2 horas depois do toque. Nos minis, nada começa na última meia hora, e tudo termina 15 minutos antes do fechamento.
- **Preços sem sentido são descartados:** stop do lado errado, alvo que não paga o custo, preço a mais de 5% do atual. A tela diz quantos foram.
- **Se o preço já está na região** quando a IA responde, o toque conta na hora. Quem aceita depois recebe só o aviso do fim.
- **Sem cotação por mais de 2 minutos**, ou se o programa for reaberto, o sinal continua valendo, mas não entra na conta de acertos.
- **Como são conferidos:** aceitos e não aceitos, um de cada vez por IA, do preço no toque até a saída, já com o custo. O veredito sai uma vez, com os 50 primeiros de cada IA. A regra foi fixada antes do primeiro sinal (`src/b3/opinion/signals.ts`).

O parecer está em observação: nenhuma abelha usa e nenhuma ordem sai dele. Com o mercado fechado ou sem dados novos, nenhuma IA é consultada.

**Limite:** as chamadas foram testadas com respostas imitadas, no formato da documentação de cada empresa. Falta a primeira resposta de verdade, com as suas chaves.

### A Colmeia: a memória e a conversa das abelhas

`#/b3/colmeia` mostra o que as abelhas do mini índice e do mini dólar contam umas às outras depois de cada pregão do diário (`pnpm b3:scalp diario`), e o que ficou na memória.

- **Memória:** o mesmo tipo de grafo das abelhas de cripto, em `colmeia.sqlite`. Guarda só o que foi medido: resultado de cada abelha, com os agressores a favor ou contra, volume, hora e tipo de mercado; quem entra junto; os padrões dos agressores; o destino das ideias; e os alertas de notícia. É refeita a partir do diário, sem contar nada duas vezes.
- **Recados das abelhas:** frases prontas, preenchidas com os números do diário, com 1 contrato. Quem entrou até 30 minutos depois de outra responde a ela. Não custam nada.
- **Conversa das IAs:** cada IA com chave comenta na sua vez, lendo as anteriores; depois, havendo duas ou mais, cada uma responde uma vez. A tela marca "Opinião da IA" e avisa quando um número citado não está nos dados.
- **Voz de cada abelha:** em **Painel geral**, **Agentes**, você escolhe qual IA (Claude, ChatGPT, Kimi ou GLM) fala por cada abelha dos minis. Sem escolha, elas são divididas em rodízio entre as IAs que têm chave. A IA fala uma vez por pregão pelas suas abelhas que operaram, até 8, guarda as lições de cada uma e só sugere testes para elas. Tudo vai em uma pergunta só, dentro do mesmo teto. A voz não muda entrada, stop nem tamanho. Uma IA escolhida que está sem chave não é trocada por outra: a abelha fica sem voz.
- **Qual IA sugere melhor:** a tabela conta, para cada IA, as sugestões, quantas foram testadas e quantas passaram em cada prova. Lição com número que não está nos dados não é guardada.
- **Uma IA confere a outra:** na primeira rodada cada IA escreve suas lições e sugestões; na segunda, só confere as das outras com os dados. Uma lição só é lembrada nos próximos pregões se mais IAs concordarem do que discordarem. Empate conta como contestada. A contestada fica na tela, com o motivo, e não é repassada; a sugestão contestada não é testada. Com uma IA só, ninguém confere: as lições aparecem, mas não entram na memória.
- **Teto por dia:** começa em zero, com as IAs desligadas. As opções são US$ 0,25, 0,50, 1 e 2, somando todas. Uma pergunta só começa se o pior custo estimado couber; se a resposta se perder, conta esse pior custo. O botão Analisar tem limite próprio.
- **Ensaio:** antes de 04/01/2027 os números são de ensaio. Eles saem da memória quando o primeiro pregão que conta chegar.

- **Sugestões de teste:** ao comentar, uma IA pode sugerir uma abelha com uma peça trocada, escolhida de uma lista fechada, a mesma da busca semanal. Só vale para abelhas com 30 operações ou mais na memória. A busca da semana aceita até 2 sugestões, dentro do limite de 5 ideias; a preferência é do que mais IAs sugeriram. Com poucos lugares no estágio, a ideia achada nos resultados tem a vez primeiro. Motivo com número que não está nos dados é recusado, e sugestão sem lugar vence em 14 dias.

A colmeia não abre operação, não muda limite nem altera regra. Dela saem só as sugestões, e um teste do código confere isso. As lições das IAs são opiniões, ainda sem prova.

**Limites:** só entram o mini índice e o mini dólar. O tipo de mercado só existe nos pregões escritos a partir de 30/12/2026. ChatGPT, Kimi e GLM já conversaram com chaves de verdade, em uma cópia do pregão de 28/12/2026 (cerca de US$ 0,16 as três). Em outro teste, as três contestaram duas lições erradas e aprovaram a certa. O Claude ainda não foi testado com chave de verdade.

- **Tipo de mercado:** o diário guarda, para cada operação, se o mercado estava agitado ou calmo e em tendência ou de lado no fechamento que deu o sinal, nos candles da própria regra. É a mesma medida das ideias “só com mercado agitado”. Só observa: nenhuma regra muda por causa disso.

`#/b3/colmeia/mapa` é o mapa ao vivo: o caminho de cada ideia por seis paradas (nasceu, passado, estágio, vaga, time e prova). Toque em uma ideia para ler o motivo, os números de cada parada e por que ela parou. A página se atualiza a cada 30 segundos, mas as ideias só andam quando o diário roda. O mapa mostra quais ideias vieram da conversa.

### O segundo voto do Jev, só gravado

`#/b3/colmeia/jev` mostra se o Jev, o mesmo que decide pelas abelhas de cripto, saberia separar os sinais bons dos ruins do mini índice e do mini dólar.

- **O que ele faz:** a cada sinal dado na hora, recebe os dados daquele momento (hora, tipo de mercado, volume, agressores dos últimos 5 minutos, distância do stop e do alvo, resultado da regra até ali) e responde entrar ou ficar de fora, com a certeza.
- **O que ele não faz:** a abelha não espera nem lê o voto. Ele não abre, não barra e não encerra operação, e não muda stop nem número de contratos. Um teste do código confere que nada que opera recebe o voto.
- **Para ligar:** cole a sua chave da TypeSafe em **Dados**, **Jev: segundo voto**. Ele passa a votar, com teto de US$ 0,10 por dia; na tela dá para mudar para US$ 0,25, 0,50 ou 1, ou desligar.
- **Voto atrasado não conta:** depois de 10 segundos do sinal, ou se o Jev falhar, o sinal fica sem voto e não é perguntado de novo.
- **O que conta como “entrar”:** a chance que o Jev dá de entrar passa de um corte fixado antes da contagem: 12% no mini índice e 35% no mini dólar. O modelo atual dá notas baixas a quase tudo; o corte fica perto do meio do que ele deu em dezembro de 2026.
- **Uma conclusão para cada ativo**, com os primeiros 40 pregões com voto a partir de 04/01/2027. Precisa de 30 operações de cada lado. Para o voto servir, os sinais recusados têm de ter perdido dinheiro, e a diferença precisa ter menos de 2,5% de chance de ser sorte, contada por pregão.
- **Rapidez:** ele responde em cerca de 0,1 segundo (medido na nuvem; na sua internet pode ser mais). Sinais do mesmo fechamento são perguntados ao mesmo tempo.
- Trocar o modelo, a pergunta, o corte ou os dados recomeça a contagem (`VOTE` em `src/b3/jev/second.ts`). Os votos ficam em `jev.sqlite`; a chave, em `jev.json`, fora da cópia de segurança.

Se ele passar, barrar entradas ainda será outra versão das regras, contada à parte.

**A prova nos anos antigos (31/12/2026).** Oito juízes deram nota às mesmas operações de 22 regras. Os primeiros 60% dos pregões serviram para escolher cortes e pesos; os números abaixo são dos 40% finais. O critério foi escrito antes dos votos: menos de 0,6% de chance de ser sorte, e os sinais recusados no prejuízo. **Nenhum passou.**

| Juiz | Operações julgadas | Chance de ser sorte |
|---|---|---|
| Jev 1.16, a mesma pergunta (o que ficou) | 2.131 | 2,5% |
| GLM 5.4 | 2.110 | 21% |
| Jev 1.16 com nove perguntas estreitas, junto com a conta sem IA | 2.131 | 31% |
| Conta sem IA, com os mesmos dados | 2.131 | 33% |
| ChatGPT 6.2 | 1.610 | 45% |
| Kimi K3.1 | 490 | 56% |
| Jev 1.13, a mesma pergunta (o de antes) | 2.131 | 60% |
| Jev 1.16 com nove perguntas estreitas | 2.131 | 65% |

O Jev 1.16, com 1 contrato e o corte de cada ativo tirado dos primeiros 60%:

| Ativo | O Jev disse | Ganhas | Pontos | Bruto | Com as taxas | Por operação |
|---|---|---|---|---|---|---|
| Mini índice | Entrar | 193 de 375 | +40.110 | R$ 8.022 | R$ 7.834 | R$ 20,89 |
| Mini índice | Ficar de fora | 165 de 352 | +39.960 | R$ 7.992 | R$ 7.816 | R$ 22,20 |
| Mini dólar | Entrar | 424 de 811 | +5.646 | R$ 56.460 | R$ 54.514 | R$ 67,22 |
| Mini dólar | Ficar de fora | 271 de 593 | +1.840 | R$ 18.400 | R$ 16.977 | R$ 28,63 |

O sinal existe só no mini dólar, e nos primeiros 60% ele não aparece. As regras foram escolhidas também por esses anos, então o lucro delas ali é otimista; a comparação é entre os dois grupos. Esses anos não têm os agressores, que o Jev recebe ao vivo. ChatGPT, Kimi e GLM julgaram dez operações por pergunta, para custar menos.

Uma primeira versão desta prova, do mesmo dia, mandou ao Jev a distância errada até o stop. Os números dela foram trocados por estes; a conclusão não mudou.

### Os 42 indicadores decididos por IA (31/12/2026)

Aqui a IA não aprova o sinal de uma abelha: ela mesma decide. A cada 30 minutos, das 10:00 até 1h30 antes do fim, cada juiz recebeu a leitura dos 42 indicadores e de 31 padrões (engolfo, martelo, topo duplo, rompimento, falso rompimento, abertura com salto e outros) e disse compra, venda ou fora. Nunca viu a data nem o preço.

- **Probabilidades:** nos primeiros 60% dos pregões foi contado quantas vezes o preço estava mais alto uma hora depois de cada leitura e de cada padrão, e nas 200 situações mais parecidas. Quase todos os juízes receberam esses números; o Jev foi testado com e sem eles.
- **A operação, igual para todos:** entra na abertura do candle seguinte, stop do tamanho de uma faixa típica de 30 minutos, alvo de 1,5 vez o stop, saída em até uma hora, com taxas e escorregão.
- **A prova são os 40% finais:** mini índice de julho de 2022 a outubro de 2023 (137 pregões) e mini dólar de agosto de 2019 a janeiro de 2021 (364 pregões). O critério foi escrito antes: menos de 0,6% de chance de ser sorte e lucro nos dois ativos. **Nenhum passou.**

Um terço das notas, as mais fortes, com 1 contrato e depois dos custos. No placar das famílias entra mais de um terço, porque muitas notas empatam:

| Juiz | Mini índice: operações, acerto, líquido | Mini dólar: operações, acerto, líquido | Chance de ser sorte |
|---|---|---|---|
| Placar das famílias, sem IA | 1.055, 46%, −R$ 2.844 | 3.061, 44%, −R$ 42.136 | 1,4% |
| Jev 1.16, só as leituras | 577, 43%, −R$ 3.276 | 1.745, 43%, −R$ 23.848 | 2,5% |
| GLM (amostra) | 76, 54%, +R$ 128 | 244, 46%, −R$ 2.226 | 6,8% |
| Conta estatística, sem IA | 531, 46%, −R$ 4.812 | 1.727, 45%, −R$ 23.035 | 20% |
| ChatGPT (amostra) | 70, 44%, −R$ 899 | 177, 44%, −R$ 3.135 | 46% |
| Situações parecidas, sem IA | 571, 47%, −R$ 2.970 | 1.764, 42%, −R$ 30.809 | 55% |
| Jev 1.16, com as probabilidades | 566, 44%, −R$ 6.160 | 1.925, 43%, −R$ 32.320 | 67% |
| Kimi (amostra) | 69, 35%, −R$ 1.822 | 132, 44%, −R$ 1.772 | 72% |

- **Por que não funciona:** as probabilidades ficam perto da metade. Das leituras e padrões que apareceram 200 vezes ou mais, o mais desequilibrado foi para um lado em 57% das vezes (fundo duplo no mini índice, e mercado andando no Choppiness), e com mais de 300 contas algumas ficam assim por acaso. Os custos pedem mais do que isso.
- **Mais contratos não consertam:** de 1 a 5 contratos pela força da nota, com até R$ 2.000 de perda no stop, o prejuízo cresceu nos dois ativos para todos os juízes, menos o GLM no mini índice (+R$ 648 em 76 operações, pouco para concluir).
- **Limites:** ChatGPT, Kimi e GLM julgaram de 445 a 875 momentos, contra 6.928 do Jev, e uma vantagem pequena poderia escapar. São anos antigos, sem agressores nem livro de ofertas.

Por isso nenhuma tela mostra esta decisão como sinal. As leituras e o histórico de cada indicador continuam em `#/b3/indicadores`.

### O placar: você, o Claude e o contrário do Claude

`#/b3/placar` compara, por contrato e com os custos, as operações do dono, os sinais do Claude e o que daria fazer o contrário deles.

- **Suas operações** são anotadas à mão, já encerradas: lado, contratos, preços médios, hora da entrada e se você seguiu o Claude, fez o contrário ou operou por conta própria. Ficam em `placar.sqlite`, só neste computador.
- **Os sinais do Claude** do botão Analisar entram sozinhos quando tocam a região e terminam. Os dados em conversa são anotados à mão. Sinal que não tocou a região não conta.
- **O contrário** usa a mesma entrada e a mesma saída com o lado trocado, e também paga os custos. Por isso os dois podem perder.
- **Custos:** das suas operações sai só a taxa, porque os preços já são os conseguidos. Dos sinais sai o custo completo do simulador (R$ 3,50 no mini índice e R$ 17,40 no mini dólar).
- **Conclusão:** uma vez para cada um, com as primeiras 50 operações a partir de 04/01/2027. A média precisa ficar 2,13 erros-padrão acima de zero, o que a sorte faria cerca de 1 vez em 20, somando os três.
- **O que veio antes de 04/01/2027 é ensaio:** a ideia de fazer o contrário nasceu desses dias, então eles não podem prová-la.

**Limites:** o programa não confere as anotações com a corretora. Deixar perdas de fora engana o placar; as apagadas são contadas na tela.

### A página de evolução

`#/b3/evolucao` mostra as 28 abelhas em um círculo, na ordem em que nasceram, ligadas aos 15 tipos de informação que as regras olham.

- **Linha tracejada:** a abelha nasceu da ideia de outra. A Gigante veio da Faísca; a Turbina, da Bailarina e do Ioiô.
- **Cor:** a fase (no time, em treino ou aposentada), o resultado nos anos antigos ou o resultado nos dias novos.
- **Número do centro:** pregões novos contados pelo diário, dos 250 do primeiro veredito.
- **Toque em uma abelha** para ver a origem, os indicadores, os resultados e quanto falta para ela se aposentar. Toque em um indicador para ver quem o usa.

A página muda sozinha com as contas das abelhas, o diário e as aposentadorias. Uma regra nova feita por nós entra à mão em
`dashboard/src/b3Lineage.ts`; um teste falha se ela for esquecida. As criadas pelas próprias abelhas aparecem em **Ideias em teste**.

## Como as abelhas aprendem sozinhas

Acontece no comando da noite, `pnpm b3:scalp diario`. Se o aprendizado falhar, o time segue com as mesmas regras. Rode `pnpm b3:scalp antigos` uma vez:
sem os anos antigos, quase nenhuma ideia tem motivo suficiente.

1. **A ideia.** Uma vez por semana nascem até 5 ideias, no máximo uma por regra. Cada uma é uma regra que já existe com **uma peça trocada**: o horário, o tipo
   de mercado (agitado, calmo, com tendência ou de lado), a distância do stop ou a saída. O motivo, com números, é gravado antes do teste e não pode ser alterado.
   Até 2 das 5 podem vir da conversa das IAs na Colmeia. Elas passam pelas mesmas provas e contam como as outras.
2. **O passado só reprova.** A ideia é testada nos últimos 60 pregões e nos anos antigos. Passar aqui não prova nada, porque foi olhando o passado que ela nasceu.
   O período do cofre fica de fora.
3. **O estágio.** Até 6 ideias por vez operam só no papel, em pregões que vieram depois delas. Com 60 pregões e 30 operações, cada uma é julgada **uma única
   vez**: precisa dar lucro com o dobro dos custos e ganhar de 95% das entradas sorteadas. Quem opera pouco sai aos 250 pregões.
4. **O time.** São 3 lugares por ativo, e uma ideia aprovada só entra quando há lugar. No mini índice, só se uma regra se aposentar. No mini dólar os 3 estão livres desde 30/12/2026, e ninguém é trocado por ter ido melhor nos
   últimos dias. Ela entra com um limite de queda próprio e se aposenta se passar dele.
5. **O selo “comprovada”.** Só sai com 250, 500 ou 750 pregões no time, e fica mais difícil a cada ideia que chega ao estágio. Em simulações sem vantagem nenhuma,
   o processo inteiro deu esse selo em menos de 5% das vezes.

Como a contagem começa em 04/01/2027, a primeira ideia só pode ser julgada por volta de abril. As abelhas nunca mudam os limites de perda, o número de contratos,
estas regras nem o que já foi anotado. Ideias que usem os marcadores e o agressor ficam para depois: precisam de 60 pregões novos com esses dados.

## A Gazeta: notícias e alertas

A Gazeta lê, a cada 2 minutos, InfoMoney, Money Times, Investing, MarketWatch, CNBC, Agência Brasil, o Fed e o Banco Central. Com a sua chave gratuita da **Finnhub**, lê também as
manchetes internacionais dela: abra **Dados**, **Notícias da Finnhub**, e cole a chave no computador onde o Beebots roda. Ela fica em `data\b3\finnhub.json`, não
aparece mais na tela e não entra na cópia de segurança.

- **Uma fonte sozinha** só aparece em Notícias, com o link.
- **Alerta:** duas fontes diferentes com o mesmo assunto grave em até 30 minutos, ou uma fonte e um salto do preço em 10 minutos (0,5% no mini índice, 0,4% no mini dólar).
- **O que o alerta faz:** as abelhas dos mercados atingidos ficam 15 minutos sem entrar, e o celular toca (dias úteis, das 8h às 18h30). Quem está em operação
  continua com o stop. São no máximo 4 alertas por dia, e o mesmo assunto só repete depois de 1 hora e com um novo salto do preço.

**A Finnhub, medida em 28/12/2026:** a chave funcionou e trouxe 100 manchetes de 3 dias, 93 da Reuters e 7 da CNBC. A mais nova já tinha 45 minutos. Como o alerta
precisa de uma notícia publicada há menos de 20 minutos, ela serve mais para ler do que para disparar; quem avisa a tempo são os sites. É uma medida de um dia só.

**Outras fontes olhadas em 28/12/2026:** nos planos gratuitos, a NewsAPI atrasa 24 horas, a GNews 12 horas e a Polygon (hoje Massive) atualiza de hora em hora; a Alpha
Vantage permite 25 pedidos por dia e a Marketaux, 100, com 3 notícias cada. Nenhuma avisa a tempo. A CNBC, sem chave, tinha uma notícia de 4 minutos e entrou.

**Limites:** as manchetes chegam de segundos a vários minutos depois do preço. É uma proteção, e não um sinal: não adivinha o lado e não abre operação. O assunto é
reconhecido por palavras fixas, em `src/b3/news/topics.ts`, que podem errar. Guerras que são notícia todo dia (Ucrânia, Gaza e Líbano) não contam. Cada alerta
anota o que o preço fez nos 15 minutos seguintes, em `alertas.sqlite`, para medir depois se vale a pena.

### A nota de impacto da IA, em observação

Desligada até você colar uma chave da Anthropic em **Dados**, **Claude: nota de impacto e parecer**. A cada notícia grave, o Claude dá uma nota de −1 a +1 para mini índice, mini
dólar e ouro. Nenhuma abelha lê essa nota. As regras foram escritas antes da primeira:

- só a primeira manchete de cada acontecimento, publicada há menos de 20 minutos, e só nos mercados com preço naquela hora;
- conta o preço de quando a nota ficou pronta e o de 15 minutos depois. Nota 0 e preço parado não contam; duas notas nos mesmos 15 minutos contam como uma;
- em cada mercado, **um único veredito**, com as primeiras 50 notas: precisa de 33 acertos. A sorte daria isso menos de 1 vez em 20, somando os três mercados;
- trocar o modelo ou o texto da pergunta recomeça a contagem (`VERSION` em `src/b3/news/critic.ts`).

Passar não basta para operar: ainda será preciso ver se o ganho paga os custos. Com poucas notícias graves por semana, as 50 notas podem levar meses.

**Custo e privacidade:** paga por uso, na sua conta da Anthropic, com no máximo 20 perguntas por dia. Vai só o título, o nome do site, a hora, o assunto e os mercados. A chave
fica em `data\b3\claude.json`, não aparece mais na tela e não entra na cópia de segurança. Chaves que administram a conta (`sk-ant-admin`) são recusadas.

## A página de mercados

`#/b3/mercados` mostra 46 índices de bolsas do mundo, mais dólar, petróleo, metais, VIX e Bitcoin: preço, variação do dia, do dia anterior, da semana, do mês e do
ano, a posição entre a mínima e a máxima de 12 meses e o horário de cada bolsa **no fuso do seu computador**, com a mudança de horário de cada país.

**Limites:** os preços vêm do serviço público do site do Yahoo, com até 20 minutos de atraso. Ele não é uma API oficial e pode mudar ou parar sem aviso. São pedidos só com a página
aberta, e nenhuma abelha os usa. Para seis
índices (Polônia, Tailândia, Vietnã, Filipinas, Arábia Saudita e Egito) a fonte só traz a variação do dia. Argentina, Chile e Colômbia ficaram de fora por falta de dados.

No alto ficam o **mapa** e os **relógios**. O mapa mostra as 41 praças, quais estão abertas e onde é noite agora. Cada relógio tem a hora de lá, o cronômetro até abrir, fechar
ou parar para o almoço, e um anel com a parte do pregão que já passou. O mostrador é claro onde é dia e escuro onde é noite. Quando um cronômetro zera, a página busca a situação de novo.

**Feriados:** os dias sem pregão e os mais curtos de cada bolsa estão em `src/b3/world/holidays.ts`, até o fim de 2027, com a origem de cada lista. “Previsto” marca as datas que a
bolsa ainda não confirmou, quase todas do calendário lunar; se chegar um preço do dia, vale o preço. Uma parada fora da lista aparece como “Sem negócios” cerca de uma hora depois da
abertura. As listas de 2028 precisam ser acrescentadas até dezembro de 2027.

**Horário:** todas as telas e os avisos do celular usam o fuso do computador, com a hora de Brasília ao lado no alto da página. As regras das abelhas continuam no horário de Brasília,
que é o do pregão, e os comandos do terminal também.

O contorno dos continentes é do Natural Earth, de domínio público, e vem junto com o programa.

## O Painel geral

`#/admin`, no link **Painel geral** do alto das telas. É um painel só para os dois programas: o do Brasil, que também cuida do forex, do ouro e dos índices, e o de cripto. Eles continuam separados, cada um com a sua senha e os seus
dados. A mesma senha é tentada nos dois; se forem diferentes, você entra em um e depois no outro. A de cripto é pedida de novo quando a página é recarregada.

- **Visão geral:** se cada programa está funcionando, o que precisa de você e os números principais.
- **Brasil (B3):**
  - **Saúde:** leitor, atraso dos preços, cópia de segurança, celular e problemas do dia.
  - **Agentes:** quem está em treino, com o botão de pausar e, nas abelhas dos minis, a IA que fala por ela na Colmeia. Uma abelha pausada não entra em operação nova; a que estiver aberta segue até o fim.
  - **Limites:** perda por operação e por dia, de R$ 500 a R$ 2.000, e de 1 a 5 contratos. Valem para as abelhas e para o tamanho sugerido nos sinais. O limite do dia vale separado para
    os minis, para o ouro, para o forex e para os índices. Nos minis entra sempre pelo menos 1 contrato, que sozinho pode passar do limite por operação.
  - **IAs:** chaves, respostas e custo estimado de hoje e de 30 dias.
  - **Sinais das IAs:** quantos foram gravados e o acerto de cada IA.
- **Forex e ouro:** as quatro abelhas desses mercados, no mesmo formato do painel de cripto e em português.
  - **Painel:** saldo, resultado, operações abertas, sinais e quanto do limite do dia já foi usado, com os gráficos de 24 horas, 7, 30 ou 90 dias.
  - **Operações:** acerto, ganho e perda médios, fator de lucro, custos, maior queda, resultado por ativo e por tipo de saída, e a lista para baixar em CSV.
  - **Sinais:** o que cada abelha fez com cada sinal, e por que ficou de fora.
  - **Mercado agora** e **Sistema:** preços, spreads, esticão de cada par, de onde vem cada preço e há quanto tempo.
  - **Abelhas, Limites e Calculadora:** pausar, mudar os limites (os mesmos do Brasil) e calcular o tamanho de uma operação sua.
  - O saldo começa em zero e só soma o que já fechou, com custos. É dinheiro fictício: ele não mostra a sua conta da corretora.
- **EUA e índices:** as mesmas partes, para a abelha do S&P 500, do Nasdaq e do Nikkei ([guia](B3_INDICES.md)). Em **Mercado agora** estão também as bolsas dos Estados
  Unidos, da Europa, da Ásia e as outras, com a variação do dia, da semana, do mês e do ano, e a que horas cada uma abre ou fecha.
- **Cripto:** o painel que já existia, ainda em inglês.

Os testes do passado foram feitos com R$ 500, R$ 2.000 e 5 contratos: com outros limites, o resultado será outro. As pausas e os limites ficam em `controles.json`, junto dos dados. Se
esse arquivo estragar, todas as abelhas param até você salvar os limites de novo. Nada no painel envia ordens nem liga dinheiro real.

A parte de cripto aparece quando o motor dela está aberto no mesmo computador, na porta 8080. Em outro endereço, use `B3_CRIPTO_URL` (veja `.env.example`); fora do computador ele
precisa começar com `https://`, porque a senha do dono passa por ali. No endereço público da cripto, a parte do Brasil não aparece: ela só abre no seu computador.

## O painel B3-flex

Fica no Painel geral, na aba **B3-flex** (`#/admin/b3-flex`). Tudo é dinheiro fictício: nada ali envia ordens.

- **Painel**: saldo, calendário dos pregões, resultado por hora e por dia da semana, cada abelha em cada hora, ganho contra
  risco, tamanho dos resultados, distância do topo e acerto das últimas 20. No alto você escolhe o grupo (Equipe, Em
  treino, Minhas versões, Todas) e de onde vêm os números: **Ao vivo** ou **Diário** (o que as regras teriam feito nos
  pregões guardados, com 1 contrato).
- **Colmeia**: o que cada abelha faz agora. Toque em uma para perguntar o que ela espera, por que entrou, como vai, o que
  já foi provado e quanto pode perder. As respostas saem dos números dela, sem IA. Dá para pôr até 4 lado a lado.
- **Mapa vivo**: os preços, as abelhas, os limites e as contas, ligados. As linhas andam quando uma abelha opera.
- **Laboratório**: o ranking unificado das estratégias (congeladas, aprendidas e da Oficina, separando pregões novos dos já
  vistos), a evolução das lições confirmadas e contestadas de cada IA, o placar das ideias sugeridas contra a busca da semana,
  o grafo interativo da memória da colmeia e a busca em grafo (`/b3/hive-mind`).
- **Oficina**: monte uma estratégia com 1 gatilho e até 6 filtros, horário, stop e saída, ou comece pela cópia de uma
  abelha.
- **Aparência**: quais gráficos aparecem, em que ordem, quantos lado a lado, de quanto em quanto tempo atualiza e um som
  quando uma abelha entra. Fica guardado no navegador.

### O que a Oficina prova, e o que não prova

O teste usa os pregões guardados e os anos antigos (`pnpm b3:scalp antigos`), com 1 contrato e custos. Nunca abre o cofre.
Ele compara com entradas sorteadas, dobra o custo e muda cada número em cerca de 15%. O melhor resultado possível é "vale
acompanhar sem dinheiro": mexer em uma estratégia olhando o passado é escolher pelo passado. A cada 100 ideias sem valor,
umas 5 passam na prova do sorteio, e por isso o painel conta quantas versões você já testou.

Salvar cria sempre uma versão nova; uma abelha nunca é alterada. **Acompanhar** faz a versão operar ao vivo com dinheiro
fictício, em uma conta separada da equipe, com no máximo 8 de cada vez. Antes das 9:00 de Brasília ela começa no mesmo
pregão; depois, no seguinte. Uma versão parada não volta: salve outra.

## O Prédio: quem pode sair do dinheiro fictício

Fica no Painel geral, na aba **O Prédio** (`#/admin/predio`). Só mostra: ninguém sobe de andar por ali e nada envia ordens.

- **Painel**: resumo, resultado acumulado, ganho contra risco, o quadro com todas as candidatas e as 6 provas, e quanto
  falta para cada uma.
- **O Prédio**: em que andar está cada abelha. Estágio, experiência e contrato ainda são projeto.
- **Candidatas**: uma a uma, com até 4 lado a lado.
- **Regras**: as provas e os limites, aprovados pelo dono em 30/12/2026.

As provas são 40 pregões que contam, 30 operações, lucro com o custo em dobro, ganhar de 95% das entradas sorteadas, queda
dentro do histórico e a prova do cofre. Só valem pregões a partir de 04/01/2027; o que veio antes aparece como **ensaio**.
A comparação com entradas sorteadas é feita pelo `pnpm b3:scalp diario`: para cada pregão que conta, 200 versões com o mesmo
número de operações, stop e alvo, em horas e lados sorteados. Fica guardada ao lado do diário e não muda o que ele diz. Se faltar
um pregão em que a abelha operou, a prova espera.

## O diário dos sinais

Fica no alto da aba **Scalper**. Serve para responder uma pergunta: as três regras do time ganham dinheiro em dias que ninguém tinha visto?

- **A contagem começa em 04/01/2027.** Dezembro aparece como **exemplo** e não entra na conta.
- **O primeiro veredito sai com 250 pregões**, cerca de um ano. Antes disso, lucro ou perda não prova nada.
- **Outras 21 regras ficam em observação**, em uma tabela separada. São anotadas do mesmo jeito, mas não entram na conta do time nem disputam
  vaga de sinal.
- **As regras estão congeladas.** Se alguém mudar uma delas no código, um teste falha.
- **Nada é apagado.** Um dia anotado não muda; se refeito ele der diferente, a diferença é guardada e a tela avisa.
- **Maior queda** é quanto a regra já devolveu desde o melhor momento. Passando do limite, ela deve sair.

As outras duas listas são **só observação**. Nenhuma cria nem filtra sinais:

- **Reações do mercado:** o que o preço fez 1, 5, 15 e 30 minutos depois de alguém agredir forte. Compare sempre com o custo, 17,5 pontos no mini índice e
  1,74 no mini dólar. A corretora é a da ordem: não dá para saber qual cliente estava por trás.
- **Marcadores:** 12 medidas no mini índice e 16 no mini dólar, no momento de cada sinal, separando os que ganharam dos que perderam.

São muitas medidas juntas, então algumas vão parecer boas por sorte. Só com 60 pregões novos uma delas pode virar ideia, e a ideia só é provada nos dias seguintes.

## Como ler a tela

Os valores são de 1 contrato, depois dos custos e antes do imposto de renda.

A lista mostra **o melhor teste de cada um dos 75 métodos**. Isso favorece todos eles: cada um foi testado em 3 tempos e várias saídas, e
aparece só a que deu mais certo. Toque em **Todos os testes** para ver o resto.

- **Acerto** e **Empata em** se leem juntos. Um método que acerta 60% parece bom, mas perde dinheiro se empata em 65%. O acerto precisa
  ficar acima do "Empata em".
- **Alvo curto** e **alvo longo** são duas saídas do mesmo método. O longo ganha mais por acerto e acerta menos.
- **Lucro curto** (só mini índice) sai assim que ganha R$ 5, 10, 20, 30 ou 50, já descontadas as taxas. O stop do método fica parado. Acerta
  mais vezes, mas uma perda apaga vários ganhos: olhe sempre o "Empata em".
- **Zero a zero** busca o alvo longo e leva o stop para um ponto que já paga as taxas. Há dois momentos: **ao ganhar o valor do risco** ou **assim que fica
  positivo**. O acerto sobe muito porque empatar conta como acerto, com R$ 0,50 de ganho. Isso não é lucro: olhe o Total.
- **Surf** (só mini índice) não tem alvo. Quando o ganho iguala o risco inicial, o stop passa a seguir os 2 últimos candles, só a favor da
  operação. Acerta menos vezes e ganha mais quando acerta. Olhe a coluna **Sem as 3 melhores**: se ela for negativa, todo o lucro veio de
  poucas operações.
- **Ganha de entradas aleatórias**: o método é comparado com 200 cópias que entram em dias e lados sorteados, com o mesmo stop e o mesmo
  alvo. Se não ganha de 95% delas, a regra de entrada não ajuda em nada.

| Situação | Significa |
|---|---|
| · Poucos dados | Menos de 30 operações ou de 15 pregões. Lucro aqui não quer dizer nada |
| ○ Reprovado | Perdeu dinheiro depois dos custos, não ganhou das entradas aleatórias, ou perdeu nos anos antigos |
| ◆ Promissor | Passou em um mês. **Isso não prova que funciona**: com 3.150 testes, alguns passam só por sorte |
| ◆ Pronto para o cofre | Passou nas provas com 12 meses de candles |
| ● Aprovado | Passou também no cofre. O próximo passo é acompanhar ao vivo, sem dinheiro |

### O que o zero a zero mostrou em dezembro de 2026

Média dos 57 métodos nos 3 tempos gráficos, comparando com o mesmo alvo longo sem essa saída:

| Saída | Acerto WIN | Por operação WIN | Acerto WDO | Por operação WDO |
|---|---|---|---|---|
| Alvo longo | 27% | −R$ 5,71 | 24% | −R$ 21,26 |
| Zero a zero ao ganhar o risco | 46% | −R$ 5,81 | 37% | −R$ 21,31 |
| Zero a zero assim que positivo | 81% | −R$ 4,43 | 61% | −R$ 20,59 |

O acerto triplica no mini índice e o prejuízo por operação quase não muda. Um acerto alto, sozinho, não diz nada.

## A prova dos anos antigos

Um mês engana. Por isso o que não foi reprovado no mês é repetido em candles de anos passados, publicados por outras pessoas:

| | Período | Candles | Origem |
|---|---|---|---|
| Mini dólar | mai/2017 a jan/2021, 914 pregões | 5 min | [iltonornelas](https://www.kaggle.com/datasets/iltonornelas/wdonm5) |
| Mini índice | jun/2021 a out/2023, com falhas, cerca de 400 pregões | 2 e 5 min | [rafaelgeder](https://www.kaggle.com/datasets/rafaelgeder/mini-index-futures-win-dataset), licença só para uso não comercial |

- Com 100 operações ou mais e prejuízo nesses anos, o teste é **reprovado**.
- Os candles escondem a ordem dos preços dentro deles, o que prejudica alvos pequenos. O programa mede esse erro no mês atual. Se a perda
  antiga for menor que ele, o teste fica em **Poucos dados**.
- Lucro nos anos antigos **não aprova** nada, só aparece na coluna **Anos antigos**. Para aprovar continuam valendo os 12 meses e o cofre.
- Não há candles antigos de 1 minuto, nem de 2 minutos no mini dólar: ali a coluna mostra "—" e um "Promissor" é mais fraco.

## Conferir no Profit (faça uma vez)

1. Rode `pnpm b3:scalp sortear`. Ele grava `data\b3\scalp-conferencia.csv`, com 5 operações sorteadas.
2. No Profit, abra o gráfico do contrato daquele dia, no tempo indicado, e procure cada horário.
3. Veja se o sinal existia e se o preço passou por ali.

O preço de entrada do arquivo já é 2 variações pior que o do mercado, e o de saída, 1 variação pior (menos quando saiu no alvo). Então, na
compra, a entrada aparece 10 pontos acima no mini índice e 1 ponto acima no mini dólar.

## Aprovação e cofre

Um mês serve para reprovar. Para aprovar são necessários 12 meses de candles de 1 minuto. Com eles guardados:

```
pnpm b3:scalp aprovar
```

São usados os 12 meses anteriores ao primeiro dia da triagem. Por isso é preciso baixar também o histórico antigo, como explica
[B3_HISTORICO.md](B3_HISTORICO.md): só deixar o programa ligado não basta. Ainda não sabemos se a Clear fornece candles tão
antigos; se faltar, o comando avisa quais. Quando um contrato vencido não vier, é usada a série contínua do MT5 (`WIN$N`, `WDO$N`).

Três meses ficam escondidos e não entram em nenhum resultado: é o **cofre**. Quem passar em tudo pode fazer a prova final, por exemplo:

```
pnpm b3:scalp cofre 9.1 WIN
```

O cofre só abre **uma vez por método e ativo**, mesmo que você mude o tempo ou o alvo. O programa pede confirmação antes.

## Custos usados

| | Mini índice (WIN) | Mini dólar (WDO) |
|---|---|---|
| Taxas por contrato, na entrada e de novo na saída | R$ 0,25 (conferido em notas de corretagem) | R$ 1,20 (**estimativa**) |
| Diferença de preço, ida e volta | 3 variações: 15 pontos, R$ 3,00 | 3 variações: 1,5 ponto, R$ 15,00 |
| **Total de uma ida e volta** | **R$ 3,50** | **R$ 17,40** |

A cobrança da corretora por encerrar uma posição esquecida no fim do dia não entra na conta, porque aqui toda operação fecha 15 minutos
antes do fim do pregão.

## De onde vieram as regras

| Método | Ideia |
|---|---|
| Fimathe clássico e PCM (versão pública) | Canal dos 4 primeiros candles do dia, repetido para cima e para baixo |
| Setups 9.1 e 9.2 (Larry Williams) | Virada e recuo da média de 9 |
| Ponto Contínuo (Stormer e Palex) | Recuo até a média de 21 |
| Holy Grail (Linda Raschke) | Recuo até a média de 20 em tendência forte |
| Segunda entrada (Al Brooks) | Segunda tentativa de retomar a tendência |
| Faixa de abertura (Toby Crabel) | Rompimento dos primeiros 15 minutos |
| Recuo na VWAP | Recuo a favor do preço médio do dia |

### Os 42 acrescentados

A venda é sempre a mesma regra de cabeça para baixo.

**Recuos a favor da tendência**

| Método | Ideia |
|---|---|
| 9.3 e 9.4 (Larry Williams) | Dois fechamentos contra, ou uma virada falsa, com a média de 9 subindo |
| PFR e 123 (Stormer) | Mínima nova que fecha em alta; ou três candles com o do meio mais baixo |
| Inside bar e barra ignorada | Pausa de um candle em tendência de alta |
| Recuo de Dave Landry | Mínima abaixo das duas anteriores, com a média de 21 subindo |
| Violação à média (Stormer) | Primeiro toque na média de 8 depois de 3 candles acima dela |
| Setup da Onda (Stormer e Palex) | Recuo à média de 21 e virada da média de 9 |
| Recuo ao pivô central (Frank Ochoa) | Volta à região central calculada com o dia anterior |
| Fair Value Gap (ICT) | Volta ao vazio deixado por três candles rápidos |

**Voltas, contra o movimento**

| Método | Ideia |
|---|---|
| IFR2 (Larry Connors) | IFR de 2 abaixo de 10, acima da média de 80; alvo na máxima dos 2 últimos candles |
| Médias de máximas e mínimas (Larry Williams) | Compra na média das mínimas, vende na das máximas |
| Bollinger e K1 de Keltner | Saiu da banda e fechou de volta; alvo na média |
| Volta à VWAP em 2 desvios | Afastou-se 2 desvios do preço médio do dia e fechou de volta; alvo na VWAP |
| Distância do fechamento de ontem (Gauss) | Andou meia amplitude média do dia contra o fechamento anterior |
| Príncipe de Nova York (Rodrigo Cohen) | Estocástico em extremo e candle de volta; alvo 100, stop 250, na proporção do índice |
| Médias de 5 e 10 contra o candle ([Arthur 777](https://www.youtube.com/watch?v=5k022RigBUQ)) | A média de 5 cruza a de 10 para cima no mesmo candle que volta e fecha nas médias; compra na máxima dele, alvo 50, stop 200, até o candle das 11h30. O autor usa 1 min no mini índice; 2 e 5 min, alvo longo e mini dólar são testes nossos |
| DT Trap (Stormer) | Primeiro candle que perde a mínima de ontem |
| Varrida da mínima de ontem (Raschke) | Perdeu a mínima de ontem e voltou, nos primeiros 90 min |
| Rompimento falso (Al Brooks) | Rompeu uma faixa estreita e voltou em até 6 candles |
| Volta da Camarilla (Nick Scott) | Toque e volta no nível 3, calculado com o dia anterior; alvo no fechamento de ontem |
| Oops (Larry Williams) | Abriu abaixo da mínima de ontem e voltou a ela |
| Fechamento do gap | Gap de 0,1% a 0,5%; alvo no fechamento de ontem |

**Rompimentos**

| Método | Ideia |
|---|---|
| Barra elefante (Oliver Velez) | Candle 1,3 vez maior que a média, perto da média de 21 |
| Rompimento da VWAP | Cruza o preço médio com volume, depois de 12 candles do outro lado |
| Rompimento e direção dos primeiros 5 min | Rompe a faixa, com volume; ou segue a direção dela |
| A favor do gap | Gap de 0,3% ou mais e rompimento dos primeiros 5 min |
| Rompimento da máxima de ontem e da primeira hora | Fechamento fora da faixa, uma vez por dia |
| Rompimento de caixote | 12 candles estreitos e fechamento fora, com volume |
| Agulhada do Didi | Médias de 3, 8 e 20 juntas que se abrem |
| Área de ruído com VWAP (Zarattini) | A cada meia hora, preço além da distância habitual da abertura |
| Média de 9 com a VWAP | Primeiro cruzamento do dia |
| TTM Squeeze (John Carter) | Bandas estreitas que se abrem |
| SuperTrend | Virada do indicador (10, 3) |
| Tendência desde a abertura (Al Brooks) | Dois candles fortes na primeira meia hora |
| Posição no dia às 13 h de Brasília | Preço perto da máxima do dia às 13 h |
| Rompimento por volatilidade (Larry Williams) | Metade da amplitude de ontem acima da abertura |

**Várias medidas juntas**

| Método | Ideia |
|---|---|
| Confluência de 4 famílias | Classifica o mercado em tendência ou lateral e exige 4 de 6 famílias de indicadores de acordo |

### Os 23 criados aqui

Os seis primeiros saíram de uma busca em cerca de um milhão de combinações de entrada, filtros e saída por mercado, no mini índice de 2021 e 2022, no índice
cheio de 2009 a 2013 e no mini dólar de 2017 a 2019. A lista de finalistas foi congelada antes de abrir os anos seguintes.

| Método | Pensado para | Ideia |
|---|---|---|
| Recuo à média de 21 após dia estreito | Mini índice | Entre 11 h e 14 h, toque na média de 21 e volta acima da de 9 |
| Varrida de ontem após dia de queda | Mini índice | Perdeu a mínima de ontem e voltou, com ontem em queda |
| Engolfo da manhã em dia curto | Mini índice | Candle que cobre o anterior, antes das 11 h, abaixo do fechamento de ontem |
| Varrida de ontem com o dia subindo | Mini dólar | A mesma varrida, já acima da abertura e ainda abaixo do fechamento de ontem |
| IFR2 perto do topo do dia | Mini dólar | IFR de 2 abaixo de 10, perto da máxima do dia, com ontem em queda |
| MACD da manhã após dia estreito | Mini dólar | Virada do MACD antes das 11 h, perto da máxima do dia |

O stop é uma parte da amplitude média dos últimos dias (20% ou 35%), e a operação pode durar até o fim do pregão. **São candidatos, não
estratégias aprovadas.** Os seis lucraram também nos anos que a busca não viu, mas foram escolhidos por isso. O grupo inteiro de finalistas
ganhou pouco nesses anos, menos do que o necessário para descartar sorte, e perdeu em dezembro de 2026. A coluna **Anos antigos** deles leva
um asterisco: foi de lá que saíram. O código está em `src/b3/scalp/own.ts`.

#### A segunda busca: médias e indicadores em todas as configurações

Foram cerca de 22 milhões de testes: médias simples, exponenciais, ponderadas e de Hull de 3 a 200 períodos, IFR, estocástico, CCI, MACD, DI, ADX, Bollinger,
Keltner, VWAP e rompimentos, a favor e contra, com até 2 filtros e 12 saídas. Cada configuração foi julgada **junto com as vizinhas**, para que um
número da sorte não vencesse. A escolha usou o índice de 2009 a 2014, o mini índice de 2021 e 2022 e o mini dólar de 2017 a 2019. As listas foram
congeladas antes de abrir os anos guardados.

| O que se viu | Número |
|---|---|
| Tipo de média, sozinho | Quase não muda: perdem de R$ 4 a R$ 9 por operação no índice, sejam simples, exponenciais, ponderadas ou de Hull |
| Alvo e stop curtos (8% da amplitude do dia) | Nenhuma das configurações ficou acima do limite |
| Melhor nota no mercado real e em mercados sorteados | Índice 2,4 e até 1,6; mini dólar 2,1 e até 1,2 |
| Finalistas nos anos guardados (5 min) | Lucro no grupo em todos os períodos, mas pequeno: índice de 2005 a 2009 t = 0,5; mini índice de 2023 t = 1,5; mini dólar de 2020 t = 0,9. O mínimo fixado antes era 2 |
| Finalistas em dezembro de 2026 (5 min) | **Prejuízo** no mini índice e no mini dólar |
| Modelo que cruza todos os indicadores e aprende sozinho | Não ganhou de forma clara em nenhum mercado |

Das que lucraram nos anos guardados também com o dobro dos custos, ficou a mais bem colocada de cada ideia:

| Método | Pensado para | Ideia |
|---|---|---|
| DI vira ao meio-dia após dia estreito | Mini índice | Entre 11 h e 14 h, o DI de 21 muda de lado; vai até o fim do dia |
| Contra a perda da VWAP após dia largo | Mini índice | A média de 5 perde a VWAP, abaixo do fechamento de ontem: compra a volta |
| MACD rápido no topo com médias caindo | Mini dólar | MACD 6, 19, 9 vira para cima perto da máxima, com a média de 20 abaixo da de 80 |
| Contra a virada do DI acima da VWAP | Mini dólar | O DI de 8 vira para baixo acima da VWAP, com as médias caindo: compra |

**Não estão aprovadas.** O grupo não passou no limite que tínhamos fixado, por isso ficam só em observação.

#### A varrida com stop de R$ 1.000

É a **Varrida de ontem após dia de queda**, com a mesma entrada e os mesmos alvos, mas com stop de R$ 1.000 (5.000 pontos no mini índice). Veio do teste de
stops mais largos em dez regras; esta foi a que mais ganhou com a mudança, então pode ser sorte. Também fica só em observação.

| Mini índice, anos antigos | Operações | Acerto | Total | Maior queda | Pior operação |
|---|---|---|---|---|---|
| Stop da regra | 212 | 44% | +R$ 2.679 | R$ 736 | −R$ 131 |
| Stop de R$ 1.000 | 154 | 65% | +R$ 4.577 | R$ 881 | −R$ 466 |

Nesses anos o stop de R$ 1.000 nunca foi atingido: a operação saiu no alvo ou no fim do dia. Uma perda de R$ 1.000 é possível.

#### Mais operações por dia

Nas mesmas 22 milhões de linhas, procuramos regras **mais frequentes** (pelo menos uma operação a cada 3 pregões) e que entrassem em **outros momentos** que as
regras acima. O critério foi escrito e a lista de 16 foi congelada antes de abrir os anos guardados. O mesmo processo, em mercados sorteados, quase não achou candidatas:
acima da nota 1 havia 2.276 configurações no índice real e até 14 nos sorteados; no mini dólar, 714 e até 5. É sinal de que há algo ali, não prova de lucro.

| Grupo das 16 nos anos guardados | Resultado |
|---|---|
| Mini dólar, 2020 | Lucro, t = 0,9; com o dobro dos custos, perto de zero |
| Mini índice, 2023 | Lucro, t = 0,9 |
| Índice cheio, 2005 a 2009 | Perto de zero; com o dobro dos custos, prejuízo |
| Mini dólar, dezembro de 2026 | **As oito perderam** |

Ficaram seis, todas **em treino**. As três do mini dólar passaram no critério fixado antes: lucro nos anos guardados mesmo com o dobro dos custos. As três do mini
índice **não passaram nele**: lucraram só com o custo normal. Outras duas foram tiradas na conferência com o simulador do programa.

| Método | Pensado para | Ideia | Por dia | Anos guardados | Dezembro de 2026 |
|---|---|---|---|---|---|
| IFR3 recua no topo após dia estreito | Mini índice | O IFR de 3 recua de 95 perto da máxima do dia | 0,38 | 52 op., +R$ 82 | 5 op., −R$ 370 |
| Repique na média de 21 ao meio-dia | Mini índice | Em queda, o preço volta à média de 21 entre 11 h e 14 h: compra a virada | 0,43 | 53 op., +R$ 1.162 | 11 op., −R$ 260 |
| Contra a virada do MACD | Mini índice | MACD 3, 10, 16 vira para baixo entre a VWAP e o fechamento de ontem: compra o recuo | 0,50 | 57 op., +R$ 920 | 4 op., +R$ 471 |
| Repique abaixo da média de 200 | Mini dólar | O preço volta à média de 9, abaixo da de 200, com o dia subindo | 0,40 | 115 op., +R$ 5.239 | 3 op., −R$ 52 |
| Contra a perda da mínima de 6 | Mini dólar | Perde a mínima de 6 candles com o dia subindo: compra o recuo | 0,37 | 105 op., +R$ 7.113 | 8 op., −R$ 1.019 |
| MACD vira acima da VWAP | Mini dólar | MACD 12, 26, 9 vira para cima, com as médias de 20 e 80 caindo | 0,64 | 173 op., +R$ 4.525 | 9 op., −R$ 807 |

Valores com 1 contrato. Anos guardados: 2023 no mini índice, de 2020 a janeiro de 2021 no mini dólar.

**Por que não entraram no time.** Com até 5 contratos, R$ 500 de risco por operação e limite de R$ 2.000 por dia, sorteando dias dos anos antigos:

| | Operações por dia | Média por dia | Dias de R$ 500 ou mais | Queda comum em 1 ano | Queda nos 5% piores casos | Dezembro de 2026, 19 pregões |
|---|---|---|---|---|---|---|
| O time de seis | 2,3 | R$ 189 | 29% | R$ 5.100 | R$ 9.000 | −R$ 1.782 |
| O time mais as seis novas | 4,4 | R$ 269 | 35% | R$ 10.100 | R$ 17.700 | −R$ 4.769 |

Quase dobram as operações, mas também **dobram a queda**, para ganhar 40% a mais. E são números otimistas: as regras foram escolhidas nesses anos.

Repetindo ao vivo 13 pregões de dezembro de 2026, as onze em treino fizeram 50 operações e **perderam R$ 7.243**; o time fez 25 e perdeu R$ 1.378.

#### Camarilla e Volta à VWAP: originais e refeitas

A **Camarilla** e a **Volta à VWAP em 2 desvios** ganharam em dezembro de 2026. Entraram em treino a pedido do dono, no mini índice de 1 minuto e no mini dólar
de 2 minutos. Nos anos antigos, com 1 contrato e custos, **as duas perdem**:

| Original | Dezembro de 2026 | Anos antigos |
|---|---|---|
| Camarilla, mini índice | 1 min: 34 op., +R$ 1.239 | 2 min, 2021 a 2023: 763 op., −R$ 3.633 |
| Volta à VWAP em 2 desvios, mini dólar | 2 min: 70 op., +R$ 1.212 | 5 min, 2017 a 2021: 2.344 op., −R$ 50.956 |

Não há mini dólar antigo de 1 ou 2 minutos, então a segunda linha compara tempos diferentes.

Depois refizemos as duas ideias: 22 entradas (níveis e desvios, a favor e contra), com todas as combinações de até 3 entre 54 filtros e 16 saídas. São **8,75 milhões de
versões** por mercado e tempo, no índice de 1, 2 e 5 minutos e no mini dólar de 5. "Todas as combinações" quer dizer todas **dentro dessa grade**.

- O critério foi escrito antes, e 24 finalistas foram congeladas antes de abrir os anos guardados: lucro em todos eles, mesmo com o dobro dos custos.
- **Nove passaram.** Em dois mercados sorteados, passaram cinco e cinco. É melhor que a sorte, mas boa parte das nove ainda pode ser sorte.
- Quatro foram tiradas: duas não ganharam no mini índice de 2021 a 2023, e duas repetiam a ideia de outra.

| Método | Pensado para | Ideia | Por dia | Todos os anos antigos | Dezembro de 2026 |
|---|---|---|---|---|---|
| Camarilla com volta à VWAP | Mini índice, 2 min | O preço volta para a VWAP ao lado da terceira linha da Camarilla, com o MACD ainda contra | 0,32 | 132 op., +R$ 2.805 | 4 op., −R$ 692 |
| Recuo do segundo desvio em mercado apertado | Mini índice, 2 min | Perto da máxima, o preço recua do segundo desvio acima da VWAP: compra o recuo | 0,30 | 122 op., +R$ 2.630 | 2 op., −R$ 123 |
| Camarilla curta com volume | Mini dólar, 5 min | Fura uma linha curta e volta, com volume alto, depois de um dia de queda | 0,22 | 197 op., +R$ 11.897 | 2 op., +R$ 250 |
| Recuo acima da VWAP após dia de queda | Mini dólar, 5 min | Perto da máxima, recua do primeiro desvio: compra o recuo | 0,38 | 350 op., +R$ 11.235 | 8 op., −R$ 314 |
| Recuo do desvio da VWAP com MACD | Mini dólar, 5 min | Em dia de alta, com o MACD para cima, recua de 1,5 desvio: compra o recuo | 0,30 | 272 op., +R$ 10.387 | 3 op., −R$ 552 |

Valores com 1 contrato. "Todos os anos antigos" inclui os anos usados na escolha, por isso é **otimista**. São 2021 a 2023 no mini índice e 2017 a 2021 no mini dólar.
Em 43 pregões de 2020 do mini índice, as duas primeiras perderam: −R$ 315 e −R$ 219.

As cinco somam cerca de 1,5 operação por dia. Quase todo o resto do aumento vem das duas originais, que perdem nos anos antigos.

Repetindo ao vivo 13 pregões de dezembro com as dezoito em treino, de 1 a 5 contratos e limite de R$ 2.000 por dia: 115 operações, **−R$ 2.351**. As duas
originais ganharam R$ 4.691; as outras dezesseis perderam R$ 7.042.

#### O estocástico em observação

Uma leitura da página de indicadores que parecia pagar o custo virou a regra **Estocástico sobrecomprado, 30 minutos** (abelha Gangorra), para descobrir com dias novos se era sorte.
**Desde 30/12/2026 sabemos que ela não paga:** com a entrada na abertura do candle seguinte, o ganho médio não passa do custo nas duas épocas. Ela continua em treino, sem mudança.
Vende 1 mini índice quando o estocástico de 5 minutos entra em 80 ou mais e sai 6 candles depois, sem alvo. O stop é de R$ 1.000 por contrato (5.000 pontos). Ele não fazia parte
da medição e fica longe para quase nunca interferir.

**Repetida como operação de verdade, ela perdeu nos anos antigos**, com 1 contrato e custos:

| Período | Operações | Acerto | Total | Maior queda |
|---|---|---|---|---|
| Contrato cheio, jun/2009 a jun/2014 | 4.061 | 49,5% | −R$ 4.563 | R$ 8.429 |
| Mini índice, jun/2021 a out/2023 | 1.241 | 48,8% | −R$ 1.413 | R$ 2.808 |
| 19 pregões, 27/11 a 23/12/2026 | 65 | 52,3% | +R$ 843 | R$ 549 |

A página conta todos os casos, em pontos do preço de hoje. A regra faz uma operação por vez, nos preços da época, e o acerto dela já desconta os custos. O ganho bruto foi de cerca de 12 pontos
por operação, menos que os 17,5 de custo. Deve dar cerca de 3 operações por dia. O limite de queda é R$ 5.500.

#### O SuperTrend de 30 minutos, que não entrou em treino

Era a melhor leitura da medição refeita: vender 1 mini índice quando o SuperTrend (10, 3) de 30 minutos vira para baixo e sair 6 candles (3 horas) depois. Em 30/12/2026 ela foi repetida como operação,
com custos, stop de R$ 1.000 e entrada só quando as 3 horas cabem antes do fechamento. Os critérios foram escritos antes: lucrar nos três períodos, também com o dobro dos custos, e, no período que a medição
nunca tinha usado, no máximo 5% de 10.000 sorteios de vendas nos mesmos horários podiam ganhar o mesmo ou mais.

| Período | Operações | Acerto | Total | Com o dobro dos custos | Maior queda | Sorteios iguais ou melhores |
|---|---|---|---|---|---|---|
| **Nunca usado:** contrato cheio, out/2004 a nov/2010 | 298 | 47,0% | +R$ 940 | −R$ 103 | R$ 5.331 | 50,9% |
| Contrato cheio, dez/2010 a jun/2014 | 173 | 61,3% | +R$ 4.746 | +R$ 4.140 | R$ 2.870 | 12,6% |
| Mini índice, jun/2021 a out/2023 | 72 | 58,3% | +R$ 2.178 | +R$ 1.926 | R$ 605 | 6,5% |

**Não passou.** Ganhou nos anos em que foi encontrada e, nos seis anos que ela nunca tinha visto, foi igual a vender ao acaso. Não virou regra nem abelha. O ADX de 60 minutos, a outra leitura que pagou o custo, não foi testado como operação.
Os preços do contrato cheio foram ajustados para o nível de hoje, e o começo da série tinha menos negócios.

#### A prova de 2014 a 2018

A pedido do dono, em 30/12/2026. O plano era usar 2004 a 2010 como prova extra, mas a maioria das regras em treino já tinha sido escolhida ou filtrada com parte desses anos.
Usamos um período que **nenhuma busca nossa tinha visto**: mini índice de jul/2014 a out/2018 (1.020 pregões) e mini dólar de jan/2014 a mai/2017 (722 pregões).

**De onde vêm os preços:** um arquivo público traz indicadores de cada minuto, sem os preços. Com o Momentum, o Bulls Power e o Bears Power dá para recuperar abertura, máxima, mínima e fechamento.
No trecho em comum com outras fontes, a correlação entre os movimentos de 5 minutos foi de 0,95 no índice e 0,83 no dólar. No dólar, 86% dos fechamentos são idênticos, fora o ajuste do contrato. Dias com mais de 5% de minutos ruins saíram.

**Critérios escritos antes:** lucro com custos, lucro com o dobro dos custos e, no máximo, 5% de 10.000 sorteios (mesmo lado e mesmos horários) iguais ou melhores. 1 contrato, com os preços do índice levados ao nível de hoje (× 2,5).

| Mini índice | Fase | Operações | Acerto | Total | Dobro dos custos | Maior queda | Sorteios | Passou |
|---|---|---|---|---|---|---|---|---|
| Recuo à média de 21 | Time | 425 | 36,9% | +R$ 10.241 | +R$ 8.841 | R$ 1.628 | 1,6% | ✓ |
| Engolfo da manhã | Time | 645 | 53,3% | +R$ 10.801 | +R$ 9.504 | R$ 3.742 | 0,6% | ✓ |
| Varrida após queda | Time | 692 | 41,5% | +R$ 13.111 | +R$ 11.180 | R$ 2.357 | 0,0% | ✓ |
| DI ao meio-dia | Treino | 288 | 43,8% | +R$ 9.372 | +R$ 8.364 | R$ 1.787 | 1,9% | ✓ |
| Varrida, stop de R$ 1.000 | Treino | 500 | 60,0% | +R$ 13.769 | +R$ 12.279 | R$ 4.106 | 0,1% | ✓ |
| IFR3 no topo | Treino | 485 | 42,9% | +R$ 5.586 | +R$ 4.184 | R$ 2.628 | 0,3% | ✓ |
| Repique na média de 21 | Treino | 527 | 30,7% | +R$ 7.000 | +R$ 5.155 | R$ 2.699 | 11,8% | ✗ |
| Contra a perda da VWAP | Treino | 472 | 38,6% | +R$ 2.259 | +R$ 475 | R$ 3.026 | 24,7% | ✗ |
| Contra a virada do MACD | Treino | 585 | 46,2% | −R$ 1.517 | −R$ 3.565 | R$ 5.682 | 65,8% | ✗ |
| Estocástico (Gangorra) | Treino | 3.370 | 47,1% | −R$ 11.847 | −R$ 23.642 | R$ 13.658 | 59,3% | ✗ |

Com os preços da época, sem o ajuste, o ganho cai para cerca de um terço: as três do time e o DI continuam positivos com o dobro dos custos, e a varrida larga também; o IFR3 fica no zero.

**No mini dólar, nenhuma das 11 regras de 5 minutos passou.** Todas perdem com o dobro dos custos. As três do time deram −R$ 1.497, −R$ 977 e +R$ 3.446. Elas nasceram de 2017 a 2019, e o ganho que mostravam ali pode ter sido sorte ou coisa daqueles anos.

Com esse resultado, o dono decidiu no mesmo dia: Trovão, Serena e Pico foram do time para o treino, e Rebelde e Gangorra se aposentaram (versão 8 das regras). O período agora foi visto e **não serve mais de prova** para regras novas.

#### A estratégia própria: Dia decidido

É a abelha **Timoneira**, em treino desde a versão 7 das regras (`src/b3/scalp/decided.ts`). A cada meia hora, das 10h às 15h30, soma 13 leituras do mini índice em candles de 5 minutos: a última meia hora e hora, a alta ou queda desde a abertura,
o salto da abertura, o dia e a semana anteriores, o lugar no dia, a distância do preço médio do dia e das médias de 21 e 200, o IFR de 14 e as varridas de ontem. Algumas pesam mais depois de um dia estreito ou à tarde.
Entra a mercado quando a soma está entre as 10% mais fortes, a favor dela, e fica até o fim do pregão. O stop é metade da amplitude de um dia comum, no máximo R$ 1.000 por contrato. O limite de queda é R$ 3.350.

Os pesos foram aprendidos em 2004 a 2014 e 2021 a 2023. Testamos 12 versões por mercado, escolhemos uma e a congelamos **antes** de abrir 2014 a 2018. Como eram duas candidatas por mercado, o limite dos sorteios caiu para 2,5%.

| Mini índice | Operações | Acerto | Total | Dobro dos custos | Maior queda |
|---|---|---|---|---|---|
| Out/2004 a jun/2014 (criação) | 989 | 54,6% | +R$ 31.445 | +R$ 27.983 | R$ 4.577 |
| **Jul/2014 a out/2018 (prova)** | 418 | 54,1% | **+R$ 12.911** | +R$ 11.448 | R$ 1.742 |
| Jun/2021 a out/2023 (criação) | 148 | 46,6% | **−R$ 1.927** | −R$ 2.445 | R$ 3.096 |
| Dezembro de 2026, 19 pregões | 2 | 0% | −R$ 252 | −R$ 259 | R$ 252 |

Na prova, 0,2% dos sorteios fizeram igual ou melhor. Entrando 5 minutos depois, ainda ganharia R$ 9.807. **Mas perdeu no período mais recente, mesmo tendo aprendido com ele**: das 12 versões, as 12 perderam ali. Pode ser que o mercado
tenha mudado. Por isso só treina.

- **No mini dólar** a mesma ideia não passou: 368 operações, −R$ 1.153.
- **O Conselho** foi a segunda candidata: seguir uma regra só quando outra tinha entrado do mesmo lado na última hora. Passou no mini índice (+R$ 14.861, sorteios 0,4%), mas quase só repete as abelhas que já existem e rende menos por operação que
  as boas entre elas. Com os preços da época e o dobro dos custos, perde. Não entrou. No mini dólar perdeu R$ 2.987.

Quando o autor não informa um número, usamos um nosso, escolhido antes de qualquer teste. Médias de 80 no lugar das de 200 e a média de
amplitude com os dias que houver são adaptações: temos um mês de dados. As regras são nossa leitura de versões públicas, então o resultado
**não** avalia curso nem trader nenhum. O código está em `src/b3/scalp/ideas.ts`.

**Fimathe:** Marcelo Ferreira não publica as regras completas de graça. Usamos versões de terceiros, então o resultado **não** avalia o
curso dele. As fontes, e o que foi decisão nossa, estão no [projeto](superpowers/specs/2026-12-27-b3-scalper-design.md).

## Estratégias de fundos: o que testamos

A pedido do dono, em 27/12/2026. **Nenhuma passou, e nenhuma regra mudou.** Critérios escritos antes de ver os resultados; valores com 1 contrato e custos, salvo aviso.
"Passar" era lucrar em todos os períodos, também com o dobro do custo.

| Ideia | O que fizemos | Resultado |
|---|---|---|
| Par mini índice × mini dólar | 486 versões em 5 min: razão fixa, mínimos quadrados e Kalman; apostando na volta e na continuação. Escolha em 43 pregões de 2020, conferência em dezembro de 2026 | 22 passaram em 2020. Com o dólar de outro dia, embaralhado, passaram de 26 a 40: a relação não ajudou. Das 5 melhores, 4 perderam em dezembro |
| Um avisa o outro | Correlação de um com o passo seguinte do outro, em 10 s, 1 min e 5 min, 16 pregões | Andam juntos na direção contrária (−0,44 a −0,55), mas quase ao mesmo tempo. O que sobra é menor que o custo |
| Desequilíbrio de agressão | Quem agrediu contra o preço. O livro de ofertas não temos | Explica até 81% do minuto atual e cerca de 0,2% do seguinte. Seguir os 5% mais fortes não paga o custo |
| Formador de mercado | Ordens dos dois lados, até 5 contratos; no pior caso só executa se o preço atravessa | Perto do preço perde todo dia. A 100 e 150 pontos, trocando a cada 1 s, dezembro deu de R$ 364 a R$ 632 por dia, mas o ganho quase some ao trocar a cada 15 s. Nos anos antigos, em candles de 1 min, a versão equivalente (5% e 10% da amplitude) perdeu ou empatou, com dias de até −R$ 12.455 |
| Tendência longa | Sentido dos últimos 1, 5, 21, 63, 126 e 252 pregões, uma operação por dia | Nenhuma lucrou em todos os períodos |
| Primeira meia hora prevê a última | Todos os dias, só agitados e só calmos | Perdeu no dólar em todos os períodos; no índice, só lucrou de 2004 a 2009 |
| Calendário | Contra o mês nos 3 últimos pregões; semana do vencimento de opções | Fim de mês no índice: +R$ 16.245 de 2004 a 2014, −R$ 318 de 2021 a 2023. Vencimento: não passou |
| Regime de volatilidade | Seguir ou contrariar 30 min; e as nossas regras em dia calmo e agitado | As regras simples perdem nos dois. Nas nossas, nenhuma diferença se repetiu com força nas duas metades do período |
| Tamanho por volatilidade | Menos contratos em semana agitada, com a mesma exposição média | Não melhorou de forma geral o ganho por queda: mini índice do time caiu de 8,4 para 7,1; dólar do time foi de 5,0 para 5,5. Fica o tamanho pelo stop |

Não testamos o que nossos dados não alcançam: livro de ofertas, juros (DI), cupom cambial, opções, títulos americanos, fusões e rebalanceamento de índice.
A única ideia para rever é a do formador de mercado com ordens distantes: precisa de mais pregões negócio a negócio, que o `diario` guarda toda noite.

## Bibliotecas de indicadores: o que testamos

A pedido do dono, em 30/12/2026. **Nada foi importado, e nenhuma regra mudou.**

| Biblioteca | Licença | O que concluímos |
|---|---|---|
| trading-signals 8.4.1 (TypeScript) | MIT | A melhor das seis para nós. Serviu para conferir as nossas contas. O REI dela guarda todos os candles e fica cada vez mais lento |
| @junduck/trading-indi 0.999.0 (TypeScript) | MIT | Feita para tempo real. Não traz indicador de direção que mudasse o quadro; não foi medida |
| lightweight-charts-indicators 0.30.0 | MIT só no código próprio | Dos ports da comunidade, 699 não têm licença declarada e 276 proíbem uso comercial. São 69 MB. Não usar sem olhar arquivo por arquivo |
| TTI 0.2.2 (Python) | MIT | Última versão em dezembro de 2020 |
| TA-Lib (C, com Python) | BSD | Referência confiável. Usada como juíza das contas e para os padrões de candle |
| everget (Pine Script) | GPL 3 | Copiar o código obrigaria a abrir o nosso com a mesma licença. Serve para estudar |

**As nossas contas estão certas.** De 28 linhas comparadas com a trading-signals em 17.525 candles do mini dólar, 23 são iguais. Em ADX, TRIX, Choppiness e IFR estocástico a diferença está nela ou na definição, e a nossa é igual à da TA-Lib.
No SAR, 32 candles diferem; as três têm pequenas variações do método.

**O acerto dos novos:** 66 indicadores da trading-signals e 54 padrões de candle da TA-Lib, com o ajuste de fábrica e a leitura da própria biblioteca, fixados antes de ver os resultados. Mesmos dados, prazos e critérios da
[página de indicadores](#a-página-de-indicadores), sem o ouro em 1 minuto. A entrada foi no fechamento do candle, como a página fazia até este estudo. Para saber o que a sorte daria, as mesmas entradas foram repetidas em outros dias.

| 7.313 combinações | Encontradas | A sorte daria |
|---|---|---|
| Pagaram o custo | 2 | cerca de 2 |
| Acertaram mais, sem pagar o custo | 64 | cerca de 3 |
| Erraram mais que o acaso | 1.170 | cerca de 5 |
| Pagariam ao contrário | 7 | cerca de 2 |

- As duas que pagaram: a média ponderada em 60 minutos no mini índice, com 53 casos, e o Projection Oscillator em 30 minutos no mini dólar, com ganho de 1,4 e 2,6 pontos e margem de erro de cerca de 3.
- As sete "ao contrário" sumiram com a entrada na abertura do candle seguinte: nenhuma ganha com clareza nas duas épocas. A mais tentadora era vender depois de um candle forte de alta no mini índice em 5 minutos, com mais de 8 mil casos.

## Mercado americano e commodities: o que medimos

A pedido do dono, em 28/12/2026. **A influência é forte, mas acontece ao mesmo tempo: quando o movimento aparece lá, o preço daqui já mudou.**
Nenhuma regra nova foi aprovada e nenhuma abelha mudou. Critérios escritos antes de ver os resultados.

Dados: mini índice (2011-14 no contrato cheio, 2021-23) e mini dólar (2017 a jan/2021) em 5 minutos, com S&P 500, petróleo WTI e ouro no mesmo
instante; e fechamentos diários de 2007 a 2026. O horário de verão dos dois países foi conferido mês a mês, porque um erro de 1 hora cria previsões falsas.

**Dias fortes lá fora e o Ibovespa no mesmo dia, desde 2013.** Forte é passar de 1 desvio-padrão. Num dia qualquer, o Ibovespa sobe em 51%.

| Quando | sobe forte, o Ibovespa sobe | cai forte, o Ibovespa cai |
|---|---|---|
| Bolsas emergentes (EEM, que inclui o Brasil) | 86% | 86% |
| Mineradora BHP | 82% | 78% |
| S&P 500 | 79% | 83% |
| Cobre | 70% | 70% |
| Petróleo | 65% | 64% |
| Prata | 60% | 64% |
| Ouro | 57% | 55% |
| Dólar no mundo (UUP) | 40% | 39% |

Isso é o mesmo dia: serve para entender, não para prever. A relação varia muito: a correlação do Ibovespa com o S&P foi 0,42 em 2013-19, 0,68 em 2020-22 e 0,32
desde 2023. Entre as ações, a VALE3 segue mais a BHP (0,64) e a PETR4 segue o petróleo (0,40). O minério de ferro em si quase não apareceu nos dados
diários que achamos, que são fracos.

O ranking completo, com 65 ativos, dólar e juros, está em [O que mais influencia a bolsa brasileira](B3_ATIVOS.md).

**Dá para usar antes?**

| Pergunta | Mini índice | Mini dólar |
|---|---|---|
| S&P andou nos últimos 5 min; prevê os próximos 5? | Não: correlação de no máximo 0,01, contra 0,37 a 0,61 no mesmo instante | Não: 0,01, contra −0,22 |
| Noite forte no S&P: para que lado abre? | O mesmo lado em 96% a 99% dos dias | O contrário em 82% a 95% |
| E depois da abertura, continua? | 42% a 52%: cara ou coroa | Volta em 59% a 63%, em só 127 dias. Veja abaixo |
| Primeiros 30 min fortes em Nova York decidem o resto do dia? | 50% a 51% | Não: o sinal muda de um período para o outro |
| S&P de ontem prevê o Ibovespa de hoje? | Não: de −0,18 a 0,02 | não medido |

**Regras.** Testamos cerca de 6.300 por ativo: seguir ou contrariar S&P, petróleo, ouro ou S&P com petróleo; e apostar que o Brasil "atrasado" vai alcançar.
Passaram na escolha 23 no mini índice e nenhuma no mini dólar. Com os dados americanos de outro dia, embaralhados, passaram de 6 a 14 no índice. Na prova de
2021 a 2023, também com custo em dobro, sobraram 3 com dados reais e de 1 a 3 com embaralhados. As que sobraram deram lucro quase nulo. É o que a sorte daria.

**Para observar: o dólar que volta depois de uma noite forte.** Quando o S&P anda muito à noite, o mini dólar abre no sentido contrário e tende a devolver até o
fim do dia. Já com custo em dobro, rendeu 8 e 11 pontos-base por operação (uns 4 a 6 pontos) nos dois períodos, em 250 operações. Não atingiu a força exigida
(t de 1,5 e 1,8), e perdeu nas 8 de dezembro de 2026. Precisa de dados do mini dólar de 2021 em diante para ser julgado.

A regra está em treino com a abelha **Coruja**, desde 28/12/2026, com dinheiro fictício e conta própria:

- às 9h05, compara o S&P (pelo fundo SPY, na OKX) com o fechamento do mini dólar na véspera. Se andou mais do que a noite típica dos últimos 20 pregões, entra no
  mesmo sentido do S&P. Isso dá 1 a 2 operações por semana;
- o stop é 35% do que o dólar anda num dia normal, para caber em R$ 500. Sai no stop ou no fim do pregão. Usa de 1 a 5 contratos. Com esse stop, os testes deram
  11 e 10 pontos-base por operação nos dois períodos antigos (t de 1,7 e 1,5) e −27 nas 8 de dezembro de 2026;
- respeita a pausa por notícia e se aposenta se cair mais de 19 vezes o risco de uma entrada;
- o diário da noite não a confere, porque ele só conhece os candles da B3. O programa precisa estar aberto às 9h05.

A página **Início** mostra em resumo, e `#/b3/exterior` por inteiro, em **Lá fora**, S&P, petróleo, ouro, cobre, Coreia e Taiwan ao vivo e quanto andaram desde o último fechamento do mini dólar. Um aviso diz se o movimento do mini índice [vem de fora ou é daqui](B3_ATIVOS.md#o-aviso-de-fora-ou-daqui).

**Filtro para as abelhas.** Comparamos as operações das nossas regras com S&P, petróleo e ouro a favor e contra. No S&P não há diferença. A única que
chamou atenção foi o ouro subindo a favor nos 30 minutos anteriores, no mini índice: R$ 30 por operação contra R$ 14. Contando por dia, fica abaixo do
limite fixado antes, e no mini dólar o efeito é o contrário. Não vira regra.

### Todas as estratégias com a direção do exterior

A pedido do dono, em 28/12/2026. Rodamos de novo as **73 estratégias** do programa, com alvo curto e longo, aceitando a entrada só conforme o que o exterior
indicava naquele minuto. **Nenhuma abelha mudou.** O critério foi escrito antes dos resultados, e a comparação com a sorte usa 200 sorteios com o S&P de outro dia.

A direção é o S&P desde o fechamento da véspera, vezes quanto o mini costumou acompanhá-lo nos 60 pregões anteriores. No dólar, S&P em alta aponta para dólar em
queda. Só o S&P entrou, porque Coreia, Taiwan e cobre não têm histórico de 5 minutos nesses anos.

| Resultado médio por operação, 1 contrato, com custos | Período | A favor do exterior forte | Contra |
|---|---|---|---|
| Mini índice, 5 min | dez/2010 a 2014 | −R$ 3,40 | +R$ 0,90 |
| Mini índice, 5 min | 2021 a 2023 | −R$ 5,50 | −R$ 5,00 |
| Mini dólar, 5 min | 2017 e 2018 | −R$ 23,50 | −R$ 10,30 |
| Mini dólar, 5 min | 2019 a jan/2021 | −R$ 24,00 | −R$ 11,30 |

É a média de todas, boas e ruins: a maioria perde com ou sem filtro. O que importa é a diferença entre as colunas.

- **Mini índice:** a direção não ajuda. Seguir ou contrariar dá quase no mesmo, em 2 e em 5 minutos. Os últimos 30 minutos do S&P também não ajudam.
- **Mini dólar:** entrar **a favor** do exterior forte é pior nos dois períodos, em 85% das estratégias. No sorteio, uma diferença assim apareceu em cerca de 1% das vezes
  ou menos. Quase todo o efeito está entre 9h e 13h. Combina com a Coruja: o dólar exagera na abertura e devolve. São os mesmos dados, então não é uma segunda prova.
- **Dias "de fora" e "daqui":** nenhuma diferença que se repita nos dois períodos.
- **Mini atrasado em relação ao S&P:** apostar que ele alcança não funcionou.

**E se o dólar vetasse as entradas a favor do exterior?** Essa ideia nasceu depois de ver os números, por isso é hipótese. De 1 a 5 contratos, com risco de R$ 500:

| Regras do mini dólar | Período | Sem veto, por dia | Com veto, por dia | Operações |
|---|---|---|---|---|
| Time (3) | 2017 e 2018 | R$ 55 | R$ 54 | 302 → 236 |
| Time (3) | 2019 a jan/2021 | R$ 56 | R$ 60 | 408 → 347 |
| Treino (8) | 2017 e 2018 | R$ 115 | R$ 92 | 1.185 → 1.039 |
| Treino (8) | 2019 a jan/2021 | R$ 189 | R$ 209 | 1.475 → 1.307 |

O veto corta de 11% a 22% das operações, mas o ganho por dia fica quase igual. Em 18 pregões de dezembro de 2026, o time e o treino perderam com e sem ele. Por isso não
entrou. Para decidir, faltam dados do mini dólar de 2021 em diante, que o MetaTrader pode dar.

Limites: as regras das abelhas foram escolhidas nesses mesmos anos, então os ganhos delas são otimistas; não aplicamos aqui a pausa por notícia nem o limite de perda do dia;
e o índice de 2010 a 2014 é o contrato cheio, com o preço ajustado ao nível atual. A Coruja ficou de fora, porque já usa essa direção, e o ouro também, por ser outro mercado.

## O que estávamos fazendo de errado (01/01/2027)

Um estudo de tudo o que as abelhas fazem, com as regras de aprovação escritas antes dos resultados. Nenhum cofre foi aberto.

### Os erros

1. **Operações demais, sem vantagem antes dos custos.** Todos os métodos públicos e alvos juntos, por operação de 1 contrato:

   | | Operações | Resultado bruto | Custo | Líquido |
   |---|---|---|---|---|
   | Mini índice | 210.011 | −R$ 1,89 | R$ 3,50 | −R$ 5,39 |
   | Mini dólar | 203.142 | −R$ 2,70 | R$ 17,40 | −R$ 20,10 |

   Operar mais só aumenta a perda. Nas abelhas de cripto foi igual: [Boozy e Degen](INTELLIGENCE.md#what-the-crypto-bees-were-doing-wrong-2027-01-01) pagaram a maior parte das taxas.
2. **Stop pequeno demais para o custo.** No mini dólar, o custo é 39% do stop quando o stop vai até R$ 55, e 8% a partir de R$ 180. No mini índice cai de 14% para 3%.
3. **Mini dólar no time sem prova.** Nenhuma regra dele passou em 2014 a 2018. Isso já foi corrigido na versão 8.
4. **Esperar que a IA ache o lucro.** Ela escolhe entre os sinais, mas não cria vantagem onde o sinal não tem nenhuma.

### O que ganha nos testes

O mini índice, com até 5 contratos, risco de até R$ 500 por entrada, limite de R$ 2.000 por dia e parada depois de 3 perdas. Valores já com custos:

| | 2014 a 2018 (prova limpa) | 2021 a 2023 (de onde vieram as regras) | 27/11 a 23/12/2026 |
|---|---|---|---|
| **Time de hoje**: Mola, Aurora e Faísca | +R$ 97 por pregão, 45% ganhas, maior queda R$ 9.578 | +R$ 123, 49%, R$ 6.446 | −R$ 140, 33%, R$ 3.128 |
| O mesmo time com **1 contrato** | +R$ 33, maior queda R$ 3.843 | +R$ 32, R$ 1.238 | −R$ 31, R$ 976 |
| Time de hoje mais as 3 que passaram em 2014 a 2018 | +R$ 130, 47%, R$ 14.576 | +R$ 182, 51%, R$ 7.169 | −R$ 312, 31%, R$ 6.218 |

- Os preços de 2014 a 2018 foram multiplicados por 2,5. Com os preços da época, o ganho seria cerca de um terço.
- O Ibovespa de 5 minutos serviu de substituto para outubro a dezembro de 2026. Nos 19 pregões em comum, os resultados por dia combinaram (correlação de 0,72). O time de hoje perdeu R$ 2.040 em 60 pregões; o de 6 regras perdeu R$ 9.400.
- Para o time de hoje, um trimestre assim aconteceu em 9% a 12% das janelas do passado. Para o de 6 regras, em 1% ou menos.
- **Por isso as 3 regras extras continuam em treino.** A ideia era promovê-las, mas duas delas, `di-meio-dia` e `ifr3-topo`, foram as que mais perderam nos meses novos.
- **R$ 500 por dia** exigiriam cerca de 15 contratos no ritmo da prova limpa, com uma queda no caminho perto de R$ 58 mil. Com 5 contratos, 23% dos pregões passaram de R$ 500.

### O que tentamos e não passou

| Ideia | Resultado |
|---|---|
| Comprar o Ibovespa depois de queda forte (IFR de 2 dias), 2000 a 2026 | 541 operações, +R$ 50 por contrato, 10,9% de chance de ser sorte. Zero em 2009 a 2016 |
| Seguir a tendência de 12 meses no Ibovespa | Prejuízo de 2017 a 2026 |
| Seguir a tendência no dólar | +0,39% ao mês, mas prejuízo de 2009 a 2016 |
| Seguir a tendência nas 15 maiores moedas de cripto, comprado e vendido, 2018 a 2026 | Lucro nos 3 períodos, mas 1,8% de chance de ser sorte; o limite era 1,25% |
| A mesma regra nas moedas da 16ª à 40ª posição | Prejuízo de 5% em 2023 a 2026 com o custo em dobro |
| Juntar mini índice, ouro e índices dos EUA | Quase não andam juntos, mas em 2021 a 2023 o ouro caiu R$ 30.721 e piorou a soma |

### O que mudou no programa

- As abelhas de cripto ganharam uma [regra de parada](INTELLIGENCE.md#what-the-crypto-bees-were-doing-wrong-2027-01-01): quem ainda perde depois de 200 operações é aposentado.
- As regras do mini índice e do mini dólar **não mudaram**. A contagem de 04/01/2027 continua valendo.

Ganhar no passado não garante ganhar daqui para a frente. Os últimos três meses foram ruins, e a contagem nova é que vai dizer se a vantagem ainda existe.

## As médias de 5 e 10, em 1 minuto de verdade (01/01/2027)

O dono pediu para melhorar a regra do vídeo do Arthur 777. Os critérios foram escritos antes dos resultados, e nenhum cofre foi aberto.
Candles de 1 minuto: contrato cheio de out/2004 a jun/2014, mini índice de jul/2014 a out/2018 (preços refeitos, como na [prova de 2014 a 2018](#a-prova-de-2014-a-2018)), jan a mar/2020 e 27/11 a 23/12/2026. São 3.442 pregões.
Preços no nível de 168 mil pontos, 1 contrato, com custos. Estes candles não estão no programa.

**A regra do vídeo perde.** Foram 1.928 operações, 70% ganhas e **−R$ 14.524**. Ela perdeu nos quatro períodos grandes. Nos 19 pregões de 2026, as mesmas 7 operações do laboratório deram os mesmos +R$ 13,50.

- **O acerto alto vem do alvo perto e do stop longe, não do sinal.** Com alvo de 50 e stop de 200, entrar ao acaso já acertaria perto de 80% sem custos. Com custos, é preciso 82%.
- **Depois do sinal, o preço não anda para o lado dele.** O movimento médio em 5, 15, 30 e 60 minutos ficou perto de zero nos períodos grandes de 1 minuto.
- **27 acertos seguidos, como no vídeo, não apareceram.** Mesmo sem custos, a maior sequência foi de 20.

| Alvo / stop, em pontos | Ganhas | Por operação | Total |
|---|---|---|---|
| 50 / 200 (vídeo) | 70% | −R$ 7,53 | −R$ 14.524 |
| 50 / 50 | 32% | −R$ 7,78 | −R$ 15.237 |
| 200 / 200 | 49% | −R$ 4,60 | −R$ 8.736 |
| 400 / 200 | 34% | −R$ 3,58 | −R$ 6.672 |
| 500 / 500 | 50% | −R$ 4,46 | −R$ 7.836 |
| 2.000 / 1.000 | 39% | −R$ 0,18 | −R$ 284 |

Alvos maiores perdem menos porque diluem o custo, mas nenhum ganhou.

**A busca de melhorias** juntou sentido, entrada, horário, filtro e saída: 3.397 combinações com operações suficientes, escolhidas só em jul/2009 a 2016. A melhor teve nota 1,78. Com sinais sorteados, a mesma busca chegou a 1,96 na mediana de 100 tentativas: o sinal não trouxe nada além da sorte.
Duas foram congeladas antes da prova. O stop é 4 vezes a faixa típica de 30 minutos, e a saída vem em até 60 minutos.

| Candidata | Out/2004 a jun/2009 | 2017 e 2018 | 2021 a 2023, 2 min | Sorteios iguais ou melhores (limite 2,5%) | Passou |
|---|---|---|---|---|---|
| 9h às 10h, a mercado, preço do lado contrário da média de 60 | +R$ 2.177 | −R$ 1.978 | −R$ 39 | 30,8% | ✗ |
| 11h30 às 14h, no rompimento, preço do mesmo lado da média de 60 | +R$ 2.787 | +R$ 361 | −R$ 579 | 6,5% | ✗ |

**Decisão:** nenhuma vira abelha nem sinal. A regra do vídeo continua no laboratório só como comparação. Estes anos já foram vistos e não servem mais de prova para variações dela.

## Limites

- A simulação não sabe a sua posição na fila de ordens nem uma queda de internet.
- Os números das regras são fixos. Mudar um número até dar lucro no passado não prova nada; por isso
  cada combinação de método, tempo e alvo testada fica registrada. Se alguém mudar a regra de um método no código, isso não é contado.
- Em um [estudo com mini índice no Brasil](https://econpapers.repec.org/paper/spawpaper/2019wpecon47.htm), 97% de quem persistiu no day trade perdeu dinheiro.
