/**
 * AlphaRouter 用 Currency 解析：本地元数据（registry + tokenInfoFromRpc.json）优先，最后才 getTokenInfo/RPC。
 */
import { Currency, Token, isNativeCurrency, isToken } from '@laotl5342/sdk-core'
import { getChainId } from '../../constants/chainAddresses.js'
import { currencyFromChainAndAddress } from '../../graphql/utils/currencyResolver.js'
import { getLocalTokenMetadata } from '../tokenMetadataLocal.js'
import type { Chain } from '../../types/chain.js'

function tokenMatchesLocalMetadata(base: Token, local: { decimals: number; symbol: string; name: string }): boolean {
  return base.decimals === local.decimals && base.symbol === local.symbol && base.name === local.name
}

/**
 * 1. {@link currencyFromChainAndAddress}（已含 registry + tokenInfoFromRpc.json）
 * 2. 本地元数据与 resolver 不一致时重建 Token
 * 3. 仍未覆盖的 ERC20 才 `getTokenInfo`（文件/缓存/list/RPC 全链路）
 */
export async function resolveCurrencyForAlphaRouter(
  chain: Chain,
  token: string,
): Promise<Currency | null> {
  const base = currencyFromChainAndAddress(chain, token)
  if (!base) {
    return null
  }
  if (isNativeCurrency(base) || !isToken(base)) {
    return base
  }

  const local = getLocalTokenMetadata(chain, base.address)
  if (local) {
    if (tokenMatchesLocalMetadata(base, local)) {
      return base
    }
    return new Token(getChainId(chain), base.address, local.decimals, local.symbol, local.name, true)
  }

  const chainId = getChainId(chain)
  const { getTokenInfo } = await import('../quoteService.blockchain.js')
  const info = await getTokenInfo(token, chainId)
  const symbol = info.symbol ?? base.symbol ?? undefined
  const name = info.name ?? base.name ?? symbol
  if (info.decimals === base.decimals && symbol === base.symbol && name === base.name) {
    return base
  }
  return new Token(chainId, base.address, info.decimals, symbol, name, true)
}
