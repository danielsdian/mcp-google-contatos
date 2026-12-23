# Instalar o conector do Google Contatos

O conector lê a sua agenda pela People API. Por padrão não altera nada.

| Caminho | Quando usar |
| :---- | :---- |
| [A. No seu computador](#a-no-seu-computador) | Só o Claude Desktop, sem servidor |
| [B. Em um servidor](#b-em-um-servidor-docker) | Claude na web e no celular |

Faça primeiro a parte das credenciais: ela vale para os dois caminhos.

## Credenciais

São três: **Client ID**, **Client secret** e **refresh token**. Os dois primeiros saem do Google Cloud; o terceiro é gerado no seu computador.

### 1. Crie o app no Google Cloud

Entre com a conta Google que guarda os contatos.

1. Em [console.cloud.google.com](https://console.cloud.google.com), crie um projeto.
2. Em **APIs e serviços > Biblioteca**, ative a **People API**.
3. Em **Google Auth Platform**, configure o app com público **Externo** e, em **Acesso a dados**, adicione o escopo `.../auth/contacts.readonly`.
4. Em **Público**, coloque a sua conta como usuário de teste e depois clique em **Publicar app**. Em "Teste", o refresh token vence a cada 7 dias.
5. Em **Clientes**, crie um **ID do cliente OAuth** do tipo **App para computador** e anote o *Client ID* e o *Client secret*.

### 2. Gere o refresh token

Este passo precisa do código, mesmo que você vá usar a extensão `.mcpb`. Instale o [Git](https://git-scm.com) e o [Node.js 22 ou superior](https://nodejs.org) e rode, no PowerShell:

```powershell
git clone https://github.com/danielsdian/mcp-google-contatos.git
cd mcp-google-contatos
npm ci
npm run build
$env:GOOGLE_CLIENT_ID="..."
$env:GOOGLE_CLIENT_SECRET="..."
npm run google:auth
```

O terminal mostra um endereço. Abra no navegador do mesmo computador, entre com a conta dos contatos e autorize. O terminal exibe o `GOOGLE_REFRESH_TOKEN`: trate-o como senha.

Para também criar e corrigir contatos, adicione o escopo `.../auth/contacts` no app e rode `npm run google:auth -- --escrita`.

## A. No seu computador

1. Baixe `google-contatos-<versão>.mcpb` da última release.
2. Dê dois cliques no arquivo e preencha Client ID, Client secret e refresh token. Os segredos ficam no cofre do sistema.
3. Teste no Claude Desktop: "liste meus contatos do Google".

## B. Em um servidor (Docker)

Precisa de Docker com Compose, um Traefik já funcionando na rede `proxy` e um domínio apontando para o servidor.

### 1. Arquivos de ambiente

Use uma pasta só deste conector: o comando abaixo grava um `.env` e apagaria o que já existisse nela.

```bash
mkdir -p mcp-google && cd mcp-google
umask 077
mkdir -p env
cat > .env <<FIM
MCP_DOMINIO=mcp.exemplo.com.br
MCP_VERSAO=2.4.1
MCP_PATH_TOKEN=$(openssl rand -hex 32)
FIM
```

Troque o domínio e confira em Releases qual é a versão mais recente. Depois crie `env/google.env` com:

```bash
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REFRESH_TOKEN=...
```

### 2. Arquivo `compose.yaml`

```yaml
services:
  google-contatos:
    image: ghcr.io/danielsdian/mcp-google-contatos:${MCP_VERSAO:?defina no .env}
    restart: unless-stopped
    read_only: true
    tmpfs: [/tmp]
    networks: [proxy]
    env_file: env/google.env
    labels:
      - traefik.enable=true
      - traefik.http.routers.mcp-google.rule=Host(`${MCP_DOMINIO:?defina no .env}`) && PathPrefix(`/${MCP_PATH_TOKEN:?defina no .env}/google`)
      - traefik.http.routers.mcp-google.entrypoints=websecure
      - traefik.http.routers.mcp-google.tls.certresolver=letsencrypt
      - traefik.http.routers.mcp-google.middlewares=mcp-google-strip
      - traefik.http.middlewares.mcp-google-strip.stripprefix.prefixes=/${MCP_PATH_TOKEN}/google
      - traefik.http.services.mcp-google.loadbalancer.server.port=8080

networks:
  proxy:
    external: true
```

Ajuste `entrypoints` e `certresolver` aos nomes do seu Traefik.

### 3. Suba e confira

```bash
docker compose up -d
docker compose ps
```

Depois de cerca de um minuto, o contêiner deve estar `healthy`. Teste a URL pública sem mostrar o segredo:

```bash
set -a; . ./.env; set +a
curl -s -o /dev/null -w '%{http_code}\n' -X POST "https://$MCP_DOMINIO/$MCP_PATH_TOKEN/google/mcp" \
  -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"teste","version":"1"}}}'
```

`200` é funcionando. `404` é rota, token ou domínio errado. Para ver a rota sem expor o segredo (`${...}` escrito por extenso é variável que não foi substituída):

```bash
docker inspect -f '{{index .Config.Labels "traefik.http.routers.mcp-google.rule"}}' \
  "$(docker compose ps -q google-contatos)" | sed -E 's/[A-Fa-f0-9]{32,}/***/g'
```

### 4. Adicione no Claude

**Configurações > Conectores > Adicionar conector personalizado**, com a URL `https://SEU_DOMINIO/SEU_TOKEN/google/mcp`. A URL é uma senha: não cole em chat, issue nem captura de tela.

Para login em vez de segredo na URL, veja OAuth 2.1 no [DOCKER.md](../DOCKER.md).

## Se algo der errado

| Sintoma | Causa provável |
| :---- | :---- |
| Erro de autenticação depois de uns dias | O app ficou em "Teste": publique e gere o token de novo |
| `HTTP 403` ao gravar | O token é só de leitura: gere com `--escrita` |
| "faltam as variáveis" | Alguma das três credenciais não foi preenchida |
