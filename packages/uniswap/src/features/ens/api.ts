/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useQuery } from '@tanstack/react-query'
import { providers } from 'ethers/lib/ethers'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  createMainnetEnsEthersJsonRpcProvider,
  EnsJsonRpcTimeoutError,
} from 'uniswap/src/features/ens/ensAbortableJsonRpcProvider'
import { resolveEnsNameToChainAddress } from 'uniswap/src/features/ens/ensForwardResolve'
import { universeChainIdToEnsAddrCoinType } from 'uniswap/src/features/ens/ensCoinType'
import { ensAvatarTextRecordToImageUri } from 'uniswap/src/features/ens/ensAvatarTextRecordToImageUri'
import { areAddressesEqual } from 'uniswap/src/utils/addresses'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'
import { ONE_MINUTE_MS } from 'utilities/src/time/time'

export enum EnsLookupType {
  Name = 'name',
  Address = 'address',
  Avatar = 'avatar',
  Description = 'description',
  TwitterUsername = 'com.twitter',
}

/**
 * ENS hooks use `fetch` + JSON-RPC (not `FetchError`), so the shared QueryClient defaults do not retry those failures.
 * URL failover lives in {@link createMainnetEnsEthersJsonRpcProvider}; keep RQ retries low so hooks settle quickly.
 * Address params use ambient global Address (`string`) from root index.d.ts — not viem's branded hex.
 */
const ENS_ONCHAIN_QUERY_RETRY = 1

/** Hard ceiling for one queryFn attempt; aborting the linked controller tears down in-flight RPC. */
const ENS_ONCHAIN_QUERY_BUDGET_MS = 18_000

function ensOnchainQueryRetryDelay(attemptIndex: number): number {
  return Math.min(500 * 2 ** attemptIndex, 2_000)
}

export type EnsLookupParams = {
  type: EnsLookupType
  nameOrAddress: string
  chainId: UniverseChainId
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError')
  }
}

/**
 * Runs `fn` under a linked AbortController: RQ cancel **or** budget expiry aborts in-flight HTTP
 * (Node session then `dispose()`s sockets). Budget expiry rejects with {@link EnsJsonRpcTimeoutError}
 * so TanStack Query settles instead of treating the attempt as a cancelled fetch.
 */
async function withEnsQueryLifetime<T>(
  outerSignal: AbortSignal | undefined,
  budgetMs: number,
  label: string,
  fn: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  throwIfAborted(outerSignal)
  const lifetime = new AbortController()
  let timedOut = false
  const onOuterAbort = (): void => {
    lifetime.abort()
  }
  outerSignal?.addEventListener('abort', onOuterAbort, { once: true })
  const timeoutId = setTimeout(() => {
    timedOut = true
    lifetime.abort()
  }, budgetMs)
  if (typeof timeoutId === 'object' && typeof timeoutId.unref === 'function') {
    timeoutId.unref()
  }
  try {
    return await fn(lifetime.signal)
  } catch (error) {
    if (timedOut && !outerSignal?.aborted) {
      throw new EnsJsonRpcTimeoutError(label, budgetMs)
    }
    if (outerSignal?.aborted || lifetime.signal.aborted) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw error
      }
      if (outerSignal?.aborted) {
        throw new DOMException('Aborted', 'AbortError')
      }
    }
    throw error
  } finally {
    clearTimeout(timeoutId)
    outerSignal?.removeEventListener('abort', onOuterAbort)
  }
}

async function getNameFetch(
  address: string,
  provider: providers.JsonRpcProvider,
  signal?: AbortSignal,
) {
  throwIfAborted(signal)
  const name = await provider.lookupAddress(address)

  // ENS does not enforce that an address owns a .eth domain before setting it as a reverse proxy
  // and recommends that you perform a match on the forward resolution
  // see: https://docs.ens.domains/dapp-developer-guide/resolving-names#reverse-resolution
  throwIfAborted(signal)
  const fwdAddr = name ? await provider.resolveName(name) : null

  // Normalize data as provider response is checksummed
  return areAddressesEqual(fwdAddr as `0x${string}`, address as `0x${string}`) ? name : null
}

