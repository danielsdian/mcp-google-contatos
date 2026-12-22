## Resumo

Descreva a mudança e cite a issue relacionada (ex.: `Closes #12`).

## Tipo de mudança

- [ ] Correção de bug
- [ ] Nova ferramenta ou fonte de dados
- [ ] Melhoria na máscara de dados ou na segurança
- [ ] Documentação
- [ ] CI, dependências ou Docker

## Parte afetada

- [ ] Ferramentas de leitura
- [ ] Comparação com o ERP
- [ ] Escrita (criar e atualizar contatos)
- [ ] OAuth / refresh token
- [ ] Extensão .mcpb
- [ ] Outra

## Checklist

- [ ] `npm run check` passa localmente.
- [ ] Todos os commits têm assinatura verificada e sign-off (`git commit -S -s`) e os arquivos novos têm o cabeçalho SPDX.
- [ ] Leitura só por GET (o único POST é a troca do refresh token) e escrita só com rotas fixas, prévia, confirmação e auditoria; nenhuma URL ou rota vinda do modelo.
- [ ] Campos sensíveis novos são mascarados e têm teste.
- [ ] Nenhum token, dado pessoal real ou dado de um ambiente específico (domínio, caminho, nome) foi incluído.
- [ ] O título do PR segue Conventional Commits (`feat: ...`, `fix(escrita): ...`): ele gera a versão e o CHANGELOG.
- [ ] README, `.env.example` e `DOCKER.md` foram atualizados, quando aplicável.
