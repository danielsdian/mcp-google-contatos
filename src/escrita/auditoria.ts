// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-google-contatos
/**
 * Auditoria das escritas no Google Contatos (implementação comum em `@mcp-imobiliarias/core/escrita.js`).
 * Cada evento é uma linha JSON:
 * - sempre em stderr, com o prefixo "[auditoria]" (em stdio, o stdout é o canal do MCP);
 * - e, se GOOGLE_CONTATOS_AUDITORIA_ARQUIVO estiver definida, acrescentada a esse arquivo
 *   (JSON Lines, permissão 600). Se o arquivo falhar, a gravação é recusada.
 *
 * Só vão para o registro o id do contato, os nomes dos campos e um hash do corpo, nunca
 * nomes, telefones ou e-mails.
 */

import {
  AuditoriaEscrita,
  type Escritor,
  type EventoAuditoria,
  type RegistroBase,
} from "@mcp-imobiliarias/core/escrita.js";

export type { Escritor, EventoAuditoria };

export interface RegistroAuditoria extends RegistroBase {
  metodo: "POST" | "PATCH";
  contato?: string;
  campos?: string[];
  hashCorpo?: string;
}

export class Auditoria extends AuditoriaEscrita<RegistroAuditoria> {
  constructor(
    arquivo?: string,
    stderr?: Escritor,
    anexar?: (arquivo: string, linha: string) => void,
    agora?: () => Date,
  ) {
    super("google-contatos", undefined, arquivo, stderr, anexar, agora);
  }
}
