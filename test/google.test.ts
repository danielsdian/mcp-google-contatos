// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-imobiliarias
import { describe, expect, it, vi } from "vitest";
import { GoogleContactsClient, simplificarContato } from "../src/client.js";
import { googleContactsTools } from "../src/tools.js";

const CFG = { clientId: "cid", clientSecret: "csecret", refreshToken: "rtoken", timeoutMs: 1_000 };

const PERSON = {
  resourceName: "people/c123",
  names: [{ displayName: "João Inquilino" }],
  phoneNumbers: [{ value: "(19) 99999-0000", type: "mobile" }],
  emailAddresses: [{ value: "joao@x.test" }],
  organizations: [{ name: "Empresa X", title: "Gerente" }],
  biographies: [{ value: "Inquilino do AP123. CPF 529.982.247-25" }],
  userDefined: [{ key: "Imóvel", value: "AP123" }],
};

function googleFetch(opts: { tokenStatus?: number } = {}) {
  return vi.fn(async (url: string, _init?: RequestInit) => {
    if (url.startsWith("https://oauth2.googleapis.com/token")) {
      return new Response(
        JSON.stringify(opts.tokenStatus ? { error: "invalid_grant" } : { access_token: "at-1", expires_in: 3600 }),
        { status: opts.tokenStatus ?? 200 },
      );
    }
    if (url.includes("people:searchContacts")) return new Response(JSON.stringify({ results: [{ person: PERSON }] }));
    if (url.includes("people/me/connections")) {
      return new Response(JSON.stringify({ connections: [PERSON], nextPageToken: "p2", totalPeople: 150 }));
    }
    if (url.includes("/people/c123")) return new Response(JSON.stringify(PERSON));
    return new Response("not found", { status: 404 });
  });
}

describe("GoogleContactsClient", () => {
  it("troca o refresh token uma vez, aquece a busca uma vez e usa Bearer", async () => {
    const fetch = googleFetch();
    const client = new GoogleContactsClient(CFG, fetch);
    await client.buscar("joão");
    await client.buscar("maria");

    const urls = fetch.mock.calls.map(([u]) => u);
    expect(urls.filter((u) => u.includes("oauth2")).length).toBe(1);
    const searches = urls.filter((u) => u.includes("searchContacts"));
    expect(searches).toHaveLength(3); // aquecimento + 2 buscas
    expect(new URL(searches[0]).searchParams.get("query")).toBeNull();
    expect(new URL(searches[1]).searchParams.get("query")).toBe("joão");

    const tokenCall = fetch.mock.calls.find(([u]) => u.includes("oauth2"))!;
    expect(tokenCall[1]?.method).toBe("POST");
    expect(String(tokenCall[1]?.body)).toContain("grant_type=refresh_token");
    const dataCalls = fetch.mock.calls.filter(([u]) => !u.includes("oauth2"));
    for (const [, init] of dataCalls) {
      expect(init?.method).toBe("GET");
      expect(init?.headers).toMatchObject({ Authorization: "Bearer at-1" });
    }
  });

  it("renova o access token quando expira", async () => {
    let now = 0;
    const fetch = googleFetch();
    const client = new GoogleContactsClient(CFG, fetch, () => now);
    await client.listar();
    now = 3_600_000;
    await client.listar();
    expect(fetch.mock.calls.filter(([u]) => u.includes("oauth2"))).toHaveLength(2);
  });

  it("explica refresh token inválido", async () => {
    const client = new GoogleContactsClient(CFG, googleFetch({ tokenStatus: 400 }));
    await expect(client.listar()).rejects.toThrow("google:auth");
  });

  it("recusa resourceName fora do formato", () => {
    const client = new GoogleContactsClient(CFG, googleFetch());
    expect(() => client.contato("people/../x")).toThrow("inválido");
  });
});

describe("ferramentas do Google Contatos", () => {
  const tools = Object.fromEntries(
    googleContactsTools(new GoogleContactsClient(CFG, googleFetch())).map((t) => [t.name, t]),
  );

  it("simplifica o contato", () => {
    expect(simplificarContato({ person: PERSON })).toMatchObject({
      id: "people/c123",
      nome: "João Inquilino",
      telefones: ["(19) 99999-0000 (mobile)"],
      emails: ["joao@x.test"],
      empresa: ["Empresa X - Gerente"],
      campos_personalizados: { Imóvel: "AP123" },
    });
  });

  it("buscar e listar devolvem o formato simplificado", async () => {
    const busca = (await tools.buscar_contatos_google.run({ busca: "joão" })) as Array<{ nome: string }>;
    expect(busca[0].nome).toBe("João Inquilino");
    const lista = (await tools.listar_contatos_google.run({})) as { total: number; proximaPagina: string };
    expect(lista).toMatchObject({ total: 150, proximaPagina: "p2" });
    const det = (await tools.detalhar_contato_google.run({ id: "people/c123" })) as { nome: string };
    expect(det.nome).toBe("João Inquilino");
  });
});

describe("servidor google-contatos", () => {
  it("registra as 4 ferramentas, somente leitura", async () => {
    const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
    const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
    const { createGoogleServer } = await import("../src/server.js");
    const server = createGoogleServer(
      { ...CFG, maxResponseChars: 60_000, maskSensitive: true, escrita: false },
      googleFetch(),
    );
    const client = new Client({ name: "teste", version: "0.0.0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "buscar_contatos_google",
      "comparar_contatos_erp_google",
      "detalhar_contato_google",
      "listar_contatos_google",
    ]);
    expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true);

    const r = await client.callTool({ name: "buscar_contatos_google", arguments: { busca: "joão" } });
    const text = (r.content as Array<{ text: string }>)[0].text;
    expect(text).toContain("***.982.247-**");
    expect(text).not.toContain("529.982.247-25");
  });
});
