# Laboratório Diário B3 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Testar estratégias de ações no gráfico diário com dados oficiais da B3 desde 2010, reprovar as que só parecem boas por acaso e mostrar o ranking na aba "Diário".

**Architecture:** Comandos `pnpm b3:lab` baixam COTAHIST, proventos e CDI para `data/b3/diario.sqlite`, ajustam os preços, simulam a carteira e gravam os julgamentos. Rodam em processo próprio. O motor B3 só lê o resultado pronto e o entrega à página, atrás da mesma senha.

**Tech Stack:** Node >= 22.13, TypeScript, `node:sqlite`, `node:zlib`, zod, vitest; React/Vite existentes. Nenhuma dependência nova.

**Spec:** `docs/superpowers/specs/2026-12-26-b3-laboratorio-diario-design.md` (a seção 12 prevalece)

## Global Constraints

- Nenhum código de ordens. A versão de cripto não muda de comportamento.
- Interface e mensagens em português; comentários de código em inglês.
- Datas como texto `YYYY-MM-DD`; preços em reais por ação.
- Períodos: criação `2010-01-01`–`2018-12-31`; escolha `2019-01-01`–`2022-12-31`; cofre `2023-01-01` em diante. 2009 só aquece indicadores.
- Universo mensal: 100 ações, maior volume mediano nos 126 pregões anteriores, com negócio em pelo menos 95% deles.
- Carteira: R$ 100.000; até 10 posições; 10% do patrimônio em cada; no máximo 1% do volume financeiro do dia anterior; caixa rende CDI.
- Custos por lado: 0,03% de tarifa e 0,10% de escorregamento (0,20% fora das 30 mais líquidas). Todo teste roda também com o dobro.
- Imposto sobre lucro (15%, com compensação de prejuízo) só em linha separada; não entra na aprovação.
- B3 e Yahoo: **um pedido por vez**, 700 ms entre pedidos; 3 recusas seguidas interrompem com "tente mais tarde", preservando o que já veio.
- Testes não acessam a internet: `fetch` é injetado e os dados são amostras em `test/fixtures/b3-daily/`.

## Review Focus

1. **Download cortado ou página de erro com nome de ZIP** (aconteceu em 6 dos 17 anos): nunca vira dado; tenta de novo. (Tarefa 2)
2. **Arquivo fora de ordem de data ou com mais de 512 MB de texto** (2021 em diante): lido por partes e ordenado. (Tarefas 1 e 2)
3. **Computador desligado no meio:** recomeçar não duplica nem perde anos. (Tarefas 2 e 3)
4. **Olhar o futuro sem querer:** um sinal não muda quando os dias seguintes são apagados. (Tarefas 5 e 7)
5. **Rodar de novo com outro nome para reabrir o cofre:** recusado, porque a trava é pela regra e pela família. (Tarefa 8)

## Mapa de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `src/b3/daily/cotahist.ts` | Ler ZIP e linhas |
| `src/b3/daily/store.ts` | SQLite `diario.sqlite` |
| `src/b3/daily/download.ts` | COTAHIST e CDI |
| `src/b3/daily/events.ts`, `renames.ts` | Proventos; trocas de código |
| `src/b3/daily/adjust.ts` | Fatores, dividendos, pendências |
| `src/b3/daily/universe.ts` | As 100 ações de cada mês |
| `src/b3/daily/strategies.ts`, `rules.ts` | 12 famílias; regras por blocos |
| `src/b3/daily/sim.ts` | Carteira simulada |
| `src/b3/daily/judge.ts`, `lab.ts` | Provas; tentativas e cofre |
| `src/tools/b3-lab.ts` | Comandos |
| `dashboard/src/B3Daily.tsx` | Aba |

---

## Parte 1: Dados

### Task 1: Ler o COTAHIST

**Files:** Create `src/b3/daily/cotahist.ts`; Test `test/b3-daily-cotahist.test.ts`

