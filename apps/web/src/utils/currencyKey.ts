import { Currency } from '@uniswap/sdk-core'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import {
  Chain,
  TokenStandard,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { fromGraphQLChain } from 'uniswap/src/features/chains/utils'
import { getValidAddress, isSolanaAddress } from 'uniswap/src/utils/addresses'
import { isNativeCurrencyAddress } from 'uniswap/src/utils/currencyId'

export type CurrencyKey = string

export function buildCurrencyKey(chainId: UniverseChainId, address: string): CurrencyKey {
  // We lowercase for compatibility/indexability between gql tokens and sdk currencies
  return `${chainId}-${address.toLowerCase()}`
}

export function currencyKey(currency: Currency): CurrencyKey {
  return buildCurrencyKey(currency.chainId, currency.isToken ? currency.address : NATIVE_CHAIN_ID)
}

function normalizeGraphQLAddressField(address: string | null | undefined): string | null {
  if (address == null) {
    return null
  }
  const trimmed = address.trim()
  if (trimmed === '' || trimmed.toLowerCase() === 'null') {
    return null
  }
  return trimmed
}

/**
 * Resolve contract address from GraphQL Token fields — aligned with backend getTokenIdentity /
 * portfolioTokenBalanceNormalize (chain-prefixed id suffix; literal "null" is not an address).
 */
function resolveGraphQLContractAddress(contract: {
  id?: string | null
  address?: string | null
  chain: Chain
}): string | null {
  const fromField = normalizeGraphQLAddressField(contract.address ?? undefined)
  if (fromField != null) {
    return contract.chain === Chain.Solana ? fromField : fromField.toLowerCase()
  }

  const id = contract.id
  if (!id || !id.includes(':')) {
    return null
  }
  const parts = id.split(':')
  if (parts.length < 2) {
    return null
  }
  const rest = parts.slice(1).join(':').trim()
  if (!rest || rest.toLowerCase() === 'null') {
    return null
  }
  return contract.chain === Chain.Solana ? rest : rest.toLowerCase()
}

/**
 * Build a web balance-map key from GraphQL token identity.
 * Native detection matches packages/uniswap `buildCurrency` + `isNativeCurrencyAddress` (null / chain
 * native address → native key), not `standard` alone — backend may still mislabel standard on legacy rows.
 */
export function currencyKeyFromGraphQL(contract: {
  id?: string | null
  address?: string | null
  chain: Chain
  standard?: TokenStandard | string | null
}): CurrencyKey {
  const chainId = fromGraphQLChain(contract.chain)
  if (!chainId) {
    throw new Error('Unsupported chain from pools query')
  }

  const standardUpper = contract.standard ? String(contract.standard).toUpperCase() : ''
  const explicitNative = standardUpper === TokenStandard.Native || standardUpper === NATIVE_CHAIN_ID
  const resolvedAddress = resolveGraphQLContractAddress(contract)

  if (explicitNative || isNativeCurrencyAddress(chainId, resolvedAddress)) {
    return buildCurrencyKey(chainId, NATIVE_CHAIN_ID)
  }

  if (!resolvedAddress) {
    throw new Error('Non-native token missing address')
  }

  if (chainId === UniverseChainId.Solana) {
    if (!isSolanaAddress(resolvedAddress)) {
      throw new Error('Invalid contract address')
    }
  } else if (!getValidAddress(resolvedAddress, false, false)) {
    throw new Error('Invalid contract address')
  }

  return buildCurrencyKey(chainId, resolvedAddress)
}
