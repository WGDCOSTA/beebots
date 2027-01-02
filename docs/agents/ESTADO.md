# Estado do projeto

Retrato de **01/01/2027**. O que está em andamento agora não fica aqui: rode `pnpm agentes`.

## O que é

Duas partes no mesmo repositório:

1. **B3:** estuda o mini índice, o mini dólar, ações, ouro, forex e índices, mostra sinais ao vivo e opera com **dinheiro fictício**. Roda no Windows do dono, com as cotações do MetaTrader 5.
2. **Cripto:** o projeto original, com abelhas na OKX e a Arena. Por padrão também é dinheiro fictício.

O produto se chama Glitchbunny nas telas de cripto; o código e o repositório continuam beebots.

## Como está

| Parte | Estado |
|---|---|
| Sinais, time, treino, diário e telas da B3 | Funcionando |
| Assistente B3 (`#/b3/assistente` + esfera de voz) | Chat, 12 quadros, painéis salvos, voz ElevenLabs e confirmação Antes/Depois prontos |
| Contagem oficial das regras da B3 | Começa em **04/01/2027**. Antes disso é ensaio |
| Time do mini índice: Mola, Aurora e Faísca | Lucro na prova de 2014 a 2018, prejuízo em dezembro de 2026 |
| Cérebros de IA (Jev, Claude, ChatGPT, GLM, Kimi) | Ligados por chave do dono. Nenhum passou nos testes |
| Supabase | Tabelas e segurança prontas. Esperam a primeira cópia do dono |
| Operador, que um dia enviará ordens | Só conhece uma corretora **simulada** |
| Conta real | Projeto aprovado. O código que envia ordens de verdade **não** foi aprovado |

## O que já sabemos

- **Nenhuma regra está aprovada para dinheiro real.** Faltam as 6 provas, que precisam de 40 pregões desde 04/01/2027.
- Os métodos públicos testados perdem antes ou depois dos custos. Operar muito e com stop curto é o que mais perde.
- Um acerto alto com alvo perto e stop longe não prova nada: entrar ao acaso acerta quase o mesmo.
- Os anos antigos já vistos não servem de prova nova para variações da mesma ideia.
- A lista dos testes guardados está em `src/b3/studies.ts`, e as decisões, em [decisoes/](decisoes/).
- Com detalhes: ["O que estávamos fazendo de errado"](../B3_SCALPER.md) e as partes seguintes de B3_SCALPER.
