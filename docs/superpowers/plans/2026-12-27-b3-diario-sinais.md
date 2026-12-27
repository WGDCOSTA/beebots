# Diário de Sinais B3 (etapa 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Toda noite, `pnpm b3:scalp diario` anota os sinais das seis estratégias em dias novos, com o resultado, os marcadores e as reações do mercado a quem agride, e a aba Scalper mostra o resumo.

**Architecture:** A coleta passa a guardar também a agressão por corretora e o fechamento do contrato seguinte. O diário emenda os contratos, roda o simulador do laboratório sobre os dias guardados e grava só o que é novo em um banco próprio, sem nunca apagar. Marcadores e reações são funções puras sobre candles e agressão; nesta etapa só observam.

**Tech Stack:** Node >= 22.13, TypeScript, `node:zlib`, `node:sqlite`, vitest; React/Vite existentes. Nenhuma dependência nova.

**Spec:** `docs/superpowers/specs/2026-12-27-b3-sinais-agente-design.md`, seções 4, 6 (limites de queda), 7, 7A, 8 e 9.

## Global Constraints

- Nenhum código de ordens. Triagem, aprovação e cofre do laboratório não mudam de resultado.
- Interface em português; comentários em inglês. UTC ms por dentro, Brasília na tela.
- Seis regras, 5 min, saídas fixas: `recuo-dia-estreito`, `engolfo-manha`, `varrida-queda`, `ifr2-topo` com `curto`; `varrida-abaixo`, `macd-manha` com `longo`.
- Contam só pregões a partir de `FROZEN.from`: o primeiro pregão **depois** do commit da Task 5. Dezembro anterior a isso é "exemplo".
- Nada gravado é apagado nem alterado. Correção é linha nova.
- Marcadores e reações não filtram nem criam sinais.
- B3: um pedido por vez, 8 s entre pedidos; recusas esperam 30, 60 e 120 s.
- **Nenhum cofre é aberto ou lido.** Testes não acessam a internet.
- Corretoras: XP 3, BTG 85, Toro 4090, UBS 8.

## Review Focus

1. **Dia que falta no meio** (arquivo só com cabeçalho, computador desligado): os sinais dos dias seguintes não podem ser gravados com histórico furado sem aviso. (Task 6)
2. **Rodar duas vezes, ou parar no meio:** nem linha repetida, nem dia pela metade. (Task 5)
3. **Emenda no lado errado:** o deslocamento é "novo menos antigo"; invertido, cria um salto do dobro do tamanho. (Task 3)
4. **Olhar o futuro:** cortar os dados depois de um instante não muda marcador nem reação já emitidos. (Tasks 4 e 5)
5. **Dias já baixados sem corretoras:** são pedidos de novo enquanto a B3 os tiver, sem perder o arquivo que já existe se ela recusar. (Task 2)

## Mapa de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `src/b3/scalp/trades.ts` (muda) | Entregar também as corretoras a quem ler o arquivo |
| `src/b3/scalp/flow.ts` (novo) | Deduzir quem agrediu; passos de 10 s por corretora; formato guardado |
| `src/b3/scalp/download.ts` (muda) | Guardar agressão e o contrato seguinte na véspera da troca |
| `src/b3/scalp/sim.ts` (muda) | Aceitar a emenda entre contratos |
| `src/b3/scalp/markers.ts`, `reactions.ts` (novos) | Fotografia do sinal; reações |
| `src/b3/scalp/diary.ts`, `diary-store.ts` (novos) | Rodar o dia; gravar em `data/b3/sinais.sqlite` |
| `src/tools/b3-scalp.ts`, `src/b3/server.ts`, `dashboard/src/B3Diary.tsx` | Comando, rota e tela |

---

### Task 1: Quem agrediu

**Files:** Modify `src/b3/scalp/trades.ts`, `test/b3-scalp-util.ts`; Create `src/b3/scalp/flow.ts`; Test `test/b3-scalp-flow.test.ts`

