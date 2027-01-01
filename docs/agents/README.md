# Como vários agentes trabalham juntos

Qualquer IA que abra este projeto encontra aqui o que foi feito, onde parou e quem está mexendo em quê. As regras estão em [AGENTS.md](../../AGENTS.md).

## Para o dono

Abra o projeto na ferramenta que quiser e diga: **"Leia o AGENTS.md e continue a tarefa X"**, ou "veja o que está aberto".

- Codex, Cursor e várias outras leem o `AGENTS.md` sozinhas. O Claude Code chega nele pelo `CLAUDE.md`, e o Gemini CLI, pelo `.gemini/settings.json`.
- Em uma ferramenta que você não conhece, diga a frase acima. Ela serve para todas.
- Para ver o quadro: `pnpm agentes`.
- Dois agentes no mesmo computador precisam de **pastas separadas**. Peça ao agente: "crie uma worktree para você".

## As peças

| Arquivo | Para quê | Quem muda |
|---|---|---|
| `AGENTS.md` | regras para todos | raramente, e com o dono |
| `docs/agents/ESTADO.md` | retrato do projeto | quem muda o estado, na mesma pull request |
| `docs/agents/tarefas/ID.md` | uma tarefa: objetivo, o que foi feito, onde parou, próximo passo | só o agente que está com ela |
| `docs/agents/decisoes/AAAA-MM-DD-assunto.md` | o que foi decidido ou provado, e por quê | ninguém muda; uma decisão nova cita a antiga |

Cada tarefa e cada decisão tem o seu arquivo, com nome em vez de número, para que dois agentes não escrevam no mesmo lugar.

## Como a reserva funciona

1. `pegar` lê no GitHub todos os ramos e vê as tarefas em andamento, a área de cada uma e os arquivos que cada ramo já mudou.
2. Recusa se a tarefa está com outro, se outro ramo mexe no mesmo código, ou se há trabalho feito que você ainda não trouxe.
3. Se pode, grava o nome do agente na tarefa, envia ao GitHub e confere de novo. Se dois pegarem no mesmo instante, **fica quem pegou primeiro**, e o outro solta.
4. Depois do primeiro `pegar`, o git roda `conferir` antes de cada envio naquela cópia do projeto.

- **Documentos só geram aviso.** O git junta bem dois textos mudados em lugares diferentes.
- **Os arquivos ficam livres quando o trabalho entra no `main`.** Até lá, uma tarefa pronta ainda ocupa a área.
- **24 horas sem notícia:** a tarefa aparece como PARADA. Com a concordância do dono, outro agente usa `--assumir`.
- **Dois agentes podem combinar** de mexer no mesmo código: `--combinado OUTRA-TAREFA`. Aí vira aviso.

**O limite:** a reserva depende de cada agente seguir o `AGENTS.md`. O que protege de verdade o `main` é que tudo entra por pull request e só com o pedido do dono.

## O arquivo da tarefa

É criado pelo comando. À mão, no GitHub, use este formato, em um ramo seu:

```
# Título

- Situação: em andamento
- Agente: Kimi
- Ramo: kimi/alerta
- Pega em: 2027-01-04T09:00:00.000Z
- Atualizada em: 2027-01-04T09:00:00.000Z
- Área: `src/b3/news/`, `test/b3-news.test.ts`

## Objetivo

## Feito

## Onde parou

## Próximo passo
```

- A situação é `aberta`, `em andamento` ou `pronta`. As horas são UTC.
- Campos opcionais: `Combinado com`, `Assumida de` e `Espera`, que diz o que só o dono pode fazer.
- As quatro partes precisam de algum texto.
