/**
 * Ferramentas do Google Contatos (conta Google compartilhada da imobiliária). Somente leitura.
 */

import { z } from "zod";
import { type GoogleContactsClient, simplificarContato } from "./client.js";
import type { ToolDefinition } from "@mcp-imobiliarias/core/tool.js";

export function googleContactsTools(client: GoogleContactsClient): ToolDefinition[] {
  return [
    {
      name: "buscar_contatos_google",
      title: "Buscar contatos no Google",
      description:
        "Busca na agenda compartilhada da imobiliária por nome, telefone, e-mail ou empresa. " +
        "Útil para achar o telefone de um inquilino, proprietário ou fornecedor citado no ERP ou no CRM.",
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
        "Lista os contatos da agenda compartilhada, dos alterados mais recentemente para os mais antigos. " +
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
      description: "Todos os dados de um contato, pelo id (\"people/...\") devolvido na busca.",
      inputShape: { id: z.string().regex(/^people\/[A-Za-z0-9_-]{1,128}$/).describe('Id no formato "people/c123..."') },
      run: async (a) => simplificarContato(await client.contato(a.id as string)),
    },
  ];
}
