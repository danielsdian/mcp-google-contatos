// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-google-contatos
import { get } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const capturado = vi.hoisted(() => ({ handler: undefined as undefined | ((req: unknown, res: unknown) => unknown) }));
vi.mock("node:http", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:http")>();
  return {
    ...real,
    createServer: ((...args: Parameters<typeof real.createServer>) => {
      capturado.handler = args.find((a) => typeof a === "function") as typeof capturado.handler;
      return real.createServer(...args);
    }) as typeof real.createServer,
  };
});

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

  it("no log de erro, troca quebras de linha e tabulações por espaço", async () => {
    const { auth, redirect, erros } = await iniciar();
    const motivo = encodeURIComponent("acesso\r\nnegado\tpelo usuario");
    const r = await chamar(`${redirect.origin}/callback?state=${auth.searchParams.get("state")}&error=${motivo}`);
    expect(r.status).toBe(400);
    expect(erros).toEqual(["Autorização inválida ou cancelada: acesso  negado pelo usuario"]);
  });

  it("corta o motivo do erro em 200 caracteres no log", async () => {
    const { auth, redirect, erros } = await iniciar();
    const r = await chamar(
      `${redirect.origin}/callback?state=${auth.searchParams.get("state")}&error=${"a".repeat(250)}`,
    );
    expect(r.status).toBe(400);
    expect(erros).toEqual([`Autorização inválida ou cancelada: ${"a".repeat(200)}`]);
  });

  it("sem parâmetro error, o log usa 'state diferente' como motivo", async () => {
    const { redirect, erros } = await iniciar();
    const r = await chamar(`${redirect.origin}/callback?state=errado&code=cod`);
    expect(r.status).toBe(400);
    expect(erros).toEqual(["Autorização inválida ou cancelada: state diferente"]);
  });

  it("requisição sem url cai no 404", async () => {
    await iniciar();
    const res = { writeHead: vi.fn().mockReturnThis(), end: vi.fn().mockReturnThis() };
    await capturado.handler?.({}, res);
    expect(res.writeHead).toHaveBeenCalledWith(404);
    expect(res.end).toHaveBeenCalled();
  });
});
