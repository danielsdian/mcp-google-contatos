// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-google-contatos
/**
 * Comparação entre pessoas do ERP (enviadas pelo Claude, que as leu no conector do ERP)
 * e a agenda do Google. Os conectores não se conhecem: quem cruza os sistemas é o
 * Claude, e este módulo só faz a parte pesada (casar telefones e e-mails em milhares
 * de contatos) sem nada gravar.
 */

import { mesmoTelefone, normalizarTelefone, separarTelefones, type TelefoneNormalizado } from "./telefone.js";

export interface PessoaErp {
  id?: string | number;
  nome: string;
  telefones?: string[];
  emails?: string[];
}

interface PersonLike {
  resourceName?: string;
  names?: Array<{ displayName?: string }>;
  phoneNumbers?: Array<{ value?: string }>;
  emailAddresses?: Array<{ value?: string }>;
}

interface Telefone extends TelefoneNormalizado {
  original: string;
}

interface ContatoIndexado {
  id: string;
  nome: string;
  telefones: Telefone[];
  emails: string[];
}

export type Situacao = "igual" | "divergente" | "ausente_no_google";

export interface ItemComparacao {
  erp: { id?: string | number; nome: string };
  situacao: Situacao;
  encontrado_por?: Array<"telefone" | "email" | "nome">;
  google?: { id: string; nome: string; telefones: string[]; emails: string[] };
  outros_contatos_google?: Array<{ id: string; nome: string }>;
  nome_diferente?: { erp: string; google: string };
  telefones_faltando_no_google?: string[];
  emails_faltando_no_google?: string[];
  telefones_so_no_google?: string[];
  emails_so_no_google?: string[];
  avisos?: string[];
}

export interface ResultadoComparacao {
  resumo: {
    pessoas_erp: number;
    iguais: number;
    divergentes: number;
    ausentes_no_google: number;
    contatos_google_lidos: number;
    agenda_lida_inteira: boolean;
  };
  itens: ItemComparacao[];
}

export function normalizarNome(nome: string): string {
  return nome
    .normalize("NFD")
    .replaceAll(/[\u0300-\u036f]/gu, "")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, " ")
    .trim();
}

export function normalizarEmail(email: string): string {
  return email.trim().toLowerCase();
}

function telefonesDe(textos: string[]): Telefone[] {
  const out: Telefone[] = [];
  for (const texto of textos) {
    for (const parte of separarTelefones(texto)) {
      const n = normalizarTelefone(parte);
      if (n && !out.some((t) => mesmoTelefone(t, n))) out.push({ ...n, original: parte });
    }
  }
  return out;
}

const exibir = (t: Telefone) => t.e164 ?? t.original;

function indexar(raw: PersonLike): ContatoIndexado | undefined {
  if (!raw.resourceName) return undefined;
  return {
    id: raw.resourceName,
    nome: raw.names?.[0]?.displayName ?? "",
    telefones: telefonesDe((raw.phoneNumbers ?? []).map((p) => p.value ?? "")),
    emails: [...new Set((raw.emailAddresses ?? []).map((e) => normalizarEmail(e.value ?? "")).filter(Boolean))],
  };
}

function adicionar(mapa: Map<string, ContatoIndexado[]>, chave: string, contato: ContatoIndexado) {
  const lista = mapa.get(chave);
  if (!lista) mapa.set(chave, [contato]);
  else if (!lista.includes(contato)) lista.push(contato);
}

type Via = "telefone" | "email" | "nome";

interface Indice {
  porFinal8: Map<string, ContatoIndexado[]>;
  porEmail: Map<string, ContatoIndexado[]>;
  porNome: Map<string, ContatoIndexado[]>;
}

function montarIndice(contatos: ContatoIndexado[]): Indice {
  const indice: Indice = { porFinal8: new Map(), porEmail: new Map(), porNome: new Map() };
  for (const c of contatos) {
    for (const t of c.telefones) adicionar(indice.porFinal8, t.chave.slice(-8), c);
    for (const e of c.emails) adicionar(indice.porEmail, e, c);
    const nome = normalizarNome(c.nome);
    if (nome) adicionar(indice.porNome, nome, c);
  }
  return indice;
}

