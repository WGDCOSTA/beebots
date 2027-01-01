# Vários agentes, de qualquer IA, no mesmo projeto

**Pedido do dono, 01/01/2027:** abrir o projeto em qualquer agente, que ele saiba o que foi feito e onde parou, e que vários trabalhem juntos sem cruzar nem sobrescrever.

**Decisão:** tudo no repositório, com uma tarefa por arquivo e a reserva publicada em um ramo no GitHub.

- **Por que não um arquivo único de memória:** todo ramo escreveria nele. Ele cresce, custa caro para ler no começo de cada sessão e vira fonte de conflito. Números em sequência também batem, por isso usamos nomes.
- **Por que não um servidor ou o Supabase:** exigiria chave em cada ferramenta. O GitHub todos já usam.
- **Por que não uma reserva só no computador:** um agente na nuvem não a veria.
- **Por que tudo lê os ramos, em vez de um ramo só de reservas:** várias ferramentas na nuvem só podem enviar para o próprio ramo.

O código está em `src/tools/agentes.ts`, e o funcionamento, em [README](../README.md).
