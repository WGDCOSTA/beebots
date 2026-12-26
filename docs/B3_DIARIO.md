# Laboratório diário de ações

Testa estratégias de compra e venda de ações no gráfico diário, com os arquivos oficiais da B3 desde 2009, e reprova as que só
parecem boas por acaso. Não envia ordens e não recomenda compras.

## Primeira vez

Abra o PowerShell na pasta do projeto e rode, um de cada vez:

```
pnpm b3:lab baixar
pnpm b3:lab proventos
pnpm b3:lab testar
```

| Comando | O que faz | Quanto demora na primeira vez |
|---|---|---|
| `baixar` | Cotações diárias da B3 e a taxa do CDI | cerca de 15 minutos |
| `proventos` | Dividendos, desdobramentos e bonificações | cerca de 30 minutos |
| `testar` | Testa todas as estratégias e atualiza o ranking | cerca de 1 minuto |

A B3 às vezes recusa consultas por algumas horas. Se aparecer **"tente mais tarde"**, rode o mesmo comando depois: o que já veio está
guardado e ele continua de onde parou.

Depois abra o atalho **Beebots B3** e entre na aba **Diário**.

## Toda noite

Rode os mesmos três comandos depois das 21h. Eles buscam só o que falta e levam poucos minutos. Se algum terminar com **"tente mais
tarde"**, repita-o depois.

## Conferir os dados (faça uma vez)

1. Rode `pnpm b3:lab conferir`. Ele grava `data\b3\conferencia.csv`, com 20 ações em 5 datas cada.
2. No Profit, abra o gráfico diário de cada ação com o **ajuste por proventos** ligado.
3. Compare o fechamento com a coluna `ajustado`. Até 1% de diferença está certo.

O Profit pode ajustar só por desdobramentos, ou também por dividendos. Se as diferenças crescerem quanto mais antiga for a data, é essa
opção que está diferente.

### Pendências

`pnpm b3:lab pendencias` lista eventos que ninguém explicou, como uma bonificação sem o fator publicado. Nesses dias a estratégia sai da
ação pelo preço da véspera e recomeça depois. Para resolver, crie `data\b3\ajustes.csv`. A primeira linha é sempre o cabeçalho, e o
código vai em maiúsculas:

```
codigo;data;fator
BBAS3;16/04/2024;2
```

A data é o primeiro dia com o novo número de ações. Fator 2 = cada ação virou duas. Fator 0,1 = dez viraram uma. Fator 1 = não houve
desdobramento.

## Como ler o ranking

Os números são de **2019 a 2022**, depois dos custos, para uma carteira de R$ 100 mil com até 10 ações.

| Situação | Significa |
|---|---|
| ○ Reprovada | Falhou em pelo menos uma prova. Toque no nome para ver quais |
| ◆ Pronta para o cofre | Passou em tudo até 2022. Falta o teste final |
| ● Aprovada | Passou também de 2023 até hoje |

As provas: dar lucro mesmo com o dobro dos custos; ganhar do CDI e de comprar e segurar as mesmas ações; não cair mais que elas; ter
pelo menos 100 operações; não depender de uma ação só nem de um ano só; funcionar com parâmetros parecidos; e ter menos de 5% de chance
de ser sorte. **Quanto mais ideias você testa, mais difícil fica passar na última**, porque alguma sempre parece boa por acaso.

Nenhuma aprovada é um resultado normal, e útil: evita perder dinheiro com ela.

## O cofre

De 2023 em diante os dados ficam guardados, e o programa não os usa para escolher nada. Quando uma família estiver **pronta para o
cofre**:

```
pnpm b3:lab cofre momento
```

Só dá para fazer **uma vez por família**, e não há como desfazer. Se você olhasse o resultado, ajustasse e tentasse de novo, o teste
deixaria de valer. Mudar o nome ou os números de uma regra não reabre o cofre, nem escrever a mesma estratégia com outros blocos: o
programa compara os resultados diários e recusa as quase iguais.

Antes de abrir, ele confere se cotações, CDI e proventos estão em dia. Se faltar algo, avisa o que rodar e a chance continua intacta.

Uma aprovada pode voltar a reprovada se um dado for corrigido, ou se você testar muitas ideias novas: as provas de 2019 a 2022 são
refeitas a cada `testar`.

## Criar uma regra sua

Crie um arquivo em `data\b3\regras\`, por exemplo `queda.json`. No Bloco de Notas, salve com o tipo "Todos os arquivos", senão ele vira
`queda.json.txt` e não é lido:

```json
{
  "nome": "Queda em tendência de alta",
  "tendencia": { "acimaDaMedia": 200 },
  "gatilho": { "ifrAbaixo": [2, 10] },
  "filtro": { "volumeAcimaDe": 1.5 },
  "saida": { "acimaDaMedia": 5 }
}
```

Depois rode `pnpm b3:lab testar`. Decimais usam ponto.

| Parte | Blocos |
|---|---|
| `tendencia` (opcional) | `acimaDaMedia: 200` · `retornoPositivo: 126` (subiu nos últimos 126 pregões) |
| `gatilho` (exatamente um) | `ifrAbaixo: [2, 10]` (IFR de 2 períodos abaixo de 10) · `rompeMaxima: 55` · `quedaAbaixoDaMedia: [5, 3]` (3% abaixo da média de 5) |
| `filtro` (opcional) | `volumeAcimaDe: 1.5` (vezes o volume normal) · `forcaAcimaDoIndice: 60` (subiu mais que a média das ações em 60 pregões) |
| `saida` (um ou mais) | `acimaDaMedia: 5` · `abaixoDaMedia: 20` · `aposPregoes: 10` |

Cada regra, e cada variação de ±20% dela, conta como tentativa. Apagar o arquivo não apaga a tentativa.

## Limites

- Compra e venda são simuladas na abertura do dia seguinte. Na vida real o preço pode ser pior, sobretudo em ações pouco negociadas.
- O imposto de renda aparece em separado e não entra no resultado.
- Quando uma empresa sai da bolsa ou é incorporada, a posição é vendida 20% abaixo do último preço. É um valor pessimista de propósito.
- De 2010 a hoje houve poucos ciclos de mercado. As provas reduzem o autoengano, mas não o eliminam.
- Uma estratégia aprovada ainda precisa ser acompanhada ao vivo, sem dinheiro, antes de qualquer decisão.
