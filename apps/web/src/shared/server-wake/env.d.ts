export {};

declare global {
  interface ImportMetaEnv {
    /** Set to `true` at build time to wait for a sleeping API before auth requests. Off otherwise. */
    readonly VITE_API_COLD_START?: string;
  }
}
