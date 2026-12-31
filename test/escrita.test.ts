// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-google-contatos
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { describe, expect, it, vi } from "vitest";
import { GoogleContactsClient } from "../src/client.js";
import { Auditoria } from "../src/escrita/auditoria.js";
import { GoogleContactsWriter } from "../src/escrita/contatos.js";
import { Previas } from "../src/escrita/previa.js";
import { createGoogleServer } from "../src/server.js";

const CFG = { clientId: "i", clientSecret: "s", refreshToken: "r", timeoutMs: 1000 };

const CONTATO = {
  resourceName: "people/c1",
  etag: "etag-1",
  names: [{ displayName: "Joao Inquilino AP12" }],
  phoneNumbers: [
    { value: "(19) 8888-0002", type: "mobile" },
    { value: "(19) 3333-0002", type: "home" },
  ],
  emailAddresses: [{ value: "antigo@exemplo.com.br" }],
};

function googleFetch(contato: Record<string, unknown> = CONTATO) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith("https://oauth2.googleapis.com/token")) {
      return new Response(JSON.stringify({ access_token: "at", expires_in: 3600 }));
    }
    if (init?.method === "PATCH" || init?.method === "POST") {
      const body = JSON.parse(String(init.body));
      const id = init.method === "POST" ? { resourceName: "people/c9" } : {};
      return new Response(JSON.stringify({ ...contato, ...body, ...id }));
    }
    return new Response(JSON.stringify(contato));
  });
}

function writer(fetch = googleFetch(), previas = new Previas()) {
  const linhas: Array<Record<string, unknown>> = [];
  const auditoria = new Auditoria(undefined, (l) => linhas.push(JSON.parse(l)));
  const w = new GoogleContactsWriter(new GoogleContactsClient(CFG, fetch), 1000, fetch, auditoria, previas);
  return { w, fetch, linhas, previas };
}
const eventos = (linhas: Array<Record<string, unknown>>) => linhas.map((l) => l.evento);

const PEDIDO = {
  id: "people/c1",
  nome: "João Inquilino",
  adicionarTelefones: ["(19) 98888-0002", "(19) 97777-0003"],
  removerTelefones: ["19 3333-0002"],
  adicionarEmails: ["Novo@Exemplo.com.br"],
};

