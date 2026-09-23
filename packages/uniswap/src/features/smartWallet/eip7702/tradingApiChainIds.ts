import { ChainId } from 'uniswap/src/data/tradingApi/__generated__/models/ChainId'
import { EIP7702_SUPPORTED_CHAIN_IDS } from 'uniswap/src/features/smartWallet/eip7702/supportedChainIds'

const NUMERIC_TO_TRADING_API_CHAIN_ID: Partial<Record<number, ChainId>> = {
  1: ChainId._1,
  10: ChainId._10,
  56: ChainId._56,
  130: ChainId._130,
  137: ChainId._137,
  324: ChainId._324,
  480: ChainId._480,
  1868: ChainId._1868,
  8453: ChainId._8453,
  42161: ChainId._42161,
  42220: ChainId._42220,
  43114: ChainId._43114,
  81457: ChainId._81457,
  7777777: ChainId._7777777,
  59144: ChainId._59144,
  11155111: ChainId._11155111,
}

export function toTradingApiChainId(chainId: number): ChainId {
  const mapped = NUMERIC_TO_TRADING_API_CHAIN_ID[chainId]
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