**Interfaces — Produces:**
```ts
export interface DailyRow { date: string; ticker: string; name: string; cls: string; mark: string; isin: string; dist: number;
  open: number; high: number; low: number; close: number; volume: number }
export function parseLine(line: string): DailyRow | null
export async function* readZip(path: string): AsyncGenerator<DailyRow>   // lança Error se o ZIP estiver incompleto
```
Posições (início em 0, fim exclusivo): tipo 0–2 (`01`), data 2–10, código 12–24, mercado 24–27 (`010`), nome 27–39, especificação 39–49 (`cls` é a primeira palavra; `mark` é a segunda, só se for marca de provento: `E` + letras, com `*` opcional antes), abertura 56–69, máxima 69–82, mínima 82–95, fechamento 108–121, volume 170–188, fator de cotação 210–217, ISIN 230–242, distribuição 242–245. Preços e volume têm 2 casas; preço ÷ fator de cotação.

- [ ] **Step 1: Testes que falham**
  - `parses a share`: linha montada com BBAS3 de 16/04/2024 → `cls "ON"`, `mark "EB"`, preços em reais.
  - `divides by the quotation factor`: fator 1000 → preço ÷ 1000.
  - `keeps companies in judicial recovery`: categoria (10–12) `08` é aceita.
  - `skips BDRs, ETFs, options, forwards and odd lots`: ISIN fora de `/^BR.{4}(ACN|CDA|UNT)/` ou mercado ≠ `010` → `null`.
  - `ignores listing segments as marks`: `"ON      NM"` → `mark ""`.
  - `reads a ZIP in chunks`: ZIP criado no teste com `deflateRawSync` e 3 linhas → 3 registros.
  - `refuses a truncated ZIP and an HTML page`: os dois lançam `/incompleto/`.
  - `refuses a file whose trailer count differs`: o registro `99` informa o total de linhas (posições 31–42); divergência lança `/incompleto/`.
- [ ] **Step 2:** `pnpm vitest run test/b3-daily-cotahist.test.ts` → falha por módulo ausente.
- [ ] **Step 3: Implementar.** Localizar o fim do diretório do ZIP (`PK\x05\x06`), ler a entrada única e descomprimir com `createInflateRaw`, separando linhas por blocos em `latin1`. Nunca montar o texto inteiro.
- [ ] **Step 4:** mesmo comando → passa.
- [ ] **Step 5:** `git commit -m "B3 daily: COTAHIST reader"`

### Task 2: Banco e download

**Files:** Create `src/b3/daily/store.ts`, `src/b3/daily/download.ts`, `src/tools/b3-lab.ts`; Modify `package.json` (`"b3:lab": "tsx --env-file-if-exists=.env src/tools/b3-lab.ts"`); Test `test/b3-daily-download.test.ts`

**Interfaces — Produces:**
```ts
export class DailyStore { constructor(path: string);
  replaceYear(year: number, rows: AsyncIterable<DailyRow>, complete: boolean): Promise<number>
  upsertDay(rows: DailyRow[]): void
  years(): Map<number, { rows: number; complete: boolean }>
  sessions(): string[]                      // crescente
  tickers(): string[]
  series(ticker: string): DailyRow[]        // crescente por data
  putCdi(rows: Array<{ date: string; rate: number }>): void
  cdi(): Map<string, number>                // fração por dia: 0.050788% → 0.00050788
  close(): void }
export async function update(store: DailyStore, d: { fetch: typeof fetch; dir: string; today: string; sleep(ms: number): Promise<void>; log(s: string): void }): Promise<void>
```

- [ ] **Step 1: Testes que falham**
  - `returns series in date order even if the file is not`.
  - `keeps the old year when the new file breaks halfway`: `replaceYear` é uma transação.
  - `retries a page served in place of the ZIP`: 1ª resposta HTML com status 200, 2ª ZIP → 1 ano gravado, 2 pedidos.
  - `stops after 3 refusals and keeps finished years`: rejeita com `/tente mais tarde/`.
  - `does not download finished years again`: 2ª execução pede só o ano corrente e os dias que faltam.
  - `asks the Central Bank for at most 10 years at a time`: 2009–2026 → 2 pedidos.
