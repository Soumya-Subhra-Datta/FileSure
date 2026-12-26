/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_SEARCH_DEBOUNCE_MS?: string;
  readonly VITE_SEARCH_TIMEOUT_MS?: string;
  readonly VITE_AI_TIMEOUT_MS?: string;
  readonly VITE_DEV_API_PROXY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