**Interfaces — Produces:**
```ts
// trades.ts: `each` receives every trade that counts, in file order. `begin` comes first in each of the one or two readings.
export interface Raw { ts: number; price: number; q: number; buyer: number; seller: number }
export async function readTrades(zip: Buffer, symbol: string, date: string, each?: { begin(): void; trade(r: Raw): void }): Promise<Ticks>

// flow.ts
export const STEP_MS = 10_000;
/** One broker in one step. Contracts: hit = took the other side's price; rest = was taken. */
export interface Step { at: number; broker: number; buyHit: number; sellHit: number; buyRest: number; sellRest: number; orders: number; bigBuy: number; bigSell: number }
export interface Sweep { ts: number; broker: number; side: 1 | -1; q: number; from: number; to: number }
export interface Flow { symbol: string; date: string; /** Share of the volume whose aggressor is clear. */ sure: number; steps: Step[]; sweeps: Sweep[] }
export class FlowBuilder { constructor(symbol: string, date: string, asset: Asset); begin(): void; trade(r: Raw): void; end(): Flow }
export function packFlow(f: Flow): Buffer; export function unpackFlow(b: Buffer): Flow
```

**Regra da dedução** (a mesma da pesquisa de dezembro): dentro do mesmo milissegundo, conte a sequência de negócios seguidos com o mesmo comprador e a com o mesmo vendedor. A maior é a de quem agrediu. Empate: vale a direção da última mudança de preço; sem mudança ainda, o negócio fica fora de `hit` e `rest`. Negócios seguidos da mesma corretora, lado e milissegundo formam **uma ordem**. Grande: 100 contratos no WIN, 20 no WDO. Varrida: a ordem anda 6 variações ou mais a favor de quem agrediu.

`begin` recomeça do zero: a segunda leitura (quando há cancelamento) não pode somar com a primeira. `trade()` do utilitário ganha `buyer` e `seller` opcionais, padrão 3 e 3.

- [ ] **Step 1: Testes que falham**
  - `one broker against many is the aggressor`: no mesmo ms, comprador 8 contra vendedores 3, 85, 39 com 10 cada → `buyHit` 30 para 8, `sellRest` 10 para cada um, `orders` 1.
  - `a tie follows the last price change`: 100, depois 105 com 1×1 → comprador agrediu; depois 105 de novo → ainda o comprador.
  - `before any price change, a tie has no aggressor`: `sure` 0 e `steps` sem `hit`.
  - `joins trades of the same millisecond only`: dois ms seguidos, mesma corretora → 2 ordens.
  - `a sweep crosses six ticks`: WIN de 100 a 130 → 1 varrida; de 100 a 125 → nenhuma; venda de 130 a 100 → `side` −1.
  - `big orders by asset`: 100 no WIN e 20 no WDO contam; 99 e 19 não.
  - `a cancelled trade is not counted, nor anything twice`: arquivo com cancelamento → totais iguais ao arquivo sem ele.
  - `hits and rests add up`: soma de `buyHit` = soma de `sellRest`, e o inverso.
  - `packs and unpacks`; `readTrades without a listener gives the same ticks`.
- [ ] **Step 2:** `pnpm vitest run test/b3-scalp-flow.test.ts test/b3-scalp-trades.test.ts` → FAIL (`flow.js` não existe)
- [ ] **Step 3:** Implementar. Formato: linha JSON com `symbol`, `date`, `sure`, `n`, `sweeps`, depois 9 colunas `Float64Array`, com gzip, como `pack`. Colunas de corretora ausentes no cabeçalho → erro "colunas desconhecidas".
- [ ] **Step 4:** Mesmo comando → PASS
- [ ] **Step 5: Commit** `B3 scalp: tell who hit the market, by broker`

### Task 2: Guardar a agressão e o contrato seguinte

**Files:** Modify `src/b3/scalp/download.ts`; Test `test/b3-scalp-download.test.ts`

