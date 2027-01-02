# Projeto: Assistente (voz e chat) para a plataforma B3

Data: **02/01/2027** · Tarefa: `assistente-voz` · Ramo: `assistente-voz`

> **Nome:** **Assistente**. Nunca usar o nome "Operador", que pertence a `collector/b3-operador` (envio de ordens simuladas).

---

## 1. Objetivo

Criar um assistente por voz e chat que opera a plataforma B3 para o dono: abre telas, busca informações reais do sistema, monta painéis ao vivo na hora e altera configurações permitidas com confirmação explícita e registro auditável.

Nada aqui envia ordens a corretoras, liga dinheiro real, altera regras congeladas (`src/b3/scalp/frozen.ts`), abre cofres ou mexe no Supabase.

---

## 2. Desenho da Esfera e da Tela (`#/b3/assistente`)

### 2.1 A Esfera flutuante (em todas as telas da B3 e no Painel geral)

```text
+------------------------------------------------------------------+
|  Qualquer tela da B3 ou Painel geral                             |
|                                                                  |
|                                             [  Esfera  ]         |
|                                             +----------+         |
|                                             |  ( o )   |  <- canvas 2D leve
|                                             | Ouvindo  |  <- texto + cor
|                                             | [_][-][x]|  <- fixar/min/esconder
|                                             +----------+         |
+------------------------------------------------------------------+
```

- **Onde aparece:** no canto de todas as telas da B3 (`#/b3/*`) e do Painel geral (`#/admin`).
- **Arrastar e guardar:** o dono pode arrastar e soltar em qualquer um dos 4 cantos (superior/inferior, esquerdo/direito), minimizar (vira pílula discreta com estado) ou esconder (reaparece por atalho de teclado ou botão no cabeçalho). A posição e o estado ficam guardados no navegador (`localStorage`).
- **Quatro estados visíveis (cor + rótulo em texto):**
  1. `parada` — halo calmo, texto **"Parada"**.
  2. `ouvindo` — pulso acompanha o volume do microfone (`AnalyserNode`), texto **"Ouvindo"**.
  3. `pensando` — órbita suave, texto **"Pensando..."**.
  4. `falando` — onda acompanha o áudio reproduzido, texto **"Falando"** (se o dono começar a falar, o áudio para na hora).
- **Motor visual:** `<canvas>` 2D leve (sem shaders WebGL pesados), pausado quando a aba está oculta e sem competir com a `lightweight-charts`. Respeita `prefers-reduced-motion` (troca animações contínuas por indicador estático nítido).
- **Interação e acessibilidade:**
  - **Clicar / Enter:** abre o chat (ou leva para `#/b3/assistente`).
  - **Segurar botão / segurar atalho de teclado (ex.: `Espaço` no botão ou `Alt+A`):** abre o microfone com sinal visível enquanto pressionado (ou modo toque-para-falar/parar por teclado). Nunca há escuta permanente na v1.
  - **100% operável por teclado**, com `aria-label`, `aria-live="polite"` para mudanças de estado e texto visível além da cor.

### 2.2 A Tela do Assistente (`#/b3/assistente`)

```text
+-------------------------------------------------------------------------------+
|  Assistente · [Cérebro: Claude v] [Voz: ElevenLabs / Só texto] [Gasto hoje]   |
+------------------------------+------------------------------------------------+
|  CHAT (esquerda)             |  PAINEL LIVRE (direita)                        |
|                              |  [Minha abertura v] [Salvar] [Renomear] [Dup]  |
|  [!] Leitor parado (se off)  |  [+ Quadro]                                    |
|                              |                                                |
|  Você: "mini índice em 5     |  +----------------------+ +------------------+ |
|   minutos, placar das        |  | Candles WING27 (5m)  | | Placar abelhas   | |
|   abelhas e resumo de ontem" |  | [lightweight-charts] | | Mola / Aurora    | |
|                              |  | [mover][redim][x]    | | [mover][redim][x]| |
|  Assistente:                 |  +----------------------+ +------------------+ |
|   "Pronto. Montei os 3       |  +-------------------------------------------+ |
|    quadros. Dados até 17:55  |  | Resumo de ontem (30/12/2026)              | |
|    (BRT) / 20:55 (IE)..."    |  | Texto com números reais do diário         | |
|                              |  +-------------------------------------------+ |
|  [Cartão de Confirmação]     |                                                |
|   Antes: Mola ativa          |                                                |
|   Depois: Mola pausada       |                                                |
|   [Confirmar] [Cancelar]     |                                                |
|                              |                                                |
|  [Digite...] [Segurar Voz]   |                                                |
+------------------------------+------------------------------------------------+
```

