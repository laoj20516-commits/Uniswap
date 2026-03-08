/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { useMemo } from 'react'
import { skipToken, useQuery } from '@tanstack/react-query'
import { providers } from 'ethers/lib/ethers'
import { Address as ViemAddress } from 'viem'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { createEthersProvider } from 'uniswap/src/features/providers/createEthersProvider'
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

// Type alias to avoid conflict with EnsLookupType.Address
type Address = ViemAddress

export type EnsLookupParams = {
  type: EnsLookupType
  nameOrAddress: string
  chainId: UniverseChainId
}

async function getNameFetch(address: string, provider: providers.JsonRpcProvider) {
  const name = await provider.lookupAddress(address)

  // ENS does not enforce that an address owns a .eth domain before setting it as a reverse proxy
  // and recommends that you perform a match on the forward resolution
  // see: https://docs.ens.domains/dapp-developer-guide/resolving-names#reverse-resolution
  const fwdAddr = name ? await provider.resolveName(name) : null

  // Normalize data as provider response is checksummed
  return areAddressesEqual(fwdAddr as `0x${string}`, address as `0x${string}`) ? name : null
}

async function getAddressFetch(name: string, provider: providers.JsonRpcProvider) {
  return await provider.resolveName(name)
}

async function getAvatarFetch(address: string, provider: providers.JsonRpcProvider) {
  const name = await provider.lookupAddress(address)
  const fwdAddr = name ? await provider.resolveName(name) : null
  const checkedName = areAddressesEqual(address as `0x${string}`, fwdAddr as `0x${string}`) ? name : null
  return checkedName ? await provider.getAvatar(checkedName) : null
}

async function getTextFetch(key: string, name: string, provider: providers.JsonRpcProvider) {
  const resolver = await provider.getResolver(name)
  const text = resolver?.getText(key)
  return text ?? null
}

async function getOnChainEnsFetch(params: EnsLookupParams): Promise<string | null> {
  const { type, nameOrAddress } = params

  const provider = createEthersProvider(UniverseChainId.Mainnet)

  if (!provider) {
    return null
  }

  switch (type) {
    case EnsLookupType.Name:
      return await getNameFetch(nameOrAddress, provider)
    case EnsLookupType.Address:
      return await getAddressFetch(nameOrAddress, provider)
    case EnsLookupType.Avatar:
      return await getAvatarFetch(nameOrAddress, provider)
    case EnsLookupType.Description:
      return await getTextFetch('description', nameOrAddress, provider)
    case EnsLookupType.TwitterUsername:
      return await getTextFetch('com.twitter', nameOrAddress, provider)
    default:
      throw new Error(`Invalid ENS lookup type: ${type}`)
  }
}

function useEnsQuery(type: EnsLookupType, nameOrAddress?: string | null) {
  return useQuery<string | null>({
    queryKey: [ReactQueryCacheKey.OnchainENS, type, nameOrAddress],
    queryFn: nameOrAddress
      ? async (): ReturnType<typeof getOnChainEnsFetch> =>
          await getOnChainEnsFetch({ type, nameOrAddress, chainId: UniverseChainId.Mainnet })
      : skipToken,
    staleTime: 5 * ONE_MINUTE_MS,
  })
}

/** Batch reverse ENS lookup. Returns map of address -> ENS name (or null). Used for WEB-6283 wallet hydrate. */
async function getEnsNamesForAddressesFetch(addresses: Address[]): Promise<Record<string, string | null>> {
  if (addresses.length === 0) return {}
  const provider = createEthersProvider(UniverseChainId.Mainnet)
  if (!provider) return Object.fromEntries(addresses.map((a) => [a.toLowerCase(), null]))
  const entries = await Promise.all(
    addresses.map(async (addr) => {
      const name = await getNameFetch(addr, provider)
      return [addr.toLowerCase(), name] as const
    }),
  )
  return Object.fromEntries(entries)
}

/** WEB-6283: Batch ENS names for multiple addresses (e.g. recent wallet search results). */
export function useENSNames(addresses: Address[]): { data: Record<string, string | null> | undefined; isLoading: boolean } {
  const key = useMemo(() => [...addresses].sort().join(','), [addresses])
  const query = useQuery<Record<string, string | null>>({
    queryKey: [ReactQueryCacheKey.OnchainENS, EnsLookupType.Name, 'batch', key],
    queryFn: () => getEnsNamesForAddressesFetch(addresses),
    enabled: addresses.length > 0,
    staleTime: 5 * ONE_MINUTE_MS,
  })
  return { data: query.data, isLoading: query.isLoading }
}

export function useENSName(address?: Address) {
  return useEnsQuery(EnsLookupType.Name, address)
}
export function useAddressFromEns(maybeName: string | null) {
  return useEnsQuery(EnsLookupType.Address, maybeName)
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
