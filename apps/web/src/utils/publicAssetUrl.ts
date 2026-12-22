/**
 * Absolute URL for a file under `apps/web/public/` (served at site root / `PUBLIC_URL`).
 * Aligns with CRA `%PUBLIC_URL%` usage; does not pass through webpack/SVGR.
 */
export function getPublicAssetUrl(pathUnderPublic: string): string {
  const path = pathUnderPublic.startsWith('/') ? pathUnderPublic : `/${pathUnderPublic}`
  const base = (process.env.PUBLIC_URL ?? '').replace(/\/$/, '')
  return `${base}${path}`
}
