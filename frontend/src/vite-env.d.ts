/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_WS_URL?: string;
  readonly VITE_HTTP_URL?: string;
  readonly VITE_IDENTITY_POOL_ID?: string;
  readonly VITE_REGION?: string;
  // Dev-only temporary credentials (never commit real values or use in production)
  readonly VITE_DEV_AWS_ACCESS_KEY_ID?: string;
  readonly VITE_DEV_AWS_SECRET_ACCESS_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
