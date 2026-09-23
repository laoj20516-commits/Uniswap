/**
 * ConnectRPC `uniswap.liquidity.v2.LiquidityService/HookList`.
 *
 * Official gateway rejects localhost Origin with 409 ACCESS_DENIED; this handler
 * is registered before the /v2 catch-all so create-position registry reads stay 200.
 * Shape matches `@uniswap/client-liquidity` HookListResponse JSON (`{ hooks: [...] }`).
 */

import fs from 'fs'
import path from 'path'
import { getBackendRootDir } from '../utils/runtimePaths.js'
import { getLogger } from '../utils/logger.js'

export type HookListRequest = {
  limit?: number
}

export type HookListEntryJson = {
  address: string
  chain?: string
  chainId: number
  name: string
  description?: string
  verifiedSource?: boolean
  flags?: Record<string, boolean>
}

export type HookListResponseJson = {
  hooks: HookListEntryJson[]
}

type HookListRegistryFile = {
  hooks?: HookListEntryJson[]
}

let cachedRegistry: HookListEntryJson[] | null = null

function resolveHookListRegistryPath(): string {
  const override = process.env.HOOK_LIST_REGISTRY_PATH?.trim()
  if (override) {
    return path.isAbsolute(override) ? override : path.resolve(getBackendRootDir(), override)
  }
  return path.join(getBackendRootDir(), 'data', 'hookList.registry.json')
}

/** @internal test helper */
export function resetHookListRegistryCacheForTests(): void {
  cachedRegistry = null
}

export function loadLocalHookRegistry(): HookListEntryJson[] {
  if (cachedRegistry !== null) {
    return cachedRegistry
  }
  const filePath = resolveHookListRegistryPath()
  try {
    const raw = fs.readFileSync(filePath, 'utf8')
    const parsed = JSON.parse(raw) as HookListRegistryFile
    cachedRegistry = Array.isArray(parsed.hooks) ? parsed.hooks : []
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code !== 'ENOENT') {
      getLogger().warn('Failed to load hook list registry; using empty list', {
        filePath,
        error: error instanceof Error ? error.message : String(error),
      })
    }
    cachedRegistry = []
  }
  return cachedRegistry
}

export function applyHookListLimit(
  hooks: HookListEntryJson[],
  limit?: number,
): HookListEntryJson[] {
  if (limit === undefined) {
    return hooks
  }
  if (!Number.isFinite(limit) || limit <= 0) {
    return []
  }
  return hooks.slice(0, limit)
}

export function hookListService(request: Partial<HookListRequest> = {}): HookListResponseJson {
  return {
    hooks: applyHookListLimit(loadLocalHookRegistry(), request.limit),
  }
}
