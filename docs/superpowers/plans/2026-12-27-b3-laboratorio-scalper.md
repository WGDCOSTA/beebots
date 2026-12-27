# Laboratório Scalper B3 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Testar 9 métodos de scalp no WIN e no WDO com os negócios reais da B3, com custos, e mostrar o resultado na aba "Scalper".

**Architecture:** `pnpm b3:scalp` baixa e resume os negócios, monta candles, gera sinais com funções puras e simula cada combinação sobre o caminho do preço. O caminho vem dos negócios (triagem) ou de candles M1 (aprovação); o simulador é o mesmo. O motor B3 só lê o relatório pronto.

**Tech Stack:** Node >= 22.13, TypeScript, `node:zlib`, `node:sqlite`, vitest; React/Vite existentes. Nenhuma dependência nova.

**Spec:** `docs/superpowers/specs/2026-12-27-b3-scalper-design.md`

## Global Constraints

- Nenhum código de ordens. Versão de cripto e laboratório diário não mudam de comportamento.
- Interface em português; comentários em inglês. Horários em UTC ms por dentro, Brasília na tela.
- WIN: ponto R$ 0,20, var. 5, taxa R$ 0,25 por ponta. WDO: ponto R$ 10, var. 0,5, taxa R$ 1,20 por ponta.
- Execução: atraso 1 s; entrada 2 var. contra; saída a mercado 1 var. contra; alvo exige ultrapassar 1 var.; alvo < 2× custo não entra; 20 candles no máximo; sem entradas nos 30 min finais; zera 15 min antes do fechamento.
- Tempos 1, 2 e 5 min; alvos `curto` e `longo`; 50 candles de aquecimento por contrato, exceto Fimathe e faixa de abertura.
- B3: um pedido por vez, 8 s entre pedidos; após recusa espera 30, 60 e 120 s; depois "tente mais tarde".
- Cofre: os 3 meses mais recentes de M1. Nada de lá é calculado, impresso ou desenhado antes de aberto. **Quem abre é o dono.**
- Testes não acessam a internet.

## Review Focus

1. **Arquivo só com cabeçalho, cortado ou página 403:** nunca vira pregão sem negócios; fica pendente. (Tarefas 1 e 2)
2. **Ordem de stop e alvo no mesmo candle M1, e gap por cima do stop:** sempre o pior caso. (Tarefa 4)
3. **Olhar o futuro:** apagar os negócios seguintes não muda nenhum sinal; VWAP e canal de abertura não vazam de um dia para outro. (Tarefas 3, 5 e 6)
4. **Troca de contrato e meio pregão (Quarta de Cinzas):** sem salto falso; o canal usa os 4 primeiros candles reais do dia. (Tarefas 2, 3 e 5)
5. **Reabrir o cofre mudando tempo ou alvo:** recusado, porque a trava é por método e ativo. (Tarefa 8)

## Mapa de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `src/b3/scalp/trades.ts` | Ler o ZIP da B3; formato resumido |
| `src/b3/scalp/download.ts` | Contrato do dia; coleta |
| `src/b3/scalp/candles.ts` | Candles e VWAP; caminho do preço |
| `src/b3/scalp/sim.ts` | Ordens, custos e saídas |
| `src/b3/scalp/fimathe.ts`, `setups.ts` | Os 9 métodos |
| `src/b3/scalp/judge.ts` | Controle, triagem, aprovação |
| `src/b3/scalp/lab.ts`, `store.ts` | Rodar tudo; relatório, tentativas e cofre |
| `src/tools/b3-scalp.ts` | Comandos |
| `dashboard/src/B3Scalp.tsx` | Aba |

---

### Task 1: Ler os negócios

**Files:** Create `src/b3/scalp/trades.ts`; Test `test/b3-scalp-trades.test.ts`

