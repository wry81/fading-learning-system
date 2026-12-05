/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_RECORDING_SYNC_ENABLED?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

