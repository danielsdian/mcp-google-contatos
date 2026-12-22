// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-google-contatos
/**
 * Escrita no Google Contatos: criar um contato e atualizar nome, telefones e e-mails
 * de um contato existente, acrescentando observação e marcador (decisão do mantenedor,
 * 17/12/2026: observação e marcador só se acrescentam, nunca se apagam). Desligada por padrão (GOOGLE_CONTATOS_ESCRITA=true liga) e
 * exige um refresh token com o escopo .../auth/contacts.
 *
 * Segue o modelo de escrita do repositório (regra 1 do AGENTS.md da raiz):
 * - Só duas rotas, fixas: people:createContact (POST) e people/{id}:updateContact
 *   (PATCH). Não há exclusão de contatos.
 * - Toda gravação acontece em duas chamadas. A primeira, sem `confirmar`, só lê e
 *   devolve a prévia (antes e depois) e um idPrevia assinado (previa.ts). A segunda grava
 *   só com confirmar=true e esse idPrevia, e ele deixa de valer se o contato mudou no
 *   Google (etag), se o pedido for diferente, se expirou ou se já foi usado.
 * - Cada prévia, tentativa e resultado vai para a auditoria (auditoria.ts) com o id do
 *   contato, os nomes dos campos e um hash do corpo, sem os valores.
 */

import { ApiError, defaultFetch, type FetchLike } from "@mcp-imobiliarias/core/http.js";
import { type GoogleContactsClient, PEOPLE_BASE_URL, RESOURCE_NAME, simplificarContato } from "../client.js";
import { normalizarEmail } from "../comparacao.js";
import { mesmoTelefone, normalizarTelefone } from "../telefone.js";
import { Auditoria } from "./auditoria.js";
import { hashConteudo, Previas } from "./previa.js";

const SERVICE = "O Google Contatos";
/** Campos que a escrita pode alterar (updatePersonFields). */
export type CampoEditavel = "names" | "phoneNumbers" | "emailAddresses" | "biographies" | "memberships";

interface Telefone {
  value?: string;
  type?: string;
  [k: string]: unknown;
}
interface Email {
  value?: string;
  type?: string;
  [k: string]: unknown;
}
interface Biografia {
  value?: string;
  contentType?: string;
  [k: string]: unknown;
}
interface Associacao {
  contactGroupMembership?: { contactGroupResourceName?: string; [k: string]: unknown };
  [k: string]: unknown;
}
interface PessoaEditavel {
  resourceName?: string;
  etag?: string;
  names?: Array<{ displayName?: string; unstructuredName?: string; [k: string]: unknown }>;
  phoneNumbers?: Telefone[];
  emailAddresses?: Email[];
  biographies?: Biografia[];
  memberships?: Associacao[];
}

export interface PedidoAtualizacao {
  id: string;
  nome?: string;
  adicionarTelefones?: string[];
  removerTelefones?: string[];
  adicionarEmails?: string[];
  removerEmails?: string[];
  acrescentarObservacao?: string;
  marcador?: string;
  confirmar?: boolean;
  idPrevia?: string;
}

export interface PedidoCriacao {
  nome: string;
  telefones?: string[];
  emails?: string[];
  observacao?: string;
  marcador?: string;
  confirmar?: boolean;
  idPrevia?: string;
}

const PROXIMO_PASSO =
  "Mostre a prévia ao usuário. Só se ele aprovar explicitamente, chame a mesma ferramenta com os mesmos argumentos, " +
  "confirmar=true e o idPrevia acima. Se ele pedir mudanças, gere uma nova prévia.";

function telefoneParaGravar(texto: string): string {
  const n = normalizarTelefone(texto);
  if (!n) throw new ApiError(`"${texto}" não parece um telefone.`);
  return n.e164 ?? texto.trim();
}

/** Nome sem espaços nas pontas; vazio é recusado antes de montar o corpo. */
function nomeParaGravar(nome: string): string {
  const n = nome.trim();
  if (!n) throw new ApiError("O nome do contato não pode ficar vazio.");
  return n;
}

function emailParaGravar(texto: string): string {
  const e = normalizarEmail(texto);
  const partes = e.split("@");
  const local = partes[0] ?? "";
  const dominio = partes[1] ?? "";
  const ponto = dominio.indexOf(".");
  if (partes.length !== 2 || !local || ponto <= 0 || ponto >= dominio.length - 1 || /\s/.test(e)) {
    throw new ApiError(`"${texto}" não parece um e-mail.`);
  }
  return e;
}

/** Observação sem espaços nas pontas; vazia é recusada. */
function observacaoParaGravar(texto: string): string {
  const t = texto.trim();
  if (!t) throw new ApiError("A observação não pode ficar vazia.");
  return t;
}

