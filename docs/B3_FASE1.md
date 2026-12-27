# Beebots B3, fase 1: dados ao vivo

Para usar a ProfitDLL em vez do MetaTrader 5, leia também [B3_PROFITDLL.md](B3_PROFITDLL.md). O teste de estratégias com dados diários está em [B3_DIARIO.md](B3_DIARIO.md), e o de operações curtas em [B3_SCALPER.md](B3_SCALPER.md).

Esta etapa traz as cotações de WIN, WDO, PETR4, VALE3, ITUB4, BBDC4 e BBAS3 do MetaTrader 5 para uma tela privada no seu
computador, e guarda os candles de 1 minuto. Os sinais e os agentes de dinheiro fictício estão em [B3_SCALPER.md](B3_SCALPER.md). **Nada aqui envia ordens.**

## O que você precisa
- Um computador com Windows, ligado das 8h45 às 18h45 nos dias de pregão.
- O MetaTrader 5 ativado na sua conta da Clear. Confirme com a corretora o custo e a regra de isenção.
- [Node.js](https://nodejs.org) 22.13 ou mais novo e [Python 3.12 de 64 bits](https://www.python.org/downloads/windows/).
- O pnpm: depois de instalar o Node.js, abra o PowerShell e execute `npm install -g pnpm@10.34.5`.
- Uma cópia deste projeto em uma pasta, por exemplo `C:\beebots`.

## Prepare o MetaTrader 5
1. Abra o MT5 e entre na sua conta da Clear. O Beebots nunca pede essa senha.
2. Deixe o botão **Algo Trading** desligado. O Beebots só consulta e não precisa dele.
3. Em **Ferramentas > Opções > Gráficos**, aumente **Máx. de barras no gráfico** para o maior valor. Isso define quanto
   histórico o MT5 entrega.
4. Confira se as cotações de WIN, WDO e das cinco ações se movem durante o pregão.

## Prepare o Windows
- Em **Configurações > Sistema > Energia**, impeça a suspensão enquanto o computador estiver na tomada.
- Em **Configurações > Hora e idioma**, deixe a hora automática.

## Instale
No PowerShell, dentro da pasta do projeto:

```
powershell -ExecutionPolicy Bypass -File scripts\b3\instalar.ps1
```

Ele avisa se faltar algum programa, pede uma senha para a tela (**use uma diferente da senha da Clear**) e cria o atalho
**Beebots B3** na área de trabalho. Pode ser executado de novo sem perder nada.

## Use no dia a dia
1. Abra o MT5 e confira o login.
2. Abra o atalho **Beebots B3**. Surgem duas janelas minimizadas (motor e leitor) e a tela no navegador. As cotações ficam na aba **Dados**.
3. Para desligar, feche as duas janelas.

Se algo parar, abra o atalho de novo: ele só religa o que não estiver funcionando.

| Situação do ativo | Significado |
|---|---|
| ● Ao vivo | Cotação recente |
| ▲ Leilão | Sem compra e venda normais no momento. O preço pode ficar minutos sem mudar |
| ■ Parado | Negociação normal, mas mais de 10 s (WIN e WDO) ou 60 s (ações) sem novidade, ou leitor/MT5 parado. **Não confie no preço** |
| … Aguardando | Ainda não chegou cotação hoje, ou o contrato do dia ainda não foi escolhido |
| ○ Fechado | Fora do pregão |
| ? Sem calendário | O programa não conhece os horários dessa data |

| Aviso na tela | O que fazer |
|---|---|
| Leitor parado | Abra o atalho Beebots B3 |
| MetaTrader 5 fechado | Abra o MT5 |
| MT5 sem conexão com a Clear | Confira a internet e o login no MT5 |
| Contrato de WIN ou WDO ainda não escolhido | Na abertura, espere até 5 minutos. Se continuar, confira se o contrato aparece no MT5 |
| Relógio do computador (alguns segundos) diferente do relógio da bolsa | Ative a hora automática no Windows |
| Os horários da B3 cadastrados valem só até... | Peça a atualização do calendário |
| Sem conexão com o Beebots B3 | Abra o atalho Beebots B3 |

Se houver mais de um MetaTrader instalado e o leitor abrir o errado, crie no Windows a variável de ambiente `B3_MT5_PATH` com o
caminho do `terminal64.exe` da Clear.

## Baixe o histórico
Para os 12 meses que a aprovação pede, siga o passo a passo de [B3_HISTORICO.md](B3_HISTORICO.md). O resumo:

Faça à noite ou no fim de semana, com o atalho e o MT5 abertos. Das 8h45 às 18h45 dos dias úteis ele se recusa, para não atrapalhar os
dados ao vivo. No PowerShell:

```
cd collector\b3-mt5
.venv\Scripts\python.exe -m b3_reader historico --dias 1500
```

Pode levar bastante tempo. Execute uma segunda vez no dia seguinte: o MT5 às vezes termina de baixar os dados só depois do
primeiro pedido.

## Compare com o Profit
1. No Profit, abra o gráfico de **1 minuto** do contrato vigente (por exemplo, WING27, e não WINFUT) e exporte os dados para
   CSV depois do fechamento. Nas ações, deixe o gráfico **sem ajuste** de proventos.
2. No PowerShell, na pasta do projeto:

```
pnpm b3:cli comparar --arquivo C:\caminho\arquivo.csv --ativo WING27
pnpm b3:cli relatorio
```

O formato exato do arquivo do Profit ainda não foi confirmado com um exemplo real. Se aparecer um erro de leitura, envie as
primeiras linhas do arquivo para ajuste.

## Aceite da fase 1
Durante três pregões completos. Em um deles, feche o MT5 por 5 minutos e suspenda o computador por 10 minutos.

| Critério | Aprovado quando | Pregão 1 | Pregão 2 | Pregão 3 |
|---|---|---|---|---|
| Atraso | Mediana abaixo de 2 s no `relatorio` | | | |
| Igual ao Profit | 99% ou mais em WIN, WDO e PETR4 | | | |
| Reconexão | 99% também no dia das interrupções, sem minutos faltando nelas | | | |
| Contrato vigente | O mais negociado, sem trocar durante o dia | | | |
| Histórico | Quantidade por ativo conhecida (`relatorio`) | | | |

Antes do primeiro pregão, confira os horários e feriados de `src/b3/calendar-data.ts` com o site da B3.

## Trocar a senha ou desinstalar
- Trocar a senha: `pnpm b3:cli senha`. Depois feche e abra o atalho.
- Desinstalar: feche as janelas, apague o atalho e a pasta do projeto. Os dados ficam em `data\b3`, dentro dela.
