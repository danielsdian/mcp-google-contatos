---
title: "Escrita só com prévia e confirmação"
description: "Confere que leitura e escrita continuam separadas e que nada é gravado sem prévia e confirmação."
when: "PRs que mudam src/ ou criam ou alteram ferramentas"
actions: "Comentar na linha que descumpre; não alterar código, rótulos, revisores, aprovação nem merge"
type: check
---

## O que conferir

- Leitura só por `getJson()` (GET); as únicas exceções são a troca do refresh token em URL fixa e a chave pública (JWKS) do OAuth.
- Escrita só em `src/escrita/`, desligada por padrão, só para criar e atualizar contato, com rotas e métodos fixos. Sem exclusão.
- Toda escrita devolve prévia e só grava com `confirmar: true` e o `idPrevia` correspondente, após aprovação do usuário.
- Observação e marcador só são acrescentados.
- Campo, rota ou exclusão novos exigem decisão do mantenedor.
- Nenhuma ferramenta recebe URL, caminho ou método do modelo, e IDs usados em caminhos são validados.

Fonte: `AGENTS.md` (regras 1 e 2) e `.coderabbit.yaml`.