/** Grupo do sistema que faz o contato aparecer em "Contatos"; vai junto do marcador na criação. */
const MEUS_CONTATOS = "contactGroups/myContacts";
const associacao = (grupo: string): Associacao => ({ contactGroupMembership: { contactGroupResourceName: grupo } });
const grupoDe = (a: Associacao) => a.contactGroupMembership?.contactGroupResourceName;

/** Buscas por telefone ou e-mail na prévia de criação: no máximo estas, para não pesar na cota da People API. */
const MAX_BUSCAS_DUPLICADOS = 6;
/** Campos devolvidos pelo Google depois de gravar. */
const CAMPOS_RESPOSTA = "names,phoneNumbers,emailAddresses,biographies";

const resumo = (p: PessoaEditavel) => ({
  nome: p.names?.[0]?.displayName ?? p.names?.[0]?.unstructuredName,
  telefones: (p.phoneNumbers ?? []).map((t) => t.value).filter(Boolean),
  emails: (p.emailAddresses ?? []).map((e) => e.value).filter(Boolean),
  observacoes: p.biographies?.[0]?.value || undefined,
});

export class GoogleContactsWriter {
  constructor(
    private readonly client: GoogleContactsClient,
    private readonly timeoutMs: number,
    private readonly fetchImpl: FetchLike = defaultFetch,
    private readonly auditoria: Auditoria = new Auditoria(),
    private readonly previas: Previas = new Previas(),
  ) {}

  /** Resource name do marcador pedido; recusa se ele não existir (o conector não cria marcadores). */
  private async grupoDoMarcador(nome: string): Promise<string> {
    const n = nome.trim();
    if (!n) throw new ApiError("O nome do marcador não pode ficar vazio.");
    const grupo = await this.client.marcadorPorNome(n);
    if (!grupo) {
      throw new ApiError(
        `O marcador "${n}" não existe nesta agenda. Crie-o no Google Contatos e gere a prévia de novo.`,
      );
    }
    return grupo;
  }