async function getAddressFetch(
  name: string,
  resolutionChainId: UniverseChainId,
  signal?: AbortSignal,
): Promise<string | null> {
  // Mainnet default coin (ETH): use the same AbortableJsonRpcProvider closed loop as reverse ENS
  // (`lookupAddress` / Identicon / MiniPortfolio). Viem Universal Resolver stays for ENSIP-11 / Solana.
  if (universeChainIdToEnsAddrCoinType(resolutionChainId) === undefined) {
    const handle = createMainnetEnsEthersJsonRpcProvider(signal)
    if (!handle) {
      return null
    }
    try {
      throwIfAborted(signal)
      return await handle.provider.resolveName(name)
    } catch {
      return null
    } finally {
      handle.dispose()
    }
  }
  return resolveEnsNameToChainAddress(name, resolutionChainId, signal)
}

async function getAvatarFetch(
  address: string,
  provider: providers.JsonRpcProvider,
  signal?: AbortSignal,
) {
  throwIfAborted(signal)
  const name = await provider.lookupAddress(address)
  throwIfAborted(signal)
  const fwdAddr = name ? await provider.resolveName(name) : null
  const checkedName = areAddressesEqual(address as `0x${string}`, fwdAddr as `0x${string}`)
    ? name
    : null
  if (!checkedName) {
    return null
  }
  throwIfAborted(signal)
  // Text record only — no ethers `getAvatar` / global IPFS follow (unscoped TCP).
  const resolver = await provider.getResolver(checkedName)
  if (!resolver) {
    return null
  }
  throwIfAborted(signal)
  const record = (await resolver.getText('avatar')) ?? null
  return ensAvatarTextRecordToImageUri(record)
}

async function getTextFetch(
  key: string,
  name: string,
  provider: providers.JsonRpcProvider,
  signal?: AbortSignal,
) {
  throwIfAborted(signal)
  const resolver = await provider.getResolver(name)
  if (!resolver) {
    return null
  }
  throwIfAborted(signal)
  return (await resolver.getText(key)) ?? null
}

async function getOnChainEnsFetch(
  params: EnsLookupParams,
  signal?: AbortSignal,
): Promise<string | null> {
  return await withEnsQueryLifetime(
    signal,
    ENS_ONCHAIN_QUERY_BUDGET_MS,
    `ens-onchain:${params.type}`,
    (lifetimeSignal) => runOnChainEnsFetch(params, lifetimeSignal),
  )
}

async function runOnChainEnsFetch(
  params: EnsLookupParams,
  signal: AbortSignal,
): Promise<string | null> {
  const { type, nameOrAddress } = params

  // Address lookups own their own viem HTTP session inside resolveEnsNameToChainAddress.
  if (type === EnsLookupType.Address) {
    return await getAddressFetch(nameOrAddress, params.chainId, signal)
  }

  const handle = createMainnetEnsEthersJsonRpcProvider(signal)
  if (!handle) {
    return null
  }
  try {
    const { provider } = handle
    switch (type) {
      case EnsLookupType.Name:
        return await getNameFetch(nameOrAddress, provider, signal)
      case EnsLookupType.Avatar:
        return await getAvatarFetch(nameOrAddress, provider, signal)
      case EnsLookupType.Description:
        return await getTextFetch('description', nameOrAddress, provider, signal)
      case EnsLookupType.TwitterUsername:
        return await getTextFetch('com.twitter', nameOrAddress, provider, signal)
      default:
        throw new Error(`Invalid ENS lookup type: ${type}`)
    }
  } finally {
    handle.dispose()
  }
}

