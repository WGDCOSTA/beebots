# Baixar 12 meses de histórico pelo MetaTrader 5

Com esse histórico, os métodos são testados em dias recentes que eles nunca viram. É só consulta: nenhuma ordem é enviada, e o Beebots nunca pede a senha da Clear.

**Quando fazer:** à noite, depois das 18h45, ou no fim de semana. Das 8h45 às 18h45 dos dias úteis o programa se recusa, para não atrapalhar o pregão.

## 1. Prepare o MetaTrader 5
1. Abra o MetaTrader 5 e confira se ele está conectado à sua conta da Clear.
2. Em **Ferramentas > Opções > Gráficos**, ponha **Máx. de barras no gráfico** no maior valor da lista.
3. Clique em OK, feche o MetaTrader 5 e abra de novo. Sem isso, ele pode entregar só uma parte.
4. Deixe o botão **Algo Trading** desligado.

## 2. Ligue o Beebots
Abra o atalho **Beebots B3** e deixe as duas janelas abertas. Se ainda não instalou, siga antes [B3_FASE1.md](B3_FASE1.md).

## 3. Faça a triagem do mês
O programa conta os 12 meses para trás a partir do primeiro dia desta triagem. Se você já a fez, pule para o passo 4.

No PowerShell, na pasta do projeto (por exemplo, `cd C:\beebots`):

```
pnpm b3:scalp diario
pnpm b3:scalp testar
```

## 4. Baixe o histórico
Ainda no PowerShell, na pasta do projeto:

```
cd collector\b3-mt5
.venv\Scripts\python.exe -m b3_reader historico --dias 450
cd ..\..
```

São 450 dias, e não 365, porque os 12 meses terminam antes do mês da triagem. Aparece uma linha por contrato, como
`WINZ26: 45000 candles de 1 minuto`. Um contrato que não existe mais no MT5 aparece com 0 ou nem aparece.

**Repita os mesmos comandos no dia seguinte.** O MT5 às vezes só termina de baixar depois do primeiro pedido. Repetir não duplica nada.

## 5. Confira se veio tudo

```
pnpm b3:scalp historico
```

| Resposta | O que fazer |
|---|---|
| `● WIN: completo` e `● WDO: completo` | Siga para o passo 6 |
| `■ Faltam candles de ... a ...` | Veja "Se faltar algum período", abaixo |
| `Faça primeiro a triagem` | Volte ao passo 3 |

Esta conferência só conta os candles. Ela não testa nada nem abre o cofre.

## 6. Teste os métodos

```
pnpm b3:scalp aprovar
```

O resultado aparece na aba **Scalper**. São usados 9 dos 12 meses. Os outros 3 ficam escondidos no **cofre**, para uma prova final que só pode ser feita uma vez por
método e ativo. **Não rode o comando `cofre` ainda**: antes, veja comigo o resultado deste passo.

## Se faltar algum período
1. No MT5, abra **Exibir > Símbolos** (Ctrl+U) e procure `WIN$N`, a série contínua do mini índice. O programa a usa quando um contrato vencido não vem.
2. Na aba **Barras**, escolha **M1**, ponha as datas que faltam e clique em **Solicitar**.
3. Faça o mesmo com `WDO$N` e repita os passos 4 e 5.
4. Se continuar faltando, a Clear provavelmente não fornece candles tão antigos. Copie a resposta do passo 5 e me envie, para escolhermos outra fonte.

Os nomes dos menus podem mudar um pouco conforme a versão do MT5.

## Outros avisos

| Aviso | O que fazer |
|---|---|
| `Sem conexão com a fonte dos dados` | Abra o MT5 e confira o login |
| `Baixe o histórico fora do pregão` | Espere as 18h45. O que já veio está guardado |
| O motor não responde | Abra o atalho Beebots B3 e repita |
| `O pacote MetaTrader5 não está instalado` | Rode de novo o instalador, como em [B3_FASE1.md](B3_FASE1.md#instale) |
