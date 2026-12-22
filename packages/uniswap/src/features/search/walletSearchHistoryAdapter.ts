/**
 * Single place for search history wallet conversion: WalletOption (list/display) ↔ WalletSearchResult (stored).
 * WEB-6283: We persist only type + address; ensName/unitag are hydrated at read time.
 */
import { Address } from 'viem'
import {
  OnchainItemListOptionType,
  WalletByAddressOption,
  WalletOption,
} from 'uniswap/src/components/lists/items/types'
import {
  ENSAddressSearchResult,
  SearchResultType,
  StoredWalletSearchResult,
  UnitagSearchResult,
} from 'uniswap/src/features/search/SearchResult'

/** WalletOption → stored shape (persist only type + address). */
export function walletOptionToStoredSearchResult(
  item: WalletByAddressOption | WalletOption,
): StoredWalletSearchResult {
  const address = item.address as Address
  if (item.type === OnchainItemListOptionType.ENSAddress) {
    return { type: SearchResultType.ENSAddress, address }
  }
  if (item.type === OnchainItemListOptionType.Unitag) {
    return { type: SearchResultType.Unitag, address }
  }
  return { type: SearchResultType.WalletByAddress, address }
}

/** Stored wallet results + hydrate data → WalletOption[] for list display. */
export function walletSearchResultsToWalletOptions(
  walletSearchResults: StoredWalletSearchResult[],
  ensNamesByAddress: Record<string, string | null | undefined> | undefined,
  unitagUsernamesByAddress: Record<string, { username?: string }> | undefined,
): WalletOption[] {
  const ensMap = ensNamesByAddress ?? {}
  const unitagMap = unitagUsernamesByAddress ?? {}
  return walletSearchResults.map((r): WalletOption => {
    const address = r.address
    const key = address.toLowerCase()
    const ensName = (ensMap[key] ?? (r as ENSAddressSearchResult).ensName) ?? ''
    const unitag = unitagMap[key]?.username ?? (r as UnitagSearchResult).unitag ?? ''
    if (r.type === SearchResultType.ENSAddress) {
      return { type: OnchainItemListOptionType.ENSAddress, address, ensName }
    }
    if (r.type === SearchResultType.Unitag) {
      return { type: OnchainItemListOptionType.Unitag, address, unitag }
    }
    // WEB-6283: Pass batch-hydrated ENS/unitag so UI can show names without per-address lookups
    const hydratedEns = ensMap[key] ?? null
    const hydratedUnitag = unitagMap[key]?.username ?? null
    return {
      type: OnchainItemListOptionType.WalletByAddress,
      address,
      ...(hydratedEns != null && { ensName: hydratedEns }),
      ...(hydratedUnitag != null && { unitag: hydratedUnitag }),
    }
  })
}
