# Beebots: leia isto antes de trabalhar

Regras para **qualquer agente de IA** neste projeto. Tudo o que não está no repositório, o próximo agente não sabe.

## Comece assim

1. Rode `pnpm install` e `pnpm agentes`. O segundo mostra quem está em quê, o que está aberto e onde cada trabalho parou.
2. Leia [docs/agents/ESTADO.md](docs/agents/ESTADO.md): o que funciona, o que espera o dono e o que já foi testado e reprovado.
3. Crie um ramo a partir do `main` (ou use o que a sua ferramenta deu) e **reserve a tarefa antes de mudar qualquer arquivo**:
   `pnpm agentes pegar ID --agente "Seu nome"`. Se ela não existe: `pnpm agentes nova ID --titulo "..." --area src/x/,test/x.test.ts`.
4. Leia o arquivo da tarefa, em `docs/agents/tarefas/`, e os documentos da área na tabela abaixo.

Se o comando recusar, outro agente está ali. **Escolha outra tarefa ou pergunte ao dono. Não contorne.**

## Durante e ao sair

- A cada parte pronta: commit, e `pnpm agentes salvar ID --parou "..." --proximo "..."`. A sessão pode acabar sem aviso.
- Escreva para quem nunca viu a conversa: arquivos, comandos, números e o que falhou.
- Ao sair sem terminar: `pnpm agentes soltar ID --parou "..." --proximo "..."`.
- Ao terminar: testes, `pnpm agentes pronta ID --feito "..."` e uma pull request para o `main`.
- Se o estado do projeto mudou, corrija `ESTADO.md` na mesma pull request. Decisão do dono ou resultado de estudo que vale para o futuro: um arquivo novo em `docs/agents/decisoes/`.
- Antes de cada envio: `pnpm agentes conferir`. `PARE` é para parar; `Atenção` é para olhar.

## Nunca

- Trabalhar direto no `main`, apagar ou reescrever o histórico de um ramo, ou fazer merge sem o dono pedir.
- Mudar o trabalho de outro agente ou dois agentes na mesma pasta. No mesmo computador, cada um na sua: `git worktree add ../beebots-NOME -b NOME origin/main`.
- Escrever senha, chave, número de conta ou dado pessoal do dono em arquivo, commit, pull request ou conversa. **O repositório é público.**
- Programar envio de ordem a uma corretora de verdade: precisa de outra aprovação do dono.
- Mudar o que as regras de `src/b3/scalp/frozen.ts` fazem. A contagem delas começa em 04/01/2027.
- Abrir um **cofre** de dados antigos (`pnpm b3:scalp aprovar` e semelhantes). Só o dono decide, e cada um só serve uma vez.
- Dizer que uma regra ganha sem custos, comparação com sorteio e dias que ela não tinha visto.

## Onde fica cada coisa

| Área | Código | Documento |
|---|---|---|
| Mini índice e mini dólar: sinais, time, diário, estudos | `src/b3/scalp/`, `src/b3/studies.ts` | [B3_SCALPER](docs/B3_SCALPER.md), longo: procure o título |
| Motor, página, dados ao vivo, cópia e Supabase | `src/b3/`, `collector/b3-mt5/`, `supabase/` | [B3_FASE1](docs/B3_FASE1.md) |
| Conversa das abelhas e cérebros de IA | `src/b3/hive/`, `src/b3/opinion/`, `src/b3/jev/` | B3_SCALPER |
| Operador e conta real | `collector/b3-operador/`, `src/b3/careers.ts` | [B3_OPERADOR](docs/B3_OPERADOR.md), [projeto](docs/superpowers/specs/2026-12-30-b3-conta-real-design.md) |
| Ações, ouro, forex, índices | `src/b3/daily/`, `gold/`, `forex/`, `indices/` | `docs/B3_DIARIO.md`, `B3_OURO`, `B3_FOREX`, `B3_INDICES` |
| Abelhas de cripto (OKX) | `src/bees/`, `src/engine.ts`, `src/risk.ts`, `src/lab/` | [README](README.md), [INTELLIGENCE](docs/INTELLIGENCE.md) |
| Arena | `src/arena/` | [ARENA_PLAN](docs/ARENA_PLAN.md) |
| Telas | `dashboard/src/` (as da B3 começam com `B3`) | |

## Como trabalhamos

- TypeScript estrito, Node 22, pnpm. Código e comentários em inglês; telas e documentos da B3 em português simples.
- Antes da pull request: `pnpm typecheck && pnpm lint && pnpm test`. Tela: `cd dashboard && pnpm build`. Python: `python3 -m unittest discover -s tests -t .` em `collector/b3-mt5` e em `collector/b3-operador`.
- Comportamento novo vem com teste. Nunca apague ou pule um teste para passar.
- Estudo: escreva os critérios antes de ver os resultados e registre também o que reprovou.
- Com o dono: português, sem jargão. Resultado traz operações, ganhas, pontos, bruto e líquido em reais, e o risco.
- Mini índice: 1 ponto vale R$ 0,20 por contrato, e o preço anda de 5 em 5.
- Um programa chamado md-linker pode pôr um bloco `stale-refs` no topo dos documentos e mudar `.md-linker/`. Não envie essas marcas.

## Mapa do código (graphify, opcional)

Fica em `graphify-out/`, em cada computador, e nunca vai para o repositório. Lê o código sem IA e sem custo.

- **Primeira vez:** `uv tool install graphifyy==0.9.139` (com dois "y") e `graphify update .`, uns 15 segundos. Repita o segundo depois de mudar o código.
- **Se `graphify-out/graph.json` existe, pergunte a ele antes de procurar no código:** `graphify def NOME`, `callers NOME`, `callees NOME`, `chain DE ATE`, `importers ARQUIVO`, `tests NOME`, `outline ARQUIVO`.
- **Pergunta aberta:** `graphify query "..."` ou `graphify explain "..."`, com palavras em inglês, como no código.
- Ele ajuda a achar. Leia o código antes de mudar ou de afirmar o que ele faz. Não rode a parte de documentos e imagens: precisa de chave de IA.

## Sem terminal?

Leia `ESTADO.md` e os arquivos de `docs/agents/tarefas/` no GitHub, também nos outros ramos. Os campos são texto comum: para reservar à mão, siga [docs/agents/README.md](docs/agents/README.md).