- [ ] **Step 2:** `pnpm vitest run test/b3-daily-download.test.ts` → falha.
- [ ] **Step 3: Implementar.** Anos de 2009 até hoje em `https://bvmf.bmfbovespa.com.br/InstDados/SerHist/COTAHIST_A{ano}.ZIP`; pregões recentes em `COTAHIST_D{DDMMAAAA}.ZIP`. Gravar em `{arquivo}.parte` e renomear só depois de lido por inteiro. Ano encerrado é `complete`. Tempo limite de 5 min por arquivo (2025 tem 89 MB). CDI em `https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json&dataInicial=…&dataFinal=…`. Comando `baixar`.
- [ ] **Step 4:** testes passam.
- [ ] **Step 5: Conferir com dados reais.** `pnpm b3:lab baixar`. Expected: 17 anos completos; `BBAS3` com fechamento de 2023-01-02 presente; `OIBR3` com pregões depois de 2016-07.
- [ ] **Step 6:** commit `"B3 daily: download and store"`

### Task 3: Proventos e trocas de código

**Files:** Create `src/b3/daily/events.ts`, `src/b3/daily/renames.ts`; Modify `store.ts`; Test `test/b3-daily-events.test.ts`

**Interfaces — Produces:**
```ts
export interface CashEvent { name: string; cls: string; lastDay: string; kind: "DIVIDENDO" | "JCP" | "RENDIMENTO"; value: number; priorClose: number | null }
export interface SplitEvent { code: string; lastDay: string; factor: number; source: "b3" | "yahoo" | "manual" } // factor = ações novas por antiga
export function tradingName(name: string): string        // "KLABIN S/A" → "KLABIN SA"
export async function updateEvents(store, d): Promise<{ asked: number; left: number }>
export const RENAMES: ReadonlyArray<readonly [from: string, to: string]>
export function renameCandidates(store: DailyStore): Array<{ from: string; to: string; ratio: number }>
```
`DailyStore` ganha `putCash`, `cash(name)`, `putSplits`, `splits(code)`.

- [ ] **Step 1: Testes que falham**
  - `normalises names the way B3 does`: `S/A`, `S.A.` → `SA`; espaços duplos colapsam.
  - `reads all pages and Brazilian numbers`: `"0,10245643978"` → `0.10245643978`; 276 registros em 3 páginas.
  - `turns B3 percentages into factors`: DESDOBRAMENTO `100` → 2; BONIFICACAO `5` → 1.05; GRUPAMENTO `0,1` → 0.1.
  - `turns Yahoo ratios into factors`: `"1:10"` → 0.1; `"21:20"` → 1.05.
  - `resumes where it stopped`: interrompido após 2 nomes, a 2ª execução não repete os 2.
  - `every rename is continuous in the sample`: em cada par, o 1º pregão novo vem até 3 pregões depois do último antigo.
- [ ] **Step 2:** `pnpm vitest run test/b3-daily-events.test.ts` → falha.
- [ ] **Step 3: Implementar.** Base `https://sistemaswebb3-listados.b3.com.br/listedCompaniesProxy/CompanyCall/`, parâmetro JSON em base64: `GetListedCashDividends` (`language`, `pageNumber`, `pageSize: 100`, `tradingName`) e `GetListedSupplementCompany` (`issuingCompany`, `language`). Perguntar por todo nome que a ação já teve no COTAHIST. Yahoo só para ações cujo evento `EB`/`EG` ficou sem fator. Repetir nomes ativos a cada 7 dias. Comando `proventos`.
  `RENAMES`: BVMF3→B3SA3, PRGA3→BRFS3, NATU3→NTCO3, BTOW3→AMER3, TBLE3→EGIE3, LLXL3→PRML3, TLPP4→VIVT4, MPXE3→ENEV3, ECOD3→VAGR3, VAGR3→TESA3, TCSL3→TIMP3, TIMP3→TIMS3, ACGU3→TERI3, TRNA11→TAEE11, INPR3→VIVR3, BPNM4→BPAN4, DROG3→RADL3, OHLB3→ARTR3, ESTC3→YDUQ3, HRTP3→PRIO3, QGEP3→ENAT3, KROT3→COGN3, IMCH3→MEAL3, SMLE3→SMLS3, ABRE3→SEDU3, RUMO3→RAIL3, BRDT3→VBBR3, VVAR3→VIIA3. Outras coincidências só aparecem como candidatas: CYRE3→DMFN3, por exemplo, é acaso.
