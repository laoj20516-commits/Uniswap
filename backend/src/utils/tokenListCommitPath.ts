/**
 * Committed chainified token list path resolution.
 * Used by chainifiedTokenList, listsStore, and any route that must read the same file as swappable/bridge.
 */

import fs from 'fs'
import path from 'path'
import { getLogger } from './logger.js'
import { getBackendWebDir } from './runtimePaths.js'

/**
 * Explicit override: absolute path or cwd-relative to tokenlist JSON (chainify output with bridgeInfo).
 */
export function resolveOptionalTokenListJsonPathFromEnv(): string | null {
  const raw = process.env.TOKENLIST_JSON_PATH?.trim()
  if (!raw) {return null}
  const resolved = path.isAbsolute(raw) ? raw : path.join(process.cwd(), raw)
  if (fs.existsSync(resolved)) {return resolved}
  getLogger().warn('[tokenlist] TOKENLIST_JSON_PATH set but file not found', { resolved })
  return null
}

/** Default path under backend web dir (same as listsStore). */
export function getDefaultWebTokenListPath(): string {
  return path.join(getBackendWebDir(), 'tokenlist.json')
}
