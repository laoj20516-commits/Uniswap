/**
 * 本地代币元数据（不调 RPC）：与 getTokenInfo 优先级 0–1 对齐。
 *
 * 1. chainAddresses 已知币（ERC20_ADDRESSES / 稳定币）+ erc20TokenMetadata 展示名
 * 2. tokenInfoFromRpc.json（generate:token-info-from-rpc）
 */
import {
  getChainId,
  getErc20SymbolByChainAndAddress,
  getKnownTokenDecimalsByChain,
  UNKNOWN_TOKEN_SYMBOL,
} from '../constants/chainAddresses.js'
import { getTokenMetadata } from '../scripts/erc20TokenMetadata.js'
import type { Chain } from '../types/chain.js'
import { getTokenInfoFromRpcFile, type TokenInfoFromRpc } from './tokenInfoFromRpcLoader.js'

function isAcceptableLocalMetadata(info: TokenInfoFromRpc): boolean {
  return (
    info.decimals > 0 &&
    info.symbol !== UNKNOWN_TOKEN_SYMBOL &&
    info.name !== 'Unknown Token'
  )
}

/**
 * 从 registry 或 tokenInfoFromRpc.json 解析 decimals/symbol/name；未命中返回 null。
 */
export function getLocalTokenMetadata(chain: Chain, address: string): TokenInfoFromRpc | null {
  const knownDecimals = getKnownTokenDecimalsByChain(chain, address)
  if (knownDecimals != null) {
    const erc20Key = getErc20SymbolByChainAndAddress(chain, address)
    const meta = erc20Key ? getTokenMetadata(erc20Key) : undefined
    const info: TokenInfoFromRpc = {
      decimals: knownDecimals,
      symbol: meta?.symbol ?? erc20Key ?? UNKNOWN_TOKEN_SYMBOL,
      name: meta?.name ?? meta?.symbol ?? erc20Key ?? 'Unknown Token',
    }
    return isAcceptableLocalMetadata(info) ? info : null
  }

  const fromFile = getTokenInfoFromRpcFile(getChainId(chain), address)
  if (fromFile && isAcceptableLocalMetadata(fromFile)) {
    return fromFile
  }
  return null
}
