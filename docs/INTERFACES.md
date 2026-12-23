# Interfaces externas

<!-- Gerado por scripts/gerar-interfaces.mjs (npm run interfaces). Não edite à mão. -->

Referência das interfaces do conector: ferramentas MCP, rotas HTTP e variáveis de ambiente.

- **Saída:** toda resposta é JSON compacto, passa pela máscara LGPD (CPF/CNPJ, RG, dados bancários, segredos) e é cortada em registros inteiros acima de `MCP_MAX_RESPONSE_CHARS`; erros voltam com `isError`.
- **Escrita:** desligada por padrão. Sem `confirmar`, devolve a prévia e um `idPrevia`; grava só com `confirmar: true` e esse `idPrevia`.

## Ferramentas MCP

### google-contatos (6)

| Ferramenta | Modo | Parâmetros (`?` = opcional) |
| :---- | :---- | :---- |
| `buscar_contatos_google` | leitura | `busca`, `limite?` |
| `listar_contatos_google` | leitura | `porPagina?`, `proximaPagina?` |
| `detalhar_contato_google` | leitura | `id` |
| `comparar_contatos_erp_google` | leitura | `pessoas`, `incluirIguais?` |
| `atualizar_contato_google` | escrita | `id`, `nome?`, `adicionarTelefones?`, `removerTelefones?`, `adicionarEmails?`, `removerEmails?`, `acrescentarObservacao?`, `marcador?`, `confirmar?`, `idPrevia?` |
| `criar_contato_google` | escrita | `nome`, `telefones?`, `emails?`, `observacao?`, `marcador?`, `confirmar?`, `idPrevia?` |

## Rotas HTTP

| Rota | Método | Quando | Uso |
| :---- | :---- | :---- | :---- |
| `/mcp` | `POST` | `MCP_TRANSPORTE=http` | MCP Streamable HTTP sem estado; com OAuth exige `Authorization: Bearer <JWT>` |
| `/healthz` | `GET` | `MCP_TRANSPORTE=http` | Saúde do container, sem autenticação |
| `/.well-known/oauth-protected-resource` | `GET` | Com OAuth | Metadados do recurso protegido (RFC 9728) |

## Variáveis de ambiente

Comentários e exemplos em [`.env.example`](../.env.example); detalhes no [README](../README.md) e em [DOCKER.md](../DOCKER.md).

| Variável | Grupo | Obrigatória | Exemplo ou padrão |
| :---- | :---- | :---- | :---- |
| `GOOGLE_CLIENT_ID` | google-contatos | sim | - |
| `GOOGLE_CLIENT_SECRET` | google-contatos | sim | - |
| `GOOGLE_REFRESH_TOKEN` | google-contatos | sim | - |
| `GOOGLE_CONTATOS_DESCRICAO` | google-contatos | não | - |
| `GOOGLE_CONTATOS_ESCRITA` | google-contatos | não | `false` |
| `GOOGLE_CONTATOS_AUDITORIA_ARQUIVO` | google-contatos | não | `/data/auditoria-google.jsonl` |
| `MCP_TRANSPORTE` | Servidor remoto | não | `stdio` |
| `MCP_HTTP_PORTA` | Servidor remoto | não | `8080` |
| `MCP_LIMITE_POR_MINUTO` | Servidor remoto | não | `120` |
| `MCP_URL_PUBLICA` | Servidor remoto | não | `https://mcp.exemplo.com.br/google/mcp` |
| `MCP_OAUTH_EMISSOR` | Servidor remoto | não | `https://login.exemplo.com.br/` |
| `MCP_OAUTH_USUARIOS` | Servidor remoto | não | `voce@exemplo.com.br` |
| `MCP_OAUTH_AUDIENCIA` | Servidor remoto | não | - |
| `MCP_OAUTH_JWKS_URL` | Servidor remoto | não | - |
| `MCP_OAUTH_ESCOPOS` | Servidor remoto | não | - |
| `MCP_TIMEOUT_MS` | Opcionais --- | não | `20000` |
| `MCP_MAX_RESPONSE_CHARS` | Opcionais --- | não | `40000` |
| `MCP_MASK_SENSITIVE` | Opcionais --- | não | `true` |
| `MCP_NOME` | Opcionais --- | não | `Google Contatos` |
