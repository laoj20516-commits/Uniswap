/**
 * Blockaid Token Scan API（OpenAPI / blockaid-client-go）使用链名字符串，与 GraphQL Chain 枚举不同。
 * 映射参考 github.com/blockaid-official/blockaid-client-go TokenScanParams.chain（TokenScanSupportedChain）。
 * 未覆盖的链可传 body.blockaidChain 直传上游。
 */
import { CHAIN_ID_TO_CHAIN } from '../../constants/chainAddresses.js'
import { Chain } from '../../types/chain.js'

/** Uniswap GraphQL Chain → Blockaid v0/token/scan `chain` 字段（小写 slug） */
const BLOCKAID_TOKEN_SCAN_CHAIN: Partial<Record<Chain, string>> = {
  [Chain.Ethereum]: 'ethereum',
  [Chain.Polygon]: 'polygon',
  [Chain.Arbitrum]: 'arbitrum',
  [Chain.Optimism]: 'optimism',
  [Chain.Base]: 'base',
  [Chain.Bnb]: 'bsc',
  [Chain.Blast]: 'blast',
  [Chain.Avalanche]: 'avalanche',
  [Chain.Celo]: 'celo',
  [Chain.Worldchain]: 'worldchain',
  [Chain.Soneium]: 'soneium',
  [Chain.Zora]: 'zora',
  [Chain.Zksync]: 'zksync',
  [Chain.Unichain]: 'unichain',
  [Chain.XLayer]: 'xlayer',
  [Chain.Solana]: 'solana',
  [Chain.EthereumSepolia]: 'ethereum-sepolia',
  [Chain.BaseSepolia]: 'base-sepolia',
  [Chain.ArbitrumSepolia]: 'arbitrum-sepolia',
}

const BLOCKAID_CHAIN_OVERRIDE = /^[a-z0-9][a-z0-9_-]{0,63}$/i

function parseGraphqlChain(raw: unknown): Chain | null {
  if (typeof raw !== 'string') {
    return null
  }
  const s = raw.trim()
  if (!s) {
    return null
  }
  const values = Object.values(Chain) as string[]
  return values.includes(s) ? (s as Chain) : null
}

function chainFromChainId(raw: unknown): Chain | null {
  if (raw === null || raw === undefined) {
    return null
  }
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw.trim()) : NaN
  if (!Number.isFinite(n)) {
    return null
  }
  return CHAIN_ID_TO_CHAIN[n] ?? null
}

export function resolveBlockaidTokenScanChainSlug(body: Record<string, unknown>): string | null {
  const override = body.blockaidChain
  if (typeof override === 'string') {
    const t = override.trim().toLowerCase()
    if (BLOCKAID_CHAIN_OVERRIDE.test(t)) {
      return t
    }
    return null
  }

  const gqlChain = parseGraphqlChain(body.chain) ?? chainFromChainId(body.chainId)
  if (!gqlChain) {
    return null
  }

  return BLOCKAID_TOKEN_SCAN_CHAIN[gqlChain] ?? null
}