**Interfaces — Produces:**
```ts
/** One entry per price change; vol sums the contracts traded until the next change. */
export interface Ticks { symbol: string; date: string; ts: Float64Array; price: Float64Array; vol: Float64Array }
export class HeaderOnly extends Error {}
export async function readTrades(zip: Buffer, symbol: string, date: string): Promise<Ticks>
export function pack(t: Ticks): Buffer          // gzip
export function unpack(b: Buffer): Ticks
```
Colunas por nome no cabeçalho; `HoraFechamento` é `HMMSSmmm` de Brasília, com zeros à esquerda; preço com vírgula. `AcaoAtualizacao` diferente de `0` cancela o negócio de mesmo `CodigoIdentificadorNegocio`. O texto passa de 400 MB: ler por partes.

- [ ] **Step 1: Testes que falham**
  - `merges trades at the same price`: 3 negócios (169920×500, 169920×1000, 169925×1) → 2 entradas, volumes 1500 e 1.
  - `reads Brasilia time`: `090235836` de 2026-12-22 → `Date.parse("2026-12-22T12:02:35.836Z")`.
  - `drops cancelled trades`; `refuses another contract or date`.
  - `a file with only the header is not a day`: rejeita com `HeaderOnly`.
  - `refuses a truncated file` e `refuses a CRC mismatch`: ZIP64 montado no teste.
  - `packs and unpacks`: volta igual.
- [ ] **Step 2:** `pnpm vitest run test/b3-scalp-trades.test.ts` → FAIL (módulo não existe)
- [ ] **Step 3: Implementar.** Tamanhos em ZIP64: campo extra `0x0001` do diretório central (tamanho real, depois o comprimido). Conferir tamanho e `zlib.crc32` ao final.
- [ ] **Step 4:** mesmo comando → PASS
- [ ] **Step 5: Commit** `B3 scalp: read the exchange's trade files`

### Task 2: Contrato do dia e coleta

**Files:** Create `src/b3/scalp/download.ts`; Test `test/b3-scalp-download.test.ts`

**Interfaces — Consumes:** `readTrades`, `pack`, `HeaderOnly`; `CLOSED` de `src/b3/calendar-data.ts`; `Net` de `src/b3/daily/download.ts`. **Produces:**
```ts
export type Asset = "WIN" | "WDO"
export function contractOn(asset: Asset, date: string): string
export async function collect(d: Net & { dir: string; today: string }): Promise<{ saved: number; pending: string[] }>
export function days(dir: string, asset: Asset): Array<{ date: string; symbol: string; path: string }>
```
Grava `negocios/<contrato>_<data>.gz`, com arquivo temporário e renomeação. Vai do pregão mais recente para trás, até 3 pregões seguidos sem arquivo nos dois ativos. "Sem arquivo" é 404 ou corpo vazio com status 200.

- [ ] **Step 1: Testes que falham**
  - `contractOn`: WIN 2026-12-15 → `WINZ26`; WIN 2026-12-16 → `WING27`; WDO 2026-11-30 → `WDOF27`; WDO 2026-12-22 → `WDOF27`.
  - `waits after a refusal and goes on`: 403, depois ZIP → salvo; `sleep` recebeu 30000.
  - `stops after 4 refusals and keeps what came`: rejeita com /tente mais tarde/.
  - `asks again for a header-only day`: `pending` tem o dia, nenhum arquivo gravado; na segunda rodada, com dados, grava.
  - `does not ask twice for a saved day`; `stops at the end of what B3 keeps`; `skips weekends and holidays`.
- [ ] **Step 2–4:** `pnpm vitest run test/b3-scalp-download.test.ts` → FAIL; implementar; PASS
- [ ] **Step 5: Commit** `B3 scalp: daily trade collection`

### Task 3: Candles e caminho do preço

**Files:** Create `src/b3/scalp/candles.ts`; Test `test/b3-scalp-candles.test.ts`

