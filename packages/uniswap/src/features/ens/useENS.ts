// Copied from https://github.com/Uniswap/interface/blob/main/src/hooks/useENS.ts

import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useAddressFromEns, useENSName } from 'uniswap/src/features/ens/api'
import { ENS_SUFFIX } from 'uniswap/src/features/ens/constants'
import { getValidAddress } from 'uniswap/src/utils/addresses'
import { useDebounce } from 'utilities/src/time/timing'
import { Address } from 'viem'

type UseENSParams = {
  nameOrAddress?: string | null
  chainId?: UniverseChainId
  autocompleteDomain?: boolean
}

/**
 * Given a name or address, does a lookup to resolve to an address and name.
 * When `chainId` is Solana and the user entered an ENS name, `address` is **Base58** (see `useAddressFromEns` / `isSolanaAddress`).
 * @param nameOrAddress ENS name or address
 */
export function useENS({ nameOrAddress, chainId, autocompleteDomain = false }: UseENSParams): {
  loading: boolean
  address?: string | null
  name: string | null
} {
  const debouncedNameOrAddress = useDebounce(nameOrAddress) ?? null
  const validAddress = getValidAddress(debouncedNameOrAddress, false, false)
  const maybeName = validAddress ? null : debouncedNameOrAddress // if it's a valid address then it's not a name

  const { data: name, isLoading: nameFetching } = useENSName(validAddress as Address | undefined)
  const { data: address, isLoading: addressFetching } = useAddressFromEns(
    autocompleteDomain ? getCompletedENSName(maybeName) : maybeName,
    chainId,
  )

  return {
    loading: nameFetching || addressFetching,
    address: validAddress ?? address,

    // if nameOrAddress is a name and there's a valid address resolution, it must be a valid ENS
    name: name ?? (address && nameOrAddress) ?? null,
  }
}

/**
 * When autocomplete is on, turn a single label (e.g. `nick`) into `nick.eth`.
 * Dot-separated input is returned unchanged — ENS supports many TLDs; forcing `.eth` is a common mistake
 * (see ENS docs: Web & Querying → Addresses → forward lookup).
 */
export function getCompletedENSName(name: string | null): string | null {
  if (!name) {
    return null
  }

  const trimmed = name.trim()
  if (trimmed === '') {
    return null
  }

  // If this is the top level uni.eth, we should not query for it as this query will time out.
  // We don't fully understand why this times out but suspect it has to do with the top level ENS record.
  // Other subdomains may have this issue, which is accounted for in usage of the `useENS` hook
  if (trimmed === 'uni') {
    return null
  }

  // Already a multi-label / potential full ENS name — resolve as-is (do not append .eth).
  if (trimmed.includes('.')) {
    return trimmed
  }

  return trimmed.endsWith(ENS_SUFFIX) ? trimmed : trimmed.concat(ENS_SUFFIX)
}
