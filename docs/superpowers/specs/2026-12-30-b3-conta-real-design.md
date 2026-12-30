# Da Escola à conta real: mini índice e mini dólar

Data: 30/12/2026. O dono aprovou em 30/12/2026 a carreira, as 6 provas, os limites e o uso da **conta própria na Clear**.
**O Estágio também foi aprovado em 30/12/2026. O [operador](../../B3_OPERADOR.md) está programado e só conhece um MetaTrader simulado: nada chega a uma corretora.**
Com **[nossa]** está o que nós decidimos e o dono pode mudar.

## 1. O que é e por quê

Uma abelha só opera dinheiro de verdade depois de provar, em dias que ninguém tinha visto, que ganha sem ele. O Estágio
existe para uma pergunta que o dinheiro fictício não responde: **a ordem de verdade sai como o simulador supõe?**

| Andar | O que faz | Quem decide a subida |
|---|---|---|
| Escola | dinheiro fictício, como hoje | as 6 provas |
| 1º Entrevista | passou em tudo e espera | o dono |
| 2º Estágio | ordens de verdade na **conta demonstração** | o dono |
| 3º Experiência | conta real, 1 contrato | o dono |
| 4º Contratada | conta real, até 5 contratos, um de cada vez | o dono |

Subir precisa sempre do dono. Descer é automático.

## 2. As provas (prontas)

40 pregões desde 04/01/2027; 30 operações; lucro com o custo em dobro; resultado melhor que o de 95% das 200 versões
sorteadas; queda dentro do histórico; prova do cofre, que só o dono abre. Estão em `src/b3/careers.ts`.

## 3. Os limites da casa

Perda máxima de **R$ 500 no dia** e **R$ 2.000 no mês**, para todas juntas. Bater no do dia fecha tudo e para até o pregão
seguinte; no do mês, para até o dono reabrir. Contam o resultado fechado, o aberto e os custos.

**O limite não é garantia.** Em um salto de preço a perda pode passar dele: o stop vira ordem a mercado e sai no preço que houver.

## 4. Como a ordem sairia

Um programa novo e separado, o **operador** (`collector/b3-operador`), no Windows do dono, ao lado do MetaTrader 5.
O leitor atual continua proibido de enviar ordens, com o teste que garante isso.

1. A abelha decide, como hoje, e o motor grava um **pedido**: ativo, lado, quantidade, stop, alvo, validade e número único.
2. O operador confere tudo de novo por conta própria. Na dúvida, não envia.
3. Envia a ordem **já com o stop guardado na corretora**, para valer mesmo se o computador cair.
4. Grava preço, hora e resposta. O painel compara com o que o simulador teria feito.

O operador recusa o pedido se: a abelha não está no andar certo; a conta não é a esperada (demonstração no Estágio); passou
da validade; o número já foi usado; a cotação parou; a quantidade passa do permitido; um limite bateu; falta o stop; há
posição que ele não abriu; ou a hora de entrar acabou.

**Uma posição por ativo de cada vez [nossa].** Se a corretora soma as posições do mesmo contrato, duas abelhas em lados
opostos se anulariam. O sinal perdido fica anotado e não conta contra a abelha.

**Senha:** só no próprio MetaTrader. O programa nunca pede nem guarda.

## 5. O botão de parar

No painel e em um arquivo na pasta do operador, que funciona sem o painel. Cancela o que está pendente, fecha o que o
operador abriu e só religa à mão. Fecha sozinho antes do fim do pregão, com folga sobre a zeragem da Clear.

## 6. Passar no Estágio [nossa]

- 20 pregões e 15 ordens executadas.
- Preço de entrada, em média, no máximo 1 variação pior do que o simulador supõe.
- Nenhuma ordem repetida, sem stop ou esquecida aberta. Um caso desses volta a contagem ao zero.
- O botão de parar testado pelo dono pelo menos uma vez.

A conta demonstração costuma executar melhor que a real. Por isso o Estágio prova o **funcionamento**, e a Experiência, com
1 contrato, é que mede o preço de verdade.

## 7. Caminhos considerados

- **A. Operador separado com MetaTrader 5 (escolhido).** Pequeno, fácil de conferir e com as mesmas funções na demonstração e na real.
- **B. ProfitDLL.** Também envia ordens, mas exige contrato próprio com a Nelogica.
- **C. Robô em MQL5 dentro do MetaTrader.** Rápido, mas repetiria as regras em outra linguagem, e as duas versões poderiam discordar.

## 8. O que confirmar com a Clear antes de programar

1. O MetaTrader 5 deles aceita ordens de programas externos (Python)?
2. Há conta demonstração com mini índice e mini dólar, e por quanto tempo?
3. As posições do mesmo contrato são somadas?
4. A que horas zeram à força, e quanto cobram?
5. O stop fica guardado na corretora ou só no terminal?

Se a resposta 1 ou 2 for não, este projeto muda.

## 9. Etapas

1. Provas e painel. **Prontos.**
2. Operador com um MetaTrader de mentira, testando cada recusa da seção 4. **Pronto**, com um ensaio das abelhas da equipe
   aos preços ao vivo, sem conta e sem dinheiro, que não conta para o Estágio.
3. Operador na conta demonstração, com ordens só do dono, para testar.
4. Estágio com abelhas. Só quando uma passar nas 6 provas.
5. Conta real. **Outra aprovação do dono, em separado.**

## 10. Seria um fracasso, mesmo funcionando

- Uma abelha chegar à conta real por ter tido sorte entre 25.
- Uma posição aberta que ninguém está olhando.
- O dono descobrir a perda pelo extrato, e não pelo programa.
