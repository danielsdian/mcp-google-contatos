// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-imobiliarias
/**
 * Ferramentas do Google Contatos. Somente leitura.
 */

import type { ToolDefinition } from "@mcp-imobiliarias/core/tool.js";
import { z } from "zod";
import { type GoogleContactsClient, simplificarContato } from "./client.js";
import { compararComErp, type PessoaErp } from "./comparacao.js";
import type { GoogleContactsWriter, PedidoAtualizacao, PedidoCriacao } from "./escrita/contatos.js";

/** Limites da comparação: pessoas por chamada e páginas de 1000 contatos lidas do Google. */
export const MAX_PESSOAS_COMPARACAO = 500;
export const MAX_PAGINAS_AGENDA = 20;

const pessoaErp = z.object({
  id: z
    .union([z.string().max(64), z.number().int()])
    .optional()
    .describe("ID da pessoa no ERP (id_pessoa_pes)."),
  nome: z.string().min(1).max(200).describe("Nome da pessoa no ERP (st_nome_pes)."),
  telefones: z
    .array(z.string().max(100))
    .max(10)
    .optional()
    .describe("Telefones do ERP; vários num campo, separados por / ou , também servem."),
  emails: z.array(z.string().max(200)).max(10).optional().describe("E-mails do ERP (st_email_pes)."),
});

export function googleContactsTools(client: GoogleContactsClient, escrita?: GoogleContactsWriter): ToolDefinition[] {
  const leitura: ToolDefinition[] = [
    {
      name: "buscar_contatos_google",
      title: "Buscar contatos no Google",
      description:
        "Busca contatos na agenda do Google por nome, telefone, e-mail ou empresa e devolve os campos simplificados mais úteis. Use listar_contatos_google para percorrer toda a agenda e detalhar_contato_google para buscar campos completos.",
      inputShape: {
        busca: z.string().min(1).max(200).describe("Nome, telefone, e-mail ou empresa."),
        limite: z.number().int().min(1).max(30).optional().describe("Padrão: 20."),
      },
      run: async (a) => {
        const result = (await client.buscar(a.busca as string, (a.limite as number | undefined) ?? 20)) as {
          results?: unknown[];
        };
        return (result.results ?? []).map(simplificarContato);
      },
    },
    {
      name: "listar_contatos_google",
      title: "Listar contatos do Google",
      description:
        "Lista contatos da agenda em páginas, começando pelos alterados mais recentemente, com nome, telefone, e-mail e próximo token. Continue com proximaPagina; use buscar_contatos_google para uma pesquisa textual.",
      inputShape: {
        porPagina: z.number().int().min(1).max(200).optional().describe("Padrão: 100."),
        proximaPagina: z.string().max(500).optional().describe("Da chamada anterior."),
      },
      run: async (a) => {
        const result = (await client.listar(
          (a.porPagina as number | undefined) ?? 100,
          a.proximaPagina as string | undefined,
        )) as { connections?: unknown[]; nextPageToken?: string; totalPeople?: number };
        return {
          total: result.totalPeople,
          proximaPagina: result.nextPageToken,
          contatos: (result.connections ?? []).map(simplificarContato),
        };
      },
    },
    {
      name: "detalhar_contato_google",
      title: "Detalhar contato do Google",
      description:
        'Retorna todos os dados disponíveis de um contato pelo ID "people/..." obtido na busca ou listagem. Use buscar_contatos_google para localizar o ID e comparar_contatos_erp_google para analisar divergências.',
      inputShape: {
        id: z
          .string()
          .regex(/^people\/[A-Za-z0-9_-]{1,128}$/)
          .describe('Id no formato "people/c123..."'),
      },
      run: async (a) => simplificarContato(await client.contato(a.id as string)),
    },
    {
      name: "comparar_contatos_erp_google",
      title: "Comparar contatos do ERP com o Google",
      description: `Compara até ${MAX_PESSOAS_COMPARACAO} pessoas do ERP com a agenda do Google e retorna divergências por telefone, e-mail ou nome. Use listar_pessoas primeiro e esta ferramenta para situacoes divergente, ausente_no_google ou igual; envie apenas os dados necessários.`,
      inputShape: {
        pessoas: z
          .array(pessoaErp)
          .min(1)
          .max(MAX_PESSOAS_COMPARACAO)
          .describe("Pessoas do ERP, com os dados como estão lá."),
        incluirIguais: z.boolean().optional().describe("Incluir as sem divergência."),
      },
      run: async (a) => {
        const agenda = await client.listarTodos(MAX_PAGINAS_AGENDA);
        return compararComErp(a.pessoas as PessoaErp[], agenda.contatos, {
          incluirIguais: a.incluirIguais as boolean | undefined,
          agendaLidaInteira: agenda.completa,
        });
      },
    },
  ];
  return escrita ? [...leitura, ...ferramentasDeEscrita(escrita)] : leitura;
}

const confirmacao = {
  confirmar: z.boolean().optional().describe("true grava; só após o 'sim' do usuário à prévia."),
  idPrevia: z.string().max(80).optional().describe("Da prévia; exigido com confirmar."),
};
const telefones = (o: string) => z.array(z.string().min(8).max(40)).max(5).optional().describe(o);
const emails = (o: string) => z.array(z.string().min(3).max(200)).max(5).optional().describe(o);

const REGRA_CONFIRMACAO =
  "Sem confirmar, só devolve a prévia e o idPrevia; mostre ao usuário e repita com confirmar=true e o idPrevia só " +
  "depois que ele aprovar aquele contato. Nunca confirme por conta própria.";

/** Ferramentas de escrita, registradas só com GOOGLE_CONTATOS_ESCRITA=true. */
function ferramentasDeEscrita(escrita: GoogleContactsWriter): ToolDefinition[] {
  return [
    {
      name: "atualizar_contato_google",
      title: "Atualizar contato do Google",
      description:
        "Corrige um contato do Google: troca o nome e adiciona ou remove telefones (gravados em E.164) e e-mails; " +
        "o resto fica como está. " +
        REGRA_CONFIRMACAO,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
      inputShape: {
        id: z
          .string()
          .regex(/^people\/[A-Za-z0-9_-]{1,128}$/)
          .describe('Id do contato ("people/c123...").'),
        nome: z.string().min(1).max(200).optional().describe("Novo nome completo do contato."),
        adicionarTelefones: telefones("Telefones a acrescentar."),
        removerTelefones: telefones("Telefones a tirar do contato (comparados sem formatação)."),
        adicionarEmails: emails("E-mails a acrescentar."),
        removerEmails: emails("E-mails a tirar do contato."),
        ...confirmacao,
      },
      run: async (a) => escrita.atualizar(a as unknown as PedidoAtualizacao),
    },
    {
      name: "criar_contato_google",
      title: "Criar contato no Google",
      description:
        "Cria um contato no Google com nome, telefones e e-mails (ex.: ausente_no_google na comparação). " +
        REGRA_CONFIRMACAO,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
      inputShape: {
        nome: z.string().min(1).max(200).describe("Nome completo do contato."),
        telefones: telefones("Telefones do contato."),
        emails: emails("E-mails do contato."),
        ...confirmacao,
      },
      run: async (a) => escrita.criar(a as unknown as PedidoCriacao),
    },
  ];
}