**Interfaces — Produces:**
```ts
export function flowOf(dir: string, symbol: string, date: string): Flow | null            // data/b3/agressao/<symbol>_<date>.gz
/** New contract's last price minus the old one's, in the session before the change. */
export function gapBefore(dir: string, asset: Asset, date: string): number | null         // data/b3/emendas/
export function nextSession(date: string): string
```

- `collect` continua com a mesma assinatura. Em cada data pede o contrato do dia se faltar o arquivo de negócios **ou** o de agressão. Grava os dois com `.tmp` e `rename`, o de negócios por último.
- Na última sessão antes da troca (`contractOn(date) !== contractOn(nextSession(date))`), pede também o contrato seguinte e grava em `emendas/`. `days()` não o enxerga.
- Dia antigo com negócios e sem agressão: resposta 404 vira `agressão indisponível` no registro, não entra em `pending` e não apaga nada. Só com 404 e **sem** arquivo de negócios a data conta para o fim da janela.

- [ ] **Step 1: Testes que falham**
  - `keeps who hit the market beside the trades`.
  - `asks again for a day saved before brokers were kept`: só negócios guardados → 1 pedido, agressão criada, negócios iguais.
  - `an old day that B3 no longer has keeps its trades`: 404 → arquivo intacto, `pending` vazio e a coleta continua para datas anteriores.
  - `brings the next contract on the eve of a change`: 15/12/2026 → pede `WINZ26` e `WING27`; `days("WIN")` só tem `WINZ26` nessa data.
  - `the gap is the new contract minus the old`: fechamentos 168.000 e 170.100 → `gapBefore(dir, "WIN", "2026-12-16")` = 2100; sem arquivo → `null`; em dia sem troca → `null`.
- [ ] **Step 2:** `pnpm vitest run test/b3-scalp-download.test.ts` → FAIL
- [ ] **Step 3:** Implementar. "Fechamento" é o último preço antes de `closeMs` em cada contrato.
- [ ] **Step 4:** Mesmo comando → PASS, inclusive os testes antigos
- [ ] **Step 5: Commit** `B3 scalp: keep the aggression of each day and the next contract on the eve of a change`

### Task 3: Emendar contratos

**Files:** Modify `src/b3/scalp/candles.ts` (`Day.gap?: number`), `src/b3/scalp/sim.ts`; Test `test/b3-scalp-sim.test.ts`

**Interfaces — Produces:** `Day.gap`: "Contract changed: how much higher it is than the last one. Without it, the past is forgotten." `simulate` mantém a assinatura.

Em `simulate`, ao mudar o símbolo: sem `gap`, `past = []` como hoje; com `gap`, soma-o a `o`, `h`, `l`, `c` e `vwap` de cada candle passado.

- [ ] **Step 1: Testes que falham**
  - `without a gap, a new contract starts from nothing`: o método recebe `past.length` 0.
  - `with a gap, the past moves to the new contract's prices`: antigo fecha em 100, `gap` 20 → o `past` recebido termina com `c` 120.
  - `a rule sees no jump`: dois contratos iguais a menos de 20 pontos → as mesmas ordens que com um contrato só, com preços 20 maiores.
  - `two changes add up`.
- [ ] **Step 2:** `pnpm vitest run test/b3-scalp-sim.test.ts` → FAIL
- [ ] **Step 3:** Implementar
- [ ] **Step 4:** `pnpm vitest run test/b3-scalp-sim.test.ts test/b3-scalp-lab.test.ts test/b3-scalp-own.test.ts` → PASS
- [ ] **Step 5: Commit** `B3 scalp: join contracts so that averages survive the change`

### Task 4: Marcadores e reações

**Files:** Create `src/b3/scalp/markers.ts`, `src/b3/scalp/reactions.ts`; Test `test/b3-scalp-markers.test.ts`, `test/b3-scalp-reactions.test.ts`