  private async enviar(method: "POST" | "PATCH", url: string, body: unknown): Promise<unknown> {
    const headers = {
      ...(await this.client.autorizacao()),
      Accept: "application/json",
      "Content-Type": "application/json",
    };
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method,
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      throw new ApiError(`Falha de rede ao gravar no Google Contatos: ${(err as Error).message}`);
    }
    const texto = await response.text();
    if (!response.ok) {
      const dica =
        response.status === 403
          ? " O refresh token precisa do escopo de escrita: gere outro com `npm run google:auth -- --escrita`."
          : response.status === 400 && texto.includes("etag")
            ? " O contato mudou no Google depois da prévia: gere a prévia de novo."
            : "";
      throw new ApiError(
        `${SERVICE} recusou a gravação (HTTP ${response.status}).${dica} Detalhe: ${texto.slice(0, 300)}`,
        response.status,
      );
    }
    if (!texto.trim()) return {};
    try {
      return JSON.parse(texto);
    } catch {
      throw new ApiError(`${SERVICE} devolveu uma resposta que não é JSON (HTTP ${response.status}).`, response.status);
    }
  }

  /** Confere a prévia, registra a tentativa, envia e registra o resultado. */
  private async gravar(
    ferramenta: string,
    metodo: "POST" | "PATCH",
    url: string,
    rota: string,
    contato: string | undefined,
    campos: string[],
    conteudo: unknown,
    corpo: unknown,
    idPrevia: string | undefined,
  ): Promise<unknown> {
    const base = {
      ferramenta,
      metodo,
      rota,
      contato,
      campos,
      previa: idPrevia?.slice(-8),
      hashCorpo: hashConteudo(corpo).slice(0, 16),
    };
    try {
      this.previas.consumir(ferramenta, conteudo, idPrevia, contato ?? "");
    } catch (err) {
      this.auditoria.registrar({ ...base, evento: "recusada", motivo: (err as Error).message.slice(0, 120) });
      throw err;
    }
    this.auditoria.registrar({ ...base, evento: "tentativa" });
    try {
      const r = await this.enviar(metodo, url, corpo);
      this.auditoria.registrar({ ...base, evento: "sucesso", contato: contato ?? (r as PessoaEditavel).resourceName });
      return r;
    } catch (err) {
      this.auditoria.registrar({ ...base, evento: "falha", statusHttp: (err as ApiError).status });
      throw err;
    }
  }

  async atualizar(p: PedidoAtualizacao): Promise<unknown> {
    if (!RESOURCE_NAME.test(p.id)) throw new ApiError(`Id inválido: "${p.id}". Use o valor "people/..." da busca.`);
    const atual = (await this.client.contatoParaEdicao(p.id)) as PessoaEditavel;
    const avisos: string[] = [];
    const campos: CampoEditavel[] = [];
    const corpo: PessoaEditavel = { etag: atual.etag };

    const nome = p.nome === undefined ? undefined : nomeParaGravar(p.nome);
    // Só os campos pedidos entram no corpo e em updatePersonFields: o resto do contato fica intacto.
    if (nome !== undefined && nome !== (atual.names?.[0]?.displayName ?? "")) {
      corpo.names = [{ unstructuredName: nome }];
      campos.push("names");
    }

    if (p.adicionarTelefones?.length || p.removerTelefones?.length) {
      const remover = (p.removerTelefones ?? []).map((t) => normalizarTelefone(t) ?? { chave: t, semDdd: false });
      const atuais = atual.phoneNumbers ?? [];
      const mantidos = atuais.filter((t) => {
        const n = normalizarTelefone(t.value ?? "");
        return !(n && remover.some((r) => mesmoTelefone(r, n)));
      });
      for (const [i, r] of remover.entries()) {
        if (
          !atuais.some((t) => {
            const n = normalizarTelefone(t.value ?? "");
            return n && mesmoTelefone(n, r);
          })
        ) {
          avisos.push(`Telefone a remover não está no contato: ${p.removerTelefones![i]}`);
        }
      }
      const novos: Telefone[] = [];
      for (const texto of p.adicionarTelefones ?? []) {
        const valor = telefoneParaGravar(texto);
        const n = normalizarTelefone(valor)!;
        const jaTem = [...mantidos, ...novos].some((t) => {
          const m = normalizarTelefone(t.value ?? "");
          return m && mesmoTelefone(m, n);
        });
        if (jaTem) avisos.push(`Telefone já está no contato: ${texto}`);
        else novos.push({ value: valor, type: "mobile" });
      }
      if (novos.length || mantidos.length !== atuais.length) {
        corpo.phoneNumbers = [...mantidos, ...novos];
        campos.push("phoneNumbers");
      }
    }

    if (p.adicionarEmails?.length || p.removerEmails?.length) {
      const remover = (p.removerEmails ?? []).map(normalizarEmail);
      const atuais = atual.emailAddresses ?? [];
      const mantidos = atuais.filter((e) => !remover.includes(normalizarEmail(e.value ?? "")));
      for (const r of remover) {
        if (!atuais.some((e) => normalizarEmail(e.value ?? "") === r))
          avisos.push(`E-mail a remover não está no contato: ${r}`);
      }
      const novos: Email[] = [];
      for (const texto of p.adicionarEmails ?? []) {
        const valor = emailParaGravar(texto);
        if ([...mantidos, ...novos].some((e) => normalizarEmail(e.value ?? "") === valor))
          avisos.push(`E-mail já está no contato: ${valor}`);
        else novos.push({ value: valor });
      }
      if (novos.length || mantidos.length !== atuais.length) {
        corpo.emailAddresses = [...mantidos, ...novos];
        campos.push("emailAddresses");
      }
    }

    if (p.acrescentarObservacao !== undefined) {
      const texto = observacaoParaGravar(p.acrescentarObservacao);
      const [primeira, ...outras] = atual.biographies ?? [];
      const existente = primeira?.value ?? "";
      if (existente.includes(texto)) avisos.push("A observação já está no contato.");
      else {
        // Só acrescenta: o texto que já está no contato fica antes do novo.
        const valor = existente ? `${existente}\n${texto}` : texto;
        corpo.biographies = [{ ...primeira, value: valor, contentType: "TEXT_PLAIN" }, ...outras];
        campos.push("biographies");
      }
    }

    let marcadorNovo: string | undefined;
    if (p.marcador !== undefined) {
      const grupo = await this.grupoDoMarcador(p.marcador);
      // Só acrescenta: as associações atuais do contato vão inteiras no corpo, mais o marcador.
      const atuais = (atual.memberships ?? []).filter((a) => grupoDe(a));
      if (atuais.some((a) => grupoDe(a) === grupo)) avisos.push(`O contato já tem o marcador "${p.marcador.trim()}".`);
      else {
        corpo.memberships = [...atuais, associacao(grupo)];
        campos.push("memberships");
        marcadorNovo = p.marcador.trim();
      }
    }

    if (campos.length === 0) return { acao: "nada_a_gravar", id: p.id, avisos };

    const depois = resumo({ ...atual, ...corpo });
    const ferramenta = "atualizar_contato_google";
    const conteudo = { id: p.id, corpo };
    const rota = "people/{id}:updateContact";

    if (p.confirmar !== true) {
      const { idPrevia, expiraEm } = this.previas.emitir(ferramenta, conteudo, p.id);
      this.auditoria.registrar({
        evento: "previa",
        ferramenta,
        metodo: "PATCH",
        rota,
        contato: p.id,
        campos,
        previa: idPrevia.slice(-8),
      });
      return {
        acao: "previa",
        id: p.id,
        antes: resumo(atual),
        depois,
        campos_alterados: campos,
        ...(marcadorNovo ? { marcador_acrescentado: marcadorNovo } : {}),
        avisos,
        idPrevia,
        expiraEm,
        proximo_passo: PROXIMO_PASSO,
      };
    }

    const url = `${PEOPLE_BASE_URL}/${p.id}:updateContact?updatePersonFields=${campos.join(",")}&personFields=${CAMPOS_RESPOSTA}`;
    const gravado = await this.gravar(ferramenta, "PATCH", url, rota, p.id, campos, conteudo, corpo, p.idPrevia);
    return { acao: "gravado", contato: simplificarContato(gravado), avisos };
  }

  /**
   * Contatos que já têm algum dos telefones ou e-mails do novo contato (busca do Google conferida pela
   * normalização). Só leitura; a busca do Google pode levar alguns minutos para ver contatos recém-gravados.
   */
  private async possiveisDuplicados(telefones: string[], emails: string[]): Promise<Record<string, unknown>[]> {
    const termos = [...telefones, ...emails].slice(0, MAX_BUSCAS_DUPLICADOS);
    const alvoTel = telefones.map((t) => normalizarTelefone(t)).filter((t) => t !== undefined);
    const achados = new Map<string, Record<string, unknown>>();
    for (const termo of termos) {
      const r = (await this.client.buscar(termo, 10)) as { results?: Array<{ person?: PessoaEditavel }> };
      for (const { person } of r.results ?? []) {
        if (!person?.resourceName || achados.has(person.resourceName)) continue;
        const mesmoTel = (person.phoneNumbers ?? []).some((t) => {
          const n = normalizarTelefone(t.value ?? "");
          return n !== undefined && alvoTel.some((a) => mesmoTelefone(a, n));
        });
        const mesmoEmail = (person.emailAddresses ?? []).some((e) => emails.includes(normalizarEmail(e.value ?? "")));
        if (mesmoTel || mesmoEmail) achados.set(person.resourceName, { id: person.resourceName, ...resumo(person) });
      }
    }
    return [...achados.values()];
  }

  async criar(p: PedidoCriacao): Promise<unknown> {
    const nome = nomeParaGravar(p.nome);
    const corpo: PessoaEditavel = { names: [{ unstructuredName: nome }] };
    const telefones = [...new Set((p.telefones ?? []).map(telefoneParaGravar))];
    const emails = [...new Set((p.emails ?? []).map(emailParaGravar))];
    if (telefones.length) corpo.phoneNumbers = telefones.map((value) => ({ value, type: "mobile" }));
    if (emails.length) corpo.emailAddresses = emails.map((value) => ({ value }));
    const observacao = p.observacao === undefined ? undefined : observacaoParaGravar(p.observacao);
    if (observacao) corpo.biographies = [{ value: observacao, contentType: "TEXT_PLAIN" }];
    const marcador = p.marcador?.trim();
    if (p.marcador !== undefined) {
      corpo.memberships = [associacao(MEUS_CONTATOS), associacao(await this.grupoDoMarcador(p.marcador))];
    }

    const ferramenta = "criar_contato_google";
    const rota = "people:createContact";
    const campos = Object.keys(corpo);
    if (p.confirmar !== true) {
      const duplicados = await this.possiveisDuplicados(telefones, emails);
      const { idPrevia, expiraEm } = this.previas.emitir(ferramenta, corpo);
      this.auditoria.registrar({
        evento: "previa",
        ferramenta,
        metodo: "POST",
        rota,
        campos,
        previa: idPrevia.slice(-8),
      });
      return {
        acao: "previa",
        novo_contato: { nome, telefones, emails, observacao, marcador },
        possiveis_duplicados: duplicados,
        idPrevia,
        expiraEm,
        proximo_passo: duplicados.length
          ? "Já há contato com este telefone ou e-mail: mostre-o ao usuário e prefira atualizar_contato_google. " +
            `Só crie outro se ele pedir. ${PROXIMO_PASSO}`
          : PROXIMO_PASSO,
      };
    }
    const url = `${PEOPLE_BASE_URL}/people:createContact?personFields=${CAMPOS_RESPOSTA}`;
    const gravado = await this.gravar(ferramenta, "POST", url, rota, undefined, campos, corpo, corpo, p.idPrevia);
    return { acao: "gravado", contato: simplificarContato(gravado) };
  }
}
