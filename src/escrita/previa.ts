// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-google-contatos
/**
 * Prévia assinada do Google Contatos: usa a implementação comum do núcleo
 * (`@mcp-imobiliarias/core/escrita.js`: HMAC com `timingSafeEqual`, validade e uso único) com
 * validade de 15 minutos e segredo aleatório por processo.
 */

import { randomBytes } from "node:crypto";
import { Previas as PreviasBase } from "@mcp-imobiliarias/core/escrita.js";

export { hashConteudo, jsonCanonico } from "@mcp-imobiliarias/core/escrita.js";

export const VALIDADE_PREVIA_MS = 15 * 60_000;

export class Previas extends PreviasBase {
  constructor(
    segredo: Buffer = randomBytes(32),
    validadeMs: number = VALIDADE_PREVIA_MS,
    agora: () => number = Date.now,
  ) {
    super(segredo, validadeMs, agora);
  }
}