**Interfaces — Produces:**
```ts
// markers.ts
export interface Marker { id: string; name: string; family: "Fluxo" | "Tamanho" | "Tendência" | "Momento" | "Níveis"; /** Its sign says a side. */ sided: boolean }
export const MARKERS: Record<Asset, readonly Marker[]>;   // 12 WIN, 16 WDO
export interface Seen { past: C[]; day: Day; flow: Flow | null; /** Same minutes of up to 20 earlier sessions: contracts in 5 min. */ usual: number[]; other: Day | null }
/** Values at the close `at`; sided ones are turned so that positive favours `side`. null = not known. */
export function snapshot(asset: Asset, at: number, side: 1 | -1, s: Seen): Record<string, number | null>

// reactions.ts
export const KINDS = ["impulso", "absorcao", "absorcao-extremo", "exaustao", "divergencia", "varrida", "onda-xp-btg-toro", "onda-ubs"] as const;
export interface Reaction { kind: (typeof KINDS)[number]; at: number; side: 1 | -1; price: number; after: Record<1 | 5 | 15 | 30, number | null> }
export function reactions(day: Day, flow: Flow): Reaction[]
```

**Marcadores.** Saldo = `buyHit − sellHit`. "Em 5 min" = os 30 passos de 10 s encerrados em `at`.

| id | Ativo | Conta |
|---|---|---|
| `saldo5`, `saldo-dia` | os dois; só WIN | saldo ÷ contratos, em 5 min e no dia |
| `esforco` | WIN | avanço em 5 min no sentido do saldo ÷ avanço absoluto médio de 5 min no dia |
| `grandes`, `varridas` | WIN | saldo só das ordens grandes, e só das varridas, ÷ contratos em 5 min |
| `xp-btg-toro`, `ubs` | WIN | saldo das corretoras ÷ contratos em 5 min |
| `maior` | WIN | parte da agressão de 5 min que é da corretora líder |
| `volume-hora` | os dois | contratos em 5 min ÷ média de `usual`; `null` com menos de 5 pregões |
| `atr` | os dois | ATR(14) ÷ tamanho médio dos últimos 10 dias (`dayRange(5, 10)`) |
| `vwap` | os dois | (fechamento − VWAP) ÷ `Look.spread()` |
| `outro` | os dois | movimento de 15 min do outro ativo ÷ ATR(14) dele |
| `bollinger` | WDO | 4 desvios(20) ÷ ATR(14) |
| `vol-stop` | WDO | distância até um stop de 2,5 ATR que só anda a favor ÷ ATR |
| `tenkan-kijun` | WDO | (meio da faixa de 9 − meio da faixa de 26) ÷ ATR |
| `alligator` | WDO | (média suavizada de 5, há 3 candles − a de 13, há 8), do ponto médio, ÷ ATR |
| `adx` | WDO | `adx().adx` com o sinal de `ahead` |
| `squeeze` | WDO | regressão linear de 20 de [fechamento − média entre o meio da faixa de 20 e a média de 20] ÷ ATR |
| `awesome` | WDO | (média de 5 − média de 34 do ponto médio) ÷ ATR |
| `ifr14` | WDO | IFR(14) − 50 |
| `abertura` | WDO | (fechamento − abertura do dia) ÷ ATR |
| `td` | WDO | candles seguidos fechando acima (+) ou abaixo (−) do fechamento de 4 antes |
| `posicao` | WDO | posição na faixa do dia, de −1 (mínima) a +1 (máxima) |

`atr`, `volume-hora`, `bollinger`, `maior` e `esforco` não têm lado.

**Reações.** Definições da tabela da seção 7A. Preço de cada passo = último negócio dele. "Forte" = |valor| maior ou igual ao quantil 95, 90 ou 80 dos valores **anteriores** do dia, com pelo menos 180 passos. Avanço usual = média de |avanço de 5 min| dos passos anteriores. Topo ou fundo de 30 min = 180 passos. `after` = (preço em `at` + 10 s + N min − preço em `at` + 10 s) × `side`; `null` se passar do fechamento.