describe("atualizar contato", () => {
  it("sem confirmação só lê e devolve a prévia", async () => {
    const { w, fetch, linhas } = writer();
    const r = (await w.atualizar(PEDIDO)) as Record<string, unknown>;
    expect(r).toMatchObject({
      acao: "previa",
      antes: { nome: "Joao Inquilino AP12", telefones: ["(19) 8888-0002", "(19) 3333-0002"] },
      depois: {
        nome: "João Inquilino",
        telefones: ["(19) 8888-0002", "+5519977770003"],
        emails: ["antigo@exemplo.com.br", "novo@exemplo.com.br"],
      },
      campos_alterados: ["names", "phoneNumbers", "emailAddresses"],
    });
    // O celular sem o nono dígito já é o mesmo número: não duplica.
    expect((r.avisos as string[]).join(" ")).toContain("já está no contato");
    expect(r.idPrevia).toMatch(/^\d+\.[A-Za-z0-9_-]{43}$/u);
    const metodos = fetch.mock.calls.filter(([u]) => !u.includes("oauth2")).map(([, i]) => i?.method);
    expect(metodos).toEqual(["GET"]);
    expect(eventos(linhas)).toEqual(["previa"]);
  });

  it("com o código da prévia grava por PATCH na rota fixa, com etag, e audita sem valores", async () => {
    const { w, fetch, linhas } = writer();
    const previa = (await w.atualizar(PEDIDO)) as { idPrevia: string };
    const r = (await w.atualizar({ ...PEDIDO, confirmar: true, idPrevia: previa.idPrevia })) as { acao: string };
    expect(r.acao).toBe("gravado");

    const patch = fetch.mock.calls.find(([, i]) => i?.method === "PATCH")!;
    const url = new URL(patch[0]);
    expect(url.origin + url.pathname).toBe("https://people.googleapis.com/v1/people/c1:updateContact");
    expect(url.searchParams.get("updatePersonFields")).toBe("names,phoneNumbers,emailAddresses");
    expect(patch[1]?.headers).toMatchObject({ Authorization: "Bearer at" });
    const body = JSON.parse(String(patch[1]?.body));
    expect(body.etag).toBe("etag-1");
    expect(body.names).toEqual([{ unstructuredName: "João Inquilino" }]);
    expect(body.phoneNumbers).toEqual([
      { value: "(19) 8888-0002", type: "mobile" },
      { value: "+5519977770003", type: "mobile" },
    ]);

    expect(eventos(linhas)).toEqual(["previa", "tentativa", "sucesso"]);
    expect(linhas[2]).toMatchObject({
      contato: "people/c1",
      metodo: "PATCH",
      campos: ["names", "phoneNumbers", "emailAddresses"],
    });
    const texto = JSON.stringify(linhas);
    expect(texto).not.toContain("João");
    expect(texto).not.toContain("97777");

    // A mesma prévia não vale duas vezes.
    await expect(w.atualizar({ ...PEDIDO, confirmar: true, idPrevia: previa.idPrevia })).rejects.toThrow(
      "já foi usada",
    );
  });

  it("recusa código errado ou contato alterado depois da prévia, sem gravar", async () => {
    const { w, fetch, linhas, previas } = writer();
    const previa = (await w.atualizar(PEDIDO)) as { idPrevia: string };
    await expect(
      w.atualizar({ ...PEDIDO, nome: "Outro Nome", confirmar: true, idPrevia: previa.idPrevia }),
    ).rejects.toThrow("não corresponde");
    await expect(w.atualizar({ ...PEDIDO, confirmar: true })).rejects.toThrow("idPrevia");
    expect(eventos(linhas)).toContain("recusada");

    // Mesmo pedido, mas o contato mudou no Google (outro etag) desde a prévia.
    const mudou = writer(googleFetch({ ...CONTATO, etag: "etag-2" }), previas);
    await expect(mudou.w.atualizar({ ...PEDIDO, confirmar: true, idPrevia: previa.idPrevia })).rejects.toThrow(
      "não corresponde",
    );
    for (const f of [fetch, mudou.fetch]) {
      expect(f.mock.calls.some(([, i]) => i?.method === "PATCH")).toBe(false);
    }
  });

  it("não grava quando nada muda e valida o id", async () => {
    const { w } = writer();
    expect(await w.atualizar({ id: "people/c1", adicionarTelefones: ["19 98888-0002"] })).toMatchObject({
      acao: "nada_a_gravar",
    });
    await expect(w.atualizar({ id: "people/../x", nome: "x" })).rejects.toThrow("inválido");
  });
});

describe("atualizar contato: só o pedido muda", () => {
  it("só o nome: corpo com etag e names, updatePersonFields=names, telefones e e-mails intactos", async () => {
    const { w, fetch } = writer();
    const pedido = { id: "people/c1", nome: "  João Inquilino  " };
    const previa = (await w.atualizar(pedido)) as { idPrevia: string; campos_alterados: string[]; depois: unknown };
    expect(previa.campos_alterados).toEqual(["names"]);
    expect(previa.depois).toMatchObject({
      telefones: ["(19) 8888-0002", "(19) 3333-0002"],
      emails: ["antigo@exemplo.com.br"],
    });
    await w.atualizar({ ...pedido, confirmar: true, idPrevia: previa.idPrevia });
    const patch = fetch.mock.calls.find(([, i]) => i?.method === "PATCH")!;
    expect(new URL(patch[0]).searchParams.get("updatePersonFields")).toBe("names");
    expect(JSON.parse(String(patch[1]?.body))).toEqual({
      etag: "etag-1",
      names: [{ unstructuredName: "João Inquilino" }],
    });
  });

  it("recusa nome vazio antes de ler ou gravar", async () => {
    const { w, fetch } = writer();
    await expect(w.atualizar({ id: "people/c1", nome: "   " })).rejects.toThrow("vazio");
    await expect(w.criar({ nome: " " })).rejects.toThrow("vazio");
    expect(
      fetch.mock.calls.some(
        ([, i]) => i?.method === "PATCH" || (i?.method === "POST" && !String(i?.body).includes("grant_type")),
      ),
    ).toBe(false);
  });

  function comResposta(status: number, corpo: string) {
    const base = googleFetch();
    return vi.fn(async (url: string, init?: RequestInit) =>
      init?.method === "PATCH" ? new Response(corpo, { status }) : base(url, init),
    );
  }
  const SO_NOME = { id: "people/c1", nome: "Novo Nome" };

  it("HTTP 403 explica o escopo de escrita e audita a falha", async () => {
    const { w, linhas } = writer(comResposta(403, "PERMISSION_DENIED"));
    const { idPrevia } = (await w.atualizar(SO_NOME)) as { idPrevia: string };
    await expect(w.atualizar({ ...SO_NOME, confirmar: true, idPrevia })).rejects.toThrow("--escrita");
    expect(linhas.at(-1)).toMatchObject({ evento: "falha", statusHttp: 403 });
  });

  it("HTTP 400 por etag pede nova prévia", async () => {
    const { w } = writer(comResposta(400, '{"error":{"message":"etag mismatch"}}'));
    const { idPrevia } = (await w.atualizar(SO_NOME)) as { idPrevia: string };
    await expect(w.atualizar({ ...SO_NOME, confirmar: true, idPrevia })).rejects.toThrow("gere a prévia de novo");
  });

  it("resposta 200 que não é JSON vira ApiError", async () => {
    const { w } = writer(comResposta(200, "<html>"));
    const { idPrevia } = (await w.atualizar(SO_NOME)) as { idPrevia: string };
    await expect(w.atualizar({ ...SO_NOME, confirmar: true, idPrevia })).rejects.toThrow("não é JSON");
  });
});