**Interfaces — Consumes:** `Ticks`; `Bar` de `src/b3/types.ts`; `sessionOn` de `src/b3/calendar.ts`. **Produces:**
```ts
export interface C { ts: number; end: number; o: number; h: number; l: number; c: number; vol: number; vwap: number }
/** A session: candles and the prices inside it. `order` "worst" means that the order inside each bar is unknown. */
export interface Day { date: string; symbol: string; asset: Asset; closeMs: number; candles: C[]; ts: Float64Array; price: Float64Array; bars: Bar[] | null }
export function fromTicks(t: Ticks, asset: Asset, minutes: 1 | 2 | 5): Day     // bars = null
export function fromBars(symbol: string, date: string, bars: Bar[], asset: Asset, minutes: 1 | 2 | 5): Day   // ts/price vazios
```
- [ ] **Step 1: Testes que falham**
  - `aligns candles to the clock`: negócios às 9:02 e 9:06, 5 min → candles 9:00 e 9:05.
  - `skips empty candles`; `restarts VWAP each day`; `vwap weighs by volume`: 100×1 e 110×3 → 107,5.
  - `ticks and bars give the same candles`: mesmos negócios pelos dois caminhos.
  - `drops trades after the close`.
- [ ] **Step 2–4:** `pnpm vitest run test/b3-scalp-candles.test.ts` → FAIL; implementar; PASS
- [ ] **Step 5: Commit** `B3 scalp: candles and price path`

### Task 4: Simulador

**Files:** Create `src/b3/scalp/sim.ts`; Test `test/b3-scalp-sim.test.ts`

**Interfaces — Consumes:** `Day`. **Produces:**
```ts
/** Decided at the close of candle i. `level` null = market order. Replaces the order that was waiting. */
export interface Order { side: 1 | -1; level: number | null; stop: number; target: { short: number; long: number }; breakeven: number; candles: number }
export interface Method {
  id: string; name: string; warmup: number;
  /** `past`: earlier candles of the same contract. */
  start(past: C[], tick: number): Step;
}
export interface Step {
  /** Called at each close. `flat` false while in a position. undefined = keep the waiting order; null = cancel it. */
  next(c: C, i: number, flat: boolean): Order | null | undefined;
  /** True = leave at market. */
  exit?(c: C, side: 1 | -1): boolean;
}
export type Target = "curto" | "longo"
export interface Trade { date: string; side: 1 | -1; in: number; out: number; entry: number; exit: number; points: number; reais: number; why: "alvo" | "stop" | "tempo" | "regra" | "fechamento" }
/** `orders`: the ones that became trades, in the same sequence, with the time each was filled. */
export interface Run { trades: Trade[]; orders: Array<{ at: number; order: Order }>; skippedCost: number }
export const COST: Record<Asset, { tick: number; point: number; fee: number }>
export function simulate(m: Method, days: Day[], target: Target, costX?: 1 | 2): Run
```
`target.short/long` e `breakeven` são distâncias a partir da entrada. `level` e `stop` são preços.

- [ ] **Step 1: Testes que falham** (WIN, dia montado à mão)
  - `pays spread, slippage and fees`: compra a mercado com negócio a 100000 → entrada 100010; stop 99900 → saída 99895; `points −115`, `reais −23,50`.
  - `the order exists one second after the close`: negócio no nível a 0,5 s não executa; a 1,5 s executa.
  - `enters at the market if the level was already passed`.
  - `the target must be traded through`: tocar não sai; 1 var. além sai no alvo, sem perda.
  - `a gap through the stop exits at the traded price`.
  - `with bars, the stop comes first`: candle M1 que contém stop e alvo → `stop`. Mesmo no candle da entrada.
  - `moves the stop to the entry in the long target`.
  - `leaves after 20 candles`, `no entries in the last 30 minutes`, `flat 15 minutes before the close`.
  - `skips a target under twice the cost`: alvo de 30 pontos no WIN → sem operação, `skippedCost 1`.
  - `one position at a time`; `double cost doubles ticks and fees`.
- [ ] **Step 2–4:** `pnpm vitest run test/b3-scalp-sim.test.ts` → FAIL; implementar; PASS
- [ ] **Step 5: Commit** `B3 scalp: pessimistic simulator`

### Task 5: Fimathe clássico e PCM

**Files:** Create `src/b3/scalp/fimathe.ts`; Test `test/b3-scalp-fimathe.test.ts`

**Interfaces — Consumes:** `Method`, `Order`. **Produces:** `export const classic: Method, pcm: Method` (`fimathe`, `fimathe-pcm`; `warmup 0`)

