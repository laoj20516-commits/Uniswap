import { ContractInput } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  QuickSelectExcludedTokenItem,
  QuickSelectExcludedTokensValType,
  UwULinkAllowlist,
} from 'uniswap/src/features/gating/configs'
import { isAddress } from 'viem'

export const isQuickSelectExcludedTokensValType = (
  x: unknown,
): x is QuickSelectExcludedTokensValType =>
  Array.isArray(x) &&
  x.every((item: unknown): item is QuickSelectExcludedTokenItem => {
    if (typeof item !== 'object' || item === null) {
      return false
    }
    const { chainId, address } = item as QuickSelectExcludedTokenItem
    return (
      typeof chainId === 'number' &&
      Number.isFinite(chainId) &&
      typeof address === 'string' &&
      isAddress(address)
    )
  })

export const isUwULinkAllowlistType = (x: unknown): x is UwULinkAllowlist => {
  const hasFields =
    x !== null &&
    typeof x === 'object' &&
    Object.hasOwn(x, 'contracts') &&
    Object.hasOwn(x, 'tokenRecipients')

  if (!hasFields) {
    return false
  }

  const castedObj = x as { contracts: unknown; tokenRecipients: unknown }

  return Array.isArray(castedObj.contracts) && Array.isArray(castedObj.tokenRecipients)
}

export const isUniverseChainIdArrayType = (x: unknown): x is UniverseChainId[] =>
  Array.isArray(x) && x.every((c: unknown) => typeof c === 'number')

export const isContractInputArrayType = (x: unknown): x is ContractInput[] =>
  Array.isArray(x) &&
  x.every(
    (val) => typeof val.chain === 'string' && (!val.address || typeof val.address === 'string'),
  )