- [ ] **Step 1: Testes que falham**
  - Marcadores: um caso com valor feito à mão por linha da tabela; `selling turns the sided ones`: mesmos dados, `side` −1 → só os com lado trocam de sinal; `no flow, no guess`: `flow` nulo → os de fluxo são `null`, os outros não; `twelve and sixteen, no repeated id`.
  - Reações: um dia sintético por padrão, que dispara 1 vez com o lado certo; `a quiet day has none`; `once in five minutes`; `not before 9:30 nor after 17:30`; `after, turned to its side`; `near the close, unknown`.
  - Nos dois: `cutting the future changes nothing already said`: truncar negócios e agressão após `at` → mesmo `snapshot`, e mesmas reações até ali, ignorando `after`.
- [ ] **Step 2:** `pnpm vitest run test/b3-scalp-markers.test.ts test/b3-scalp-reactions.test.ts` → FAIL
- [ ] **Step 3:** Implementar com `Look`. Quantil incremental por lista ordenada com busca binária: um dia de WIN em menos de 1 s.
- [ ] **Step 4:** Mesmo comando → PASS
- [ ] **Step 5: Commit** `B3 scalp: markers at each signal, and how price reacts to who hits`

### Task 5: Regras congeladas e banco do diário

**Files:** Create `src/b3/scalp/diary-store.ts`, `src/b3/scalp/frozen.ts`; Test `test/b3-scalp-frozen.test.ts`, `test/b3-scalp-diary-store.test.ts`

**Interfaces — Produces:**
```ts
// frozen.ts
export const FROZEN: { version: 1; from: string; rules: ReadonlyArray<{ method: string; asset: Asset; target: "curto" | "longo"; /** Reais: retired after a larger fall. */ fall: number }> };

// diary-store.ts
export type DayState = "ok" | "sem dados";
export interface Entry { version: number; method: string; asset: Asset; date: string; signalAt: number; trade: Trade; reais2x: number; markers: Record<string, number | null>; source: "negocios" | "candles" }
export interface DiaryDay { asset: Asset; date: string; state: DayState; example: boolean; joined: boolean; source: Entry["source"] | null; skippedCost: number; entries: Entry[]; reactions: Reaction[] | null }
export class DiaryStore {
  constructor(path: string, readOnly?: boolean)
  has(asset: Asset, date: string): boolean
  /** All of a day or nothing. A day already there is left alone; what differs goes to `corrections`, once. */
  put(day: DiaryDay, now: string): "new" | "same" | "different"
  days(): Array<Omit<DiaryDay, "entries" | "reactions">>; entries(): Entry[]; reactions(asset: Asset): Array<Reaction & { date: string; example: boolean }>
  corrections(): Array<{ asset: Asset; date: string; noted: string; was: string; now: string }>
  close(): void
}
```
`fall`: recuo 1050, engolfo 2350, varrida-queda 1650, varrida-abaixo 2100, macd 2800, ifr2 2750.

- [ ] **Step 1: Testes que falham**
  - `the six rules have not changed`: roda as seis sobre 40 dias gerados com semente fixa, WIN e WDO, e compara o SHA-256 das ordens com o valor escrito no teste. A mensagem de falha diz: "Mudar uma regra exige nova versão em frozen.ts e contagem do zero."
  - `each rule exists in METHODS, once, with its exit`.
  - Banco: `the same day twice stays one`; `a different day keeps the first and notes the second, once`; `a day that fails half way leaves nothing`; `no statement deletes or updates`: o fonte não contém `DELETE`, `UPDATE` nem `REPLACE`; `opens read-only for the page`.
- [ ] **Step 2:** `pnpm vitest run test/b3-scalp-frozen.test.ts test/b3-scalp-diary-store.test.ts` → FAIL
- [ ] **Step 3:** Implementar. `FROZEN.from` = `nextSession(data do commit)`.
- [ ] **Step 4:** Mesmo comando → PASS
- [ ] **Step 5: Commit** `B3 scalp: freeze the six rules and give the diary its own memory`

### Task 6: O diário

**Files:** Create `src/b3/scalp/diary.ts`; Test `test/b3-scalp-diary.test.ts`

