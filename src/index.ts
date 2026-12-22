#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-google-contatos
import { iniciar } from "@mcp-imobiliarias/core/entrada.js";
import { loadGoogleConfig } from "./config.js";
import { fabricaGoogle, GOOGLE_SERVER_NAME } from "./server.js";
import { VERSAO } from "./versao.js";

iniciar(GOOGLE_SERVER_NAME, () => {
  const config = loadGoogleConfig();
  return {
    criar: fabricaGoogle(config),
    summary: config.escrita
      ? "Escrita no Google LIGADA (GOOGLE_CONTATOS_ESCRITA), com prévia e confirmação."
      : "Somente leitura.",
    versao: VERSAO,
  };
});
