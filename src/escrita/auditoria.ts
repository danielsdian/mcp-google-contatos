// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-imobiliarias
/**
 * Auditoria das escritas no Google Contatos. Cada evento é uma linha JSON:
 * - sempre em stderr, com o prefixo "[auditoria]" (em stdio, o stdout é o canal do MCP);
 * - e, se GOOGLE_CONTATOS_AUDITORIA_ARQUIVO estiver definida, acrescentada a esse arquivo
 *   (JSON Lines, permissão 600). Se o arquivo falhar, a gravação é recusada.
 *
 * Só vão para o registro o id do contato, os nomes dos campos e um hash do corpo, nunca
 * nomes, telefones ou e-mails.
 */

import { appendFileSync } from "node:fs";

export type EventoAuditoria = "previa" | "tentativa" | "sucesso" | "falha" | "recusada";

export interface RegistroAuditoria {
  evento: EventoAuditoria;
  ferramenta: string;
  metodo: "POST" | "PATCH";
  rota: string;
  contato?: string;
  campos?: string[];
  /** Últimos caracteres do idPrevia, para ligar prévia, tentativa e resultado. */
  previa?: string;
  hashCorpo?: string;
  statusHttp?: number;
  motivo?: string;
}

export type Escritor = (linha: string) => void;

export class Auditoria {
  constructor(
    private readonly arquivo?: string,
    private readonly stderr: Escritor = (l) => process.stderr.write(`[auditoria] ${l}\n`),
    private readonly anexar: (arquivo: string, linha: string) => void = (a, l) =>
      appendFileSync(a, `${l}\n`, { encoding: "utf8", mode: 0o600 }),
    private readonly agora: () => Date = () => new Date(),
  ) {}

  /** Registra o evento. Lança erro se o arquivo de auditoria não puder ser escrito. */
  registrar(r: RegistroAuditoria): void {
    const linha = JSON.stringify({ ts: this.agora().toISOString(), conector: "google-contatos", ...r });
    this.stderr(linha);
    if (this.arquivo) this.anexar(this.arquivo, linha);
  }
}
