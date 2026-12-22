/**
 * Normalize local / merged portfolio token balance rows before GraphQL maps them to TokenBalance.
 * Aligns with currencyResolver + Token.standard: rows that are native-by-(chainId, address) must not
 * carry standard ERC20 with a missing address (breaks web currencyKeyFromGraphQL).
 *
 * 仅使用 token.address 或 token.id 中「含冒号」的后缀解析合约地址；不把无冒号的 id 当作地址，
 * 避免空解析时 isNativeByChainAndAddress(chainId, undefined) 把垃圾行误判为原生。
 */

import type { Chain } from '../../types/chain.js'
import { Chain as ChainEnum } from '../../types/chain.js'
import type { PortfolioTokenBalance } from '../../types/dataSource.types.js'
import { TokenStandard } from '../../types/graphql.js'
import { getChainId, isNativeByChainAndAddress } from './currencyResolver.js'
import { getBackendNativeAddress } from './validation.js'

/** 仅从 token.address 或 `id` 的 `chain:rest` 后缀解析；无冒号 id 返回 undefined（与 Portfolio extractChainAndAddress 一致）。 */
function extractResolvedContractAddress(token: PortfolioTokenBalance['token']): string | undefined {
  const raw = token.address
  if (raw != null && typeof raw === 'string' && raw.trim() !== '') {
    return token.chain === ChainEnum.Solana ? raw.trim() : raw.trim().toLowerCase()
  }
  const id = token.id
  if (!id || !id.includes(':')) {
    return undefined
  }
  const parts = id.split(':')
  if (parts.length < 2) {
    return undefined
  }
  const rest = parts.slice(1).join(':').trim()
  if (!rest) {
    return undefined
  }
  return token.chain === ChainEnum.Solana ? rest : rest.toLowerCase()
}

/**
 * Drop rows missing required token identity; fix native rows to schema-consistent standard + address.
 */
export function normalizePortfolioTokenBalancesForGraphQL(
  tokenBalances: PortfolioTokenBalance[],
): PortfolioTokenBalance[] {
  const out: PortfolioTokenBalance[] = []
  for (const balance of tokenBalances) {
    if (!balance?.token?.chain || !balance.token.id) {
      continue
    }
    const chain = balance.token.chain as Chain
    const chainId = getChainId(chain)
    if (chainId == null) {
      continue
    }

    const token = balance.token
    const explicitNative =
      token.standard === TokenStandard.Native || String(token.standard ?? '').toUpperCase() === 'NATIVE'
    const resolved = extractResolvedContractAddress(token)

    if (!explicitNative && (resolved == null || resolved === '')) {
      continue
    }

    const isNativeRow =
      explicitNative || isNativeByChainAndAddress(chainId, resolved === '' ? undefined : resolved)

    if (isNativeRow) {
      const nativeAddr = getBackendNativeAddress(chain)
      const stdOk =
        token.standard === TokenStandard.Native || String(token.standard ?? '').toUpperCase() === 'NATIVE'
      const rawAddr = token.address != null && typeof token.address === 'string' ? token.address.trim() : ''
      const addrOk =
        rawAddr !== '' &&
        (chain === ChainEnum.Solana ? rawAddr === nativeAddr : rawAddr.toLowerCase() === nativeAddr.toLowerCase())

      if (stdOk && addrOk) {
        out.push(balance)
      } else {
        out.push({
          ...balance,
          token: {
            ...token,
            standard: TokenStandard.Native,
            address: nativeAddr,
          },
        })
      }
      continue
    }

    // ERC20 / 其他合约：必须有可解析地址
    if (resolved == null || resolved === '') {
      continue
    }

    const fieldEmpty = token.address == null || (typeof token.address === 'string' && token.address.trim() === '')
    if (fieldEmpty) {
      out.push({
        ...balance,
        token: {
          ...token,
          address: resolved,
        },
      })
    } else {
      out.push(balance)
    }
  }
  return out
}