Zona neutra = canal de índice z; começa no canal de abertura (z = 0, de L a L+H). Clássico compra se fechar acima de L+(z+2)H, stop em L+(z+1)H − 1 var. PCM compra se fechar acima de L+(z+3)H, stop em entrada − H/2. Com posição fechada, z passa a ser o canal que contém o fechamento.

- [ ] **Step 1: Testes que falham** (abertura 100000–100100, H = 100)
  - `builds the channel from the first 4 candles`: nenhum sinal antes do 5º.
  - `classic buys above the reference channel`: fecha 100195 → nada; 100205 → compra, stop 100095, alvos 100 e 200.
  - `classic sells below`: fecha 99895 → venda, stop 100005.
  - `pcm waits one more channel`: 100205 → nada; 100305 → compra, stop 50 pontos abaixo.
  - `counts again from where it left`: após sair com fechamento em 100250, só compra acima de 100400.
  - `a new day has a new channel`.
- [ ] **Step 2–4:** `pnpm vitest run test/b3-scalp-fimathe.test.ts` → FAIL; implementar; PASS
- [ ] **Step 5: Commit** `B3 scalp: Fimathe, public versions`

### Task 6: Os outros sete métodos

**Files:** Create `src/b3/scalp/setups.ts`; Test `test/b3-scalp-setups.test.ts`

**Interfaces — Consumes:** `Method`; `ema`, `adx` de `src/lab/series.ts`. **Produces:** `export const SETUPS: Method[]` com ids `9.1`, `9.2`, `ponto-continuo`, `holy-grail`, `segunda-entrada`, `faixa-abertura`, `recuo-vwap`; `export const METHODS: Method[]` (com os dois Fimathe, 9 ao todo)

Regras exatas na seção 4 da spec. Segunda entrada: após nova máxima de 20 candles, uma "tentativa" é um candle cuja máxima supera a do anterior depois de ao menos um candle de máxima menor; o sinal é o candle anterior à segunda.

- [ ] **Step 1: Testes que falham.** Para cada método, uma série mínima com o candle exato do sinal e os preços de `level` e `stop`, uma em que falta **uma** condição e não há sinal, e o espelho (preços refletidos → mesma lista de sinais com lado trocado). Mais:
  - `9.2 moves the order to the next candle` e `ponto contínuo cancels when the average turns`.
  - `opening range trades once per side`; `vwap pullback leaves on the other side`.
  - `never looks ahead`: para os 9, em série aleatória de 3 dias, cortar em qualquer candle não muda as ordens anteriores.
- [ ] **Step 2–4:** `pnpm vitest run test/b3-scalp-setups.test.ts` → FAIL; implementar; PASS
- [ ] **Step 5: Commit** `B3 scalp: seven classic setups`

### Task 7: Controle e provas

**Files:** Create `src/b3/scalp/judge.ts`; Test `test/b3-scalp-judge.test.ts`

**Interfaces — Consumes:** `Run`, `Day`, `simulate`; `luck` de `src/b3/daily/judge.ts` com `block: 5`. **Produces:**
```ts
export interface Stats { trades: number; hit: number; breakEven: number; perTrade: number; total: number; factor: number; days: number }
export function stats(run: Run, days: number): Stats
/** Share of 200 random versions that this run beats, in average reais per trade. */
export function beatsControl(run: Run, days: Day[], target: Target, seed: number): number
export function screen(s: Stats, control: number): { status: "Reprovado" | "Poucos dados" | "Promissor"; reasons: string[] }
export function approve(x: { run: Run; run2x: Run; control: number; luck: number; dates: string[] }): { passed: boolean; reasons: string[] }
export function approveVault(run: Run, run2x: Run): { passed: boolean; reasons: string[] }
```
`breakEven` = perda média ÷ (ganho médio + perda média).

- [ ] **Step 1: Testes que falham**
  - `break-even hit rate`: ganhos de 10 e perdas de 20 → 66,7%.
  - `random entries do not beat the control`: em 40 sementes de passeio aleatório, no máximo 5 passam de 95%.
  - `a real edge beats it`: série construída com reversão → acima de 95%.
  - `screen`: 29 operações → Poucos dados; 30 com prejuízo → Reprovado; 14 pregões → Poucos dados; lucro e controle 96% → Promissor.
  - `approve`: um caso por motivo da seção 6, com a frase em português.
