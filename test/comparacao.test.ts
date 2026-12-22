// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-google-contatos
import { describe, expect, it, vi } from "vitest";
import { GoogleContactsClient } from "../src/client.js";
import { compararComErp } from "../src/comparacao.js";
import { googleContactsTools } from "../src/tools.js";

const AGENDA = [
  {
    resourceName: "people/c1",
    names: [{ displayName: "Maria Souza" }],
    phoneNumbers: [{ value: "+55 19 99999-0001" }],
    emailAddresses: [{ value: "Maria@Exemplo.com.br" }],
  },
  {
    resourceName: "people/c2",
    names: [{ displayName: "João Inquilino AP12" }],
    phoneNumbers: [{ value: "19 8888-0002" }],
  },
  {
    resourceName: "people/c3",
    names: [{ displayName: "Ana Lima" }],
    emailAddresses: [{ value: "ana@exemplo.com.br" }],
  },
  { resourceName: "people/c4", names: [{ displayName: "Pedro Dias" }], phoneNumbers: [{ value: "(11) 97777-0003" }] },
  { resourceName: "people/c5", names: [{ displayName: "Pedro Dias (2)" }], phoneNumbers: [{ value: "11977770003" }] },
  { resourceName: "people/c6", names: [{ displayName: "Carla Nunes" }], phoneNumbers: [{ value: "(21) 96666-0004" }] },
];

describe("compararComErp", () => {
  it("classifica igual, divergente e ausente", () => {
    const r = compararComErp(
      [
        { id: 1, nome: "Maria Souza", telefones: ["(19) 99999-0001"], emails: ["maria@exemplo.com.br"] },
        { id: 2, nome: "João Inquilino", telefones: ["(19) 98888-0002 / (19) 3333-0002"] },
        { id: 3, nome: "Ana Lima", telefones: ["(19) 97777-1111"], emails: ["ana@exemplo.com.br"] },
        { id: 4, nome: "Pedro Dias", telefones: ["11 97777-0003"] },
        { id: 5, nome: "Carla Nunes", telefones: ["(19) 95555-0005"] },
        { id: 6, nome: "Zé Novo", telefones: ["(19) 94444-0006"], emails: ["ze@exemplo.com.br"] },
      ],
      AGENDA,
    );

    expect(r.resumo).toMatchObject({
      pessoas_erp: 6,
      iguais: 1,
      divergentes: 4,
      ausentes_no_google: 1,
      contatos_google_lidos: 6,
    });
    const por = Object.fromEntries(r.itens.map((i) => [i.erp.id, i]));
    // Iguais ficam de fora por padrão.
    expect(por[1]).toBeUndefined();

    // Nono dígito faltando no Google ainda casa; nome diferente e telefone fixo faltando.
    expect(por[2]).toMatchObject({
      situacao: "divergente",
      encontrado_por: ["telefone"],
      google: { id: "people/c2" },
      nome_diferente: { erp: "João Inquilino", google: "João Inquilino AP12" },
      telefones_faltando_no_google: ["+551933330002"],
    });

    // Casou pelo e-mail; o celular do ERP falta no Google.
    expect(por[3]).toMatchObject({ encontrado_por: ["email"], telefones_faltando_no_google: ["+5519977771111"] });

    // Dois contatos com o mesmo número: aviso de duplicado.
    expect(por[4].outros_contatos_google).toHaveLength(1);
    expect(por[4].avisos?.join(" ")).toContain("duplicados");

    // Só o nome bate: precisa de confirmação.
    expect(por[5]).toMatchObject({
      situacao: "divergente",
      encontrado_por: ["nome"],
      telefones_so_no_google: ["+5521966660004"],
    });

    expect(por[6]).toMatchObject({
      situacao: "ausente_no_google",
      telefones_faltando_no_google: ["+5519944440006"],
      emails_faltando_no_google: ["ze@exemplo.com.br"],
    });
  });

  it("inclui os iguais quando pedido", () => {
    const r = compararComErp([{ nome: "Maria Souza", telefones: ["19999990001"] }], AGENDA, { incluirIguais: true });
    expect(r.itens[0]).toMatchObject({ situacao: "igual", google: { id: "people/c1" } });
  });
});

describe("comparar_contatos_erp_google", () => {
  it("lê a agenda inteira paginando só com GET e informa se ficou incompleta", async () => {
    const fetch = vi.fn(async (url: string, _init?: RequestInit) => {
      if (url.startsWith("https://oauth2.googleapis.com/token")) {
        return new Response(JSON.stringify({ access_token: "at", expires_in: 3600 }));
      }
      const token = new URL(url).searchParams.get("pageToken");
      const pagina = token ? [AGENDA[1]] : [AGENDA[0]];
      return new Response(JSON.stringify({ connections: pagina, nextPageToken: token ? undefined : "p2" }));
    });
    const client = new GoogleContactsClient(
      { clientId: "i", clientSecret: "s", refreshToken: "r", timeoutMs: 1000 },
      fetch,
    );
    const tool = googleContactsTools(client).find((t) => t.name === "comparar_contatos_erp_google")!;
    const r = (await tool.run({ pessoas: [{ nome: "João Inquilino AP12", telefones: ["19 98888-0002"] }] })) as {
      resumo: { iguais: number; contatos_google_lidos: number; agenda_lida_inteira: boolean };
    };
    expect(r.resumo).toMatchObject({ iguais: 1, contatos_google_lidos: 2, agenda_lida_inteira: true });

    const dados = fetch.mock.calls.filter(([u]) => !u.includes("oauth2"));
    expect(dados).toHaveLength(2);
    for (const [u, init] of dados) {
      expect(init?.method).toBe("GET");
      const url = new URL(u);
      expect(url.pathname).toBe("/v1/people/me/connections");
      expect(url.searchParams.get("pageSize")).toBe("1000");
      expect(url.searchParams.get("personFields")).toBe("names,phoneNumbers,emailAddresses");
    }
  });
});