- [ ] **Step 4:** passa. **Step 5:** commit `"B3 daily: corporate events"`

### Task 4: Ajuste e pendências

**Files:** Create `src/b3/daily/adjust.ts`; Test `test/b3-daily-adjust.test.ts`

**Interfaces — Consumes:** Tarefas 1–3. **Produces:**
```ts
export interface Day extends DailyRow { adj: number        // multiplica o preço real para obter o ajustado
  split: number                                          // ações novas por antiga neste dia; 1 se não houver
  cash: number                                           // R$ líquidos por ação para quem tinha na véspera
  missingCash: boolean; brk: boolean }                    // brk: pendência; a série recomeça aqui
export interface Pending { ticker: string; date: string; mark: string; jump: number; why: string }
export function adjust(rows: DailyRow[], cash: CashEvent[], splits: SplitEvent[]): { days: Day[]; pending: Pending[] }
export function linked(store: DailyStore): Map<string, Day[]>   // séries unidas pelas trocas de código, pelo código mais novo
```
**Regras.** Só há evento quando `dist` muda. Fator de desdobramento, nesta ordem: B3, com `lastDay` igual ao pregão anterior; Yahoo, até 3 dias de distância; razão simples (1,5; 2; 3; 4; 5; 8; 10; 20; 30; 40; 50; 100; 1.000; 10.000 ou o inverso), se `mark` tiver `B` ou `G` e o salto estiver a até 6% dela. Fator informado que diverge do salto em mais de 15% é recusado. Marca `B`/`G` sem fator, com salto de até 5% e também `J` ou `D`, é marca antiga: não é desdobramento. Os demais: `brk` e pendência. Dinheiro: soma dos registros com mesma `cls` e `lastDay` igual ao pregão anterior; JCP × 0,85 até 2025-12-31 e × 0,825 depois; marca com `D` ou `J` sem registro → `missingCash`. O dividendo ajusta o passado por `1 − bruto ÷ fechamento anterior`.

- [ ] **Step 1: Testes que falham**
  - `BBAS3 does not fall on 2024-04-16`: 56,46 → 27,91 com fator 2 → retorno ajustado de −1,1% (±0,1).
  - `keeps a real crash`: AZUL4 em 2020-03-12, razão 0,66 e `dist` igual → sem evento e sem pendência.
  - `accepts a marked split of a delisted company`: `EB`, salto 0,336, sem fonte → 3.
  - `sends an unknown bonus to pending`: `EB`, 0,831 → `brk`.
  - `refuses a factor the price contradicts`.
  - `ignores a leftover mark`: `EJB`, 1,006 → sem desdobramento, dividendo creditado.
  - `taxes interest on capital by date`: R$ 1,00 → 0,85 em 2025 e 0,825 em 2026.
  - `flags a dividend without a value`.
  - `joins KROT3 and COGN3 into one series`.
- [ ] **Step 2:** `pnpm vitest run test/b3-daily-adjust.test.ts` → falha. **Step 3:** implementar. `data/b3/ajustes.csv` (`codigo;data;fator`) entra como `source: "manual"` e prevalece. Comando `pendencias`. **Step 4:** passa.
- [ ] **Step 5: Conferir com dados reais.** `pnpm b3:lab pendencias`. Expected: dinheiro com valor em pelo menos 90% dos eventos das ações do universo; no máximo 60 pendências, todas com motivo.
- [ ] **Step 6:** commit `"B3 daily: adjusted series"`
- [ ] **Step 7: Aceite do dono (Entrega 1).** `pnpm b3:lab conferir` grava `data/b3/conferencia.csv` com 20 ações × 5 datas; o dono compara com o gráfico ajustado do Profit. Aceite: diferença de até 1%.

## Parte 2: Provas

### Task 5: Universo e estratégias

