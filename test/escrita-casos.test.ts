// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-google-contatos
import { describe, expect, it, vi } from "vitest";
import { GoogleContactsClient } from "../src/client.js";
import { Auditoria } from "../src/escrita/auditoria.js";
import { GoogleContactsWriter } from "../src/escrita/contatos.js";
import { Previas } from "../src/escrita/previa.js";

const CFG = { clientId: "i", clientSecret: "s", refreshToken: "r", timeoutMs: 1000 };

type Gravacao = (init: RequestInit) => Response | Promise<Response>;

/** fetch do Google: token, leitura do contato e uma resposta escolhida para a gravação. */
function googleFetch(contato: Record<string, unknown>, gravar: Gravacao) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith("https://oauth2.googleapis.com/token")) {
      return new Response(JSON.stringify({ access_token: "at", expires_in: 3600 }));
    }
    if (init?.method === "PATCH" || init?.method === "POST") return gravar(init);
    return new Response(JSON.stringify(contato));
  });
}

function writer(contato: Record<string, unknown>, gravar: Gravacao = () => new Response("{}")) {
  const linhas: Array<Record<string, unknown>> = [];
  const fetch = googleFetch(contato, gravar);
  const auditoria = new Auditoria(undefined, (l) => linhas.push(JSON.parse(l)));
  const w = new GoogleContactsWriter(new GoogleContactsClient(CFG, fetch), 1000, fetch, auditoria, new Previas());
  return { w, linhas };
}

const SIMPLES = { resourceName: "people/c1", etag: "e1", names: [{ displayName: "Ana" }] };

interface Previa {
  acao?: string;
  antes?: unknown;
  depois?: unknown;
  campos_alterados?: string[];
  avisos?: string[];
}

async function gravarCom(gravar: Gravacao) {
  const { w, linhas } = writer(SIMPLES, gravar);
  const pedido = { id: "people/c1", nome: "Ana Paula" };
  const previa = (await w.atualizar(pedido)) as { idPrevia: string };
  return { promessa: w.atualizar({ ...pedido, confirmar: true, idPrevia: previa.idPrevia }), linhas };
}

describe("gravação: respostas do Google", () => {
  it("falha de rede vira erro claro e fica na auditoria", async () => {
    const { promessa, linhas } = await gravarCom(() => {
      throw new TypeError("sem conexão");
    });
    await expect(promessa).rejects.toThrow("Falha de rede ao gravar no Google Contatos: sem conexão");
    expect(linhas.at(-1)).toMatchObject({ evento: "falha" });
  });

  it("HTTP 400 com etag pede nova prévia", async () => {
    const { promessa } = await gravarCom(() => new Response('{"error":"etag mismatch"}', { status: 400 }));
    await expect(promessa).rejects.toThrow(/mudou no Google depois da prévia/u);
  });

  it("HTTP 500 não traz dica", async () => {
    const { promessa } = await gravarCom(() => new Response("erro interno", { status: 500 }));
    await expect(promessa).rejects.toThrow("recusou a gravação (HTTP 500). Detalhe: erro interno");
  });

  it("corpo vazio vale como sucesso e corpo que não é JSON é recusado", async () => {
    const vazio = await gravarCom(() => new Response("  "));
    await expect(vazio.promessa).resolves.toMatchObject({ acao: "gravado" });
    const invalido = await gravarCom(() => new Response("<html>"));
    await expect(invalido.promessa).rejects.toThrow(/não é JSON/u);
  });
});

describe("atualizar: casos de borda da prévia", () => {
  it("contato sem nome, telefones ou e-mails aceita inclusões e avisa remoções que não existem", async () => {
    const { w } = writer({ resourceName: "people/c2", etag: "e2" });
    const r = (await w.atualizar({
      id: "people/c2",
      nome: "Carla",
      adicionarTelefones: ["8888-0002"],
      removerTelefones: ["texto sem número"],
      adicionarEmails: ["carla@exemplo.com.br"],
      removerEmails: ["velho@exemplo.com.br"],
    })) as Previa;
    expect(r.campos_alterados).toEqual(["names", "phoneNumbers", "emailAddresses"]);
    expect(r.depois).toMatchObject({ telefones: ["8888-0002"], emails: ["carla@exemplo.com.br"] });
    expect(r.avisos).toEqual([
      "Telefone a remover não está no contato: texto sem número",
      "E-mail a remover não está no contato: velho@exemplo.com.br",
    ]);
  });

  it("avisa telefone e e-mail repetidos e ignora entradas sem valor", async () => {
    const { w } = writer({
      resourceName: "people/c3",
      etag: "e3",
      names: [{ displayName: "Dora" }],
      phoneNumbers: [{ type: "home" }, { value: "(19) 98888-0002" }],
      emailAddresses: [{}, { value: "dora@exemplo.com.br" }],
    });
    const r = (await w.atualizar({
      id: "people/c3",
      nome: "Dora",
      adicionarTelefones: ["19 98888-0002"],
      adicionarEmails: ["DORA@exemplo.com.br"],
    })) as Previa;
    expect(r).toMatchObject({ acao: "nada_a_gravar" });
    expect(r.avisos).toEqual([
      "Telefone já está no contato: 19 98888-0002",
      "E-mail já está no contato: dora@exemplo.com.br",
    ]);
  });

  it("remove e-mail e telefone e mostra o resumo sem entradas vazias", async () => {
    const { w } = writer({
      resourceName: "people/c4",
      etag: "e4",
      names: [{ unstructuredName: "Eva" }],
      phoneNumbers: [{ type: "home" }, { value: "(19) 98888-0002" }],
      emailAddresses: [{}, { value: "eva@exemplo.com.br" }],
    });
    const r = (await w.atualizar({
      id: "people/c4",
      removerTelefones: ["(19) 98888-0002"],
      removerEmails: ["eva@exemplo.com.br"],
    })) as Previa;
    expect(r.antes).toEqual({ nome: "Eva", telefones: ["(19) 98888-0002"], emails: ["eva@exemplo.com.br"] });
    expect(r.depois).toMatchObject({ telefones: [], emails: [] });
  });

  it("recusa e-mail sem arroba ao criar", async () => {
    const { w } = writer(SIMPLES);
    await expect(w.criar({ nome: "Fabi", emails: ["sem-arroba"] })).rejects.toThrow(
      '"sem-arroba" não parece um e-mail.',
    );
  });
});
