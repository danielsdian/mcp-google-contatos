// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-google-contatos
/**
 * Testes de propriedade (fuzzing) com fast-check: telefones em formatos variados, a comparação com
 * o ERP e a normalização de nomes, com milhares de entradas geradas em vez de exemplos fixos.
 */
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { compararComErp, normalizarNome } from "../src/comparacao.js";
import { mesmoTelefone, normalizarTelefone } from "../src/telefone.js";

const digitos = (n: number) =>
  fc.array(fc.integer({ min: 0, max: 9 }), { minLength: n, maxLength: n }).map((d) => d.join(""));
/** DDD brasileiro: dois dígitos de 1 a 9. */
const ddd = fc.tuple(fc.integer({ min: 1, max: 9 }), fc.integer({ min: 1, max: 9 })).map(([a, b]) => `${a}${b}`);
/** Celular sem o nono dígito: 8 dígitos começando com 6 a 9. */
const celular8 = fc.tuple(fc.integer({ min: 6, max: 9 }), digitos(7)).map(([a, b]) => `${a}${b}`);

/** O mesmo celular escrito de jeitos diferentes, como aparecem no ERP e na agenda. */
function formatos(d: string, n: string): string[] {
  const nove = `9${n}`;
  return [
    `(${d}) ${nove.slice(0, 5)}-${nove.slice(5)}`,
    `+55 ${d} ${nove.slice(0, 5)}-${nove.slice(5)}`,
    `0${d} ${nove.slice(0, 5)} ${nove.slice(5)}`,
    `55${d}${nove}`,
    `(${d}) ${n.slice(0, 4)}-${n.slice(4)}`,
  ];
}

describe("propriedades: telefones e comparação com o ERP", () => {
  it("o mesmo celular em qualquer formato é o mesmo telefone", async () => {
    await fc.assert(
      fc.property(ddd, celular8, fc.nat(4), fc.nat(4), (d, n, i, j) => {
        const lista = formatos(d, n);
        const a = normalizarTelefone(lista[i]);
        const b = normalizarTelefone(lista[j]);
        expect(a).toBeDefined();
        expect(b).toBeDefined();
        expect(mesmoTelefone(a as NonNullable<typeof a>, b as NonNullable<typeof b>)).toBe(true);
      }),
    );
  });

  it("pessoa do ERP com o mesmo celular na agenda nunca sai como ausente no Google", async () => {
    await fc.assert(
      fc.property(ddd, celular8, fc.nat(4), fc.nat(4), fc.string(), (d, n, i, j, nome) => {
        const lista = formatos(d, n);
        const agenda = [
          { resourceName: "people/c1", names: [{ displayName: "Outro nome" }], phoneNumbers: [{ value: lista[j] }] },
        ];
        const r = compararComErp([{ id: 1, nome, telefones: [lista[i]] }], agenda);
        expect(r.itens[0]?.situacao).not.toBe("ausente_no_google");
        expect(r.resumo.ausentes_no_google).toBe(0);
      }),
    );
  });

  it("qualquer agenda e qualquer lista do ERP passam sem erro, e o resumo fecha a conta", async () => {
    const pessoa = fc.record({
      id: fc.option(fc.nat(), { nil: undefined }),
      nome: fc.string(),
      telefones: fc.option(fc.array(fc.string()), { nil: undefined }),
      emails: fc.option(fc.array(fc.string()), { nil: undefined }),
    });
    const contato = fc.record(
      {
        resourceName: fc.string(),
        names: fc.array(fc.record({ displayName: fc.string() }, { requiredKeys: [] })),
        phoneNumbers: fc.array(fc.record({ value: fc.string() }, { requiredKeys: [] })),
        emailAddresses: fc.array(fc.record({ value: fc.string() }, { requiredKeys: [] })),
      },
      { requiredKeys: [] },
    );
    await fc.assert(
      fc.property(fc.array(pessoa, { maxLength: 8 }), fc.array(contato, { maxLength: 8 }), (pessoas, agenda) => {
        const r = compararComErp(pessoas, agenda, { incluirIguais: true });
        const { pessoas_erp, iguais, divergentes, ausentes_no_google } = r.resumo;
        expect(pessoas_erp).toBe(pessoas.length);
        expect(iguais + divergentes + ausentes_no_google).toBe(pessoas.length);
      }),
    );
  });

  it("normalizar um nome duas vezes não muda nada, e acento e caixa não contam", async () => {
    await fc.assert(
      fc.property(fc.string(), (nome) => {
        const n = normalizarNome(nome);
        expect(normalizarNome(n)).toBe(n);
        expect(normalizarNome(nome.toUpperCase())).toBe(normalizarNome(nome.toLowerCase()));
      }),
    );
  });
});