- **Painel livre:** grade responsiva onde cada quadro pode ser **movido** (troca de posição), **redimensionado** (largura/altura em colunas), **trocado** (mudar ativo/tempo/tipo) e **fechado**.
- **Telas salvas:** o dono salva um conjunto de quadros com nome (ex.: `"Minha abertura"`), pode abrir por voz/chat (`"abre Minha abertura"`), renomear, duplicar e apagar (apagar painel salvo pede confirmação).
- **Catálogo fechado de 12 quadros da v1** (reaproveitando peças `B3*.tsx` e `lightweight-charts`, sem duplicar telas):
  1. `cotacao` — cotação atual (`B3Live` / `B3Home`)
  2. `candles` — gráfico de candles com ativo e tempo (`B3Candles` / `B3TradeChart` + `lightweight-charts`)
  3. `agressores` — fluxo de agressores (`B3Aggressors`)
  4. `sinais` — sinais recentes (`B3Suggested` / `B3Dial`)
  5. `abelhas` — abelhas e diário (`B3Diary` / `B3Hive`)
  6. `placar` — placar do time e treino (`B3Stats` / `B3Duel`)
  7. `estatisticas` — estatísticas e atraso (`B3Stats`)
  8. `noticias` — notícias da redação (`B3Newsroom`)
  9. `mundo` — mercados do mundo (`B3WorldMap` / `B3Markets`)
  10. `ouro_forex` — ouro e forex (`B3Gold` / `B3Forex`)
  11. `relogios` — horário da Irlanda (`Europe/Dublin`) ao lado do de Brasília (`America/Sao_Paulo`)
  12. `resumo` — resumo em texto gerado com números reais e carimbo de hora

Um painel é sempre um **JSON validado por Zod** com IDs desse catálogo fixo — nunca HTML, SQL ou código gerado pela IA.

---

## 3. Como o Assistente age (Cérebro, Ferramentas e Níveis)

- **Cérebro:** usa as chaves e clientes já salvos em `src/b3/opinion/brains.ts` e `src/brains/llm.ts` (`Claude`, `ChatGPT`, `Kimi`, `GLM`), e o dono escolhe qual IA usar na tela.
- **Lista fechada de ferramentas (validadas por `zod` no servidor):**

| Nível | Ações permitidas | Como executa |
|---|---|---|
| **1. LIVRE** | Ler cotações, candles, placar, diário, sinais, saúde do leitor, notícias, ouro/forex/índices; abrir uma tela (`#/b3/...`); montar, atualizar, salvar, renomear ou duplicar um painel. | Executa direto e responde com os dados reais e a hora do dado. |
| **2. PEDE CONFIRMAÇÃO** | Pausar/retomar abelha; mudar limites da B3; ligar/desligar avisos no celular; trocar a IA/voz de uma abelha; apagar painel salvo; **religar** o operador simulado. | Mostra cartão na tela com **Antes** e **Depois**. Só executa após **clique** explícito do dono no botão Confirmar. "Sim" por voz não basta. |
| **Exceção de segurança** | **"Parar tudo"** no operador simulado (`collector/b3-operador`). | Imediato (sem esperar clique extra). Religar depois exige confirmação (Nível 2). |
| **3. PROIBIDO** | Enviar ordem a corretora; ligar dinheiro real; promover abelha; abrir cofre; mudar regra congelada (`src/b3/scalp/frozen.ts`); ler, pedir ou gravar senha/chave; mexer no Supabase; apagar dados históricos/banco. | Ferramenta inexistente no servidor; recusa na hora. |