- [ ] **Step 2–4:** `pnpm vitest run test/b3-scalp-judge.test.ts` → FAIL; implementar; PASS
- [ ] **Step 5: Commit** `B3 scalp: control and verdicts`

### Task 8: Laboratório, cofre e comandos

**Files:** Create `src/b3/scalp/store.ts`, `src/b3/scalp/lab.ts`, `src/tools/b3-scalp.ts`; Modify `package.json` (`"b3:scalp"`); Test `test/b3-scalp-lab.test.ts`

**Interfaces — Consumes:** tudo acima; `B3Store.bars`, `activeHistory`. **Produces:**
```ts
export interface ScalpRow { id: string; method: string; asset: Asset; minutes: 1 | 2 | 5; target: Target; source: "negocios" | "candles"; stats: Stats; total2x: number; control: number; skippedCost: number; status: string; reasons: string[] }
export interface ScalpReport { created: string; from: string; until: string; sessions: number; attempts: number; pending: string[]; rows: ScalpRow[] }
export interface ScalpDetail { days: Array<{ date: string; reais: number }>; hours: Array<{ hour: number; trades: number; reais: number }>; trades: Trade[] }
export function screenAll(dir: string, store: ScalpStore, log: (s: string) => void): ScalpReport
export function approveAll(...): ScalpReport            // recusa com menos de 12 meses de candles, dizendo quantos há
export function openVault(store: ScalpStore, method: string, asset: Asset, ...): Verdict
```
Banco próprio, `data/b3/scalp.sqlite`. Comandos: `baixar`, `testar`, `aprovar`, `cofre <método> <ativo>`, `sortear` (5 operações para conferir no Profit, em CSV).

- [ ] **Step 1: Testes que falham**
  - `runs 108 combinations`; `counts each attempt once across runs`.
  - `refuses to approve with less than 12 months`.
  - `never reads the vault months before opening`: os meses finais têm valor absurdo e o relatório não muda.
  - `one vault per method and asset`: outro tempo ou alvo → /já foi aberto/; queda no meio também conta.
  - `does not open on data that stopped or has holes`: a chance continua.
- [ ] **Step 2–4:** `pnpm vitest run test/b3-scalp-lab.test.ts` → FAIL; implementar; PASS
- [ ] **Step 5: Rodar com os dados reais já baixados.** `pnpm b3:scalp testar` → 108 linhas em menos de 5 min. Conferir à mão 3 operações contra os negócios brutos. Não abrir cofre.
- [ ] **Step 6: Commit** `B3 scalp: lab, vault and commands`

### Task 9: Aba "Scalper" e guia

**Files:** Create `dashboard/src/B3Scalp.tsx`, `docs/B3_SCALPER.md`; Modify `src/b3/server.ts`, `dashboard/src/B3Page.tsx`, `B3Shell.tsx`, `b3.css`; Test `test/b3-server.test.ts`

**Interfaces — Consumes:** `ScalpStore` aberto só para leitura. **Produces:** `GET /b3/scalp`, `GET /b3/scalp/<id>`

- [ ] **Step 1: Testes que falham:** `scalp needs a session` (401); `scalp answers empty before the first run`; `serves the last report while the lab writes`; `unknown combination is 404`.
- [ ] **Step 2–3:** `pnpm vitest run test/b3-server.test.ts` → FAIL; implementar rotas e tela conforme a seção 7 da spec. Nome "Fimathe (versão pública)". Rodapé: "Simulação com dados passados. Não é recomendação de compra ou venda."
- [ ] **Step 4:** conferir no Chromium em 1280 e 390 px, com e sem resultado.
- [ ] **Step 5: Guia para leigo:** baixar toda noite e por quê, ler "Empata em", o que cada selo significa, conferir 5 operações, de onde vieram as regras, limites.
- [ ] **Step 6:** `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, build do painel → tudo passa. **Commit** `B3 scalp: page and guide`

## Ao terminar

Um revisor independente lê tudo com o Review Focus; uma rodada de correções, cada uma com teste que falhava. Mensagem final com resultados reais, decisões e pendências.
