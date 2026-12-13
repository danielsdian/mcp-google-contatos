#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-imobiliarias
import { runStdio } from "@mcp-imobiliarias/core/stdio.js";
import { loadGoogleConfig } from "./config.js";
import { createGoogleServer, GOOGLE_SERVER_NAME } from "./server.js";

runStdio(GOOGLE_SERVER_NAME, () => {
  const config = loadGoogleConfig();
  return {
    server: createGoogleServer(config),
    summary: config.escrita
      ? "Escrita no Google LIGADA (GOOGLE_CONTATOS_ESCRITA), com prévia e confirmação."
      : "Somente leitura.",
  };
});
