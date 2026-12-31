// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-google-contatos
import { describe, expect, it } from "vitest";
import { loadGoogleConfig } from "../src/config.js";

describe("Google", () => {
  it("exige as três variáveis", () => {
    expect(
      loadGoogleConfig({ GOOGLE_CLIENT_ID: "i", GOOGLE_CLIENT_SECRET: "s", GOOGLE_REFRESH_TOKEN: "r" }),
    ).toMatchObject({
      clientId: "i",
      clientSecret: "s",
      refreshToken: "r",
    });
    expect(() => loadGoogleConfig({ GOOGLE_CLIENT_ID: "x" })).toThrow("GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN");
  });
});

describe("GOOGLE_CONTATOS_ESCRITA", () => {
  const base = { GOOGLE_CLIENT_ID: "i", GOOGLE_CLIENT_SECRET: "s", GOOGLE_REFRESH_TOKEN: "r" };
  it("vem desligada por padrão e liga só com valor explícito", () => {
    expect(loadGoogleConfig(base).escrita).toBe(false);
    expect(loadGoogleConfig({ ...base, GOOGLE_CONTATOS_ESCRITA: "true" }).escrita).toBe(true);
    expect(loadGoogleConfig({ ...base, GOOGLE_CONTATOS_ESCRITA: "0" }).escrita).toBe(false);
    expect(() => loadGoogleConfig({ ...base, GOOGLE_CONTATOS_ESCRITA: "talvez" })).toThrow("GOOGLE_CONTATOS_ESCRITA");
  });
});

describe("GOOGLE_CONTATOS_AUDITORIA_ARQUIVO", () => {
  const base = { GOOGLE_CLIENT_ID: "i", GOOGLE_CLIENT_SECRET: "s", GOOGLE_REFRESH_TOKEN: "r" };
  it("é opcional e ignora espaços", () => {
    expect(loadGoogleConfig(base).auditoriaArquivo).toBeUndefined();
    expect(loadGoogleConfig({ ...base, GOOGLE_CONTATOS_AUDITORIA_ARQUIVO: "  " }).auditoriaArquivo).toBeUndefined();
    expect(
      loadGoogleConfig({ ...base, GOOGLE_CONTATOS_AUDITORIA_ARQUIVO: " /dados/auditoria.jsonl " }).auditoriaArquivo,
    ).toBe("/dados/auditoria.jsonl");
  });
});

describe("GOOGLE_CONTATOS_DESCRICAO", () => {
  const base = { GOOGLE_CLIENT_ID: "i", GOOGLE_CLIENT_SECRET: "s", GOOGLE_REFRESH_TOKEN: "r" };
  it("é opcional e entra no começo das instruções", async () => {
    expect(loadGoogleConfig(base).descricao).toBeUndefined();
    const config = loadGoogleConfig({ ...base, GOOGLE_CONTATOS_DESCRICAO: " Agenda pessoal. " });
    expect(config.descricao).toBe("Agenda pessoal.");
    const { createGoogleServer } = await import("../src/server.js");
    const { Client, InMemoryTransport } = await import("@modelcontextprotocol/client");
    const server = createGoogleServer(config);
    const client = new Client({ name: "teste", version: "0.0.0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    expect(client.getInstructions()).toMatch(/^Agenda pessoal\. Agenda do Google Contatos/u);
  });
});
