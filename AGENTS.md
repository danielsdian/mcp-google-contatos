# Regras do repositório para agentes de IA

Regras únicas para Claude Code, Codex, Cursor, Copilot e Gemini CLI. O `CLAUDE.md` só importa este arquivo.

Conector **MCP do Google Contatos** para imobiliárias, em TypeScript, sobre o núcleo `@danielsdian/mcp-core` (instalado como `@mcp-imobiliarias/core`). Até a versão 2.3.3, ele vivia no monorepo [`mcp-superlogica-imobiliarias`](https://github.com/danielsdian/mcp-superlogica-imobiliarias) ([ADR 0006](docs/adr/0006-cisao-do-monorepo.md)).

## Regras invioláveis

1. **Leitura e escrita separadas; escrita com salvaguardas.** Toda leitura HTTP passa por `getJson()` (do núcleo `@mcp-imobiliarias/core/http.js`, só GET); as exceções deste repositório estão em [Exceções](#exceções-de-leitura) e no `test/repositorio.test.ts`. Escrita só em módulos `escrita/`, no modelo de `src/escrita/`: variável de ambiente própria, operações e pares método/rota fixos, prévia, gravação só com `confirmar` + `idPrevia` após aprovação do usuário, anotações MCP corretas e auditoria. `DELETE` e operações com dinheiro exigem decisão do mantenedor.
2. **Rotas fixas.** Nenhuma ferramenta recebe URL, caminho ou método do modelo. IDs que entram no caminho são validados (`[A-Za-z0-9_-]`).
3. **Máscara LGPD sempre.** Toda resposta passa por `formatResult()` → `maskSensitive()`. Campo sensível novo: proponha no núcleo (`packages/core/src/mask.ts` do [mcp-superlogica-imobiliarias](https://github.com/danielsdian/mcp-superlogica-imobiliarias)), com teste, e atualize a versão do núcleo aqui.
4. **Sem segredos.** Credenciais só por variáveis de ambiente (`.env.example`). Não leia `.env` nem `claude_desktop_config.json`; nunca escreva tokens reais.
5. **Sem armazenamento.** Nada de cache, banco ou log de respostas; logs em stderr sem conteúdo. A auditoria grava só IDs, códigos e hashes.
6. **Repositório público e genérico.** Nenhum domínio, empresa, telefone, conta, caminho pessoal ou ID de licença real; use `mcp.exemplo.com.br`.
7. **URL de conector remoto é credencial.** Nunca a escreva em arquivos, issues, PRs ou logs.
8. **Economia de tokens.** Cada ferramenta e cada resposta custa tokens em toda conversa:
   - descrição da ferramenta em uma ou duas frases (o que devolve e quando usar), `describe()` de parâmetro em poucas palavras, sem repetir o que as instruções do servidor já dizem (máscara, formato de data);
   - prefira um parâmetro (`papel`, `tipo`, `detalhado`) a ferramentas quase iguais;
   - respostas enxutas por padrão: colunas principais, `completo: true` para o resto, paginação com padrão pequeno;
   - ferramentas desligadas não são registradas;
9. **Dependências e imagens endurecidas** (checado em `test/repositorio.test.ts`):
   - lockfile sincronizado (`package-lock.json`) e na última versão estável;
   - imagem base com tag estável (nada de `alpha`, `beta`, `rc`, `a2`) e digest; Alpine: `apk upgrade --no-cache` (com `ARG ALPINE_UPGRADE_REV`, sem misturar `edge`);
   - imagem final enxuta: sem npm/npx/corepack/yarn (o build confere);
   - mínimos das varreduras (14/12/2026 e 18/12/2026): `tar>=8.0.2`, `glob>=14.0.6`, `minimatch>=11.0.8` (se voltarem ao lockfile, use `overrides`), no Alpine 3.25 (`x86_64`), `busybox`/`ssl_client>=1.38.0-r12`;
10. **Núcleo em versão exata.** `@mcp-imobiliarias/core` vem do npm por alias (`npm:@danielsdian/mcp-core@X.Y.Z`), nunca intervalo, tag ou `latest`. Mudança no núcleo é feita no [mcp-superlogica-imobiliarias](https://github.com/danielsdian/mcp-superlogica-imobiliarias), sai numa release dele e chega aqui pela atualização da versão.

## Exceções de leitura

As únicas chamadas que não são `GET` fora de `src/escrita/` são a troca do refresh token do Google, numa URL fixa (`src/client.ts` e `src/auth.ts`), e a chave pública (JWKS) do provedor OAuth do servidor remoto, no núcleo.

## API

- [People API](https://developers.google.com/people/api/rest), escopo `contacts.readonly` (ou `contacts` com a escrita ligada). Autenticação por refresh token OAuth (`GOOGLE_REFRESH_TOKEN`), trocado por um access token que fica só em memória.
- Os dados são lidos com `getJson()` do núcleo, em `src/client.ts`. Fora isso, só há a troca do token em `https://oauth2.googleapis.com/token` e a escrita em `src/escrita/`.
- **Escrita** (decisão do mantenedor, 13/12/2026): desligada por padrão (`GOOGLE_CONTATOS_ESCRITA=true`), só `people:createContact` (POST) e `people/{id}:updateContact` (PATCH), só nome, telefones e e-mails. Desde 17/12/2026 (nova decisão do mantenedor), também observação (`biographies`) e marcador (`memberships`), os dois só acrescentados: a observação nova vai depois do texto que já existe e o marcador entra junto das associações atuais. O marcador precisa existir na agenda (lido por GET em `contactGroups`); o conector não cria nem remove marcadores. Toda gravação exige a prévia e `confirmar: true` com o `idPrevia` dela (`escrita/previa.ts`: HMAC do id, etag e corpo, com segredo aleatório por processo, validade de 15 minutos e uso único; a implementação é a de `packages/core/src/escrita.ts`, com `timingSafeEqual`, e o id fica ligado ao `resourceName` do contato), e registra prévia, tentativa e resultado em `escrita/auditoria.ts` (stderr e, opcionalmente, `GOOGLE_CONTATOS_AUDITORIA_ARQUIVO`), sem nomes, telefones ou e-mails. É o mesmo modelo da escrita do ERP; não importe código de lá. Não acrescente exclusão, outros campos ou outra rota sem nova decisão; teste cada mudança em `test/escrita.test.ts`.
- O `resourceName` que entra no caminho é validado (`people/[A-Za-z0-9_-]+`).

## Armadilhas conhecidas

- **Busca:** `people:searchContacts` precisa de uma busca vazia de aquecimento antes da primeira busca real (o cliente faz uma vez por processo) e aceita no máximo 30 resultados.
- **Listagem:** `people/me/connections` aceita até 1000 por página. A comparação lê só `names,phoneNumbers,emailAddresses` para ser rápida.
- **App em teste:** com o app OAuth em "Teste", o Google invalida o refresh token em 7 dias. O README manda publicar o app.

## Comparação com o ERP

- `comparar_contatos_erp_google` recebe as pessoas do ERP **pelo Claude** (nome, telefones, e-mails). O conector não importa nada do `superlogica-erp`.
- Telefones são casados por `telefone.ts` do núcleo (`telefone.js` do núcleo; `src/telefone.ts` só o reexporta): sem formatação, com DDI 55 e sem zero de tronco, e pela chave `55 + DDD + 8 últimos dígitos`, para que o celular sem o nono dígito case com o número atual. Mudou a regra, mude `test/telefone.test.ts` e o `test-utils/fixtures-seguranca.json` do núcleo e do WhatsApp.
- A comparação não grava nada: a agenda é lida a cada chamada e descartada. Quem corrige é `atualizar_contato_google`/`criar_contato_google`, pessoa por pessoa.

## Validação

```bash
npm run check
```

## Commits e PRs

- Conventional Commits no título do PR (`feat:`, `fix:`, `docs:`, `ci:`, `deps:`). Merge por squash: o título vira o commit que o release-please lê.
- Um assunto por PR, com o modelo de PR. Agentes nunca fazem merge. PR que não é rascunho na conta do mantenedor ganha auto-merge (`auto-merge.yml`): abra como rascunho o que precisar da decisão dele antes de entrar.
- Todo commit precisa de assinatura verificada no GitHub (o ruleset da `main` exige).
<!-- REUSE-IgnoreStart -->
- Sign-off DCO em todo commit. **Autorização permanente (Daniel, mantenedor, 14/12/2026; ele pode revogá-la a qualquer momento):** agentes de IA assinam o DCO em nome dele, e todo commit de agente termina com `Signed-off-by: Daniel Sterzeck Dian <danielsdian@users.noreply.github.com>`, junto de `Co-Authored-By` e `Claude-Session` no mesmo parágrafo (`git commit -s` só serve se `user.email` for o dele; senão escreva a linha). Só vale para commits de agente em PR de branch deste repositório e para quem estiver em `.github/dco-autorizados.txt`; sem autorização ali, agente não assina. Assinatura em nome da própria IA é recusada. O CI confere o PR e o commit de squash na main (`scripts/conferir-dco.sh`); ao mergear, mantenha a linha na mensagem do squash. Arquivo novo `.ts`, `.sh` ou `.mjs` começa com `SPDX-License-Identifier: AGPL-3.0-only`.
<!-- REUSE-IgnoreEnd -->
- Versão e changelog são do release-please: não edite `CHANGELOG.md`, `.release-please-manifest.json` nem as versões do `package.json` e do `manifest.json`.
- Arquivos gerados (não edite à mão): `package-lock.json` e `docs/INTERFACES.md`.
