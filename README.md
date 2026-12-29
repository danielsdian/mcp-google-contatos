# 👥 Conector MCP: Google Contatos

<img src="docs/assets/icon.svg" alt="" width="96" align="right">

[![CI](https://github.com/danielsdian/mcp-google-contatos/actions/workflows/ci.yml/badge.svg)](https://github.com/danielsdian/mcp-google-contatos/actions/workflows/ci.yml)
[![CodeQL](https://github.com/danielsdian/mcp-google-contatos/actions/workflows/codeql.yml/badge.svg)](https://github.com/danielsdian/mcp-google-contatos/actions/workflows/codeql.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/danielsdian/mcp-google-contatos/badge)](https://scorecard.dev/viewer/?uri=github.com/danielsdian/mcp-google-contatos)
[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/18576/badge)](https://www.bestpractices.dev/projects/18576)
[![OpenSSF Baseline](https://www.bestpractices.dev/projects/18576/baseline)](https://www.bestpractices.dev/projects/18576/baseline-3)
[![Quality Gate](https://sonarcloud.io/api/project_badges/measure?project=danielsdian_mcp-google-contatos&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=danielsdian_mcp-google-contatos)
[![CodeFactor](https://www.codefactor.io/repository/github/danielsdian/mcp-google-contatos/badge)](https://www.codefactor.io/repository/github/danielsdian/mcp-google-contatos)
[![Codacy](https://app.codacy.com/project/badge/Grade/d737be12579840d69afbcefc93fbf780)](https://app.codacy.com/gh/danielsdian/mcp-google-contatos/dashboard)
[![CodeRabbit](https://img.shields.io/coderabbit/prs/github/danielsdian/mcp-google-contatos?label=CodeRabbit+reviews)](https://coderabbit.ai)
[![Glama](https://glama.ai/mcp/servers/danielsdian/mcp-google-contatos/badges/score.svg)](https://glama.ai/mcp/servers/danielsdian/mcp-google-contatos)
[![SLSA 3](https://slsa.dev/images/gh-badge-level3.svg)](https://slsa.dev)
[![Release](https://img.shields.io/github/v/release/danielsdian/mcp-google-contatos?label=release&color=blue)](https://github.com/danielsdian/mcp-google-contatos/releases)
[![Licença: AGPL-3.0](https://img.shields.io/badge/licen%C3%A7a-AGPL--3.0-blue)](LICENSE)

> Até a versão 2.3.3, este conector fazia parte do [mcp-superlogica-imobiliarias](https://github.com/danielsdian/mcp-superlogica-imobiliarias). Veja a [ADR 0006](docs/adr/0006-cisao-do-monorepo.md).

Servidor MCP para a agenda do Google Contatos (People API). Funciona com conta Gmail comum ou Google Workspace. Por padrão é **somente leitura** (escopo `contacts.readonly`): busca, lista e compara a agenda com o cadastro do ERP, apontando o que falta ou está diferente no Google. Com a [escrita ligada](#-escrita-opcional), também cria e corrige contatos, sempre com prévia e confirmação. Como o WhatsApp do celular usa os contatos do Google, alinhar a agenda corrige também os nomes no WhatsApp.

> **Família de conectores:** [mcp-superlogica-imobiliarias](https://github.com/danielsdian/mcp-superlogica-imobiliarias) (ERP Superlógica e núcleo `@danielsdian/mcp-core`) · [mcp-whatsapp](https://github.com/danielsdian/mcp-whatsapp) · [mcp-google-contatos](https://github.com/danielsdian/mcp-google-contatos) · [mcp-scaza](https://github.com/danielsdian/mcp-scaza). Com vários ligados, o próprio Claude cruza os dados entre eles.

- **Pacote:** `@mcp-imobiliarias/google-contatos`
- **Entrada:** `dist/index.js`
- **Credenciais:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`
- **Verificar a extensão `.mcpb`:** `gh attestation verify google-contatos-<versão>.mcpb --repo danielsdian/mcp-google-contatos` ([detalhes](DOCKER.md#verificar-releases-e-imagens))

## 🌎 Overview (English)

**mcp-google-contatos** is a security-first [Model Context Protocol](https://modelcontextprotocol.io) server for Google Contacts (People API), working with a regular Gmail account or Google Workspace. It is **read-only by default**: Claude searches and lists the address book and compares it with the Superlógica ERP, reporting what is missing or different. Optional writes (create and update contacts, never delete) are off by default and require a preview, an explicit `idPrevia` confirmation and audit logging. Responses are masked for LGPD (CPF/CNPJ, bank data) before reaching the model, and releases ship [SLSA Level 3](ASSURANCE_CASE.md#conformidade-slsa-build-level-3) provenance, SBOMs and reproducible `.mcpb` builds.

**Quick start:** download `google-contatos-<version>.mcpb` from [Releases](https://github.com/danielsdian/mcp-google-contatos/releases) and open it in Claude Desktop ([details](#-claude-desktop)), or build from source (Node.js 22+):

```bash
git clone https://github.com/danielsdian/mcp-google-contatos.git && cd mcp-google-contatos
npm ci && npm run check
```

**Get help and contribute:** report bugs or ideas in [Issues](https://github.com/danielsdian/mcp-google-contatos/issues), send changes via pull request ([CONTRIBUTING.md](CONTRIBUTING.md)), and report vulnerabilities privately ([SECURITY.md](SECURITY.md)). Issues and pull requests are welcome in **Portuguese or English**. Full interface reference: [docs/INTERFACES.md](docs/INTERFACES.md).

**Links rápidos:** [Instalação passo a passo](docs/INSTALACAO.md) · [Ferramentas](#-ferramentas) · [Escrita](#-escrita-opcional) · [Configuração](#-configuração-uma-vez) · [Claude Desktop](#-claude-desktop) · [Servidor remoto](#-servidor-remoto) · [Segurança](#-segurança-e-lgpd) · [Caso de segurança](ASSURANCE_CASE.md) · [Desenvolvimento](#-desenvolvimento) · [Contribuir](#-comunidade-segurança-e-contribuição)

---

## 🧰 Ferramentas

| Ferramenta | O que faz |
| :---- | :---- |
| `buscar_contatos_google` | Busca por nome, telefone, e-mail ou empresa |
| `listar_contatos_google` | Lista a agenda, dos alterados mais recentemente para os mais antigos |
| `detalhar_contato_google` | Todos os dados de um contato |
| `comparar_contatos_erp_google` | Relatório de divergências entre as pessoas do ERP e a agenda do Google |
| `atualizar_contato_google` | Só com escrita ligada: troca o nome, adiciona ou remove telefones e e-mails e acrescenta observação e marcador a um contato, com prévia e confirmação |
| `criar_contato_google` | Só com escrita ligada: cria um contato com nome, telefones, e-mails, observação e marcador, com prévia e confirmação |

### Comparar com o ERP

Com os conectores `superlogica-erp` ([mcp-superlogica-imobiliarias](https://github.com/danielsdian/mcp-superlogica-imobiliarias)) e `google-contatos` ligados, peça ao Claude algo como *"compare os inquilinos do ERP com os meus contatos do Google"*. O Claude lê as pessoas no ERP (`listar_pessoas`, com `papel` para só inquilinos ou proprietários) e as envia, em lotes de até 500, para `comparar_contatos_erp_google`. A ferramenta lê a agenda inteira (até 20 mil contatos) e, para cada pessoa, devolve:

| Situação | Significado |
| :---- | :---- |
| `igual` | Mesmo nome, e todos os telefones e e-mails do ERP já estão no contato do Google (omitido por padrão) |
| `divergente` | Achou o contato, mas o nome é diferente, falta telefone ou e-mail do ERP, há mais de um contato para a pessoa ou só o nome bateu |
| `ausente_no_google` | Nenhum contato com o mesmo telefone, e-mail ou nome |

Os telefones são comparados sem formatação, com ou sem `+55`, com ou sem zero de tronco e com ou sem o nono dígito do celular: `(19) 9999-0000`, `+55 19 99999-0000` e `019 99999 0000` são o mesmo número. Telefones e e-mails que só existem no Google aparecem à parte (podem ser números antigos ou pessoais).

A comparação **não altera nada**. Para corrigir, faça à mão no Google Contatos (ou no celular) ou ligue a [escrita](#-escrita-opcional) e peça ao Claude para aplicar as correções, uma pessoa por vez.

> **Por que não o MCP oficial?** O Google oferece um [servidor MCP remoto da People API](https://developers.google.com/people/v1/configure-mcp-server), que também aceita conta Gmail, mas só **busca** contatos (`search_contacts`). Ele não lista a agenda inteira, não compara com o ERP nem mascara documentos. Se a busca bastar, ele dispensa servidor próprio.

## 📝 Escrita (opcional)

Desligada por padrão. Para ligar:

1. No app OAuth, em **Acesso a dados**, adicione também o escopo `https://www.googleapis.com/auth/contacts` (leitura e escrita). Sem ele, a gravação volta `HTTP 403`.
2. Gere um refresh token com esse escopo: `npm run google:auth -- --escrita`. O token antigo, só de leitura, não serve para gravar.
3. Ponha `GOOGLE_CONTATOS_ESCRITA=true` (e, se quiser a auditoria em arquivo, `GOOGLE_CONTATOS_AUDITORIA_ARQUIVO`) na configuração e reinicie o conector. O log de início mostra "leitura e escrita com confirmação".

Como funciona:

- **Só criar e atualizar.** Não há ferramenta para apagar contatos. A atualização envia só os campos pedidos (`updatePersonFields`) com o `etag` lido na prévia: trocar só o nome deixa telefones, e-mails, observações e o resto intactos. Nome vazio é recusado. Para padronizar nomes, o Claude usa o nome do cadastro do ERP.
- **Prévia e confirmação.** A primeira chamada só lê o contato e devolve o antes e o depois, com um `idPrevia`. O Claude mostra a prévia e só grava se você aprovar, chamando de novo com `confirmar: true` e o `idPrevia`. Ele vale 15 minutos e uma vez só; se o contato mudar no Google entre a prévia e a confirmação, ou se o pedido for diferente da prévia, nada é gravado. É o mesmo modelo da escrita do ERP.
- **Aprovação no Claude.** As duas ferramentas são marcadas como de escrita (`readOnlyHint: false`), então o Claude pede sua autorização antes de usá-las, além da confirmação da prévia.
- **Auditoria.** Prévia, tentativa e resultado de cada gravação vão para o log do conector (stderr, linhas `[auditoria]` em JSON) com data, ferramenta, id do contato, nomes dos campos e um hash do corpo, sem os valores. Com `GOOGLE_CONTATOS_AUDITORIA_ARQUIVO`, também são acrescentados a esse arquivo (permissão 600); se ele não puder ser escrito, nada é gravado no Google.
- **Observação e marcador só se acrescentam.** A observação nova vai no fim das observações que o contato já tem, e o marcador entra junto dos que ele já tem; nenhum dos dois é apagado. O marcador precisa existir na agenda: crie-o antes no Google Contatos, porque o conector não cria marcadores. Use-os para identificar um lote gravado pelo Claude (ex.: um marcador "ERP" e o id do ERP na observação).
- **Telefones** novos são gravados em E.164 (`+5519999990000`); um número que já está no contato, mesmo em outro formato ou sem o nono dígito, não é duplicado.

## 🔑 Configuração (uma vez)

Feito uma única vez, com a conta Google que guarda os contatos (a mesma do celular):

1. Em [console.cloud.google.com](https://console.cloud.google.com), crie um projeto (ex.: "Claude Contatos").
2. Em **APIs e serviços > Biblioteca**, ative a **People API**.
3. Em **Google Auth Platform** (antes "Tela de consentimento OAuth"), configure o app com público **Externo**, preencha nome e e-mail e, em **Acesso a dados**, adicione o escopo `.../auth/contacts.readonly`. Em **Público**, coloque a sua conta como **usuário de teste** e depois clique em **Publicar app**: enquanto o app estiver em "Teste", o Google invalida o refresh token a cada 7 dias. Não é preciso enviar para verificação; no login, o Google avisa que o app não foi verificado e você segue em **Avançado > Acessar**.
4. Em **Clientes** (ou **APIs e serviços > Credenciais**), crie um **ID do cliente OAuth** do tipo **App para computador**. Anote o *Client ID* e o *Client secret*.
5. No seu computador, na raiz do repositório (depois do `npm run build`):

   ```bash
   # macOS/Linux
   GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... npm run google:auth
   ```

   ```powershell
   # Windows (PowerShell)
   $env:GOOGLE_CLIENT_ID="..."; $env:GOOGLE_CLIENT_SECRET="..."; npm run google:auth
   ```

   O terminal mostra um endereço. Abra no navegador do mesmo computador, entre com a **conta dos contatos** e autorize. O terminal exibe o `GOOGLE_REFRESH_TOKEN`.
6. Coloque `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` e `GOOGLE_REFRESH_TOKEN` na configuração (bloco `env` do `google-contatos` no Claude Desktop, ou `.env` do servidor). Trate o refresh token como senha: ele dá leitura a todos os contatos.

Para revogar o acesso a qualquer momento: [myaccount.google.com/permissions](https://myaccount.google.com/permissions), na conta dos contatos.

| Variável | Padrão | Descrição |
| :---- | :---- | :---- |
| `GOOGLE_CLIENT_ID` | | Client ID OAuth (App para computador) |
| `GOOGLE_CLIENT_SECRET` | | Client secret OAuth |
| `GOOGLE_REFRESH_TOKEN` | | Gerado com `npm run google:auth` (ou `npm run google:auth -- --escrita` para gravar) |
| `GOOGLE_CONTATOS_DESCRICAO` | | Frase sobre esta agenda no início das instruções ao Claude, útil com mais de uma agenda ligada (ex.: `Agenda pessoal do dono da conta.`) |
| `GOOGLE_CONTATOS_ESCRITA` | `false` | `true` liga `criar_contato_google` e `atualizar_contato_google` (exige token com escopo de escrita) |
| `GOOGLE_CONTATOS_AUDITORIA_ARQUIVO` | | Arquivo onde a auditoria das escritas é acrescentada (JSON Lines), além do stderr |
| `MCP_TIMEOUT_MS` | `20000` | Tempo máximo de espera por resposta |
| `MCP_MAX_RESPONSE_CHARS` | `40000` | Tamanho máximo da resposta; acima disso é cortada em registros inteiros, com aviso |
| `MCP_MASK_SENSITIVE` | `true` | Mascara CPF/CNPJ e dados bancários |
| `MCP_NOME` | `Google Contatos` | Nome que o Claude mostra ao adicionar o conector, útil com duas agendas |

## 💻 Claude Desktop

Mais simples: instale a extensão `google-contatos-<versão>.mcpb` das [releases](https://github.com/danielsdian/mcp-google-contatos/releases) (dois cliques) e preencha client ID, client secret e refresh token (gerado no passo 5 acima). Os segredos ficam no cofre do sistema. Ou configure à mão:

```json
{
  "mcpServers": {
    "google-contatos": {
      "command": "node",
      "args": ["C:\\Users\\voce\\mcp-google-contatos\\dist\\index.js"],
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

Imagem pronta, para amd64 e arm64: `ghcr.io/danielsdian/mcp-google-contatos` (`:nightly` a cada merge; `:latest` e versões fixas, como `2.4.1`). O refresh token é gerado no seu computador e copiado para o `env/google.env` do servidor. Exemplo de `compose.yaml` e regras de exposição em [DOCKER.md](DOCKER.md).

**Verificar a imagem:** as imagens versionadas têm atestado de proveniência Sigstore. Confira com `gh attestation verify oci://<imagem>:<versão> --repo danielsdian/mcp-google-contatos --signer-workflow danielsdian/mcp-google-contatos/.github/workflows/docker.yml` ([detalhes](DOCKER.md#verificar-releases-e-imagens)). Imagens:

- `ghcr.io/danielsdian/mcp-google-contatos:<versão>`

A proveniência e o SBOM do BuildKit ficam na própria imagem: `docker buildx imagetools inspect ghcr.io/danielsdian/mcp-google-contatos:<versão> --format '{{json .Provenance}}'` (troque `.Provenance` por `.SBOM`).

## 🔒 Segurança e LGPD

Somente leitura por padrão (escopo `contacts.readonly`; o único POST é a troca do refresh token por um access token, que fica só em memória). A escrita opcional usa só duas rotas fixas (`people:createContact` e `people/{id}:updateContact`), com prévia, `confirmar` + `idPrevia` e auditoria. Toda resposta passa pela máscara LGPD aplicada pelo núcleo compartilhado ([`@danielsdian/mcp-core`](https://github.com/danielsdian/mcp-superlogica-imobiliarias/tree/main/packages/core), instalado do npm com versão exata) antes de qualquer dado chegar ao Claude. Veja o [caso de segurança](ASSURANCE_CASE.md) e a [política de segurança](SECURITY.md).

---

## 🩺 Solução de problemas

- **O conector não aparece no Claude Desktop:** na extensão `.mcpb`, veja **Configurações > Extensões** (campos obrigatórios e o log da extensão). Na configuração manual, confira o caminho em `args` e reinicie o app. Logs: `%APPDATA%\Claude\logs\mcp-server-<nome>.log` (Windows) ou `~/Library/Logs/Claude/mcp-server-<nome>.log` (macOS).
- **"Erro de configuração: faltam as variáveis…":** faltou `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` ou `GOOGLE_REFRESH_TOKEN` no bloco `env`.
- **Erro de autenticação depois de uns dias:** o app OAuth ficou em "Teste", e o Google invalida o refresh token a cada 7 dias. Publique o app e gere o token de novo ([Configuração](#-configuração-uma-vez), passos 3 e 5).
- **HTTP 403 ao gravar:** o token é só de leitura. Gere outro com `npm run google:auth -- --escrita` ([Escrita](#-escrita-opcional)).
- **"Resposta truncada":** peça ao Claude para filtrar mais ou paginar; o limite é `MCP_MAX_RESPONSE_CHARS`.
- **Container `unhealthy` no `docker compose ps`:** o `HEALTHCHECK` da imagem falhou; o que ele confere está em [DOCKER.md](DOCKER.md#operação).

---

## 🔧 Desenvolvimento

```bash
npm ci
npm run check   # typecheck, Biome, testes, markdown, build e docs/INTERFACES.md
npm run mcpb    # extensão .mcpb em dist-mcpb/
```

O núcleo `@mcp-imobiliarias/core` vem do npm (`@danielsdian/mcp-core`, versão exata no `package.json`); mudanças nele são feitas no [mcp-superlogica-imobiliarias](https://github.com/danielsdian/mcp-superlogica-imobiliarias). Regras para assistentes de IA ficam em [`AGENTS.md`](AGENTS.md).

---

## 🤝 Comunidade, segurança e contribuição

[![Good First Issues](https://img.shields.io/github/issues/danielsdian/mcp-google-contatos/good%20first%20issue?label=good%20first%20issues&color=2E7D32)](https://github.com/danielsdian/mcp-google-contatos/labels/good%20first%20issue)

O projeto tem um único mantenedor e procura mais gente. Para começar, escolha uma das issues marcadas [`good first issue`](https://github.com/danielsdian/mcp-google-contatos/labels/good%20first%20issue), leia o [guia de contribuição](CONTRIBUTING.md) (inclusive o sign-off DCO em todo commit) e abra o PR; o CI confere o resto.

- **Dúvidas e suporte:** veja [SUPPORT.md](.github/SUPPORT.md).
- **Contribuir:** leia o [guia de contribuição](CONTRIBUTING.md) e o [código de conduta](CODE_OF_CONDUCT.md).
- **Segurança:** reporte vulnerabilidades em particular, conforme a [política de segurança](SECURITY.md).
- **Governança:** [GOVERNANCE.md](GOVERNANCE.md). Planos para os próximos 12 meses em [ROADMAP.md](ROADMAP.md); mudanças em [CHANGELOG.md](CHANGELOG.md).
- **Licença:** [GNU AGPL-3.0](LICENSE) (`AGPL-3.0-only`). Você pode usar, estudar, modificar e redistribuir o código, inclusive comercialmente, desde que mantenha a mesma licença e publique o código-fonte das suas modificações, **também quando oferecer o software pela rede** (por exemplo, como serviço). Para usar sem essas obrigações, por exemplo num produto fechado, fale com o mantenedor sobre uma licença comercial.

Este projeto é independente e não tem vínculo com o Google, a Superlógica ou a Anthropic. Os nomes são usados só para identificar os sistemas com que ele se integra.
<!-- release: imutavel -->
