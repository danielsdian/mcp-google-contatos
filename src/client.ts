// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-google-contatos
/**
 * Cliente de leitura do Google Contatos (People API). Basta o escopo
 * https://www.googleapis.com/auth/contacts.readonly; a escrita opcional fica em
 * escrita.ts e exige o escopo .../auth/contacts.
 *
 * Autenticação: refresh token OAuth da conta Google, obtido uma vez com
 * `npm run google:auth`. O access token fica só em memória.
 *
 * Os dados são lidos só com GET (getJson do núcleo). O único POST é a troca do
 * refresh token por um access token, numa URL fixa do OAuth do Google.
 */

import { ApiError, buildQuery, defaultFetch, type FetchLike, getJson } from "@mcp-imobiliarias/core/http.js";
import type { GoogleConfig } from "./config.js";

export const GOOGLE_SCOPE = "https://www.googleapis.com/auth/contacts.readonly";
/** Escopo de leitura e escrita, pedido só quando a escrita está ligada (GOOGLE_CONTATOS_ESCRITA). */
export const GOOGLE_SCOPE_ESCRITA = "https://www.googleapis.com/auth/contacts";
export const PEOPLE_BASE_URL = "https://people.googleapis.com/v1";
/** Formato do resourceName de um contato: validado antes de entrar no caminho da URL. */
export const RESOURCE_NAME = /^people\/[A-Za-z0-9_-]{1,128}$/u;
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const PEOPLE_URL = PEOPLE_BASE_URL;
const SERVICE = "O Google Contatos";

export const PERSON_FIELDS = [
  "names",
  "emailAddresses",
  "phoneNumbers",
  "organizations",
  "addresses",
  "biographies",
  "birthdays",
  "memberships",
  "userDefined",
  "urls",
  "metadata",
].join(",");

export class GoogleContactsClient {
  private accessToken?: string;
  private expiresAt = 0;
  private warmedUp = false;

  constructor(
    private readonly config: GoogleConfig & { timeoutMs: number },
    private readonly fetchImpl: FetchLike = defaultFetch,
    private readonly now: () => number = Date.now,
  ) {}

  /** Header de autorização com um access token válido (usado também pela escrita). */
  async autorizacao(): Promise<Record<string, string>> {
    return { Authorization: `Bearer ${await this.token()}` };
  }

