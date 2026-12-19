export type ServiceMode = "mock" | "real";

export interface AppConfig {
  mode: {
    ws: ServiceMode;
    transcribe: ServiceMode;
    http: ServiceMode;
  };
  wsUrl: string;
  httpUrl: string;
  identityPoolId: string | null;
  region: string | null;
  devAwsAccessKeyId: string | null;
  devAwsSecretAccessKey: string | null;
  baseUrl: string;
  isDev: boolean;
}

const MOCK_WS_URL = "ws://localhost:8080";
const MOCK_HTTP_URL = "http://localhost:8080";

/**
 * Returns true only when a value is present and not a placeholder.
 * Treats empty, "MOCK..." prefix, "<", or "changeme" (case-insensitive) as NOT GIVEN.
 */
function isGiven(raw: string | undefined): raw is string {
  if (raw === undefined) {
    return false;
  }
  const value = raw.trim();
  if (!value) {
    return false;
  }
  if (value.startsWith("MOCK")) {
    return false;
  }
  if (value.includes("<")) {
    return false;
  }
  if (value.toLowerCase().includes("changeme")) {
    return false;
  }
  return true;
}

function readOptional(raw: string | undefined): string | null {
  return isGiven(raw) ? raw.trim() : null;
}

const rawEnv: Partial<ImportMetaEnv> & { DEV?: boolean; BASE_URL?: string } =
  import.meta.env ?? {};
const isDev = Boolean(rawEnv.DEV);
const baseUrl = rawEnv.BASE_URL ?? "/";

const envWsUrl = readOptional(rawEnv.VITE_WS_URL);
const envHttpUrl = readOptional(rawEnv.VITE_HTTP_URL);
const envIdentityPoolId = readOptional(rawEnv.VITE_IDENTITY_POOL_ID);
const envRegion = readOptional(rawEnv.VITE_REGION);
const envDevKeyId = isDev ? readOptional(rawEnv.VITE_DEV_AWS_ACCESS_KEY_ID) : null;
const envDevSecret = isDev ? readOptional(rawEnv.VITE_DEV_AWS_SECRET_ACCESS_KEY) : null;

const hasRealTranscribeCreds =
  envRegion !== null &&
  (envIdentityPoolId !== null || (envDevKeyId !== null && envDevSecret !== null));

export const config: AppConfig = {
  mode: {
    ws: envWsUrl ? "real" : "mock",
    transcribe: hasRealTranscribeCreds ? "real" : "mock",
    http: envHttpUrl ? "real" : "mock",
  },
  wsUrl: envWsUrl ?? MOCK_WS_URL,
  httpUrl: envHttpUrl ?? MOCK_HTTP_URL,
  identityPoolId: envIdentityPoolId,
  region: envRegion,
  devAwsAccessKeyId: envDevKeyId,
  devAwsSecretAccessKey: envDevSecret,
  baseUrl,
  isDev,
};

// Log which services are running in mock mode (never log any env values or secrets).
const mockServices = (
  Object.entries(config.mode) as Array<[keyof AppConfig["mode"], ServiceMode]>
)
  .filter(([, m]) => m === "mock")
  .map(([name]) => name);

if (isDev && mockServices.length > 0) {
  console.info(`[config] mock mode active for: ${mockServices.join(", ")}`);
}
