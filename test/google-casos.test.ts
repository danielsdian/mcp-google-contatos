// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-google-contatos
import { afterEach, describe, expect, it, vi } from "vitest";
import { GoogleContactsClient, simplificarContato } from "../src/client.js";
import { compararComErp } from "../src/comparacao.js";
import { googleContactsTools } from "../src/tools.js";

const CFG = { clientId: "i", clientSecret: "s", refreshToken: "r", timeoutMs: 1000 };

function fetchGoogle(responder: (url: string) => unknown) {
  return vi.fn(async (url: string) => {
    if (url.startsWith("https://oauth2.googleapis.com/token")) {
      return new Response(JSON.stringify({ access_token: "at", expires_in: 3600 }));
    }
    return new Response(JSON.stringify(responder(url)));
  });
}

describe("cliente do Google: bordas", () => {
  it("falha de rede ao pedir o token vira erro de autenticação", async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError("sem rede");
    });
    const c = new GoogleContactsClient(CFG, fetch);
    await expect(c.autorizacao()).rejects.toThrow("Falha ao autenticar no Google: sem rede");
  });

  it("listarTodos aceita página sem connections e contato recusa id inválido", async () => {
    const c = new GoogleContactsClient(
      CFG,
      fetchGoogle(() => ({})),
    );
    await expect(c.listarTodos()).resolves.toEqual({ contatos: [], completa: true });
    expect(() => c.contato("pessoa/1")).toThrow(/resourceName inválido/u);
    expect(() => c.contatoParaEdicao("pessoa/1")).toThrow(/resourceName inválido/u);
  });

  it("simplificarContato lida com campos vazios e aniversário só com data", () => {
    const r = simplificarContato({
      resourceName: "people/c1",
      organizations: [{}, { name: "Imobiliária Exemplo" }],
      addresses: [{ formattedValue: "Rua Exemplo, 1" }],
      birthdays: [{ date: { day: 5, month: 6 } }],
      userDefined: [{}, { key: "origem", value: "site" }],
      urls: [{ value: "https://exemplo.test" }],
    });
    expect(r).toMatchObject({
      empresa: ["Imobiliária Exemplo"],
      enderecos: ["Rua Exemplo, 1"],
      aniversario: "5/6",
      campos_personalizados: { "": "", origem: "site" },
      sites: ["https://exemplo.test"],
    });
    expect(simplificarContato({ birthdays: [{}] }).aniversario).toBeUndefined();
  });

  it("listar_contatos_google sem contatos devolve lista vazia", async () => {
    const c = new GoogleContactsClient(
      CFG,
      fetchGoogle(() => ({ totalPeople: 0 })),
    );
    const tool = googleContactsTools(c).find((t) => t.name === "listar_contatos_google")!;
    await expect(tool.run({})).resolves.toEqual({ total: 0, proximaPagina: undefined, contatos: [] });
  });
});

describe("comparação com o ERP: bordas", () => {
  it("ignora contatos sem id, campos vazios e telefones repetidos", () => {
    const agenda = [
      { names: [{ displayName: "Sem id" }] },
      {
        resourceName: "people/c1",
        phoneNumbers: [{ value: "(19) 98888-0001" }, { value: "19 98888-0001" }, {}],
        emailAddresses: [{}, { value: "a@exemplo.com.br" }, { value: "A@exemplo.com.br" }],
      },
      { resourceName: "people/c2", names: [{ displayName: "Bia" }] },
    ];
    const r = compararComErp(
      [{ id: 1, nome: "Ana", telefones: ["(19) 98888-0001"], emails: ["a@exemplo.com.br"] }],
      agenda,
    );
    expect(r.itens[0]).toMatchObject({
      situacao: "divergente",
      google: { id: "people/c1", nome: "", telefones: ["+5519988880001"], emails: ["a@exemplo.com.br"] },
      nome_diferente: { erp: "Ana", google: "" },
    });
  });

  it("pessoa sem telefones nem e-mails achada só pelo nome", () => {
    const r = compararComErp([{ nome: "Bia" }], [{ resourceName: "people/c2", names: [{ displayName: "Bia" }] }]);
    expect(r.itens[0]).toMatchObject({ situacao: "divergente", encontrado_por: ["nome"] });
    expect(r.itens[0]?.avisos?.join(" ")).toContain("Achado só pelo nome");
  });

  it("a busca pelo nome ignora acentos e maiúsculas", () => {
    const r = compararComErp(
      [{ nome: "JOSE ANDRE" }],
      [{ resourceName: "people/c4", names: [{ displayName: "José André" }] }],
    );
    expect(r.itens[0]).toMatchObject({ situacao: "divergente", encontrado_por: ["nome"] });
  });

  it("pessoa igual com os mesmos dados e telefone em 0800 sem e164", () => {
    const agenda = [
      { resourceName: "people/c3", names: [{ displayName: "Central" }], phoneNumbers: [{ value: "0800 123 4567" }] },
    ];
    const r = compararComErp([{ nome: "Central", telefones: ["0800 123 4567"] }], agenda, { incluirIguais: true });
    expect(r.itens[0]).toMatchObject({ situacao: "igual", google: { telefones: ["0800 123 4567"] } });
  });
});

describe("index: ponto de entrada", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.doUnmock("@mcp-imobiliarias/core/entrada.js");
  });

  it.each([
    ["true", /LIGADA/u],
    ["false", /Somente leitura/u],
  ])("resume a escrita %s", async (escrita, resumo) => {
    const iniciar = vi.fn();
    vi.doMock("@mcp-imobiliarias/core/entrada.js", () => ({ iniciar }));
    vi.stubEnv("GOOGLE_CLIENT_ID", "cid");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "csecret");
    vi.stubEnv("GOOGLE_REFRESH_TOKEN", "rt");
    vi.stubEnv("GOOGLE_CONTATOS_ESCRITA", escrita);
    await import("../src/index.js");
    const [nome, construir] = iniciar.mock.calls[0];
    expect(nome).toBe("google-contatos");
    const montado = construir();
    expect(montado.summary).toMatch(resumo);
    expect(typeof montado.criar).toBe("function");
  });
});
