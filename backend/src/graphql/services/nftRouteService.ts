/**
 * NFT Route Service
 *
 * Fetches NFT purchase calldata from external NFT aggregator API (Reservoir).
 * 当 RESERVOIR_API_URL 未配置或请求失败时，返回 null（调用方使用占位 0x）。
 */

import axios, { type AxiosInstance } from 'axios'
import { getLogger } from '../../utils/logger.js'
import { Chain } from '../../types/chain.js'
import { getChainId } from '../client.js'

/** Reservoir 支持的链（Reservoir 使用 chainId，此处仅用于判断是否支持） */
const CHAIN_TO_RESERVOIR: Partial<Record<Chain, string>> = {
  [Chain.Ethereum]: 'ethereum',
  [Chain.Polygon]: 'polygon',
  [Chain.Arbitrum]: 'arbitrum',
  [Chain.Optimism]: 'optimism',
  [Chain.Base]: 'base',
  [Chain.Bnb]: 'bnb',
  [Chain.Avalanche]: 'avalanche',
  [Chain.Blast]: 'blast',
  [Chain.Zora]: 'zora',
  [Chain.Zksync]: 'zksync',
  [Chain.Celo]: 'celo',
  [Chain.EthereumSepolia]: 'sepolia',
  [Chain.BaseSepolia]: 'base-sepolia',
  [Chain.ArbitrumSepolia]: 'arbitrum-sepolia',
}

/** Reservoir execute buy 请求体 */
interface ReservoirExecuteBuyRequest {
  tokens: Array<{ tokenId: string; contract: string }>
  taker: string
  /** 可选：预期总价（wei 或 ETH 字符串），用于价格保护 */
  expectedPrice?: string
  /** 可选：仅返回 calldata，不执行；设为 true 获取编码结果 */
  onlyPath?: boolean
}

/** Reservoir 返回的 step item data */
interface ReservoirStepItemData {
  to?: string
  data?: string
  value?: string
  gas?: string
}

interface ReservoirStepItem {
  status?: string
  data?: ReservoirStepItemData
}

interface ReservoirStep {
  items?: ReservoirStepItem[]
}

interface ReservoirExecuteBuyResponse {
  steps?: ReservoirStep[]
  error?: string
  message?: string
}

export interface NftRouteCalldataResult {
  calldata: string
  toAddress: string
  value: string
}

const DEFAULT_TIMEOUT = 15000
const RESERVOIR_API_URL = process.env.RESERVOIR_API_URL || 'https://api.reservoir.tools'
const RESERVOIR_API_KEY = process.env.RESERVOIR_API_KEY

function createReservoirClient(): AxiosInstance {
  return axios.create({
    baseURL: RESERVOIR_API_URL,
    timeout: DEFAULT_TIMEOUT,
    headers: {
      'Content-Type': 'application/json',
      ...(RESERVOIR_API_KEY && { 'x-api-key': RESERVOIR_API_KEY }),
    },
  })
}

/**
 * 调用 Reservoir execute buy API 获取 NFT 购买 calldata
 *
 * @param chain - GraphQL Chain 枚举
 * @param nftTrades - NFT 交易列表（contractAddress, tokenId, amount）
 * @param taker - 购买者地址
 * @param expectedPriceWei - 可选，预期总价（wei 字符串），用于价格保护
 * @returns calldata + toAddress + value，失败时返回 null
 */
export async function getNftRouteCalldataFromReservoir(
  chain: Chain,
  nftTrades: Array<{ contractAddress: string; tokenId: string; amount?: number }>,
  taker: string,
  expectedPriceWei?: string
): Promise<NftRouteCalldataResult | null> {
  if (!nftTrades || nftTrades.length === 0) {
    return null
  }

  const reservoirChain = CHAIN_TO_RESERVOIR[chain]
  if (!reservoirChain) {
    getLogger().debug('nftRouteService: Chain not supported by Reservoir', { chain, chainId: getChainId(chain) })
    return null
  }

  const tokens = nftTrades.map((t) => ({
    tokenId: String(t.tokenId),
    contract: t.contractAddress.toLowerCase().startsWith('0x') ? t.contractAddress : `0x${t.contractAddress}`,
  }))

  const body: ReservoirExecuteBuyRequest = {
    tokens,
    taker: taker.toLowerCase().startsWith('0x') ? taker : `0x${taker}`,
    ...(expectedPriceWei && { expectedPrice: expectedPriceWei }),
    onlyPath: true, // 仅获取路径/calldata，不执行
  }

  try {
    const client = createReservoirClient()
    const chainId = getChainId(chain)
    const response = await client.post<ReservoirExecuteBuyResponse>('/execute/buy/v7', body, {
      params: { chainId }, // Reservoir 支持 chainId (数字) 或 chain (链名)
    })

    const data = response.data
    if (!data?.steps || data.steps.length === 0) {
      getLogger().debug('nftRouteService: Reservoir returned no steps', { chain, tokensCount: tokens.length })
      return null
    }

    // 取第一个 step 的第一个 item 的 data（单笔交易场景）
    const firstStep = data.steps[0]
    const firstItem = firstStep?.items?.[0]
    const itemData = firstItem?.data

    if (!itemData?.data || !itemData?.to) {
      getLogger().debug('nftRouteService: Reservoir step missing calldata or to', {
        chain,
        hasData: !!itemData?.data,
        hasTo: !!itemData?.to,
      })
      return null
    }

    return {
      calldata: itemData.data,
      toAddress: itemData.to,
      value: itemData.value ?? '0',
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    const status = axios.isAxiosError(error) ? error.response?.status : undefined
    getLogger().debug('nftRouteService: Reservoir API error', {
      chain,
      tokensCount: tokens.length,
      error: msg,
      status,
    })
    return null
  }
}
