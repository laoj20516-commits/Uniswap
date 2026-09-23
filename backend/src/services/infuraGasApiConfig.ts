/**
 * Infura Gas API base URL resolution (aligned with INFURA_ENDPOINTS.md).
 *
 * Priority:
 * 1. `INFURA_GAS_API_URL` (explicit base, no trailing slash)
 * 2. `https://gas.api.infura.io/v3/<INFURA_KEY|REACT_APP_INFURA_KEY>` when a project id is set
 */

export function resolveInfuraGasApiBaseUrl(): string | null {
  const explicit = process.env.INFURA_GAS_API_URL?.trim()
  if (explicit) {
    return explicit.replace(/\/$/, '')
  }

  const projectId =
    process.env.INFURA_KEY?.trim() || process.env.REACT_APP_INFURA_KEY?.trim() || ''
  if (projectId) {
    return `https://gas.api.infura.io/v3/${projectId}`
  }

  return null
}

export function isInfuraGasApiConfigured(): boolean {
  return resolveInfuraGasApiBaseUrl() !== null
}
