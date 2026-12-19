import { afterEach, describe, expect, it, vi } from "vitest";

describe("config.ts", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("defaults all services to mock mode when all values are missing", async () => {
    vi.stubEnv("VITE_WS_URL", "");
    vi.stubEnv("VITE_HTTP_URL", "");
    vi.stubEnv("VITE_IDENTITY_POOL_ID", "");
    vi.stubEnv("VITE_REGION", "");
    vi.stubEnv("VITE_DEV_AWS_ACCESS_KEY_ID", "");
    vi.stubEnv("VITE_DEV_AWS_SECRET_ACCESS_KEY", "");

    const { config } = await import("./config");
    expect(config.mode).toEqual({
      ws: "mock",
      transcribe: "mock",
      http: "mock",
    });
    expect(config.wsUrl).toBe("ws://localhost:8080");
    expect(config.httpUrl).toBe("http://localhost:8080");
  });

  it("treats MOCK_, <, and changeme placeholders as NOT GIVEN", async () => {
    vi.stubEnv("VITE_WS_URL", "MOCK_wss://REPLACE_ME");
    vi.stubEnv("VITE_HTTP_URL", "https://<api-id>.execute-api.region.amazonaws.com");
    vi.stubEnv("VITE_IDENTITY_POOL_ID", "changeme-pool-id");
    vi.stubEnv("VITE_REGION", "MOCK_REGION");

    const { config } = await import("./config");
    expect(config.mode).toEqual({
      ws: "mock",
      transcribe: "mock",
      http: "mock",
    });
  });

  it("switches individual services to real mode when valid values are given", async () => {
    vi.stubEnv("VITE_WS_URL", "wss://abc.execute-api.ap-south-1.amazonaws.com/prod");
    vi.stubEnv("VITE_HTTP_URL", "https://xyz.execute-api.ap-south-1.amazonaws.com");
    vi.stubEnv("VITE_IDENTITY_POOL_ID", "ap-south-1:11111111-2222-3333-4444-555555555555");
    vi.stubEnv("VITE_REGION", "ap-south-1");

    const { config } = await import("./config");
    expect(config.mode).toEqual({
      ws: "real",
      transcribe: "real",
      http: "real",
    });
    expect(config.wsUrl).toBe("wss://abc.execute-api.ap-south-1.amazonaws.com/prod");
  });
});