**Interfaces — Consumes:** `days`, `flowOf`, `gapBefore`, `simulate`, `snapshot`, `reactions`, `FROZEN`, `DiaryStore`, `fromStore` (candles do MT5). **Produces:**
```ts
export function updateDiary(d: { dir: string; store: DiaryStore; candles: Candles | null; now: number; log(s: string): void }): { added: number; waiting: string[] }
export interface DiaryReport {
  from: string; sessions: { new: number; example: number; empty: number }; nextVerdict: 250 | 500 | 750 | null;
  rules: Array<{ method: string; name: string; asset: Asset; target: string; trades: number; hit: number; perTrade: number; total: number; total2x: number; fall: number; limit: number; over: boolean; example: { trades: number; total: number }; old: { trades: number; total: number } | null }>;
  last: Array<Omit<Entry, "markers"> & { name: string }>;                                        // 20
  markers: Array<{ asset: Asset; id: string; name: string; family: string; won: number | null; lost: number | null; n: number }>;  // medians
  reactions: Array<{ asset: Asset; kind: string; name: string; n: number; perDay: number; after: Record<1 | 5 | 15 | 30, { points: number; days: number } | null>; cost: number; example: boolean }>;
  corrections: number;
}
export function diaryReport(store: DiaryStore, old: ScalpReport | null): DiaryReport
```

**Regras**
- Anda em ordem de data, por ativo. Cada dia usa os negócios; sem eles, os candles de 1 min. Sem nenhum: se a data tem 7 pregões ou menos, **para ali** e a devolve em `waiting`; passados 7, grava "sem dados" e segue.
- Dia que chega depois de "sem dados" não reescreve os seguintes.
- `gap` vem de `gapBefore`; sem ele, dos candles do MT5 dos dois contratos. Sem nenhum, `joined: false` e a tela avisa que as regras recomeçaram.
- `example` = data anterior a `FROZEN.from`. Exemplos nunca somam com os novos.
- `reactions` nulo quando falta agressão. `after.days` = parte dos pregões com média positiva.
- `over` = queda desde o ponto mais alto maior que `limit`. Nesta etapa só avisa.
- `signalAt` = hora da ordem menos 1 s.

- [ ] **Step 1: Testes que falham**
  - `writes the lab's own trades`: dias sintéticos sem troca → as mesmas operações que `simulate` direto.
  - `running twice adds nothing`; `running day by day equals running all at once`.
  - `stops at a recent hole and tells it`; `after seven sessions goes on without that day`; `a late day does not rewrite the next ones`.
  - `falls back to one-minute candles`: `source` "candles" e `reactions` nulo.
  - `speaks right after a contract change`: 6 pregões, troca com `gap` → sinal no primeiro pregão do contrato novo; sem `gap`, `joined` falso e nenhum sinal.
  - `examples are never added to new days`; `the fall starts at the highest point`; `the next verdict`: 0 → 250, 250 → 500, 750 → null.
  - `medians of winners and losers` com 4 entradas feitas à mão.
- [ ] **Step 2:** `pnpm vitest run test/b3-scalp-diary.test.ts` → FAIL
- [ ] **Step 3:** Implementar
- [ ] **Step 4:** Mesmo comando → PASS
- [ ] **Step 5: Commit** `B3 scalp: the diary of the six rules`

### Task 7: Comando e guia

**Files:** Modify `src/tools/b3-scalp.ts`, `docs/B3_SCALPER.md`; Test `test/b3-scalp-diary.test.ts`

`pnpm b3:scalp diario` = `baixar` + `updateDiary` + resumo. Se a B3 recusar, avisa, atualiza com o que há e sai com código 1. Resumo: pregões novos, cada regra (operações, total, queda e limite), dias esperando e a frase "Ainda não dá para saber: faltam N pregões para o primeiro veredito".

