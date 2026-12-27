# Laboratório scalper: mini índice e mini dólar

Testa operações curtas, de segundos a minutos, com os negócios reais publicados pela B3. Reprova os métodos que perdem dinheiro depois
dos custos ou que não ganham de entradas aleatórias. Não envia ordens e não recomenda compra ou venda.

## Primeira vez

Abra o PowerShell na pasta do projeto e rode, um de cada vez:

```
pnpm b3:scalp baixar
pnpm b3:scalp testar
```

Depois abra o atalho **Beebots B3** e entre na aba **Scalper**.

O `baixar` pode levar meia hora ou mais: a B3 recusa pedidos rápidos, então ele espera entre um arquivo e outro. Se parar no meio, rode de
novo; o que já veio está guardado. O `testar` leva cerca de 1 minuto.

## Toda noite: não pule

Rode `pnpm b3:scalp baixar` depois das 21h. **A B3 só mantém esses arquivos no ar por cerca de um mês.** O dia que ninguém baixou nesse
prazo se perde. Quando quiser ver o resultado atualizado, rode `pnpm b3:scalp testar`.

## Como ler a tela

Os valores são de 1 contrato, depois dos custos e antes do imposto de renda.

- **Acerto** e **Empata em** se leem juntos. Um método que acerta 60% parece bom, mas perde dinheiro se empata em 65%. O acerto precisa
  ficar acima do "Empata em".
- **Alvo curto** e **alvo longo** são duas saídas do mesmo método. O longo ganha mais por acerto e acerta menos.
- **Lucro curto** (só mini índice) sai assim que ganha R$ 5, 10, 20, 30 ou 50, já descontadas as taxas. O stop do método fica parado. Acerta
  mais vezes, mas uma perda apaga vários ganhos: olhe sempre o "Empata em".
- **Surf** (só mini índice) não tem alvo. Quando o ganho iguala o risco inicial, o stop passa a seguir os 2 últimos candles, só a favor da
  operação. Acerta menos vezes e ganha mais quando acerta. Olhe a coluna **Sem as 3 melhores**: se ela for negativa, todo o lucro veio de
  poucas operações.
- **Ganha de entradas aleatórias**: o método é comparado com 200 cópias que entram em dias e lados sorteados, com o mesmo stop e o mesmo
  alvo. Se não ganha de 95% delas, a regra de entrada não ajuda em nada.

| Situação | Significa |
|---|---|
| · Poucos dados | Menos de 30 operações ou de 15 pregões. Lucro aqui não quer dizer nada |
| ○ Reprovado | Perdeu dinheiro depois dos custos, ou não ganhou das entradas aleatórias |
| ◆ Promissor | Passou em um mês. **Isso não prova que funciona**: com 270 testes, alguns passam só por sorte |
| ◆ Pronto para o cofre | Passou nas provas com 12 meses de candles |
| ● Aprovado | Passou também no cofre. O próximo passo é acompanhar ao vivo, sem dinheiro |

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
[B3_FASE1.md](B3_FASE1.md#baixe-o-histórico): só deixar o programa ligado não basta. Ainda não sabemos se a Clear fornece candles tão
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

**Fimathe:** Marcelo Ferreira não publica as regras completas de graça. Usamos versões de terceiros, então o resultado **não** avalia o
curso dele. As fontes, e o que foi decisão nossa, estão no [projeto](superpowers/specs/2026-12-27-b3-scalper-design.md).

## Limites

- A simulação não sabe a sua posição na fila de ordens nem uma queda de internet.
- Os números das regras são fixos. Mudar um número até dar lucro no passado não prova nada; por isso
  cada combinação de método, tempo e alvo testada fica registrada. Se alguém mudar a regra de um método no código, isso não é contado.
- Em um [estudo com mini índice no Brasil](https://econpapers.repec.org/paper/spawpaper/2019wpecon47.htm), 97% de quem persistiu no day trade perdeu dinheiro.
