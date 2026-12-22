// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-google-contatos
/**
 * outputSchema das ferramentas de leitura: o cliente MCP valida o structuredContent contra o esquema
 * anunciado, e o núcleo troca a resposta por um aviso quando ela sai do formato.
 */
import { AVISO_FORA_DO_FORMATO } from "@mcp-imobiliarias/core/server.js";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { describe, expect, it, vi } from "vitest";
import { createGoogleServer } from "../src/server.js";

const PESSOA = {
  resourceName: "people/c1",
  names: [{ displayName: "Maria Exemplo" }],
  phoneNumbers: [{ value: "+55 19 98888-0001", type: "mobile" }],
  emailAddresses: [{ value: "maria@exemplo.com.br" }],
  organizations: [{ name: "Exemplo Ltda" }],
  biographies: [{ value: "Cliente antiga" }],
  userDefined: [{ key: "erp", value: "12" }],
  metadata: { sources: [{ updateTime: "2026-12-01T10:00:00Z" }] },
};

const google = vi.fn(async (url: string) => {
  if (url.startsWith("https://oauth2.googleapis.com/token")) {
    return new Response(JSON.stringify({ access_token: "at", expires_in: 3600 }));
  }
  const caminho = new URL(url).pathname;
  if (caminho.endsWith("people:searchContacts")) return new Response(JSON.stringify({ results: [{ person: PESSOA }] }));
  if (caminho.endsWith("people/me/connections"))
    return new Response(JSON.stringify({ connections: [PESSOA], totalPeople: 1, nextPageToken: "p2" }));
  if (caminho.endsWith("people/c1")) return new Response(JSON.stringify(PESSOA));
  return new Response("{}", { status: 404 });
});

async function conectar() {
  const server = createGoogleServer(
    {
      clientId: "i",
      clientSecret: "s",
      refreshToken: "r",
      timeoutMs: 1000,
      maxResponseChars: 60_000,
      maskSensitive: true,
      escrita: false,
    },
    google as never,
  );
  const client = new Client({ name: "saida", version: "0.0.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a as never), client.connect(b)]);
  return client;
}

const CHAMADAS: [string, Record<string, unknown>, string][] = [
  ["buscar_contatos_google", { busca: "Maria" }, "itens"],
  ["listar_contatos_google", {}, "contatos"],
  ["detalhar_contato_google", { id: "people/c1" }, "atualizado_em"],
  ["comparar_contatos_erp_google", { pessoas: [{ nome: "Maria Exemplo", telefones: ["19 98888-0001"] }] }, "resumo"],
];

describe("outputSchema das ferramentas de leitura do Google Contatos", () => {
  it("todas as ferramentas de leitura anunciam outputSchema", async () => {
    const tools = (await (await conectar()).listTools()).tools;
    for (const t of tools) expect(t.outputSchema, t.name).toBeDefined();
  });

  it.each(CHAMADAS)("%s devolve structuredContent dentro do esquema", async (nome, args, chave) => {
    const r = await (await conectar()).callTool({ name: nome, arguments: args });
    expect(r.isError, JSON.stringify(r.content)).toBeFalsy();
    const conteudo = r.structuredContent as Record<string, unknown>;
    expect(conteudo.aviso).not.toBe(AVISO_FORA_DO_FORMATO);
    expect(conteudo[chave]).toBeDefined();
  });
});
