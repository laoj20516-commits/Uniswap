/**
 * Trading API `/v1/permissions` — local permissioned-token status for swap + LP flows.
 *
 * Matches upstream contract used by `useCheckPermissionsQuery` / `getIsPermissionedTokenFromCache`:
 * - `isPermissioned` is true for known permissioned tokens on the chain.
 * - `isAllowed` reflects on-chain allowlist when an adapter is configured (optional RPC).
 * - Fails open on RPC errors (omits `isAllowed` rather than asserting false).
 */

import { Interface } from '@ethersproject/abi'
import { getRpcProviderByChainId } from '../../../utils/rpc.js'
import { generateRequestId } from '../../../services/hash-helpers.js'
import { isValidAddress } from '../../../graphql/utils/validation.js'
import { getLogger } from '../../../utils/logger.js'
import { raceAgainstDeadline } from '../../../utils/rpcOperationTimeout.js'
import {
  findPermissionedTokenInRegistry,
  listPermissionedTokensForChain,
  type PermissionedTokenRegistryEntry,
} from '../../../services/permissionedTokensRegistry.js'

/** PermissionFlags.SWAP_ALLOWED = 1 (v4-periphery PermissionsAdapter). */
const PERMISSION_SWAP_ALLOWED = 1

/** Keep well under FE Trading API axios 10s budget. */
const ADAPTER_ALLOWLIST_RPC_TIMEOUT_MS = 2_500

const PERMISSIONS_ADAPTER_ABI = new Interface([
  'function isAllowed(address user, uint8 permission) view returns (bool)',
])

export type CheckPermissionsRequest = {
  chainId: number
  walletAddress: string
  tokens?: string[]
}

export type CheckPermissionsResult = {
  token: string
  isPermissioned: boolean
  adapterAddress?: string | null
  isAllowed?: boolean
  kycUrl?: string | null
}

export type CheckPermissionsResponse = {
  requestId: string
  results: CheckPermissionsResult[]
}

function normalizeAddressList(tokens: string[] | undefined): string[] {
  if (!Array.isArray(tokens)) {
    return []
  }
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of tokens) {
    if (typeof raw !== 'string' || !isValidAddress(raw)) {
      continue
    }
    const lower = raw.toLowerCase()
    if (!seen.has(lower)) {
      seen.add(lower)
      out.push(raw)
    }
  }
  return out
}

function resolveTokensToCheck(
  chainId: number,
  tokens: string[] | undefined,
): { address: string; registryEntry?: PermissionedTokenRegistryEntry }[] {
  const normalized = normalizeAddressList(tokens)
  if (normalized.length > 0) {
    return normalized.map((address) => ({
      address,
      registryEntry: findPermissionedTokenInRegistry(chainId, address),
    }))
  }
  return listPermissionedTokensForChain(chainId).map((entry) => ({
    address: entry.address,
    registryEntry: entry,
  }))
}

async function readAdapterIsAllowed(
  chainId: number,
  adapterAddress: string,
  walletAddress: string,
): Promise<boolean | undefined> {
  try {
    const provider = getRpcProviderByChainId(chainId)
    if (!provider) {
      return undefined
    }
    const data = PERMISSIONS_ADAPTER_ABI.encodeFunctionData('isAllowed', [
      walletAddress,
      PERMISSION_SWAP_ALLOWED,
    ])
    const result = await raceAgainstDeadline(
      provider.call({ to: adapterAddress, data }),
      ADAPTER_ALLOWLIST_RPC_TIMEOUT_MS,
      `checkPermissions isAllowed timed out (chainId=${chainId})`,
    )
    const [allowed] = PERMISSIONS_ADAPTER_ABI.decodeFunctionResult('isAllowed', result) as [boolean]
    return Boolean(allowed)
  } catch (error) {
    getLogger().debug('checkPermissionsService', 'readAdapterIsAllowed', 'RPC allowlist read failed', {
      chainId,
      adapterAddress,
      walletAddress,
      error,
    })
    return undefined
  }
}

function buildResultForToken({
  chainId,
  tokenAddress,
  registryEntry,
  walletAddress,
}: {
  chainId: number
  tokenAddress: string
  registryEntry?: PermissionedTokenRegistryEntry
  walletAddress: string
}): Promise<CheckPermissionsResult> {
  const isPermissioned = Boolean(registryEntry)
  const adapterAddress = registryEntry?.adapterAddress ?? null
  const kycUrl = registryEntry?.kycUrl ?? null

  if (!isPermissioned) {
    return Promise.resolve({
      token: tokenAddress,
      isPermissioned: false,
      adapterAddress: null,
      kycUrl: null,
    })
  }

  if (!adapterAddress || !isValidAddress(adapterAddress)) {
    return Promise.resolve({
      token: tokenAddress,
      isPermissioned: true,
      adapterAddress,
      kycUrl,
    })
  }

  return readAdapterIsAllowed(chainId, adapterAddress, walletAddress).then((isAllowed) => {
    const result: CheckPermissionsResult = {
      token: tokenAddress,
      isPermissioned: true,
      adapterAddress,
      kycUrl,
    }
    if (isAllowed !== undefined) {
      result.isAllowed = isAllowed
    }
    return result
  })
}

export async function checkPermissions(
  request: CheckPermissionsRequest,
): Promise<CheckPermissionsResponse> {
  const chainId = Number(request.chainId)
  const walletAddress = request.walletAddress

  if (!Number.isFinite(chainId) || chainId <= 0) {
    throw new Error('Invalid chainId')
  }
  if (!isValidAddress(walletAddress)) {
    throw new Error('Invalid walletAddress')
  }

  const tokensToCheck = resolveTokensToCheck(chainId, request.tokens)
  const results = await Promise.all(
    tokensToCheck.map(({ address, registryEntry }) =>
      buildResultForToken({ chainId, tokenAddress: address, registryEntry, walletAddress }),
    ),
  )

  return {
    requestId: generateRequestId('permissions'),
    results,
  }
}