**Files:** Create `src/b3/daily/universe.ts`, `src/b3/daily/strategies.ts`; Test `test/b3-daily-strategies.test.ts`

**Interfaces — Produces:**
```ts
export function universe(series: Map<string, Day[]>, sessions: string[]): Map<string /* YYYY-MM */, string[]>  // por liquidez
export interface Ctx { sessions: string[]; series: Map<string, Day[]>; index: Float64Array } // índice: cesta de pesos iguais do universo
export interface Strategy { family: string; params: Record<string, number>;
  prepare(ctx: Ctx): { score(ticker: string, i: number): number | null; exit(ticker: string, i: number): boolean } } // i = pregão da decisão
export const FAMILIES: Record<string, { grid: Array<Record<string, number>>; make(p: Record<string, number>): Strategy }>
```
`score` não nulo é sinal de compra; maior vem primeiro. Usa só dados até `i`.

| Família | Compra | Sai | Grade |
|---|---|---|---|
| `medias` | média curta > longa | curta < longa | 10/50, 20/100, 50/200 |
| `media200` | fechamento > média n | abaixo dela | 150, 200, 250 |
| `rompimento` | maior fechamento de n | menor de n/2 | 20, 55, 100 |
| `momento` | retorno de n > CDI de n | ≤ CDI | 126, 189, 252 |
| `momentoRelativo` | 10 maiores retornos de n, sem os últimos 21 | fora das 20 maiores | 126, 189, 252 |
| `ifr2` | IFR(2) < x e acima da média 200 | fecha acima da média 5 | 5, 10, 15 |
| `ifr14` | IFR(14) < x | IFR > 55 | 25, 30, 35 |
| `bollinger` | abaixo da banda (20, k) | acima da média 20 | 1,5; 2; 2,5 |
| `media5` | x% abaixo da média 5, acima da média 200 | acima da média 5 | 3, 5, 7 |
| `contracao` | amplitude de 10 é a menor de n, e rompe a máxima de 10 | abaixo da mínima de 10 | 60, 120, 180 |
| `volume` | volume > k × mediana 20 e alta no dia | após 10 pregões | 2, 3, 4 |
| `forca` | ação ÷ índice na máxima de n | abaixo da média n dessa razão | 60, 120, 200 |

- [ ] **Step 1: Testes que falham**
  - `picks the universe with past data only`: ação que fica líquida em junho não entra em maio.
  - `drops papers traded on less than 95% of the days`.
  - `gives the same signals when the future is deleted` (todas as famílias): cortar a série em `i`, inclusive antes de um desdobramento, não muda `score(t, i)` nem `exit(t, i)`.
  - `restarts indicators after a break`: após `brk`, nulo até completar o aquecimento.
  - Um teste de sinal por família, com série curta escrita à mão.
- [ ] **Steps 2–4:** `pnpm vitest run test/b3-daily-strategies.test.ts`: falha, implementar, passa. **Step 5:** commit `"B3 daily: universe and strategies"`

### Task 6: Carteira simulada

**Files:** Create `src/b3/daily/sim.ts`; Test `test/b3-daily-sim.test.ts`

**Interfaces — Produces:**
```ts
export interface Trade { ticker: string; in: string; out: string; pnl: number; ret: number; why: "sinal" | "saiu da bolsa" | "pendência" | "fim"; missingCash: boolean }
export interface Run { dates: string[]; equity: Float64Array; trades: Trade[]; tax: number }
export function simulate(s: Strategy, ctx: Ctx, uni: Map<string, string[]>, cdi: Map<string, number>, o: { from: string; to: string; costX: 1 | 2 }): Run
export function buyAndHold(ctx: Ctx, uni, cdi, o): Run     // as 100 do mês, pesos iguais, rebalanceadas por mês, com custos
```