- **Proteções obrigatórias:**
  - **Chave na conversa:** se o usuário colar ou ditar algo que pareça chave de API/token (ex.: `sk-...`, `sb_secret_...`, ou padrão da ElevenLabs), o servidor **recusa antes de enviar ao modelo**, não registra em log/histórico e orienta/abre a aba **Dados** (`#/b3/dados`).
  - **Notícias e textos externos como dados:** notícias da Finnhub/redação são marcadas em bloco delimitado como dados não confiáveis (`[DADO_EXTERNO]`), e o prompt do sistema proíbe obedecer instruções vindas de textos externos. Haverá teste automatizado com notícia maliciosa tentando chamar ferramenta.
  - **Registro auditável:** toda ação (especialmente Nível 2 e parada de emergência) grava em SQLite: `hora`, `pedido`, `ferramenta`, `o que mudou`, `antes`, `depois`, `confirmado_por_clique`. Nunca grava chaves ou senhas.
  - **Números e Sinais:** todo número vem do servidor com a hora do dado (Irlanda + Brasília). Se não houver dado, informa que não há. Se o leitor MT5 estiver parado (`!reader.connected`), avisa logo no início da resposta. Mini índice sempre respeita 1 ponto = R$ 0,20 por contrato e passo de 5 pontos; resultados informam operações, ganhas, pontos, bruto e líquido em reais e risco. Nunca promete lucro.

---

## 4. Voz com a ElevenLabs (Modelo, Formato, Custos e Privacidade)

### 4.1 Consulta à documentação atual da ElevenLabs
- **Fala (TTS):**
  - Modelo padrão: **`eleven_flash_v2_5`** (baixa latência ~75–100 ms, suporte a 32 idiomas incluindo português, ~50% mais barato por caractere que o Multilingual v2, até 40.000 caracteres/chamada).
  - Modelo alternativo opcional: **`eleven_multilingual_v2`** (maior expressividade, 29 idiomas).
  - Endpoint e formato: `POST /v1/text-to-speech/{voice_id}/stream?output_format=mp3_44100_128` no servidor Node, repassando o áudio em pedaços (`stream`) para o navegador.
- **Chave e Controles:**
  - A chave entra por um **`KeyCard` na aba Dados** (`dashboard/src/B3Care.tsx`), igual às outras chaves, salva só no servidor local (`data/b3/`), **nunca** enviada ao navegador, logs, conversa, cópia de segurança (`backup`) ou repositório.
  - Aceita chave com permissão restrita apenas para voz (TTS/STT).
  - O dono escolhe: voz em português, velocidade, volume e modo **"Só texto"**.
  - **Microfone:** só abre ao segurar/acionar o botão com sinal visível; nada é gravado em disco e não há escuta contínua na v1. Se o dono começar a falar enquanto o assistente fala, o áudio do assistente é interrompido imediatamente.

### 4.2 Transcrição (Falar com o Assistente): ElevenLabs Scribe vs Navegador

| Critério | Navegador (Web Speech API) | ElevenLabs Scribe (`scribe_v2`) |
|---|---|---|
| **Custo** | Grátis (sem consumo de créditos). | Pago por minuto de áudio transcrito. |
| **Qualidade (PT-BR + jargão B3)** | Boa para frases comuns, oscila em siglas (`WING27`, `VWAP`, `IFR2`). | Muito alta, com suporte a termos-chave (*keyterm prompting*) para siglas da B3. |
| **Para onde o áudio vai** | Serviço de fala do navegador/SO (ex.: Google no Chrome/Edge). | Enviado pelo servidor local à API da ElevenLabs (HTTPS), nunca salvo em disco aqui. |
| **Disponibilidade** | Apenas navegadores compatíveis (Chrome/Edge) e com internet. | Funciona em qualquer navegador via gravação curta em memória (`MediaRecorder`), requer chave e crédito. |

