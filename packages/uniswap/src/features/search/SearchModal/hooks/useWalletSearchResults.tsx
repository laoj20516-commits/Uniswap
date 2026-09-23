import { useMemo } from 'react'
import { OnchainItemListOptionType, WalletOption } from 'uniswap/src/components/lists/items/types'
import { useIsSmartContractAddress } from 'uniswap/src/features/address/useIsSmartContractAddress'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useENSName } from 'uniswap/src/features/ens/api'
import { ENS_SUFFIX } from 'uniswap/src/features/ens/constants'
import { useENS } from 'uniswap/src/features/ens/useENS'
import { UNITAG_SUFFIX } from 'uniswap/src/features/unitags/constants'
import { useUnitagByAddress, useUnitagByName } from 'uniswap/src/features/unitags/hooks'
import { getValidAddress } from 'uniswap/src/utils/addresses'

// eslint-disable-next-line complexity
export function useWalletSearchResults(
  query: string,
  selectedChain: UniverseChainId | null,
): {
  wallets: WalletOption[]
  loading: boolean
  exactENSMatch: boolean
  exactUnitagMatch: boolean
} {
  const { defaultChainId } = useEnabledChains()
  const validAddress = useMemo(
    () => (getValidAddress(query, true, false) ?? undefined) as Address | undefined,
    [query],
  )

  const querySkippedIfValidAddress = validAddress ? null : query

  // Search for matching .eth if not a valid address
  const {
    address: dotEthAddress,
    name: dotEthName,
    loading: dotEthLoading,
  } = useENS({ nameOrAddress: querySkippedIfValidAddress, autocompleteDomain: true })

  // Search for exact match for ENS if not a valid address
  const {
    address: ensAddress,
    name: ensName,
    loading: ensLoading,
  } = useENS({ nameOrAddress: querySkippedIfValidAddress, autocompleteDomain: false })

  // Search for matching Unitag by name
  const { unitag: unitagByName, loading: unitagLoading } = useUnitagByName(query)

  // Search for matching Unitag by address (try user input address, then resolved ENS address, then autocompleted ENS address)
  const { unitag: unitagByAddress, loading: unitagByAddressLoading } = useUnitagByAddress(
    (validAddress ?? ensAddress ?? dotEthAddress ?? undefined) as Address | undefined,
  )

  // Reverse ENS enrichment for pasted EOAs (WEB-6283). Display-only — never claim/unitag gating.
  const { data: reverseEnsName } = useENSName(validAddress)

  // Search for matching EOA wallet address
  const { isSmartContractAddress, loading: loadingIsSmartContractAddress } =
    useIsSmartContractAddress(validAddress, selectedChain ?? defaultChainId)

  const hasENSResult = dotEthName && dotEthAddress
  const hasEOAResult = validAddress && !isSmartContractAddress

  // Consider when to show sections

  // Only consider queries with the .eth suffix as an exact ENS match
  const exactENSMatch =
    dotEthName?.toLowerCase() === query.toLowerCase() && query.includes(ENS_SUFFIX)

  const results: WalletOption[] = []

  // Prioritize unitags

  if (unitagByName?.address?.address && unitagByName?.username) {
    results.push({
      type: OnchainItemListOptionType.Unitag,
      address: unitagByName.address.address as Address,
      unitag: unitagByName.username,
    })
  }

  // Add unitag by address in the following relevant cases
  // 1. query is an address that has a unitag
  // 2. the ENS/dotETH address found has a unitag
  //    a) AND the query starts with the unitag's username (otherwise the username isn't relevant to the search query)
  //    b) AND the query isn't an exact ENS match, excluding .uni.eth queries (don't show unitag if query explicitly searches for X.eth, EXCEPT if it's X.uni.eth)
  const showUnitagOverEns = !exactENSMatch || dotEthName.endsWith(UNITAG_SUFFIX)
  const addressMatch = unitagByAddress?.address === validAddress
  const nameMatch = unitagByAddress?.username && query.startsWith(unitagByAddress.username)
  const addressOrNameMatch = addressMatch || (nameMatch && showUnitagOverEns)
  const showUnitagByAddress =
    !unitagByName?.address?.address &&
    unitagByAddress?.address &&
    unitagByAddress?.username &&
    addressOrNameMatch
  if (showUnitagByAddress && unitagByAddress?.address) {
    results.push({
      type: OnchainItemListOptionType.Unitag,
      address: unitagByAddress.address as Address,
      unitag: unitagByAddress.username ?? '',
    })
  }

  // Add the raw ENS result if available and a unitag by address was not already added

  if (!validAddress && ensAddress && ensName && !showUnitagByAddress) {
    results.push({
      type: OnchainItemListOptionType.ENSAddress,
      address: ensAddress as Address,
      ensName,
      isRawName: !ensName.endsWith(ENS_SUFFIX), // Ensure raw name is used for subdomains only
    })
  }

  // Add ENS result if it's different than the unitag result and raw ENS result
  const differentFromUnitagByAddress =
    dotEthAddress !== unitagByAddress?.address || !showUnitagByAddress
  if (
    !validAddress &&
    hasENSResult &&
    dotEthAddress !== unitagByName?.address?.address &&
    differentFromUnitagByAddress &&
    dotEthAddress !== ensAddress
  ) {
    results.push({
      type: OnchainItemListOptionType.ENSAddress,
      address: dotEthAddress as Address,
      ensName: dotEthName,
    })
  }

  // Do not show EOA address result if there is a Unitag result by address
  if (hasEOAResult && !showUnitagByAddress && validAddress) {
    const unitagForAddress =
      unitagByAddress?.username &&
      unitagByAddress.address &&
      unitagByAddress.address.toLowerCase() === validAddress.toLowerCase()
        ? unitagByAddress.username
        : undefined
    results.push({
      type: OnchainItemListOptionType.WalletByAddress,
      address: validAddress,
      ...(reverseEnsName ? { ensName: reverseEnsName } : {}),
      ...(unitagForAddress ? { unitag: unitagForAddress } : {}),
    })
  }

  // Reverse ENS fills `ensName` when ready; do not keep the section spinner on enrichment.
  const walletsLoading = Boolean(
    dotEthLoading ||
      ensLoading ||
      loadingIsSmartContractAddress ||
      unitagLoading ||
      (hasEOAResult && unitagByAddressLoading),
  )

  return {
    loading: walletsLoading,
    wallets: results,
    exactENSMatch,
    exactUnitagMatch: !!(unitagByName || unitagByAddress),
  }
}