/** Contatos que batem com a pessoa, o mais parecido primeiro, por onde foram achados e os avisos. */
function buscarCandidatos(indice: Indice, nomeErp: string, telefones: Telefone[], emails: string[]) {
  // Pontua os candidatos: cada telefone ou e-mail em comum vale 1.
  const pontos = new Map<ContatoIndexado, number>();
  const via = new Set<Via>();
  const pontuar = (c: ContatoIndexado, origem: Via) => {
    pontos.set(c, (pontos.get(c) ?? 0) + 1);
    via.add(origem);
  };
  for (const t of telefones) {
    // Sem DDD, vale qualquer contato com os mesmos 8 últimos dígitos; com DDD, a chave
    // completa ou um número do Google que também esteja sem DDD.
    const mesmoFinal = indice.porFinal8.get(t.chave.slice(-8)) ?? [];
    for (const c of mesmoFinal) {
      if (c.telefones.some((ct) => mesmoTelefone(ct, t))) pontuar(c, "telefone");
    }
  }
  for (const e of emails) {
    for (const c of indice.porEmail.get(e) ?? []) pontuar(c, "email");
  }
  const avisos: string[] = [];
  if (pontos.size === 0) {
    const mesmoNome = indice.porNome.get(normalizarNome(nomeErp)) ?? [];
    for (const c of mesmoNome) pontos.set(c, 0);
    if (mesmoNome.length > 0) {
      via.add("nome");
      avisos.push("Achado só pelo nome, sem telefone ou e-mail em comum: confirme se é a mesma pessoa.");
    }
  }
  if (pontos.size > 1) avisos.push("Mais de um contato no Google bate com esta pessoa: pode haver duplicados.");
  const contatos = [...pontos.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  return { contatos, via: [...via], avisos };
}

/** Compara uma pessoa do ERP com o que há dela na agenda. */
function compararPessoa(indice: Indice, pessoa: PessoaErp): ItemComparacao {
  const telefones = telefonesDe(pessoa.telefones ?? []);
  const emails = [...new Set((pessoa.emails ?? []).map(normalizarEmail).filter((e) => e.includes("@")))];
  const { contatos, via, avisos } = buscarCandidatos(indice, pessoa.nome, telefones, emails);
  const erp = { id: pessoa.id, nome: pessoa.nome };
  const [g, ...outros] = contatos;
  if (!g) {
    return {
      erp,
      situacao: "ausente_no_google",
      telefones_faltando_no_google: telefones.map(exibir),
      emails_faltando_no_google: emails,
    };
  }

  const telefonesFaltando = telefones.filter((t) => !g.telefones.some((gt) => mesmoTelefone(gt, t))).map(exibir);
  const emailsFaltando = emails.filter((e) => !g.emails.includes(e));
  const item: ItemComparacao = {
    erp,
    situacao: "igual",
    encontrado_por: via,
    google: { id: g.id, nome: g.nome, telefones: g.telefones.map(exibir), emails: g.emails },
    outros_contatos_google: outros.map((c) => ({ id: c.id, nome: c.nome })),
    telefones_faltando_no_google: telefonesFaltando,
    emails_faltando_no_google: emailsFaltando,
    telefones_so_no_google: g.telefones.filter((gt) => !telefones.some((t) => mesmoTelefone(gt, t))).map(exibir),
    emails_so_no_google: g.emails.filter((e) => !emails.includes(e)),
    avisos,
  };
  if (normalizarNome(g.nome) !== normalizarNome(pessoa.nome))
    item.nome_diferente = { erp: pessoa.nome, google: g.nome };

  const divergente = [
    item.nome_diferente !== undefined,
    telefonesFaltando.length > 0,
    emailsFaltando.length > 0,
    outros.length > 0,
    via.includes("nome"),
  ].includes(true);
  if (divergente) item.situacao = "divergente";
  return item;
}

const CONTADOR = { igual: "iguais", divergente: "divergentes", ausente_no_google: "ausentes_no_google" } as const;

/** Compara cada pessoa do ERP com a agenda do Google. Não grava nada em lugar nenhum. */
export function compararComErp(
  pessoas: PessoaErp[],
  agenda: unknown[],
  opcoes: { incluirIguais?: boolean; agendaLidaInteira?: boolean } = {},
): ResultadoComparacao {
  const contatos = agenda.map((p) => indexar(p as PersonLike)).filter((c): c is ContatoIndexado => !!c);
  const indice = montarIndice(contatos);
  const itens: ItemComparacao[] = [];
  const resumo = { pessoas_erp: pessoas.length, iguais: 0, divergentes: 0, ausentes_no_google: 0 };

  for (const pessoa of pessoas) {
    const item = compararPessoa(indice, pessoa);
    resumo[CONTADOR[item.situacao]]++;
    if (item.situacao !== "igual" || opcoes.incluirIguais) itens.push(item);
  }

  return {
    resumo: {
      ...resumo,
      contatos_google_lidos: contatos.length,
      agenda_lida_inteira: opcoes.agendaLidaInteira ?? true,
    },
    itens,
  };
}
