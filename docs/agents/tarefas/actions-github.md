# Fazer os testes rodarem sozinhos em cada pull request

- Situação: aberta
- Área: `.github/workflows/`
- Espera: o dono confirmar se o GitHub Actions está ligado no repositório

## Objetivo

Hoje os testes só rodam quando um agente lembra. `images.yml` roda no envio ao `main`, e nenhuma pull request é testada.

## Feito

—

## Onde parou

Nenhuma execução apareceu nas pull requests até agora.

## Próximo passo

Criar um `testes.yml` em `pull_request` com tipos, lint, testes e `pnpm agentes conferir` (precisa de `fetch-depth: 0` e do nome do ramo).
