// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-google-contatos
/**
 * Contrato MCP do conector: o que o Claude enxerga em `tools/list`. Descrições
 * entram no contexto a cada conversa (orçamento de tokens), parâmetros precisam de `.describe()`
 * e as anotações precisam dizer a verdade sobre leitura e escrita.
 */
import { readFileSync } from "node:fs";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { describe, expect, it, vi } from "vitest";
import { loadGoogleConfig } from "../src/config.js";
import { createGoogleServer } from "../src/server.js";

/**
 * Limite de caracteres da descrição de uma ferramenta (cerca de 130 tokens). Subiu de 350 para 450 em
 * 22/12/2026 para caber a sintaxe e a interação dos parâmetros que o TDQS pede, e para 600 em
 * 29/12/2026: descrições detalhadas valem mais que curtas. Cada frase deve trazer informação útil
 * (regra 8 do AGENTS.md).
 */
const MAX_DESCRICAO = 600;
/** Limite de caracteres da descrição de um parâmetro (o maior é o `campos` das escritas de imóvel). */
const MAX_DESCRICAO_PARAMETRO = 300;

const nada = vi.fn(async () => new Response("{}"));

async function listar(server: { connect: (t: never) => Promise<void> }) {
  const client = new Client({ name: "contrato", version: "0.0.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a as never), client.connect(b)]);
  return (await client.listTools()).tools;
}

const CFG = {
  clientId: "i",
  clientSecret: "s",
  refreshToken: "r",
  timeoutMs: 1000,
  maxResponseChars: 60_000,
  maskSensitive: true,
};

const variantes = {
  "com escrita": async () => listar(createGoogleServer({ ...CFG, escrita: true }, nada as never)),
  "somente leitura": async () => listar(createGoogleServer({ ...CFG, escrita: false }, nada as never)),
};
const SOMENTE_LEITURA = ["somente leitura"] as const;

describe.each(Object.entries(variantes))("contrato MCP: %s", (_nome, carregar) => {
  it("expõe ferramentas com nome em português, sem repetição", async () => {
    const tools = await carregar();
    expect(tools.length).toBeGreaterThan(0);
    const nomes = tools.map((t) => t.name);
    expect(new Set(nomes).size).toBe(nomes.length);
    for (const n of nomes) expect(n, n).toMatch(/^[a-z]+(_[a-z0-9]+)+$/);
  });

  it("tem descrições concisas (orçamento de tokens)", async () => {
    for (const t of await carregar()) {
      expect(t.description?.trim().length ?? 0, `${t.name}: sem descrição`).toBeGreaterThan(20);
      expect(t.description!.length, `${t.name}: descrição longa demais`).toBeLessThanOrEqual(MAX_DESCRICAO);
    }
  });

  it("descreve todos os parâmetros (.describe() no zod)", async () => {
    for (const t of await carregar()) {
      const props = (t.inputSchema.properties ?? {}) as Record<string, { description?: string }>;
      for (const [campo, def] of Object.entries(props)) {
        expect(def.description?.trim(), `${t.name}.${campo} sem describe()`).toBeTruthy();
        expect(def.description!.length, `${t.name}.${campo} com descrição longa`).toBeLessThanOrEqual(
          MAX_DESCRICAO_PARAMETRO,
        );
      }
    }
  });

  it("anotações coerentes: leitura nunca é destrutiva; escrita nunca se declara somente leitura", async () => {
    for (const t of await carregar()) {
      const a = t.annotations;
      expect(a, `${t.name}: sem anotações`).toBeDefined();
      expect(typeof a!.readOnlyHint, t.name).toBe("boolean");
      expect(typeof a!.destructiveHint, t.name).toBe("boolean");
      if (a!.readOnlyHint) {
        expect(a!.destructiveHint, `${t.name}: leitura marcada como destrutiva`).toBe(false);
      } else {
        const props = Object.keys(t.inputSchema.properties ?? {});
        expect(props, `${t.name}: escrita sem confirmar`).toContain("confirmar");
        expect(props, `${t.name}: escrita sem idPrevia`).toContain("idPrevia");
      }
    }
  });

  it("não aceita URL, caminho ou método vindos do modelo", async () => {
    for (const t of await carregar()) {
      for (const campo of Object.keys(t.inputSchema.properties ?? {})) {
        expect(campo, `${t.name}.${campo}`).not.toMatch(/^(url|uri|path|caminho|rota|method|metodo|endpoint)$/i);
      }
    }
  });
});

describe("somente leitura quando a escrita está desligada", () => {
  it.each(SOMENTE_LEITURA)("%s", async (nome) => {
    for (const t of await variantes[nome]()) expect(t.annotations?.readOnlyHint, t.name).toBe(true);
  });
});

describe("handshake MCP", () => {
  it("anuncia a versão do conector, a do package.json, e não a do núcleo", async () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    const client = new Client({ name: "contrato", version: "0.0.0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([
      createGoogleServer({ ...CFG, escrita: false }, nada as never).connect(a as never),
      client.connect(b),
    ]);
    expect(client.getServerVersion()).toMatchObject({ name: "Google Contatos", version: pkg.version });
    await client.close();
  });

  it("usa MCP_NOME, sem espaços nas pontas, para distinguir duas agendas", async () => {
    const config = loadGoogleConfig({
      GOOGLE_CLIENT_ID: "i",
      GOOGLE_CLIENT_SECRET: "s",
      GOOGLE_REFRESH_TOKEN: "r",
      MCP_NOME: " Contatos Pessoal ",
    });
    const client = new Client({ name: "contrato", version: "0.0.0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([createGoogleServer(config, nada as never).connect(a as never), client.connect(b)]);
    expect(client.getServerVersion()?.name).toBe("Contatos Pessoal");
    await client.close();
  });
});