describe("criar contato", () => {
  it("prévia, depois POST em people:createContact com o código", async () => {
    const { w, fetch, linhas } = writer();
    const pedido = { nome: "Zé Novo", telefones: ["(19) 94444-0006"], emails: ["ze@exemplo.com.br"] };
    const previa = (await w.criar(pedido)) as { acao: string; idPrevia: string; possiveis_duplicados: unknown[] };
    expect(previa.acao).toBe("previa");
    // A prévia só lê (busca de duplicados por GET); nada é gravado.
    expect(fetch.mock.calls.every(([u, i]) => !i?.method || i.method === "GET" || u.includes("oauth2"))).toBe(true);
    expect(previa.possiveis_duplicados).toEqual([]);

    await w.criar({ ...pedido, confirmar: true, idPrevia: previa.idPrevia });
    const post = fetch.mock.calls.find(([, i]) => i?.method === "POST" && !String(i?.body).includes("grant_type"))!;
    expect(new URL(post[0]).pathname).toBe("/v1/people:createContact");
    expect(JSON.parse(String(post[1]?.body))).toEqual({
      names: [{ unstructuredName: "Zé Novo" }],
      phoneNumbers: [{ value: "+5519944440006", type: "mobile" }],
      emailAddresses: [{ value: "ze@exemplo.com.br" }],
    });
    expect(linhas.at(-1)).toMatchObject({
      evento: "sucesso",
      contato: "people/c9",
      ferramenta: "criar_contato_google",
    });
  });

  it("a prévia aponta contato que já tem o mesmo telefone ou e-mail", async () => {
    const existente = {
      resourceName: "people/c7",
      names: [{ displayName: "Zé Antigo" }],
      phoneNumbers: [{ value: "(19) 4444-0006" }], // sem o nono dígito: mesmo número
      emailAddresses: [{ value: "outro@exemplo.com.br" }],
    };
    const fetch = vi.fn(async (url: string) => {
      if (url.startsWith("https://oauth2.googleapis.com/token")) {
        return new Response(JSON.stringify({ access_token: "at", expires_in: 3600 }));
      }
      const q = new URL(url).searchParams.get("query");
      return new Response(JSON.stringify({ results: q ? [{ person: existente }, { person: CONTATO }] : [] }));
    });
    const { w } = writer(fetch);
    const previa = (await w.criar({ nome: "Zé Novo", telefones: ["(19) 94444-0006"] })) as {
      possiveis_duplicados: Array<{ id: string }>;
      proximo_passo: string;
    };
    expect(previa.possiveis_duplicados.map((d) => d.id)).toEqual(["people/c7"]);
    expect(previa.proximo_passo).toContain("atualizar_contato_google");
  });

  it("recusa telefone ou e-mail inválido", async () => {
    const { w } = writer();
    await expect(w.criar({ nome: "X", telefones: ["123"] })).rejects.toThrow("telefone");
    await expect(w.criar({ nome: "X", emails: ["sem-arroba"] })).rejects.toThrow("e-mail");
  });
});

