# 👥 Conector MCP: Google Contatos

Servidor MCP **somente leitura** para a agenda do Google Contatos (People API, escopo `contacts.readonly`). Útil quando a imobiliária guarda os contatos numa conta Google compartilhada entre os celulares.

- **Pacote:** `@mcp-imobiliarias/google-contatos`
- **Entrada:** `connectors/google-contatos/dist/index.js`
- **Credenciais:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`

## 🧰 Ferramentas

| Ferramenta | O que faz |
| :---- | :---- |
| `buscar_contatos_google` | Busca por nome, telefone, e-mail ou empresa |
| `listar_contatos_google` | Lista a agenda, dos alterados mais recentemente para os mais antigos |
| `detalhar_contato_google` | Todos os dados de um contato |

> **Alternativa oficial:** o Google oferece um [servidor MCP remoto da People API](https://developers.google.com/people/v1/configure-mcp-server) (`https://people.googleapis.com/mcp/v1`), que pode ser adicionado ao Claude como conector personalizado, sem instalar nada. Ele faz **busca** de contatos, mas não lista a agenda inteira nem mascara documentos. Use o oficial se a busca bastar; use este servidor se quiser listagem completa, máscara LGPD ou rodar tudo no seu servidor.

## 🔑 Configuração (uma vez)

Feito uma única vez, com a conta Google compartilhada:

1. Em [console.cloud.google.com](https://console.cloud.google.com), crie um projeto (ex.: "Claude Contatos").
2. Em **APIs e serviços > Biblioteca**, ative a **People API**.
3. Em **APIs e serviços > Tela de consentimento OAuth**, escolha o tipo **Externo**, preencha nome e e-mail, adicione o escopo `.../auth/contacts.readonly` e coloque a conta compartilhada como **usuário de teste**. Depois clique em **Publicar app** (em "Status de publicação"): enquanto o app estiver em teste, o Google invalida o refresh token a cada 7 dias.
4. Em **APIs e serviços > Credenciais**, crie um **ID do cliente OAuth** do tipo **App para computador**. Anote o *Client ID* e o *Client secret*.
5. No seu computador, na raiz do repositório (depois do `npm run build`):

   ```bash
   # macOS/Linux
   GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... npm run google:auth
   ```

   ```powershell
   # Windows (PowerShell)
   $env:GOOGLE_CLIENT_ID="..."; $env:GOOGLE_CLIENT_SECRET="..."; npm run google:auth
   ```

   O terminal mostra um endereço. Abra no navegador, entre com a **conta compartilhada** e autorize. O terminal exibe o `GOOGLE_REFRESH_TOKEN`.
6. Coloque `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` e `GOOGLE_REFRESH_TOKEN` na configuração (bloco `env` do `google-contatos` no Claude Desktop, ou `.env` do servidor). Trate o refresh token como senha: ele dá leitura a todos os contatos.

Para revogar o acesso a qualquer momento: [myaccount.google.com/permissions](https://myaccount.google.com/permissions) na conta compartilhada.

| Variável | Padrão | Descrição |
| :---- | :---- | :---- |
| `GOOGLE_CLIENT_ID` | | Client ID OAuth (App para computador) |
| `GOOGLE_CLIENT_SECRET` | | Client secret OAuth |
| `GOOGLE_REFRESH_TOKEN` | | Gerado com `npm run google:auth` |
| `MCP_TIMEOUT_MS` | `20000` | Tempo máximo de espera por resposta |
| `MCP_MAX_RESPONSE_CHARS` | `60000` | Tamanho máximo da resposta; acima disso é truncada com aviso |
| `MCP_MASK_SENSITIVE` | `true` | Mascara CPF/CNPJ e dados bancários |

## 💻 Claude Desktop

```json
{
  "mcpServers": {
    "google-contatos": {
      "command": "node",
      "args": ["C:\\Users\\voce\\mcp-imobiliarias\\connectors\\google-contatos\\dist\\index.js"],
      "env": {
        "GOOGLE_CLIENT_ID": "...",
        "GOOGLE_CLIENT_SECRET": "...",
        "GOOGLE_REFRESH_TOKEN": "..."
      }
    }
  }
}
```

## 🌐 Servidor remoto

Imagem pronta, para amd64 e arm64: `ghcr.io/danielsdian/mcp-imobiliarias/google-contatos:latest`. Exemplo de `compose.yaml` e regras de exposição em [DOCKER.md](../../DOCKER.md).

## 🔒 Segurança

Somente leitura, com máscara LGPD aplicada pelo núcleo compartilhado ([`packages/core`](../../packages/core)) antes de qualquer dado chegar ao Claude. Veja o [caso de segurança](../../ASSURANCE_CASE.md) e a [política de segurança](../../SECURITY.md).

[⬅️ Voltar ao catálogo de conectores](../../README.md)
