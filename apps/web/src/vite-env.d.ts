/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Kanjo's API; defaults to the deployed one. */
  readonly VITE_API_URL?: string
  /** Base URL of the Kanjo site that hosts the help center. */
  readonly VITE_KANJO_SITE_URL?: string
  /** Set at build time: a new build discards persisted query answers. */
  readonly VITE_BUILD_ID?: string
  /** Privy's public app id (not a secret). */
  readonly VITE_PRIVY_APP_ID?: string
  /** Privy's web client id, when the app uses one. */
  readonly VITE_PRIVY_CLIENT_ID?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
