# Regras do conector `google-contatos`

Valem para todos os arquivos desta pasta. As regras gerais (somente leitura, máscara, sem segredos) estão no [`AGENTS.md`](../../AGENTS.md) da raiz.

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
- Telefones são casados por `telefone.ts` do núcleo (`packages/core/src/telefone.ts`; `src/telefone.ts` só o reexporta): sem formatação, com DDI 55 e sem zero de tronco, e pela chave `55 + DDD + 8 últimos dígitos`, para que o celular sem o nono dígito case com o número atual. Mudou a regra, mude `test/telefone.test.ts` e `test-utils/fixtures-seguranca.json` (compartilhado com o WhatsApp).
- A comparação não grava nada: a agenda é lida a cada chamada e descartada. Quem corrige é `atualizar_contato_google`/`criar_contato_google`, pessoa por pessoa.

## Validação

```bash
npm run typecheck && npx vitest run connectors/google-contatos && npm run build
```
