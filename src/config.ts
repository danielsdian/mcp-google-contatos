// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-google-contatos
import { type CommonConfig, ConfigError, type Env, loadCommonConfig, required } from "@mcp-imobiliarias/core/config.js";

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

export type GoogleServerConfig = CommonConfig &
  GoogleConfig & {
    /** Liga as ferramentas de criar e atualizar contatos (GOOGLE_CONTATOS_ESCRITA). Desligado por padrão. */
    escrita: boolean;
    /** Arquivo JSON Lines onde a auditoria das escritas é acrescentada (GOOGLE_CONTATOS_AUDITORIA_ARQUIVO). */
    auditoriaArquivo?: string;
    /** Frase sobre esta agenda nas instruções ao Claude (GOOGLE_CONTATOS_DESCRICAO), para quem liga mais de uma. */
    descricao?: string;
    /** Nome do conector no cliente (MCP_NOME), para distinguir duas agendas. */
    nomeExibicao?: string;
  };

function parseEscrita(raw: string | undefined): boolean {
  const v = raw?.trim().toLowerCase() ?? "";
  if (["", "0", "false", "nao", "não", "no", "off"].includes(v)) return false;
  if (["1", "true", "sim", "yes", "on"].includes(v)) return true;
  throw new ConfigError(`GOOGLE_CONTATOS_ESCRITA deve ser true ou false (recebido: "${raw}").`);
}

export function loadGoogleConfig(env: Env = process.env): GoogleServerConfig {
  const [clientId, clientSecret, refreshToken] = required(env, "Google Contatos", [
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_REFRESH_TOKEN",
  ]);
  return {
    ...loadCommonConfig(env),
    clientId,
    clientSecret,
    refreshToken,
    escrita: parseEscrita(env.GOOGLE_CONTATOS_ESCRITA),
    auditoriaArquivo: env.GOOGLE_CONTATOS_AUDITORIA_ARQUIVO?.trim() || undefined,
    descricao: env.GOOGLE_CONTATOS_DESCRICAO?.trim() || undefined,
    nomeExibicao: env.MCP_NOME?.trim() || undefined,
  };
}
