// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-google-contatos
import { describe, expect, it } from "vitest";
import { mesmoTelefone, normalizarTelefone, separarTelefones } from "../src/telefone.js";

const n = (t: string) => normalizarTelefone(t)!;

describe("normalizarTelefone", () => {
  it("leva formatos brasileiros diferentes ao mesmo E.164", () => {
    for (const t of ["(19) 99999-0000", "+55 19 99999-0000", "019 99999 0000", "5519999990000", "0055 19 99999-0000"]) {
      expect(n(t).e164).toBe("+5519999990000");
    }
  });

  it("trata celular sem o nono dígito como o mesmo número", () => {
    const antigo = n("(19) 9999-0000");
    expect(antigo.e164).toBe("+5519999990000");
    expect(mesmoTelefone(antigo, n("19 99999-0000"))).toBe(true);
  });

  it("mantém fixo com 8 dígitos e diferencia DDDs", () => {
    expect(n("(19) 3333-4444").e164).toBe("+551933334444");
    expect(mesmoTelefone(n("(19) 3333-4444"), n("(11) 3333-4444"))).toBe(false);
  });

  it("número sem DDD compara pelos 8 últimos dígitos", () => {
    const local = n("99999-0000");
    expect(local.semDdd).toBe(true);
    expect(local.e164).toBeUndefined();
    expect(mesmoTelefone(local, n("(19) 99999-0000"))).toBe(true);
  });

  it("número de outro país não vira brasileiro", () => {
    expect(n("+1 (415) 555-0100").e164).toBe("+14155550100");
    expect(mesmoTelefone(n("+1 415 555 0100"), n("(41) 5555-0100"))).toBe(false);
  });

  it("recusa textos que não são telefone", () => {
    expect(normalizarTelefone("ramal 12")).toBeUndefined();
    expect(normalizarTelefone("")).toBeUndefined();
  });
});

describe("separarTelefones", () => {
  it("divide campos com vários números", () => {
    expect(separarTelefones("(19) 3333-4444 / (19) 99999-0000")).toEqual(["(19) 3333-4444", "(19) 99999-0000"]);
    expect(separarTelefones("19 3333-4444, 19 99999-0000 e 11 98888-7777")).toHaveLength(3);
  });
});
