import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { FetchLike } from "@mcp-imobiliarias/core/http.js";
import { createMcpServer } from "@mcp-imobiliarias/core/server.js";
import { GoogleContactsClient } from "./client.js";
import type { GoogleServerConfig } from "./config.js";
import { googleContactsTools } from "./tools.js";

export const GOOGLE_SERVER_NAME = "google-contatos";

export function createGoogleServer(config: GoogleServerConfig, fetchImpl?: FetchLike): McpServer {
  return createMcpServer(
    {
      name: GOOGLE_SERVER_NAME,
      instructions:
        "Acesso somente leitura à agenda do Google Contatos (conta compartilhada da equipe). Use para achar telefone " +
        "e e-mail de inquilinos, proprietários e fornecedores citados no ERP ou no CRM. CPF/CNPJ em observações são mascarados.",
      tools: googleContactsTools(new GoogleContactsClient(config, fetchImpl)),
    },
    config,
  );
}
