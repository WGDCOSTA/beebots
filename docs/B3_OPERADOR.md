# O operador: do pedido à ordem

Programa separado que um dia vai enviar as ordens das abelhas aprovadas. **Esta versão só conhece um MetaTrader simulado**: não
há nela nenhum caminho para um MetaTrader de verdade, para a rede ou para uma senha, e um teste confere isso.
O projeto está em [conta real](superpowers/specs/2026-12-30-b3-conta-real-design.md).

## Ver funcionando

Precisa do Python 3.11 ou mais novo.

```
cd collector/b3-operador
pip install -r requirements.txt
python -m b3_operador demonstrar
python -m unittest discover -s tests -t .
```

## Ensaio com as abelhas

O atalho **Beebots B3** abre o operador em uma janela própria. À mão: `python -m b3_operador ensaiar`, com `--pasta` se você usa `B3_DIR`.
Ele trabalha com as cotações ao vivo do leitor e uma **corretora simulada**: sem conta e sem dinheiro. A tela é **O Prédio > Operador**.

- Só a equipe pede ordens, sempre com **1 contrato**. As abelhas em treino ficam de fora.
- Uma posição por ativo: se duas abelhas quiserem o mesmo ativo, a segunda é recusada, e o motivo aparece na tela.
- O stop acompanha o da abelha, só a favor. Quando a abelha sai, ele sai.
- A tela põe lado a lado o que o operador e o simulador fizeram.
- **Não conta para o Estágio nem para as 6 provas.** No ensaio o andar se chama `ensaio`, que o Estágio não aceita.
- O ensaio prova o caminho do pedido à ordem. O preço de verdade só a conta demonstração e a real mostram.

O botão **Parar tudo** fecha o que está aberto e impede novas entradas até você clicar em **Religar**. O limite do dia não religa pelo
botão: volta no pregão seguinte. O do mês tem o botão **Reabrir o mês**. Com o operador desligado, o botão fica guardado e vale quando ele ligar.

## A pasta

No ensaio é `data/b3/operador-ensaio`.

| Arquivo | O que é |
|---|---|
| `andares.json` | `{"abelhas": {"bailarina": "estagio"}}`. Só quem está no Estágio entra. Sem o arquivo, ninguém. |
| `pedidos/*.json` | Um pedido por arquivo. Grave com outro final e renomeie para `.json` quando estiver completo. |
| `PARAR` | Se existir, fecha tudo e para. Apagar o arquivo não religa: é preciso religar. |
| `RELIGAR`, `REABRIR` | Religam depois do botão ou de uma trava, e reabrem o mês. Com `PARAR` na pasta, `RELIGAR` não vale. |
| `cotacoes.json` | Só no ensaio: as cotações que o motor grava a cada segundo. Com mais de 5 segundos, não valem. |
| `estado.json` | O que o operador conta para a tela, a cada segundo. |
| `corretora-simulada.json` | Só no ensaio: as posições da corretora simulada, que continuam com o operador desligado. |
| `operador.sqlite` | O diário. O que não foi escrito aqui antes não é enviado. |

Tipos de pedido:

- `entrar`: `id`, `abelha`, `ativo`, `contrato`, `lado` (1 ou -1), `contratos`, `preco` (o que o simulador supõe), `stop`, `alvo` (ou nulo), `feito` e
  `validade` (milissegundos, no máximo 60 s à frente).
- `stop`: `id`, `entrada`, `stop`. O stop só anda a favor.
- `sair`: `id`, `entrada`.

Os dois últimos diminuem o risco e por isso valem mesmo com a casa parada.

## Na dúvida

- **Sem resposta depois de enviar:** não manda de novo. Procura a ordem na corretora e, depois de 1 minuto, trava e espera o dono.
- **Posição sem stop:** põe de novo. Se a corretora recusar, ou não responder em 5 segundos, sai e trava.
- **Alguém mexeu na posição por fora:** trava, e só fecha os contratos que são dele.
- **Conta errada ou real:** não toca em nada, nem para fechar.
- **Diário que não grava:** não entra; o botão e o fim do dia continuam fechando o que é dele.

Fecha tudo 15 minutos antes do fim do pregão e não entra nos últimos 30. O horário usado é uma cópia do calendário do motor, e um
teste avisa se os dois ficarem diferentes. O operador precisa estar ligado para fechar; o stop da corretora vale com ele desligado.
