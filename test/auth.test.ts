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

describe("google:auth", () => {
  it("sem credenciais, encerra com código 1 sem abrir servidor", async () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "");
    const exit = vi.spyOn(process, "exit").mockImplementation((() => {
      throw new Error("exit");
    }) as never);
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(import("../src/auth.js")).rejects.toThrow("exit");
    expect(exit).toHaveBeenCalledWith(1);
    expect(err).toHaveBeenCalledWith(expect.stringContaining("GOOGLE_CLIENT_ID"));
  });

  it("pede só leitura, com PKCE S256, state e redirecionamento em 127.0.0.1", async () => {
    const { auth, redirect } = await iniciar();
    expect(auth.searchParams.get("scope")).toMatch(/contacts\.readonly$/u);
    expect(auth.searchParams.get("code_challenge_method")).toBe("S256");
    expect(auth.searchParams.get("state")).toMatch(/^[0-9a-f]{32}$/u);
    expect(auth.searchParams.get("access_type")).toBe("offline");
    expect(redirect.hostname).toBe("127.0.0.1");
    // encerra o servidor temporário
    await chamar(`${redirect.origin}/callback?state=errado`);
  });

  it("com --escrita pede o escopo de escrita", async () => {
    process.argv = [...ORIGINAL_ARGV, "--escrita"];
    const { auth, redirect } = await iniciar();
    expect(auth.searchParams.get("scope")).toMatch(/contacts$/u);
    await chamar(`${redirect.origin}/callback?state=errado`);
  });

  it("recusa callback com state diferente e não troca o código", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { redirect, erros } = await iniciar();
    const r = await chamar(`${redirect.origin}/callback?state=errado&code=abc`);
    expect(r.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(erros.join("\n")).toContain("Autorização inválida");
    expect(process.exitCode).toBe(1);
  });

  it("outros caminhos dão 404", async () => {
    const { redirect } = await iniciar();
    expect((await chamar(`${redirect.origin}/outra`)).status).toBe(404);
    await chamar(`${redirect.origin}/callback?state=errado`);
  });

  it("troca o código com PKCE e imprime o refresh token só no terminal", async () => {
    const fetchMock = vi.fn(
      async (_u: string, _i?: RequestInit) => new Response(JSON.stringify({ refresh_token: "rt-fake" })),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { auth, redirect, logs } = await iniciar();
    const r = await chamar(`${redirect.origin}/callback?state=${auth.searchParams.get("state")}&code=cod`);
    expect(r.status).toBe(200);
    expect(r.corpo).not.toContain("rt-fake");
    expect(logs.join("\n")).toContain("GOOGLE_REFRESH_TOKEN=rt-fake");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://oauth2.googleapis.com/token");
    const corpo = new URLSearchParams(String(init?.body));
    expect(corpo.get("grant_type")).toBe("authorization_code");
    expect(corpo.get("code")).toBe("cod");
    expect(corpo.get("code_verifier")).toMatch(/^[A-Za-z0-9_-]{43}$/u);
  });

  it("sem refresh token na resposta, falha com mensagem e não imprime segredo", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 })),
    );
    const { auth, redirect, logs, erros } = await iniciar();
    const r = await chamar(`${redirect.origin}/callback?state=${auth.searchParams.get("state")}&code=cod`);
    expect(r.status).toBe(500);
    expect(erros.join("\n")).toContain("invalid_grant");
    expect(logs.join("\n")).not.toContain("GOOGLE_REFRESH_TOKEN");
    expect(process.exitCode).toBe(1);
  });
});
