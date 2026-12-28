# Usar a ProfitDLL no lugar do MetaTrader 5

O Beebots B3 pode ler os dados da ProfitDLL, da Nelogica. Motor, tela, relatórios e comparação continuam iguais. Use **uma
fonte por vez**.

> **Ainda não testado com a ProfitDLL real.** Foi escrito com base na documentação pública e testado com uma biblioteca de
> imitação. Antes de confiar nos dados, faça a comparação com o Profit descrita em [B3_FASE1.md](B3_FASE1.md).

## MT5 ou ProfitDLL?
| | MetaTrader 5 | ProfitDLL |
|---|---|---|
| Custo | Confirme com a Clear | Assinatura à parte (corporativo@nelogica.com.br) |
| Histórico de 1 minuto | A medir; depende da corretora | **No máximo 30 dias** |
| Book e fita ao vivo | Sim | Sim |
| Corretora de quem agrediu, ao vivo | Não informa | Sim, a confirmar nos minis |
| Senha | Digitada só no MT5 | Digitada na janela do leitor a cada abertura |

O projeto precisa de pelo menos 12 meses de candles de 1 minuto para testar estratégias. Por isso, mesmo com a ProfitDLL
ao vivo, vale baixar o histórico pelo MT5.

## Segurança
- O leitor entra no modo **somente Market Data** e não contém nenhuma função de ordem, conta ou posição. Um teste automático
  confere isso.
- A senha da Nelogica não é gravada, nem mostrada, nem enviada à tela. A chave de ativação e o usuário ficam em
  `data\b3\profit.json`, só neste computador.
- Se a senha estiver errada, o leitor para e explica. Ele não insiste, para não bloquear a sua conta.

## Configure (uma vez)
1. No [site da Nelogica](https://www.nelogica.com.br/login), abra **Assinaturas**, encontre **DLL Feed** e baixe `ProfitDLL.zip`.
   Descompacte em uma pasta fixa.
2. Instale o Beebots B3 conforme [B3_FASE1.md](B3_FASE1.md).
3. No PowerShell, na pasta do projeto:

```
cd collector\b3-mt5
.venv\Scripts\python.exe -m b3_reader configurar --fonte profit
setx B3_FONTE profit
```

4. Feche a janela do leitor e abra o atalho **Beebots B3**. A janela do leitor pede a senha da Nelogica.

Para voltar ao MT5: `setx B3_FONTE mt5` e abra o atalho de novo.

## O que esperar
- Na abertura, o leitor baixa todos os negócios do dia. Em WIN e WDO são milhões, e as cotações podem atrasar por alguns
  minutos. É melhor abrir antes das 9h.
- Se a conexão cair ou o computador suspender, ele baixa de novo só o que faltou.
- Os candles são montados pelo Beebots com os negócios recebidos. Ficam fora: exercícios, balcão, a termo, negócios a preço médio
  ou de fechamento e correções posteriores.
- Para guardar até 29 dias de histórico, à noite: `.venv\Scripts\python.exe -m b3_reader historico --fonte profit`

## Para conferir com o manual da DLL
Compare com o PDF que vem no `ProfitDLL.zip`: as assinaturas em `collector/b3-mt5/b3_reader/profit_dll.py`, os códigos de tipo de
negócio (`NOT_IN_BOOK` em `profit_source.py`), o limite de histórico e, para o book, `SubscribePriceDepth` e `GetPriceGroup`.
Os multiplicadores dos contratos vêm da tabela do Beebots, não da DLL.