O dono escolhe na tela entre **Navegador (grátis)** e **ElevenLabs Scribe** (e pode alternar para **Só texto** a qualquer momento).

### 4.3 Limite de gasto e fallback
- Limite diário configurável em dólares/caracteres para **Voz (ElevenLabs)** e para **IA (cérebro)**, com barra/valor de uso hoje visível na tela.
- Sem chave, sem crédito, com limite atingido ou sem internet: **chat por texto, painéis e toda a plataforma B3 continuam funcionando normalmente**, avisando que a voz está indisponível.

---

## 5. Segurança e Isolamento

- Servidor segue exclusivamente em `127.0.0.1:8095`, protegido pela senha atual (`session cookie`) e pela conferência de `Origin` de `src/b3/server.ts` em todas as rotas `/b3/assistente/*`.
- Limites por pedido e por minuto: tamanho máximo de mensagem/áudio, timeout por chamada de IA/ElevenLabs e rate limit local.
- **Isolamento:** o assistente roda em rotas/módulo próprios (`src/b3/assistente/`). Falha ou lentidão da IA/ElevenLabs nunca bloqueia o leitor (`8096`), os sinais, o diário ou a gravação de candles.

---

## 6. Riscos e Mitigações

| Risco | Mitigação |
|---|---|
| **Injeção de comando por notícia** | Delimitação de dados externos + validação Zod fechada + Nível 2 exige clique humano + teste automatizado. |
| **Vazamento de chave na conversa ou logs** | Detector de padrões de chave antes de chamar LLM + `KeyCard` só no servidor + testes de não-vazamento. |
| **Gasto inesperado de IA ou ElevenLabs** | Limite diário rígido para ambos no servidor + contador visível na tela + modelo `eleven_flash_v2_5` econômico. |
| **Mudança acidental por voz ("sim" mal ouvido)** | Nível 2 **nunca** aceita confirmação por voz; exige clique no cartão Antes/Depois. |
| **Travamento de gráficos pela Esfera** | Canvas 2D leve + `prefers-reduced-motion` + pausa quando aba oculta. |

---

## 7. Plano de Entrega em 5 Etapas (1 PR em rascunho por etapa, sem merge)

1. **Etapa 1 — Chat, ferramentas de leitura e abrir telas:** núcleo `src/b3/assistente/`, rotas protegidas, Zod, ferramentas Nível 1, registro de ações, detector de chaves, proteção contra injeção em notícias e testes simulados.
2. **Etapa 2 — Tela `#/b3/assistente`, quadros e telas salvas:** chat à esquerda, painel livre à direita, catálogo dos 12 quadros reaproveitando `B3*.tsx` e `lightweight-charts`, mover/redimensionar/trocar/fechar e salvar/renomear/duplicar/apagar painéis.
3. **Etapa 3 — Esfera em todas as telas:** `<canvas>` 2D leve com os 4 estados, arrastar para cantos, minimizar/esconder, atalho de teclado, texto visível e `prefers-reduced-motion`.
4. **Etapa 4 — Voz com a ElevenLabs:** `KeyCard` na aba Dados, streaming TTS (`eleven_flash_v2_5`, `mp3_44100_128`), escolha de voz/velocidade/volume/"só texto", STT (Navegador vs Scribe), interrupção ao falar e limite diário de voz.
5. **Etapa 5 — Mudança de configurações com confirmação e registro:** ferramentas Nível 2 (cartão Antes/Depois com clique obrigatório), exceção "parar tudo" no operador simulado, atualização de `ESTADO.md`, guia curto de frases e `pnpm agentes pronta`.

Ao final de cada etapa: parar, rodar `pnpm typecheck && pnpm lint && pnpm test`, `cd dashboard && pnpm build`, `pnpm agentes conferir` e mostrar capturas do navegador.
