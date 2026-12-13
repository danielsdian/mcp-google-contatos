// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-imobiliarias
/**
 * Prévia assinada, no mesmo modelo da escrita do ERP: a primeira chamada devolve o que seria
 * gravado e um idPrevia; a segunda só grava com confirmar=true, o mesmo idPrevia e um pedido
 * que gere exatamente o mesmo corpo (para o mesmo contato e o mesmo etag).
 *
 * O idPrevia é "<expiraEm>.<HMAC-SHA256(ferramenta, expiraEm, hash do conteúdo)>", com um
 * segredo aleatório por processo: o modelo não consegue forjá-lo, ele expira e vale uma vez.
 */

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { ApiError } from "@mcp-imobiliarias/core/http.js";

/** JSON com as chaves ordenadas, para o mesmo conteúdo sempre gerar o mesmo hash. */
export function jsonCanonico(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(jsonCanonico).join(",")}]`;
  if (valor !== null && typeof valor === "object") {
    const chaves = Object.keys(valor as object).sort();
    return `{${chaves.map((k) => `${JSON.stringify(k)}:${jsonCanonico((valor as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(valor);
}

export function hashConteudo(conteudo: unknown): string {
  return createHash("sha256").update(jsonCanonico(conteudo)).digest("hex");
}

export const VALIDADE_PREVIA_MS = 15 * 60_000;

export class Previas {
  private readonly usadas = new Map<string, number>();

  constructor(
    private readonly segredo: Buffer = randomBytes(32),
    private readonly validadeMs = VALIDADE_PREVIA_MS,
    private readonly agora: () => number = Date.now,
  ) {}

  private assinar(ferramenta: string, expira: number, hash: string): string {
    return createHmac("sha256", this.segredo).update(`${ferramenta}\n${expira}\n${hash}`).digest("base64url");
  }

  emitir(ferramenta: string, conteudo: unknown): { idPrevia: string; expiraEm: string } {
    const expira = this.agora() + this.validadeMs;
    return {
      idPrevia: `${expira}.${this.assinar(ferramenta, expira, hashConteudo(conteudo))}`,
      expiraEm: new Date(expira).toISOString(),
    };
  }

  /** Confere o id e o marca como usado. Lança erro com a razão quando não vale. */
  consumir(ferramenta: string, conteudo: unknown, idPrevia: string | undefined): void {
    const m = /^(\d{10,16})\.([A-Za-z0-9_-]{43})$/.exec(idPrevia ?? "");
    if (!m) throw new ApiError("idPrevia ausente ou inválido. Gere uma nova prévia (chame sem confirmar).");
    const expira = Number(m[1]);
    const esperado = Buffer.from(this.assinar(ferramenta, expira, hashConteudo(conteudo)));
    const recebido = Buffer.from(m[2]);
    if (esperado.length !== recebido.length || !timingSafeEqual(esperado, recebido)) {
      throw new ApiError(
        "A confirmação não corresponde à prévia: os argumentos mudaram ou o contato foi alterado no Google desde a " +
          "prévia. Gere uma nova prévia e mostre ao usuário.",
      );
    }
    const agora = this.agora();
    if (agora > expira) throw new ApiError("A prévia expirou. Gere uma nova prévia e peça a confirmação de novo.");
    if (this.usadas.has(idPrevia!)) throw new ApiError("Esta prévia já foi usada. Para gravar de novo, gere outra prévia.");
    for (const [id, exp] of this.usadas) if (exp < agora) this.usadas.delete(id);
    this.usadas.set(idPrevia!, expira);
  }
}
