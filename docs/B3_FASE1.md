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
2. Abra o atalho **Beebots B3**. Surgem três janelas minimizadas (motor, leitor e [operador simulado](B3_OPERADOR.md)) e a tela no navegador. As cotações ficam na aba **Dados**.
3. Para desligar, feche as três janelas.

### Avisos no celular
Na aba **Dados**, em **Avisos no celular**, clique em **Ligar avisos** e siga os três passos: instalar o aplicativo grátis
**ntfy**, digitar o canal que aparece na tela e enviar um teste. Chegam:

- cada sinal novo das regras candidatas, com entrada, stop e alvo em pontos e reais, e se a abelha entrou. As regras em treino não avisam;
- os problemas durante o pregão, como o leitor parado, e a cópia de segurança que falhou.

O computador precisa estar ligado, com o Beebots B3 aberto: é ele que envia. **Um sinal só vale por 1 minuto**, e o aviso diz até que hora. Se o celular
receber atrasado, não entre. No Android, ligue a entrega instantânea do canal; sem ela, o aviso pode demorar muitos minutos.
O texto passa pelo serviço público ntfy.sh, sem nada da sua conta. O canal funciona como senha: não o divulgue.

### Som no computador
O botão **Som**, no alto da tela, toca a cada sinal novo em Início, Estatísticas, Indicadores, Scalper e Dados. A escolha fica guardada. Depois de reabrir a tela, o
navegador só libera o som quando você clica em qualquer lugar.

### Cópia de segurança
É feita sozinha depois de cada pregão (ou quando você abrir o programa de novo) e também no fim do `pnpm b3:scalp diario`. Guarda o diário, as leituras, os testes e os arquivos
de negócios da B3, que saem do ar em cerca de um mês. Ficam os últimos 7 dias e o último de cada mês. A memória das abelhas de cripto vai junto. A senha da tela, as chaves e o canal do celular não são copiados.
Os arquivos dos anos antigos também não: baixe de novo com `pnpm b3:scalp antigos`.

**Sem mudar nada, a cópia fica no mesmo disco** (`data\b3-copias`) e se perde se ele quebrar. Para usar um pen drive, um HD externo ou uma pasta
sincronizada com a nuvem, rode uma vez no PowerShell, com o seu caminho, e abra o Beebots de novo:

```
setx B3_COPIA_DIR "D:\beebots-copias"
```

Para trazer uma cópia de volta, feche o motor e o leitor e rode `pnpm b3:cli restaurar`, ou `pnpm b3:cli restaurar --dia 2026-12-28`. O que havia antes não é apagado: fica
em uma pasta `antes-de-restaurar-…`, dentro de `data\b3`. Em um computador novo, instale o Beebots, defina o mesmo `B3_COPIA_DIR` e rode esse comando.
Feche também o motor de cripto: a memória dele só volta se estiver faltando ou com defeito.

### Cópia no Supabase
Depois de cada cópia, o que for novo pode ir para um espaço privado (`beebots-copias`) do seu próprio projeto no Supabase. Assim, os dados sobrevivem ao computador.

1. No Supabase, crie um projeto **só para o Beebots**. Em **Settings**, **API Keys**, crie uma chave secreta (`sb_secret_…`).
2. No Beebots B3, aba **Dados**, **Cópia no Supabase**, cole o endereço do projeto e a chave. O primeiro envio começa na hora.

- **O que vai:** as mesmas coisas da cópia de segurança, comprimidas. Senhas e chaves não vão. A chave secreta abre o projeto inteiro: fica só neste computador, em `nuvem.json`. Nunca a cole em conversas nem no código.
- **Envio cortado não estraga nada:** a cópia anterior continua inteira até a nova terminar. Na volta, cada arquivo é conferido.
- **Espaço:** o plano grátis guarda 1 GB. Um mês de pregões usa perto de 90 MB, então ele pode encher em cerca de um ano; a tela avisa aos 80%. Projeto grátis sem uso por alguns dias é pausado pelo Supabase; se acontecer, reative-o no site.
- **Dois computadores:** só um envia para cada projeto. Uma instalação nova não apaga a cópia da antiga: ela é recusada até você trazer a cópia de volta.

Em um computador novo, com o Beebots instalado e fechado:

```
pnpm b3:cli nuvem-chave
pnpm b3:cli nuvem-baixar
```

O segundo comando termina mostrando o comando `restaurar` com o dia certo. Para enviar à mão: `pnpm b3:cli nuvem`.

#### Tabelas no Supabase
Além da cópia dos arquivos, os dados podem ir para tabelas, que você lê e pesquisa no site do Supabase.

1. Com a chave salva, na aba **Dados**, em **Tabelas no Supabase**, aperte **Copiar o comando**. O mesmo texto está em `supabase/tabelas-b3.sql`.
2. Abra o SQL Editor do projeto pelo link da tela, cole e aperte **Run**. A chave secreta não consegue criar tabelas; por isso este passo é seu.
3. Volte e aperte **Copiar e enviar agora**. Depois disso, cada cópia manda só as linhas novas ou mudadas.

- **O que vai:** pregões, sinais, resultados, decisões, ideias e lições das abelhas, votos do Jev, conversas, pareceres, placar, Oficina, laboratórios, notícias, preços de 1 minuto do mini índice e do mini dólar, ouro, forex, índices, e as ordens e negócios das abelhas de cripto. A tabela `estudos` guarda os resultados dos testes com IA de 31/12/2026.
- **O que fica só na cópia dos arquivos:** o que pesa demais para o plano grátis ou é público, como os agressores segundo a segundo, cada decisão das abelhas de cripto e as cotações diárias da B3.
- **Para ler sem conhecer os dados por dentro:** `ver_placar`, `ver_votos_do_jev` e `ver_resultados_das_abelhas`, com o horário de Brasília.
- **Ninguém de fora lê:** as tabelas ficam fechadas para as chaves públicas do projeto. O programa só acrescenta e atualiza linhas, e nem a chave secreta pode apagar. Uma tabela criada depois também nasce fechada.
- **As tabelas são um espelho para leitura.** O que traz tudo de volta em outro computador é a cópia dos arquivos.
- **Quando o programa mudar**, a tela avisa e pede para rodar o comando de novo. Ele não apaga nada.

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
