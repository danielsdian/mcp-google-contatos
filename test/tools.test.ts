// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-google-contatos
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { GoogleContactsClient } from "../src/client.js";
import { googleContactsTools, MAX_PAGINAS_AGENDA, MAX_PESSOAS_COMPARACAO } from "../src/tools.js";

function naoDeveResolver(): never {
  throw new Error("a chamada deveria falhar");
}

const CFG = { clientId: "cid", clientSecret: "csecret", refreshToken: "rtoken", timeoutMs: 1_000 };

const pessoa = (n: number) => ({
  resourceName: `people/c${n}`,
  names: [{ displayName: `Pessoa ${n}` }],
  phoneNumbers: [{ value: `(19) 98888-${String(1000 + n)}` }],
});

/** Google simulado: agenda com `paginas` páginas de um contato cada. */
function agenda(paginas: number) {
  return vi.fn(async (url: string, _init?: RequestInit) => {
    if (url.startsWith("https://oauth2.googleapis.com/token")) {
      return new Response(JSON.stringify({ access_token: "at", expires_in: 3600 }));
    }
    if (url.includes("people/me/connections")) {
      const token = new URL(url).searchParams.get("pageToken");
      const n = token ? Number(token) : 1;
      return new Response(
        JSON.stringify({ connections: [pessoa(n)], nextPageToken: n < paginas ? String(n + 1) : undefined }),
      );
    }
    return new Response("nada", { status: 404 });
  });
}

function ferramentas(fetchImpl = agenda(1)) {
  const lista = googleContactsTools(new GoogleContactsClient(CFG, fetchImpl));
  return { fetchImpl, porNome: Object.fromEntries(lista.map((t) => [t.name, t])), lista };
}

const schema = (shape: z.ZodRawShape) => z.object(shape);

describe("esquemas das ferramentas do Google", () => {
  it("toda ferramenta de leitura tem descrição e describe() em cada campo", () => {
    const { lista } = ferramentas();
    for (const t of lista) {
      expect(t.description.length, t.name).toBeGreaterThan(20);
      for (const [campo, def] of Object.entries(t.inputShape)) {
        expect((def as z.ZodTypeAny).description, `${t.name}.${campo}`).toBeTruthy();
      }
    }
  });

  it("detalhar_contato_google só aceita ids no formato people/...", () => {
    const s = schema(ferramentas().porNome.detalhar_contato_google.inputShape);
    expect(s.safeParse({ id: "people/c123" }).success).toBe(true);
    for (const id of ["c123", "people/", "people/a/b", "../people/c1", "people/c1?x=1", "https://x.test/people/c1"]) {
      expect(s.safeParse({ id }).success, id).toBe(false);
    }
  });

  it("buscar e listar impõem limites", () => {
    const { porNome } = ferramentas();
    const buscar = schema(porNome.buscar_contatos_google.inputShape);
    expect(buscar.safeParse({ busca: "" }).success).toBe(false);
    expect(buscar.safeParse({ busca: "x", limite: 31 }).success).toBe(false);
    expect(buscar.safeParse({ busca: "x", limite: 30 }).success).toBe(true);
    const listar = schema(porNome.listar_contatos_google.inputShape);
    expect(listar.safeParse({ porPagina: 201 }).success).toBe(false);
    expect(listar.safeParse({ porPagina: 0 }).success).toBe(false);
  });

  it("comparar_contatos_erp_google limita pessoas, telefones e e-mails", () => {
    const s = schema(ferramentas().porNome.comparar_contatos_erp_google.inputShape);
    expect(s.safeParse({ pessoas: [] }).success).toBe(false);
    expect(
      s.safeParse({ pessoas: Array.from({ length: MAX_PESSOAS_COMPARACAO + 1 }, () => ({ nome: "A" })) }).success,
    ).toBe(false);
    expect(s.safeParse({ pessoas: [{ nome: "" }] }).success).toBe(false);
    expect(s.safeParse({ pessoas: [{ nome: "A", telefones: Array(11).fill("1") }] }).success).toBe(false);
    expect(s.safeParse({ pessoas: [{ nome: "A", id: 7, telefones: ["19 98888-1001"] }] }).success).toBe(true);
  });
});