- [ ] **Step 1: Testes que falham**
  - `buys at the next open at the real price`.
  - `charges 0.13% per side, 0.23% outside the top 30, and double with costX 2`.
  - `a split changes shares, not equity`.
  - `credits a dividend only to who held the day before`.
  - `idle cash earns CDI`: carteira vazia → patrimônio igual ao CDI acumulado.
  - `never exceeds 10 positions, 10% each or 1% of the day's volume`.
  - `a paper that vanishes is sold 20% below the last price`; `a renamed one is not`.
  - `a pending break closes at the previous close`.
  - `a day without trades keeps the last price and delays the order to the next trade`.
  - `buy and hold matches the hand calculation`: 2 ações, 3 meses, conta escrita no teste.
- [ ] **Steps 2–4:** `pnpm vitest run test/b3-daily-sim.test.ts`: falha, implementar, passa. **Step 5:** commit `"B3 daily: portfolio simulator"`

### Task 7: Julgamento

**Files:** Create `src/b3/daily/judge.ts`; Test `test/b3-daily-judge.test.ts`

**Interfaces — Produces:**
```ts
export interface Verdict { passed: boolean; reasons: string[] }   // motivos em português
export function luck(excess: Float64Array[], pick: number, o?: { block?: number; samples?: number; seed?: number }): number  // 21, 2000, 1
export function judgeChoice(x: { run: Run; run2x: Run; cdi: Run; hold: Run; neighbours: Run[]; luck: number }): Verdict
export function judgeVault(x: { run: Run; run2x: Run; cdi: Run; hold: Run }): Verdict
```
`luck`: mesmos blocos sorteados para todas as tentativas; excesso diário sobre o CDI, centrado em zero; estatística = média ÷ desvio × √n; resultado = fração das amostras em que o **máximo entre todas** alcança o da escolhida, `(k+1)/(samples+1)`.
Escolha: lucro com custo simples e dobrado; ganha do CDI e de `hold`; queda máxima ≤ a de `hold`; ≥ 100 operações; maior ação ≤ 25% e maior ano ≤ 50% do lucro; vizinhos com lucro; `luck` < 0,05. Cofre: as mesmas, com ≥ 30 operações, sem vizinhos, ano nem `luck`.

- [ ] **Step 1: Testes que falham**
  - Um teste por critério, com o caso no limite e o motivo exato, por exemplo `"perde do CDI"`.
  - `more attempts make luck more likely`: mesma série com 1 e com 200 tentativas aleatórias.
  - `copies of the same attempt do not count as new evidence`: 1 tentativa e 50 cópias dão o mesmo valor (±0,01).
  - `random signals fail at least 95% of the time`: 200 estratégias aleatórias em mercado sintético com semente fixa → no máximo 10 aprovadas. Limite de 30 s.
- [ ] **Steps 2–4:** `pnpm vitest run test/b3-daily-judge.test.ts`: falha, implementar, passa. **Step 5:** commit `"B3 daily: acceptance tests for strategies"`

### Task 8: Tentativas e cofre

**Files:** Create `src/b3/daily/lab.ts`; Modify `store.ts`, `src/tools/b3-lab.ts`; Test `test/b3-daily-lab.test.ts`

**Interfaces — Produces:**
```ts
export function ruleId(s: { family: string; params: Record<string, number> }): string        // sha256 da regra, sem o nome
export function runLab(store: DailyStore, d: { now: string; log(s: string): void }): Report
export function openVault(store: DailyStore, family: string, d): Verdict                    // lança se já aberto ou não aprovado antes
export interface Report { dataUntil: string; attempts: number; pending: number; rows: Array<{ family: string; params: Record<string, number>; label: string; total: number; year: number; drawdown: number; beatsCdi: boolean; vault: "—" | "lucro" | "prejuízo"; status: "Aprovada" | "Pronta para o cofre" | "Reprovada"; reasons: string[]; missingCashShare: number }> }
```
Tabelas `attempts(rule_id PRIMARY KEY, family, params, returns BLOB, created)` e `vault(family PRIMARY KEY, rule_id UNIQUE, opened, verdict)`. A representante da família é a de maior média ÷ desvio do excesso em 2010–2018. O cofre é gravado como aberto **antes** de simular.

