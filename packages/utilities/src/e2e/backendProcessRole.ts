/** Multi-process Playwright E2E diary: which backend listener wrote the snapshot. */
export const BACKEND_E2E_PROCESS_ROLES = [
  'full-backend',
  'rpc-stub',
  'connect-rpc-stub',
  'quote-stub',
  'graphql-stub',
] as const

export type BackendE2eProcessRole = (typeof BACKEND_E2E_PROCESS_ROLES)[number]

export function isBackendE2eProcessRole(value: unknown): value is BackendE2eProcessRole {
  return typeof value === 'string' && (BACKEND_E2E_PROCESS_ROLES as readonly string[]).includes(value)
}
