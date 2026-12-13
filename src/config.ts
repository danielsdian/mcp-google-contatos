import { type CommonConfig, type Env, loadCommonConfig, required } from "@mcp-imobiliarias/core/config.js";

export interface GoogleConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

export type GoogleServerConfig = CommonConfig & GoogleConfig;

export function loadGoogleConfig(env: Env = process.env): GoogleServerConfig {
  const [clientId, clientSecret, refreshToken] = required(env, "Google Contatos", [
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_REFRESH_TOKEN",
  ]);
  return { ...loadCommonConfig(env), clientId, clientSecret, refreshToken };
}
