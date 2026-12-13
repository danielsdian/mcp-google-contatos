import { describe, expect, it } from "vitest";
import { loadGoogleConfig } from "../src/config.js";

describe("Google", () => {
  it("exige as três variáveis", () => {
    expect(loadGoogleConfig({ GOOGLE_CLIENT_ID: "i", GOOGLE_CLIENT_SECRET: "s", GOOGLE_REFRESH_TOKEN: "r" })).toMatchObject({
      clientId: "i",
      clientSecret: "s",
      refreshToken: "r",
    });
    expect(() => loadGoogleConfig({ GOOGLE_CLIENT_ID: "x" })).toThrow("GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN");
  });
});
