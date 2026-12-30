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

## A pasta

| Arquivo | O que é |
|---|---|
| `andares.json` | `{"abelhas": {"bailarina": "estagio"}}`. Só quem está no Estágio entra. Sem o arquivo, ninguém. |
| `pedidos/*.json` | Um pedido por arquivo. Grave com outro final e renomeie para `.json` quando estiver completo. |
| `PARAR` | Se existir, fecha tudo e para. Apagar o arquivo não religa: é preciso religar. |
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
