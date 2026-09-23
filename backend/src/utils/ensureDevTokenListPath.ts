import fs from 'node:fs'
import path from 'node:path'
import { getBackendRootDir } from './runtimePaths.js'
import { getLogger } from './logger.js'

/**
 * Dev/test: default TOKENLIST_JSON_PATH to token-list-bridge-utils output when unset.
 * Keeps GET /api/lists/default aligned with monorepo bridge-utils artifacts (l1 / chainified).
 */
export function ensureDevTokenListPath(): void {
  if (process.env.NODE_ENV === 'production') {
    return
  }
  if (process.env.TOKENLIST_JSON_PATH?.trim()) {
    return
  }

  const candidates = [
    path.resolve(getBackendRootDir(), '../packages/token-list-bridge-utils/output/tokenlist-with-bridgeinfo.json'),
    path.resolve(getBackendRootDir(), '../packages/token-list-bridge-utils/output/tokenlist.json'),
    path.resolve(getBackendRootDir(), '../packages/token-list-bridge-utils/output/l1.json'),
  ]

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      process.env.TOKENLIST_JSON_PATH = candidate
      getLogger().info('TOKENLIST_JSON_PATH defaulted from token-list-bridge-utils output', {
        candidate,
      })
      return
    }
  }
}
