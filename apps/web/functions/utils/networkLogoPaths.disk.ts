/**
 * Node/Jest-only helpers. Do not import from Cloudflare Functions / Workers bundles.
 */
import { existsSync } from 'node:fs'
import path from 'node:path'

/** `apps/web` root (functions/utils → ../../). */
export const WEB_APP_ROOT = path.resolve(__dirname, '../..')

/**
 * CRA dev serves `public/images/logos/`; production Pages deploy serves `build/images/logos/`.
 * Either tree satisfies the same URL path `/images/logos/<filename>`.
 */
export const NETWORK_LOGO_STATIC_DIRS = [
  path.join(WEB_APP_ROOT, 'public/images/logos'),
  path.join(WEB_APP_ROOT, 'build/images/logos'),
] as const

/** First on-disk directory that contains `filename`, or `null` if missing in both trees. */
export function resolveNetworkLogoFilesystemDir(filename: string): string | null {
  for (const dir of NETWORK_LOGO_STATIC_DIRS) {
    if (existsSync(path.join(dir, filename))) {
      return dir
    }
  }
  return null
}
