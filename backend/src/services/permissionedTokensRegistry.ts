/**
 * Local permissioned-token registry aligned with UniswapX `PERMISSIONED_TOKENS`
 * and upstream `/v1/permissions` behavior.
 */

import fs from 'fs'
import path from 'path'
import { getBackendRootDir } from '../utils/runtimePaths.js'
import { getLogger } from '../utils/logger.js'
import { isValidAddress } from '../graphql/utils/validation.js'

export type PermissionedTokenRegistryEntry = {
  chainId: number
  address: string
  symbol: string
  /** When true the token uses a proxy; pool currency is the permissions adapter. */
  usesProxy?: boolean
  /** Optional verified adapter used as v4 pool currency (PermissionsAdapter). */
  adapterAddress?: string
  kycUrl?: string
}

type PermissionedTokensRegistryFile = {
  tokens?: PermissionedTokenRegistryEntry[]
}

let cachedTokens: PermissionedTokenRegistryEntry[] | null = null

function resolveRegistryPath(): string {
  const override = process.env.PERMISSIONED_TOKENS_REGISTRY_PATH?.trim()
  if (override) {
    return path.isAbsolute(override) ? override : path.join(getBackendRootDir(), override)
  }
  return path.join(getBackendRootDir(), 'data', 'permissionedTokens.registry.json')
}

function loadRegistryFromDisk(): PermissionedTokenRegistryEntry[] {
  const filePath = resolveRegistryPath()
  try {
    const raw = fs.readFileSync(filePath, 'utf8')
    const parsed = JSON.parse(raw) as PermissionedTokensRegistryFile
    const tokens = Array.isArray(parsed.tokens) ? parsed.tokens : []
    return tokens.filter(
      (entry) =>
        typeof entry.chainId === 'number' &&
        Number.isFinite(entry.chainId) &&
        typeof entry.address === 'string' &&
        isValidAddress(entry.address),
    )
  } catch (error) {
    getLogger().warn('permissionedTokensRegistry', 'loadRegistryFromDisk', 'Failed to load registry', {
      filePath,
      error,
    })
    return []
  }
}

export function getPermissionedTokenRegistry(): readonly PermissionedTokenRegistryEntry[] {
  if (cachedTokens === null) {
    cachedTokens = loadRegistryFromDisk()
  }
  return cachedTokens
}

/** Test-only: reset in-memory cache after mutating registry fixtures. */
export function resetPermissionedTokenRegistryCacheForTests(): void {
  cachedTokens = null
}

export function findPermissionedTokenInRegistry(
  chainId: number | undefined,
  tokenAddress: string | undefined,
): PermissionedTokenRegistryEntry | undefined {
  if (chainId === undefined || !tokenAddress || !isValidAddress(tokenAddress)) {
    return undefined
  }
  const needle = tokenAddress.toLowerCase()
  return getPermissionedTokenRegistry().find(
    (entry) => entry.chainId === chainId && entry.address.toLowerCase() === needle,
  )
}

export function listPermissionedTokensForChain(chainId: number): PermissionedTokenRegistryEntry[] {
  return getPermissionedTokenRegistry().filter((entry) => entry.chainId === chainId)
}
