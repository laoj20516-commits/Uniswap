import dotenv from 'dotenv'
import fs from 'fs'
import path from 'path'
import { getRepoRootDir } from '../../../utils/runtimePaths.js'

let loaded = false

/**
 * Ensure repo-root .env.defaults is loaded for functions routes.
 * Uses override=false so runtime/injected env vars always win.
 */
export function ensureFunctionsEnvDefaultsLoaded(): void {
  if (loaded) return
  loaded = true

  const defaultsPath = path.join(getRepoRootDir(), '.env.defaults')
  if (!fs.existsSync(defaultsPath)) return
  dotenv.config({ path: defaultsPath, override: false })
}