- [ ] **Step 1: Teste que falha:** `the summary says it is too early`, sobre `diarySummary(report: DiaryReport): string[]`, exportada de `diary.ts`.
- [ ] **Step 2:** `pnpm vitest run test/b3-scalp-diary.test.ts` → FAIL
- [ ] **Step 3:** Implementar. No guia: rodar todo dia após as 21h em vez de `baixar`; como agendar no Agendador de Tarefas do Windows; o que são marcadores e reações; por que não são recomendação.
- [ ] **Step 4:** Mesmo comando → PASS; `pnpm b3:scalp` sem argumento lista `diario`
- [ ] **Step 5: Commit** `B3 scalp: one command for the night`

### Task 8: Tela

**Files:** Create `dashboard/src/B3Diary.tsx`; Modify `dashboard/src/B3Scalp.tsx`, `dashboard/src/b3.css`, `src/b3/server.ts`; Test `test/b3-server.test.ts`

Rota `GET /b3/scalp/diario` → `DiaryReport`, ou `{ empty: true }`. Exige senha, como as outras. Fica acima dos resultados do laboratório:

```
 DIÁRIO DOS SINAIS    12 pregões novos · 19 de exemplo · primeiro veredito em 238 pregões
 Ainda não dá para saber se funcionam.
 Regra                        Oper.  Acerto  Por oper.   Total    Queda / limite   Anos antigos
 WIN Recuo do dia estreito       4     25%     −R$ 12     −R$ 48   R$ 96 / 1.050    132 · +R$ 5.211
 [Últimos sinais]  [Reações do mercado]  [Marcadores]
 REAÇÕES, mini índice           Por dia   1 min   5 min   15 min   30 min    Custo 17,5
 Absorção no extremo              4,1      ...
```

- [ ] **Step 1: Testes que falham:** sem senha → 401; sem banco → `{ empty: true }`; com banco → o relatório; a rota não captura um método chamado de outro jeito em `/b3/scalp/<id>`.
- [ ] **Step 2:** `pnpm vitest run test/b3-server.test.ts` → FAIL
- [ ] **Step 3:** Implementar. Valores positivos com "+" e negativos com "−", nunca só por cor. Exemplos em bloco separado. Reações com menos de 60 pregões levam "só observação".
- [ ] **Step 4:** Teste → PASS; `pnpm typecheck`, `pnpm lint` e a compilação do painel → sem erro; abrir em 1280, 900 e 390 px → sem rolagem lateral da página nem erro no console
- [ ] **Step 5: Commit** `B3 scalp: the diary on the page`

### Task 9: Conferência com dados reais

Sem código novo, salvo correções, cada uma com um teste que falhava. Usa os arquivos da B3 de 27/11 a 23/12/2026.

- [ ] **Agressão:** contratos por corretora e lado iguais aos da análise independente em Python, em 3 pregões de cada ativo. Expected: diferença 0 na mesma faixa de horário; `sure` entre 0,65 e 0,80.
- [ ] **Sem emenda:** as seis em dezembro, só com `past` do mesmo contrato. Expected: operações idênticas às da triagem do laboratório.
- [ ] **Com emenda:** Expected: há histórico de 5 pregões já em 16/12 (WIN) e em 01/12 (WDO), se a B3 ainda tiver os arquivos da véspera; senão, registrar que não deu para conferir.
- [ ] **Reações:** frequência diária por padrão. Expected: a mesma ordem de grandeza da seção 7A; diferença explicada.
- [ ] **Duas vezes:** `diario` duas vezes. Expected: "0 pregões novos" e o banco sem mudança na segunda.
- [ ] **Tempo e tamanho:** Expected: um pregão em menos de 60 s, fora a espera da B3; agressão com menos de 5 MB por dia somando os dois ativos.
- [ ] **Suíte completa**, dividida em partes paralelas, tipos, lint e compilação. Expected: tudo passa.
- [ ] Guia, projeto e PR atualizados com o que foi medido.

## Fora deste plano

Tela ao vivo, agente, ideias semanais, vereditos e aposentadoria automática: etapas 2 a 4. Perfil por corretora na tela e filtros: etapa 5.