  /** Troca o refresh token por um access token (POST numa URL fixa do OAuth do Google). */
  private async token(): Promise<string> {
    if (this.accessToken && this.now() < this.expiresAt - 60_000) return this.accessToken;

    let response: Response;
    try {
      response = await this.fetchImpl(TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: this.config.clientId,
          client_secret: this.config.clientSecret,
          refresh_token: this.config.refreshToken,
          grant_type: "refresh_token",
        }).toString(),
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
    } catch (err) {
      throw new ApiError(`Falha ao autenticar no Google: ${(err as Error).message}`);
    }
    const data = (await response.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
    };
    if (!response.ok || !data.access_token) {
      throw new ApiError(
        `O Google recusou o refresh token (${data.error ?? `HTTP ${response.status}`}). ` +
          "Gere um novo com `npm run google:auth`.",
        response.status,
      );
    }
    this.accessToken = data.access_token;
    this.expiresAt = this.now() + (data.expires_in ?? 3600) * 1000;
    return this.accessToken;
  }

  private async get(path: string, params: Record<string, string | number | undefined>): Promise<unknown> {
    const token = await this.token();
    return getJson(
      `${PEOPLE_URL}${path}${buildQuery(params)}`,
      { Authorization: `Bearer ${token}` },
      { service: SERVICE, timeoutMs: this.config.timeoutMs, fetchImpl: this.fetchImpl },
    );
  }

  /** Busca por nome, telefone, e-mail ou empresa. */
  async buscar(query: string, pageSize = 20): Promise<unknown> {
    // A People API exige uma busca vazia de "aquecimento" antes da primeira busca real.
    if (!this.warmedUp) {
      await this.get("/people:searchContacts", { query: "", readMask: "names" });
      this.warmedUp = true;
    }
    return this.get("/people:searchContacts", { query, readMask: PERSON_FIELDS, pageSize });
  }

  listar(pageSize = 100, pageToken?: string): Promise<unknown> {
    return this.get("/people/me/connections", {
      personFields: PERSON_FIELDS,
      pageSize,
      pageToken,
      sortOrder: "LAST_MODIFIED_DESCENDING",
    });
  }

  /**
   * Lê a agenda inteira (só nomes, telefones e e-mails), página a página, até maxPaginas
   * de 1000 contatos. Usado na comparação com o ERP; nada é guardado depois da chamada.
   */
  async listarTodos(maxPaginas = 20): Promise<{ contatos: unknown[]; completa: boolean }> {
    const contatos: unknown[] = [];
    let pageToken: string | undefined;
    for (let pagina = 0; pagina < maxPaginas; pagina++) {
      const r = (await this.get("/people/me/connections", {
        personFields: "names,phoneNumbers,emailAddresses",
        pageSize: 1000,
        pageToken,
      })) as { connections?: unknown[]; nextPageToken?: string };
      contatos.push(...(r.connections ?? []));
      pageToken = r.nextPageToken;
      if (!pageToken) return { contatos, completa: true };
    }
    return { contatos, completa: false };
  }

  contato(resourceName: string): Promise<unknown> {
    if (!RESOURCE_NAME.test(resourceName)) {
      throw new ApiError(`resourceName inválido: "${resourceName}". Use o valor "people/..." devolvido pela busca.`);
    }
    return this.get(`/${resourceName}`, { personFields: PERSON_FIELDS });
  }

  /** Lê só os campos que a escrita altera, com o etag (exigido pelo Google para atualizar). */
  contatoParaEdicao(resourceName: string): Promise<unknown> {
    if (!RESOURCE_NAME.test(resourceName)) {
      throw new ApiError(`resourceName inválido: "${resourceName}". Use o valor "people/..." devolvido pela busca.`);
    }
    return this.get(`/${resourceName}`, {
      personFields: "names,phoneNumbers,emailAddresses,organizations,biographies,memberships",
    });
  }

  /**
   * Resource name ("contactGroups/...") do marcador criado pelo usuário com esse nome (sem diferenciar
   * maiúsculas), ou undefined se não existir. Só leitura: o conector não cria marcadores.
   */
  async marcadorPorNome(nome: string): Promise<string | undefined> {
    const alvo = nome.trim().toLocaleLowerCase("pt-BR");
    const r = (await this.get("/contactGroups", { groupFields: "name,groupType", pageSize: 1000 })) as {
      contactGroups?: Array<{ resourceName?: string; name?: string; groupType?: string }>;
    };
    return (r.contactGroups ?? []).find(
      (g) => g.groupType === "USER_CONTACT_GROUP" && g.name?.trim().toLocaleLowerCase("pt-BR") === alvo,
    )?.resourceName;
  }
}

interface PersonLike {
  resourceName?: string;
  names?: Array<{ displayName?: string }>;
  emailAddresses?: Array<{ value?: string; type?: string }>;
  phoneNumbers?: Array<{ value?: string; canonicalForm?: string; type?: string }>;
  organizations?: Array<{ name?: string; title?: string }>;
  addresses?: Array<{ formattedValue?: string; type?: string }>;
  biographies?: Array<{ value?: string }>;
  birthdays?: Array<{ text?: string; date?: { day?: number; month?: number; year?: number } }>;
  userDefined?: Array<{ key?: string; value?: string }>;
  urls?: Array<{ value?: string }>;
  metadata?: { sources?: Array<{ updateTime?: string }> };
}

/** Converte o formato verboso da People API num objeto enxuto em português. */
export function simplificarContato(raw: unknown): Record<string, unknown> {
  const p = ((raw as { person?: PersonLike })?.person ?? raw) as PersonLike;
  const values = <T>(list: T[] | undefined, pick: (x: T) => string | undefined) =>
    (list ?? []).map(pick).filter((v): v is string => !!v);
  const b = p.birthdays?.[0];
  return {
    id: p.resourceName,
    nome: p.names?.[0]?.displayName,
    telefones: values(p.phoneNumbers, (x) => (x.type ? `${x.value} (${x.type})` : x.value)),
    emails: values(p.emailAddresses, (x) => x.value),
    empresa: values(p.organizations, (x) => [x.name, x.title].filter(Boolean).join(" - ") || undefined),
    enderecos: values(p.addresses, (x) => x.formattedValue),
    observacoes: values(p.biographies, (x) => x.value).join("\n") || undefined,
    aniversario: b?.text ?? (b?.date ? [b.date.day, b.date.month, b.date.year].filter(Boolean).join("/") : undefined),
    campos_personalizados: Object.fromEntries((p.userDefined ?? []).map((u) => [u.key ?? "", u.value ?? ""])),
    sites: values(p.urls, (x) => x.value),
    atualizado_em: p.metadata?.sources?.[0]?.updateTime,
  };
}