describe("execução das ferramentas do Google", () => {
  it("buscar usa limite padrão 20 e só faz GET depois do token", async () => {
    const { fetchImpl, porNome } = ferramentas();
    fetchImpl.mockImplementation(async (url: string) =>
      url.startsWith("https://oauth2")
        ? new Response(JSON.stringify({ access_token: "at" }))
        : new Response(JSON.stringify({})),
    );
    await expect(porNome.buscar_contatos_google.run({ busca: "ana" })).resolves.toEqual([]);
    const busca = fetchImpl.mock.calls.map(([u]) => u).find((u) => u.includes("query=ana"));
    expect(new URL(busca!).searchParams.get("pageSize")).toBe("20");
    const metodos = fetchImpl.mock.calls.filter(([u]) => !u.startsWith("https://oauth2")).map(([, i]) => i?.method);
    expect(new Set(metodos)).toEqual(new Set(["GET"]));
  });

  it("listar repassa a página e usa 100 por padrão", async () => {
    const { fetchImpl, porNome } = ferramentas(agenda(2));
    await porNome.listar_contatos_google.run({ proximaPagina: "2" });
    const url = new URL(fetchImpl.mock.calls.map(([u]) => u).find((u) => u.includes("connections"))!);
    expect(url.searchParams.get("pageToken")).toBe("2");
    expect(url.searchParams.get("pageSize")).toBe("100");
  });

  it("comparar lê a agenda inteira, página a página, e compara por telefone", async () => {
    const { fetchImpl, porNome } = ferramentas(agenda(3));
    const r = (await porNome.comparar_contatos_erp_google.run({
      pessoas: [
        { nome: "Pessoa 2", telefones: ["19 98888-1002"] },
        { nome: "Sem Cadastro", telefones: ["11 97777-0000"] },
      ],
      incluirIguais: true,
    })) as { itens: Array<{ situacao: string }> };
    const paginas = fetchImpl.mock.calls.filter(([u]) => u.includes("connections"));
    expect(paginas).toHaveLength(3);
    expect(new URL(paginas[0][0]).searchParams.get("pageSize")).toBe("1000");
    expect(r.itens.map((i) => i.situacao).sort()).toEqual(["ausente_no_google", "igual"]);
  });

  it("comparar avisa quando a agenda excede o limite de páginas", async () => {
    const { fetchImpl, porNome } = ferramentas(agenda(MAX_PAGINAS_AGENDA + 5));
    const r = (await porNome.comparar_contatos_erp_google.run({ pessoas: [{ nome: "X" }] })) as {
      avisos?: string[];
      resumo?: unknown;
    };
    expect(fetchImpl.mock.calls.filter(([u]) => u.includes("connections"))).toHaveLength(MAX_PAGINAS_AGENDA);
    expect(JSON.stringify(r).toLowerCase()).toMatch(/agenda|página|parcial|inteira/u);
  });

  it("erro do Google propaga como erro da ferramenta, sem o token na mensagem", async () => {
    const { porNome } = ferramentas(vi.fn(async () => new Response("{}", { status: 400 })));
    const err = await porNome.listar_contatos_google
      .run({})
      .then(naoDeveResolver, (e: Error & { status?: number }) => e);
    expect(err.message).not.toContain("csecret");
    expect(err.message).not.toContain("rtoken");
  });
});

describe("registro condicional das ferramentas de escrita", () => {
  it("sem escritor só há as 4 de leitura; com escritor, as 2 de escrita não são somente leitura", () => {
    const client = new GoogleContactsClient(CFG, agenda(1));
    expect(googleContactsTools(client)).toHaveLength(4);
    const escritor = { criar: vi.fn(async () => ({ ok: 1 })), atualizar: vi.fn(async () => ({ ok: 2 })) };
    const todas = googleContactsTools(client, escritor as never);
    const escrita = todas.filter((t) => t.annotations);
    expect(escrita.map((t) => t.name).sort()).toEqual(["atualizar_contato_google", "criar_contato_google"]);
    expect(escrita.every((t) => t.annotations!.readOnlyHint === false)).toBe(true);
  });

  it("as ferramentas de escrita delegam ao escritor com os argumentos recebidos", async () => {
    const client = new GoogleContactsClient(CFG, agenda(1));
    const escritor = {
      criar: vi.fn(async (_a: unknown) => ({ ok: 1 })),
      atualizar: vi.fn(async (_a: unknown) => ({ ok: 2 })),
    };
    const t = Object.fromEntries(googleContactsTools(client, escritor as never).map((x) => [x.name, x]));
    await t.criar_contato_google.run({ nome: "Ana" });
    await t.atualizar_contato_google.run({ id: "people/c1", nome: "Ana B" });
    expect(escritor.criar).toHaveBeenCalledWith({ nome: "Ana" });
    expect(escritor.atualizar).toHaveBeenCalledWith({ id: "people/c1", nome: "Ana B" });
  });

  it("a descrição das ferramentas de escrita exige prévia e aprovação explícita", () => {
    const client = new GoogleContactsClient(CFG, agenda(1));
    const t = googleContactsTools(client, {} as never).filter((x) => x.annotations);
    for (const x of t) expect(x.description).toMatch(/idPrevia/u);
  });
});
