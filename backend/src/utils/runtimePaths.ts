import fs from 'fs'
import path from 'path'

let cachedBackendRootDir: string | null = null

function isBackendRoot(candidate: string): boolean {
  return fs.existsSync(path.join(candidate, 'package.json')) && fs.existsSync(path.join(candidate, 'src'))
}

export function getBackendRootDir(): string {
  if (cachedBackendRootDir) {
    return cachedBackendRootDir
  }

  const cwd = process.cwd()
  const candidates = [
    cwd,
    path.join(cwd, 'backend'),
  ]

  for (const candidate of candidates) {
    const resolved = path.resolve(candidate)
    if (isBackendRoot(resolved)) {
      cachedBackendRootDir = resolved
      return resolved
    }
  }

  cachedBackendRootDir = path.resolve(cwd)
  return cachedBackendRootDir
}

export function getRepoRootDir(): string {
  const backendRoot = getBackendRootDir()
  return path.basename(backendRoot).toLowerCase() === 'backend' ? path.dirname(backendRoot) : backendRoot
}

export function getBackendSrcDir(): string {
  return path.join(getBackendRootDir(), 'src')
}

export function getBackendWebDir(): string {
  const override = process.env.BACKEND_WEB_DIR?.trim()
  if (override) {
    return path.isAbsolute(override) ? override : path.resolve(process.cwd(), override)
  }
  return path.join(getBackendSrcDir(), 'web')
}

/** Scripts under backend/src/scripts; use for config files next to scripts (e.g. *.config.json). */
export function getBackendScriptsDir(): string {
  return path.join(getBackendSrcDir(), 'scripts')
}

/** Worker under backend/src/worker; use for dashboard static etc. */
export function getBackendWorkerDir(): string {
  return path.join(getBackendSrcDir(), 'worker')
}

export function getBackendPublicDir(): string {
  return path.join(getBackendRootDir(), 'public')
}

export function getAppsWebPublicDir(): string {
  return path.join(getRepoRootDir(), 'apps', 'web', 'public')
}

export function getPackagesDir(): string {
  return path.join(getRepoRootDir(), 'packages')
}

/** Trading API OpenAPI schema（packages/uniswap 下），供 GET /v2/trade/api.json 与生成脚本参考 */
export function getTradingApiSchemaPath(): string {
  return path.join(getRepoRootDir(), 'packages', 'uniswap', 'src', 'data', 'tradingApi', 'api.json')
}

/** 仓库内提交的 schema 副本，当 api.json 为空或无效时由后端回退使用 */
export function getTradingApiSchemaFallbackPath(): string {
  return path.join(getRepoRootDir(), 'packages', 'uniswap', 'src', 'data', 'tradingApi', 'api.schema.json')
}

export function resolveFirstExistingPath(candidates: string[]): string | null {
  for (const candidate of candidates) {
    const resolved = path.resolve(candidate)
    if (fs.existsSync(resolved)) {
      return resolved
    }
  }

  return null
}
