// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-google-contatos
import { get } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ORIGINAL_ARGV = [...process.argv];

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("GOOGLE_CLIENT_ID", "cid");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "csecret");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  process.argv = [...ORIGINAL_ARGV];
  process.exitCode = undefined;
});

function chamar(url: string): Promise<{ status: number; corpo: string }> {
  return new Promise((ok, falha) => {
    get(url, (res) => {
      let corpo = "";
      res.on("data", (c) => (corpo += c));
      res.on("end", () => ok({ status: res.statusCode ?? 0, corpo }));
    }).on("error", falha);
  });
}

/** Importa auth.ts (que roda ao ser importado) e devolve a URL de autorização impressa. */
async function iniciar() {
  const logs: string[] = [];
  vi.spyOn(console, "log").mockImplementation((...a) => void logs.push(a.join(" ")));
  const erros: string[] = [];
  vi.spyOn(console, "error").mockImplementation((...a) => void erros.push(a.join(" ")));
  await import("../src/auth.js");
  await vi.waitFor(() => expect(logs.some((l) => l.startsWith("https://accounts.google.com/"))).toBe(true));
  const auth = new URL(logs.find((l) => l.startsWith("https://accounts.google.com/"))!);
  const redirect = new URL(auth.searchParams.get("redirect_uri")!);
  return { auth, redirect, logs, erros };
}

describe("google:auth: bordas", () => {
  it("sem refresh token e sem detalhe do erro, avisa 'sem detalhes'", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}")),
    );
    const { auth, redirect, erros } = await iniciar();
    const r = await chamar(`${redirect.origin}/callback?state=${auth.searchParams.get("state")}&code=cod`);
    expect(r.status).toBe(500);
    expect(erros.join("\n")).toContain("sem detalhes");
  });

  it("com --escrita, lembra que o token dá leitura e escrita", async () => {
    process.argv = [...ORIGINAL_ARGV, "--escrita"];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ refresh_token: "rt-fake\n" }))),
    );
    const { auth, redirect, logs } = await iniciar();
    await chamar(`${redirect.origin}/callback?state=${auth.searchParams.get("state")}&code=cod`);
    expect(logs.join("\n")).toContain("GOOGLE_REFRESH_TOKEN=rt-fake");
    expect(logs.join("\n")).toContain("leitura e escrita");
  });
});
