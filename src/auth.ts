#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 danielsdian e colaboradores do mcp-google-contatos
/**
 * Assistente para obter o GOOGLE_REFRESH_TOKEN (rodar uma vez, no seu computador).
 *
 *   GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... npm run google:auth
 *
 * Abre um servidor temporário em 127.0.0.1, você autoriza no navegador com a conta
 * Google dos contatos e o refresh token é exibido no terminal. Nada é salvo em disco.
 * O escopo pedido é só leitura de contatos. Com --escrita, pede também escrita
 * (necessário para GOOGLE_CONTATOS_ESCRITA=true):
 *
 *   npm run google:auth -- --escrita
 */

import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { GOOGLE_SCOPE, GOOGLE_SCOPE_ESCRITA } from "./client.js";

function sanitizarLog(valor: unknown): string {
  return String(valor ?? "")
    .replaceAll(/[\r\n\t]/gu, " ")
    .trim()
    .slice(0, 200);
}

const escrita = process.argv.includes("--escrita");
const scope = escrita ? GOOGLE_SCOPE_ESCRITA : GOOGLE_SCOPE;

const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
if (!clientId || !clientSecret) {
  console.error("Defina GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET antes de rodar (veja o README).");
  process.exit(1);
}

const verifier = randomBytes(32).toString("base64url");
const challenge = createHash("sha256").update(verifier).digest("base64url");
const state = randomBytes(16).toString("hex");

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  if (url.pathname !== "/callback") {
    res.writeHead(404).end();
    return;
  }
  const code = url.searchParams.get("code");
  if (url.searchParams.get("state") !== state || !code) {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" }).end("Autorização inválida ou cancelada.");
    const motivo = sanitizarLog(url.searchParams.get("error") ?? "state diferente");
    console.error("Autorização inválida ou cancelada:", motivo);
    server.close();
    process.exitCode = 1;
    return;
  }

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri(),
      grant_type: "authorization_code",
      code_verifier: verifier,
    }).toString(),
  });
  const data = (await response.json()) as { refresh_token?: string; error?: string; error_description?: string };

  if (!data.refresh_token) {
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" }).end("Falhou. Veja o terminal.");
    const detalheErro = sanitizarLog([data.error, data.error_description].filter(Boolean).join(" - "));
    console.error("O Google não devolveu refresh token:", detalheErro || "sem detalhes");
    process.exitCode = 1;
  } else {
    const refreshToken = data.refresh_token.replaceAll(/[\r\n\t]/gu, "").trim();
    res
      .writeHead(200, { "Content-Type": "text/plain; charset=utf-8" })
      .end("Pronto! Pode fechar esta aba e voltar ao terminal.");
    console.log(`\nGOOGLE_REFRESH_TOKEN=${refreshToken}`);
    console.log(
      `\nGuarde esse valor como segredo (não faça commit). Ele dá acesso de ${escrita ? "leitura e escrita" : "leitura"} aos contatos.`,
    );
  }
  server.close();
});

function redirectUri(): string {
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/callback`;
}

server.listen(0, "127.0.0.1", () => {
  const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  auth.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope,
    access_type: "offline",
    prompt: "consent",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();
  console.log("Abra este endereço no navegador e entre com a conta Google dos contatos:\n");
  console.log(auth.toString());
  console.log("\nAguardando a autorização...");
});
