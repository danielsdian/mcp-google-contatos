#!/usr/bin/env node
import { runStdio } from "@mcp-imobiliarias/core/stdio.js";
import { loadGoogleConfig } from "./config.js";
import { createGoogleServer, GOOGLE_SERVER_NAME } from "./server.js";

runStdio(GOOGLE_SERVER_NAME, () => ({ server: createGoogleServer(loadGoogleConfig()), summary: "" }));