describe("observação e marcador", () => {
  const GRUPOS = {
    contactGroups: [
      { resourceName: "contactGroups/myContacts", name: "myContacts", groupType: "SYSTEM_CONTACT_GROUP" },
      { resourceName: "contactGroups/abc", name: "ERP Exemplo", groupType: "USER_CONTACT_GROUP" },
    ],
  };
  const COM_EXTRAS = {
    ...CONTATO,
    biographies: [{ value: "Inquilino desde 2020", contentType: "TEXT_PLAIN" }],
    memberships: [
      { contactGroupMembership: { contactGroupResourceName: "contactGroups/myContacts" } },
      { domainMembership: { inViewerDomain: true } },
    ],
  };
  function comGrupos(contato: Record<string, unknown> = COM_EXTRAS) {
    const base = googleFetch(contato);
    return vi.fn(async (url: string, init?: RequestInit) =>
      new URL(url).pathname === "/v1/contactGroups" ? new Response(JSON.stringify(GRUPOS)) : base(url, init),
    );
  }

  it("criar: observação e marcador entram no corpo, com myContacts, e o marcador é procurado por GET", async () => {
    const { w, fetch, linhas } = writer(comGrupos());
    const pedido = { nome: "Zé Novo", observacao: " Cadastro no ERP, id 27 ", marcador: "erp exemplo" };
    const previa = (await w.criar(pedido)) as { novo_contato: Record<string, unknown>; idPrevia: string };
    expect(previa.novo_contato).toMatchObject({ observacao: "Cadastro no ERP, id 27", marcador: "erp exemplo" });
    const grupos = fetch.mock.calls.find(([u]) => new URL(u).pathname === "/v1/contactGroups")!;
    expect(grupos[1]?.method ?? "GET").toBe("GET");

    await w.criar({ ...pedido, confirmar: true, idPrevia: previa.idPrevia });
    const post = fetch.mock.calls.find(([, i]) => i?.method === "POST" && !String(i?.body).includes("grant_type"))!;
    expect(JSON.parse(String(post[1]?.body))).toEqual({
      names: [{ unstructuredName: "Zé Novo" }],
      biographies: [{ value: "Cadastro no ERP, id 27", contentType: "TEXT_PLAIN" }],
      memberships: [
        { contactGroupMembership: { contactGroupResourceName: "contactGroups/myContacts" } },
        { contactGroupMembership: { contactGroupResourceName: "contactGroups/abc" } },
      ],
    });
    expect(linhas.at(-1)).toMatchObject({ evento: "sucesso", campos: ["names", "biographies", "memberships"] });
    expect(JSON.stringify(linhas)).not.toContain("id 27");
  });

  it("criar: marcador inexistente ou só do sistema é recusado sem gravar", async () => {
    const { w, fetch } = writer(comGrupos());
    await expect(w.criar({ nome: "Zé", marcador: "Não Existe" })).rejects.toThrow("não existe");
    await expect(w.criar({ nome: "Zé", marcador: "myContacts" })).rejects.toThrow("não existe");
    await expect(w.criar({ nome: "Zé", observacao: "  " })).rejects.toThrow("vazia");
    expect(fetch.mock.calls.some(([, i]) => i?.method === "POST" && !String(i?.body).includes("grant_type"))).toBe(
      false,
    );
  });

  it("atualizar: acrescenta a observação no fim e o marcador às associações, sem tirar nada", async () => {
    const { w, fetch } = writer(comGrupos());
    const pedido = { id: "people/c1", acrescentarObservacao: "Nome antigo: Joao AP12", marcador: "ERP Exemplo" };
    const previa = (await w.atualizar(pedido)) as Record<string, unknown>;
    expect(previa).toMatchObject({
      campos_alterados: ["biographies", "memberships"],
      marcador_acrescentado: "ERP Exemplo",
      antes: { observacoes: "Inquilino desde 2020" },
      depois: { observacoes: "Inquilino desde 2020\nNome antigo: Joao AP12" },
    });
    await w.atualizar({ ...pedido, confirmar: true, idPrevia: previa.idPrevia as string });
    const patch = fetch.mock.calls.find(([, i]) => i?.method === "PATCH")!;
    expect(new URL(patch[0]).searchParams.get("updatePersonFields")).toBe("biographies,memberships");
    expect(JSON.parse(String(patch[1]?.body))).toEqual({
      etag: "etag-1",
      biographies: [{ value: "Inquilino desde 2020\nNome antigo: Joao AP12", contentType: "TEXT_PLAIN" }],
      memberships: [
        { contactGroupMembership: { contactGroupResourceName: "contactGroups/myContacts" } },
        { contactGroupMembership: { contactGroupResourceName: "contactGroups/abc" } },
      ],
    });
  });

  it("atualizar: observação repetida e marcador que o contato já tem não geram gravação", async () => {
    const jaTem = {
      ...COM_EXTRAS,
      memberships: [
        ...COM_EXTRAS.memberships,
        { contactGroupMembership: { contactGroupResourceName: "contactGroups/abc" } },
      ],
    };
    const { w } = writer(comGrupos(jaTem));
    const r = (await w.atualizar({
      id: "people/c1",
      acrescentarObservacao: "desde 2020",
      marcador: "ERP Exemplo",
    })) as {
      acao: string;
      avisos: string[];
    };
    expect(r.acao).toBe("nada_a_gravar");
    expect(r.avisos.join(" ")).toContain("já está no contato");
    expect(r.avisos.join(" ")).toContain("já tem o marcador");
  });

  it("atualizar: contato sem observação recebe só o texto novo", async () => {
    const { w } = writer(comGrupos(CONTATO));
    const r = (await w.atualizar({ id: "people/c1", acrescentarObservacao: "Id no ERP: 27" })) as Record<
      string,
      unknown
    >;
    expect(r).toMatchObject({ campos_alterados: ["biographies"], depois: { observacoes: "Id no ERP: 27" } });
  });
});