function useEnsQuery(
  type: EnsLookupType,
  nameOrAddress?: string | null,
  resolutionChainId?: UniverseChainId,
) {
  const chainIdForLookup = resolutionChainId ?? UniverseChainId.Mainnet
  const enabled = Boolean(nameOrAddress)

  return useQuery<string | null>({
    queryKey: [ReactQueryCacheKey.OnchainENS, type, nameOrAddress, chainIdForLookup],
    queryFn: async ({ signal }) =>
      await getOnChainEnsFetch(
        { type, nameOrAddress: nameOrAddress as string, chainId: chainIdForLookup },
        signal,
      ),
    enabled,
    staleTime: 5 * ONE_MINUTE_MS,
    retry: ENS_ONCHAIN_QUERY_RETRY,
    retryDelay: ensOnchainQueryRetryDelay,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
}

/** Stable React Query segment for batched ENS addresses (order-independent, lowercase). */
export function ensNamesBatchKeySegment(addresses: Address[]): string {
  if (addresses.length === 0) {
    return ''
  }
  return [...addresses]
    .map((address) => address.toLowerCase())
    .sort()
    .join(',')
}

export function getEnsNamesForAddressesQueryKey(
  addresses: Address[],
): readonly [ReactQueryCacheKey.OnchainENS, EnsLookupType.Name, 'batch', string] {
  return [
    ReactQueryCacheKey.OnchainENS,
    EnsLookupType.Name,
    'batch',
    ensNamesBatchKeySegment(addresses),
  ]
}

/** Batch reverse ENS lookup. Returns map of address -> ENS name (or null). Used for WEB-6283 wallet hydrate. */
async function getEnsNamesForAddressesFetch(
  addresses: Address[],
  signal?: AbortSignal,
): Promise<Record<string, string | null>> {
  if (addresses.length === 0) {
    return {}
  }
  return await withEnsQueryLifetime(
    signal,
    ENS_ONCHAIN_QUERY_BUDGET_MS,
    'ens-onchain:batch-name',
    async (lifetimeSignal) => {
      const handle = createMainnetEnsEthersJsonRpcProvider(lifetimeSignal)
      if (!handle) {
        return Object.fromEntries(addresses.map((a) => [a.toLowerCase(), null]))
      }
      try {
        const entries = await Promise.all(
          addresses.map(async (addr) => {
            const name = await getNameFetch(addr, handle.provider, lifetimeSignal)
            return [addr.toLowerCase(), name] as const
          }),
        )
        return Object.fromEntries(entries)
      } finally {
        handle.dispose()
      }
    },
  )
}

/** WEB-6283: Batch ENS names for multiple addresses (e.g. recent wallet search results). */
export function useENSNames(addresses: Address[]): {
  data: Record<string, string | null> | undefined
  isLoading: boolean
} {
  const query = useQuery<Record<string, string | null>>({
    queryKey: getEnsNamesForAddressesQueryKey(addresses),
    queryFn: ({ signal }) => getEnsNamesForAddressesFetch(addresses, signal),
    enabled: addresses.length > 0,
    staleTime: 5 * ONE_MINUTE_MS,
    retry: ENS_ONCHAIN_QUERY_RETRY,
    retryDelay: ensOnchainQueryRetryDelay,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })
  return { data: query.data, isLoading: query.isLoading }
}

export function useENSName(address?: Address) {
  return useEnsQuery(EnsLookupType.Name, address)
}
/**
 * Forward-resolve ENS name → address on L1. For `UniverseChainId.Solana`, the result is a **Base58** pubkey
 * string (not `0x…`). Callers should validate with `isSolanaAddress` from `utilities/src/addresses` (or Solana SDK),
 * not `getValidAddress` (EVM-only).
 */
export function useAddressFromEns(maybeName: string | null, resolutionChainId?: UniverseChainId) {
  return useEnsQuery(EnsLookupType.Address, maybeName, resolutionChainId)
}
export function useENSAvatar(address?: string | null) {
  return useEnsQuery(EnsLookupType.Avatar, address)
}
export function useENSDescription(name?: string | null) {
  return useEnsQuery(EnsLookupType.Description, name)
}
export function useENSTwitterUsername(name?: string | null) {
  return useEnsQuery(EnsLookupType.TwitterUsername, name)
}
