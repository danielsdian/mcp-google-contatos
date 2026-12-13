// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-imobiliarias
/**
 * Ferramentas do Google Contatos. Somente leitura.
 */

import { z } from "zod";
import type { ToolDefinition } from "@mcp-imobiliarias/core/tool.js";
import { type GoogleContactsClient, simplificarContato } from "./client.js";
import { compararComErp, type PessoaErp } from "./comparacao.js";
import type { GoogleContactsWriter, PedidoAtualizacao, PedidoCriacao } from "./escrita/contatos.js";

/** Limites da comparação: pessoas por chamada e páginas de 1000 contatos lidas do Google. */
export const MAX_PESSOAS_COMPARACAO = 500;
export const MAX_PAGINAS_AGENDA = 20;

const pessoaErp = z.object({
  id: z.union([z.string().max(64), z.number().int()]).optional().describe("ID da pessoa no ERP (id_pessoa_pes)."),
  nome: z.string().min(1).max(200).describe("Nome da pessoa no ERP (st_nome_pes)."),
  telefones: z
    .array(z.string().max(100))
    .max(10)
    .optional()
    .describe("Telefones do ERP (st_telefone_pes, st_celular_pes...). Um campo com vários números separados por / ou , também serve."),
  emails: z.array(z.string().max(200)).max(10).optional().describe("E-mails do ERP (st_email_pes)."),
});

export function googleContactsTools(client: GoogleContactsClient, escrita?: GoogleContactsWriter): ToolDefinition[] {
  const leitura: ToolDefinition[] = [
    {
      name: "buscar_contatos_google",
      title: "Buscar contatos no Google",
      description:
        "Busca na agenda do Google Contatos por nome, telefone, e-mail ou empresa. " +
        "Útil para achar o telefone de um inquilino, proprietário ou fornecedor citado no ERP.",
      inputShape: {
        busca: z.string().min(1).max(200).describe("Nome, telefone, e-mail ou empresa."),
        limite: z.number().int().min(1).max(30).optional().describe("Máximo de resultados (até 30, padrão 20)."),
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
        "Lista os contatos da agenda do Google, dos alterados mais recentemente para os mais antigos. " +
        "Use proximaPagina para continuar.",
      inputShape: {
        porPagina: z.number().int().min(1).max(200).optional().describe("Contatos por página (padrão 100)."),
        proximaPagina: z.string().max(500).optional().describe("Valor de proximaPagina devolvido na chamada anterior."),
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
      description: 'Todos os dados de um contato, pelo id ("people/...") devolvido na busca ou na listagem.',
      inputShape: { id: z.string().regex(/^people\/[A-Za-z0-9_-]{1,128}$/).describe('Id no formato "people/c123..."') },
      run: async (a) => simplificarContato(await client.contato(a.id as string)),
    },
    {
      name: "comparar_contatos_erp_google",
      title: "Comparar contatos do ERP com o Google",
      description:
        "Relatório de divergências entre o cadastro do ERP e a agenda do Google (que é a agenda do celular e, por " +
        "consequência, do WhatsApp). Primeiro leia as pessoas no conector do ERP (listar_pessoas, " +
        "listar_proprietarios, listar_inquilinos...) e envie aqui nome, telefones e e-mails de cada uma, em lotes de " +
        `até ${MAX_PESSOAS_COMPARACAO}. A ferramenta lê a agenda inteira do Google e casa cada pessoa por telefone ` +
        "(ignorando formatação, DDI 55 e o nono dígito), e-mail ou, em último caso, nome. Devolve um resumo e, por " +
        "pessoa: situacao (igual, divergente, ausente_no_google), o contato do Google encontrado, nome diferente, " +
        "telefones e e-mails do ERP que faltam no Google, dados que só existem no Google e avisos (duplicados, achado " +
        "só pelo nome). Só lê: não altera nada no Google nem no ERP. Por padrão, omite as pessoas iguais.",
      inputShape: {
        pessoas: z
          .array(pessoaErp)
          .min(1)
          .max(MAX_PESSOAS_COMPARACAO)
          .describe("Pessoas do ERP a comparar, com os dados como estão no ERP."),
        incluirIguais: z.boolean().optional().describe("Inclui também as pessoas sem divergência (padrão: não)."),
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
  confirmar: z
    .boolean()
    .optional()
    .describe("Omita (ou false) para só ver a prévia. true grava, e só depois que o usuário aprovar explicitamente a prévia."),
  idPrevia: z.string().max(80).optional().describe("O idPrevia devolvido pela prévia. Obrigatório com confirmar=true."),
};
const telefones = (o: string) => z.array(z.string().min(8).max(40)).max(5).optional().describe(o);
const emails = (o: string) => z.array(z.string().min(3).max(200)).max(5).optional().describe(o);

const REGRA_CONFIRMACAO =
  "Funciona em duas etapas: sem confirmar, só mostra a prévia (antes e depois) e devolve um idPrevia, sem gravar " +
  "nada; mostre a prévia ao usuário e, só se ele aprovar explicitamente, chame de novo com os mesmos argumentos, " +
  "confirmar=true e o idPrevia. Nunca confirme por conta própria nem em lote sem aprovação de cada contato.";

/** Ferramentas de escrita, registradas só com GOOGLE_CONTATOS_ESCRITA=true. */
function ferramentasDeEscrita(escrita: GoogleContactsWriter): ToolDefinition[] {
  return [
    {
      name: "atualizar_contato_google",
      title: "Atualizar contato do Google",
      description:
        "Corrige um contato existente do Google: troca o nome e adiciona ou remove telefones e e-mails (os demais " +
        "dados do contato ficam como estão). Use para aplicar as divergências de comparar_contatos_erp_google, " +
        "trazendo para o Google os dados do ERP. Telefones são gravados em E.164 (+5519999990000). " +
        REGRA_CONFIRMACAO,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
      inputShape: {
        id: z.string().regex(/^people\/[A-Za-z0-9_-]{1,128}$/).describe('Id do contato ("people/c123...").'),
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
        "Cria um contato novo no Google com nome, telefones e e-mails, por exemplo para uma pessoa do ERP que " +
        "comparar_contatos_erp_google apontou como ausente_no_google. " +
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
