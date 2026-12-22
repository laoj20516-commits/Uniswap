import { ChainId } from 'uniswap/src/data/tradingApi/__generated__/models/ChainId'
import { EIP7702_SUPPORTED_CHAIN_IDS } from 'uniswap/src/features/smartWallet/eip7702/supportedChainIds'

const TRADING_API_CHAIN_IDS: readonly ChainId[] = Object.values(ChainId).filter(
  (value): value is ChainId => typeof value === 'number',
)

export function toTradingApiChainId(chainId: number): ChainId {
  const mapped = TRADING_API_CHAIN_IDS.find((id) => id === chainId)
  if (mapped === undefined) {
    throw new Error(`chainId ${chainId} is not mapped to Trading API ChainId`)
  }
  return mapped
}

export function toTradingApiChainIds(chainIds: readonly number[]): ChainId[] {
  return chainIds.map((chainId) => toTradingApiChainId(chainId))
}

export const EIP7702_TRADING_API_CHAIN_IDS: ChainId[] = toTradingApiChainIds(
  EIP7702_SUPPORTED_CHAIN_IDS,
)