describe("servidor com e sem escrita", () => {
  async function ferramentas(escrita: boolean) {
    const server = createGoogleServer(
      { ...CFG, maxResponseChars: 60_000, maskSensitive: true, escrita },
      googleFetch(),
      new Auditoria(undefined, () => {}),
    );
    const client = new Client({ name: "teste", version: "0.0.0" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    return (await client.listTools()).tools;
  }

  it("sem GOOGLE_CONTATOS_ESCRITA não registra ferramentas de escrita", async () => {
    const tools = await ferramentas(false);
    expect(tools.map((t) => t.name)).not.toContain("atualizar_contato_google");
    expect(tools.every((t) => t.annotations?.readOnlyHint === true)).toBe(true);
    // Sem escrita, nenhuma descrição pode mandar o agente para uma ferramenta que não existe.
    expect(tools.some((t) => /atualizar_contato_google|criar_contato_google/u.test(t.description ?? ""))).toBe(false);
    expect(tools.find((t) => t.name === "comparar_contatos_erp_google")?.description).toContain(
      "\n\nNão grava nada: este servidor está em modo só leitura",
    );
  });

  it("com escrita, as ferramentas novas saem marcadas como não somente leitura", async () => {
    const tools = Object.fromEntries((await ferramentas(true)).map((t) => [t.name, t]));
    expect(Object.keys(tools)).toHaveLength(6);
    expect(tools.atualizar_contato_google.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    expect(tools.criar_contato_google.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(tools.listar_contatos_google.annotations?.readOnlyHint).toBe(true);
    expect(tools.comparar_contatos_erp_google.description).toContain("\n\nNão grava nada: corrija");
    expect(tools.comparar_contatos_erp_google.description).toContain("atualizar_contato_google");
  });
});

describe("prévia", () => {
  it("expira", () => {
    let agora = 1_700_000_000_000;
    const previas = new Previas(Buffer.alloc(32, 1), 60_000, () => agora);
    const { idPrevia } = previas.emitir("x", { a: 1 });
    agora += 61_000;
    expect(() => previas.consumir("x", { a: 1 }, idPrevia)).toThrow("expirou");
  });

  it("falha no arquivo de auditoria impede a gravação", async () => {
    const fetch = googleFetch();
    let chamadas = 0;
    const auditoria = new Auditoria(
      "/caminho/auditoria.jsonl",
      () => {},
      () => {
        if (chamadas++ > 0) throw new Error("disco cheio");
      },
    );
    const w = new GoogleContactsWriter(new GoogleContactsClient(CFG, fetch), 1000, fetch, auditoria);
    const { idPrevia } = (await w.criar({ nome: "Zé" })) as { idPrevia: string };
    await expect(w.criar({ nome: "Zé", confirmar: true, idPrevia })).rejects.toThrow("disco cheio");
    expect(fetch.mock.calls.some(([, i]) => i?.method === "POST" && !String(i?.body).includes("grant_type"))).toBe(
      false,
    );
  });
});
