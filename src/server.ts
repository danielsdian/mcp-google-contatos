// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-imobiliarias
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { FetchLike } from "@mcp-imobiliarias/core/http.js";
import { createMcpServer } from "@mcp-imobiliarias/core/server.js";
import { GoogleContactsClient } from "./client.js";
import { Auditoria } from "./escrita/auditoria.js";
import { GoogleContactsWriter } from "./escrita/contatos.js";
import type { GoogleServerConfig } from "./config.js";
import { googleContactsTools } from "./tools.js";

export const GOOGLE_SERVER_NAME = "google-contatos";

export function createGoogleServer(
  config: GoogleServerConfig,
  fetchImpl?: FetchLike,
  auditoria?: Auditoria,
): McpServer {
  const client = new GoogleContactsClient(config, fetchImpl);
  const escrita = config.escrita
    ? new GoogleContactsWriter(client, config.timeoutMs, fetchImpl, auditoria ?? new Auditoria(config.auditoriaArquivo))
    : undefined;
  const leitura =
    "Acesso à agenda do Google Contatos, que também é a agenda do celular e do WhatsApp. Use para " +
    "achar telefone e e-mail de inquilinos, proprietários e fornecedores citados no ERP, e para comparar o cadastro " +
    "do ERP com a agenda (comparar_contatos_erp_google), que aponta o que falta ou está diferente no Google. " +
    "CPF/CNPJ em observações são mascarados.";
  const instrucoes = escrita
    ? leitura +
      " A escrita está ligada: criar_contato_google e atualizar_contato_google mostram primeiro uma prévia e só " +
      "gravam com confirmar=true e o idPrevia, depois que o usuário aprovar cada contato. Não há exclusão."
    : leitura + " Somente leitura: nada é alterado.";
  return createMcpServer(
    {
      name: GOOGLE_SERVER_NAME,
      instructions: instrucoes,
      tools: googleContactsTools(client, escrita),
    },
    config,
  );
}
