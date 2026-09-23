/** Address used by Playwright/Cypress harness backend readiness probes (POST /api/v1/screen). */
export const E2E_TRM_HEALTH_PROBE_ADDRESS = '0x0000000000000000000000000000000000000001'

export function isE2eTrmHealthProbeAddress(address: string): boolean {
  return address.trim().toLowerCase() === E2E_TRM_HEALTH_PROBE_ADDRESS.toLowerCase()
}