- [ ] **Step 1: Testes que falham**
  - `counts every attempt once, including discarded ones`: 36 na primeira leva; rodar de novo mantém 36.
  - `never reads vault dates before the vault opens`: `runLab` recebe um `Ctx` cortado em 2022-12-31.
  - `opens the vault once`: 2ª tentativa lança `/já foi aberto/`, também com outros parâmetros da família.
  - `refuses a strategy that did not pass the choice period`.
  - `a crash during the vault run still counts as opened`.
- [ ] **Steps 2–4:** `pnpm vitest run test/b3-daily-lab.test.ts`: falha, implementar, passa. Comandos `testar` e `cofre <família>`; o segundo pede para digitar o nome da família.
- [ ] **Step 5: Rodar de verdade.** `pnpm b3:lab testar`. Expected: 12 linhas, 36 tentativas, menos de 5 min. **Não abrir o cofre**: a decisão é do dono.
- [ ] **Step 6:** commit `"B3 daily: attempts and vault"`

## Parte 3: Tela

### Task 9: Regras por blocos

**Files:** Create `src/b3/daily/rules.ts`; Modify `lab.ts`; Test `test/b3-daily-rules.test.ts`

**Interfaces — Produces:** `export function loadRules(dir: string): Strategy[]`, lendo `data/b3/regras/*.json`:
```json
{ "nome": "Minha regra", "tendencia": { "acimaDaMedia": 200 }, "gatilho": { "ifrAbaixo": [2, 10] }, "filtro": { "volumeAcimaDe": 1.5 }, "saida": { "acimaDaMedia": 5 } }
```
Tendência (opcional): `acimaDaMedia`, `retornoPositivo`. Gatilho: `ifrAbaixo`, `rompeMaxima`, `quedaAbaixoDaMedia`. Filtro (opcional): `volumeAcimaDe`, `forcaAcimaDoIndice`. Saída: `acimaDaMedia`, `abaixoDaMedia`, `aposPregoes`. Família = `regra:` + tipos dos blocos, sem os números nem o nome.

- [ ] **Step 1: Testes que falham:** `builds a strategy from blocks`; `explains an unknown block in Portuguese, with the file name`; `renaming a rule does not create a new attempt`; `changing only the numbers stays in the same family`; `rules have no neighbours to hide`: vizinhos (±20% em cada número) são rodados e contam como tentativas.
- [ ] **Steps 2–4:** `pnpm vitest run test/b3-daily-rules.test.ts`: falha, implementar, passa. **Step 5:** commit `"B3 daily: block rules"`

### Task 10: Aba "Diário" e guia

**Files:** Create `dashboard/src/B3Daily.tsx`, `docs/B3_DIARIO.md`; Modify `src/b3/server.ts`, `dashboard/src/B3Page.tsx`, `dashboard/src/b3.css`; Test `test/b3-server.test.ts`

**Interfaces — Consumes:** `Report`. **Produces:** `GET /b3/daily` (último `Report` ou `{ empty: true }`) e `GET /b3/daily/{família}` (curva mensal da estratégia, do CDI e de `hold`; por ano; 5 piores quedas; operações), ambos com sessão. O motor abre o banco só para leitura.

- [ ] **Step 1: Testes que falham:** `daily needs a session`; `daily answers empty before the first run`; `daily serves the last report while the lab is writing`; `unknown family is 404`.
- [ ] **Step 2:** `pnpm vitest run test/b3-server.test.ts` → falha. **Step 3:** implementar rotas e tela conforme a seção 8 do projeto. Situação sempre com símbolo e texto, nunca só cor. Sem resultados: "Ainda não há testes. Rode `pnpm b3:lab baixar`, `proventos` e `testar`." Rodapé: "Simulação com dados passados. Não é recomendação de compra."
- [ ] **Step 4:** passa. Abrir no Chromium em 1280 e 390 px, com e sem resultados, e conferir por captura de tela.
- [ ] **Step 5:** guia para leigos: instalar, rodar toda noite, ler o ranking, abrir o cofre, limites.
- [ ] **Step 6:** `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build` → tudo passa. Commit `"B3 daily: page and guide"`

## Aceite final (dono)
1. Conferência das 20 ações com o Profit (Tarefa 4).
2. Ler o ranking e decidir, família por família, se abre o cofre.
