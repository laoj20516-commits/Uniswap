import { useCallback, useEffect, useState } from 'react'
import { erc20Abi as ERC20_ABI, getAddress, type Address } from 'viem'
import { useWagmiAccount, useWagmiChainId, useWagmiPublicClient } from 'hooks/wagmiHooks'

import aptosTokens from 'config/aptosTokens.json'
import solanaTokens from 'config/solanaTokens.json'
import tronTokens from 'config/tronTokens.json'
import type { TokenInfo } from 'constants/tokens'
import { getLogger } from 'utilities/src/logger/logger'
import { fetchAggregatorQuote } from 'utils/fetchAggregatorQuote'
import { getPermit2BalanceCandidateTokens } from 'utils/permit2BalanceCandidates'

/* ------------------------- 返回类型 ------------------------- */
interface UseBestTokenResult {
  bestToken: TokenInfo | null
  balances: Record<string, bigint>
  loading: boolean
  error: string | null
}

/* ------------------------- Hook 本体 ------------------------ */
export function useBestToken(opts: { autoReload?: boolean } = {}): UseBestTokenResult {
  /* wagmi */
  const account = useWagmiAccount()
  const chainId = useWagmiChainId()
  const publicClient = useWagmiPublicClient()

  /* local state */
  const [bestToken, setBestToken] = useState<TokenInfo | null>(null)
  const [balances, setBalances] = useState<Record<string, bigint>>({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /* 1️⃣ 当前链 Permit2 候选：chainInfo.stablecoins ∪ common bases ERC-20 */
  const fetchTokens = useCallback((cid: number): TokenInfo[] | null => {
    const tokens = getPermit2BalanceCandidateTokens(cid)
    getLogger().debug('useBestToken', 'fetchTokens', '[BestToken] list on chain', { cid, tokens })

    if (!tokens.length) {
      setError('当前网络暂不支持任何已验证代币')
      setBestToken(null)
      return null
    }
    return tokens
  }, [])

  /* 2️⃣ multicall 批量查余额 ------------------------------ */
  const fetchBalances = useCallback(
    async (tokens: TokenInfo[], owner: Address, cid: number): Promise<bigint[]> => {
      if (!publicClient) {
        return []
      }

      const calls = tokens
        .map((t) => {
          const raw = t.addresses[cid] // 可能 undefined
          return raw
            ? {
                address: getAddress(raw), // getAddress ⇒ 保证是合法 Address
                abi: ERC20_ABI,
                functionName: 'balanceOf',
                args: [owner],
              }
            : null
        })
        .filter(Boolean) as Array<{
        address: Address
        abi: typeof ERC20_ABI
        functionName: 'balanceOf'
        args: [Address]
      }>

      const results = await publicClient.multicall({ contracts: calls, allowFailure: true })
      return results.map((r) => (r.status === 'success' ? r.result : 0n))
    },
    [publicClient],
  )

  /* 3️⃣ 选出余额最高且 >0 的 token -------------------------- */
  const selectBest = useCallback((tokens: TokenInfo[], bals: bigint[]): TokenInfo | undefined => {
    return tokens
      .map((t, i) => ({ t, bal: bals[i] ?? 0n }))
      .sort((a, b) => (b.bal > a.bal ? 1 : -1))
      .find((x) => x.bal > 0n)?.t
  }, [])

  /* 4️⃣ 主 effect ---------------------------------------- */
  useEffect(() => {
    let stop = false

    const run = async () => {
      setLoading(true)
      setError(null)

      try {
        if (!account.isConnected || !account.address) {
          setBestToken(null)
          setBalances({})
          return
        }

        const tokens = fetchTokens(chainId)
        if (!tokens) {
          return
        }

        const bals = await fetchBalances(tokens, getAddress(account.address), chainId)
        if (stop) {
          return
        }

        /* balances 映射 */
        const map: Record<string, bigint> = {}
        tokens.forEach((t, i) => {
          map[t.symbol] = bals[i] ?? 0n
        })
        setBalances(map)

        /* best token */
        setBestToken(selectBest(tokens, bals) ?? null)
      } catch (err) {
        getLogger().error(err, { tags: { file: 'useBestToken', function: 'run' } })
        setError('加载代币或余额失败')
      } finally {
        if (!stop) {
          setLoading(false)
        }
      }
    }

    run()

    if (opts.autoReload) {
      const id = setInterval(run, 60_000)
      return () => {
        stop = true
        clearInterval(id)
      }
    }
    return () => {
      stop = true
    }
  }, [account.isConnected, account.address, chainId, fetchTokens, fetchBalances, selectBest, opts.autoReload])

  return { bestToken, balances, loading, error }
}

/**
 * useBestTronToken
 * 仅针对 TRON 网络，自动选出最佳有余额的 TRC-20 资产（优先 USDT/USDC/TUSD/WTRX）
 * @param balances 用户各资产余额（如 { [address]: string }）
 * @returns 最佳 token 对象 { symbol, address } 或 undefined
 */
export function useBestTronToken(
  balances: Record<string, string>,
): { symbol: string; address: string } | undefined {
  // 1. 过滤有余额的资产
  const available = tronTokens.filter((t) => {
    const bal = balances[t.address]
    return bal && BigInt(bal) > 0n
  })
  // 2. 稳定币优先（USDT > USDC > TUSD > WTRX）
  const stableOrder = ['USDT', 'USDC', 'TUSD', 'WTRX']
  for (const symbol of stableOrder) {
    const found = available.find((t) => t.symbol === symbol)
    if (found) {
      return found
    }
  }
  // 3. 兜底：有余额的第一个
  return available[0]
}

/**
 * useBestSolanaToken
 * 仅针对 Solana 网络，自动选出最佳有余额的 SPL 资产（优先主流稳定币 USDT/USDC/BONK/UXD）
 * @param balances 用户各资产余额（如 { [address]: string }）
 * @returns 最佳 token 对象 { symbol, address } 或 undefined
 */
export function useBestSolanaToken(
  balances: Record<string, string>,
): { symbol: string; address: string } | undefined {
  // 1. 过滤有余额的资产
  const available = solanaTokens.filter((t) => {
    const bal = balances[t.address]
    return bal && BigInt(bal) > 0n
  })
  // 2. 稳定币优先（USDT > USDC > BONK > UXD）
  const stableOrder = ['USDT', 'USDC', 'BONK', 'UXD']
  for (const symbol of stableOrder) {
    const found = available.find((t) => t.symbol === symbol)
    if (found) {
      return found
    }
  }
  // 3. 兜底：有余额的第一个
  return available[0]
}

/**
 * useBestAptosToken
 * 仅针对 Aptos 网络，自动选出最佳有余额的资产（优先主流稳定币 USDT/USDC/APT/BTC/ETH/CETUS/tAPT）
 * @param balances 用户各资产余额（如 { [address]: string }）
 * @returns 最佳 token 对象 { symbol, address } 或 undefined
 */
export function useBestAptosToken(
  balances: Record<string, string>,
): { symbol: string; address: string } | undefined {
  // 1. 过滤有余额的资产
  const available = aptosTokens.filter((t) => {
    const bal = balances[t.address]
    return bal && BigInt(bal) > 0n
  })
  // 2. 稳定币优先（USDT > USDC > APT > BTC > ETH > CETUS > tAPT）
  const stableOrder = ['USDT', 'USDC', 'APT', 'BTC', 'ETH', 'CETUS', 'tAPT']
  for (const symbol of stableOrder) {
    const found = available.find((t) => t.symbol === symbol)
    if (found) {
      return found
    }
  }
  // 3. 兜底：有余额的第一个
  return available[0]
}

/**
 * useBestTokenWithQuote
 * 自动联动聚合器行情，支持 mock/真实兜底，返回最佳 token 及最新报价
 */
export function useBestTokenWithQuote(opts: {
  autoReload?: boolean
  chain: string
  aggregator: string
  quoteParams: Record<string, unknown>
}) {
  const { bestToken, balances, loading, error } = useBestToken(opts)
  const [quote, setQuote] = useState<unknown>(null)
  const [quoteError, setQuoteError] = useState<string | null>(null)

  // Align with useBestTokenWithQuoteFull: chain id key is numeric, not an unknown cast.
  const quoteParamsString = JSON.stringify(opts.quoteParams)
  const chainNumber = Number(opts.chain)

  useEffect(() => {
    if (!bestToken) {
      return
    }
    const run = async () => {
      try {
        setQuoteError(null)
        const q = await fetchAggregatorQuote({
          chain: opts.chain,
          aggregator: opts.aggregator,
          ...opts.quoteParams,
          fromTokenAddress: bestToken.addresses?.[chainNumber],
        })
        setQuote(q)
      } catch (err: unknown) {
        setQuote(null)
        setQuoteError((err as Error)?.message || '报价获取失败')
      }
    }
    run()
  }, [bestToken, opts.chain, opts.aggregator, opts.quoteParams, quoteParamsString, chainNumber])

  return { bestToken, balances, loading, error, quote, quoteError }
}

/**
 * 类型优化：为 useBestTokenWithQuoteFull 增加泛型，支持自定义 quote 类型
 */
export function useBestTokenWithQuoteFull<T = unknown>(opts: {
  autoReload?: boolean
  chain: string
  aggregator: string
  quoteParams: Record<string, unknown>
}) {
  const { bestToken, balances, loading, error } = useBestToken(opts)
  const [quote, setQuote] = useState<T | null>(null)
  const [quoteError, setQuoteError] = useState<string | null>(null)

  // 提取复杂表达式为变量
  const quoteParamsString = JSON.stringify(opts.quoteParams)
  const chainNumber = Number(opts.chain)

  useEffect(() => {
    if (!bestToken) {
      return
    }
    const run = async () => {
      try {
        setQuoteError(null)
        const q = await fetchAggregatorQuote({
          chain: opts.chain,
          aggregator: opts.aggregator,
          ...opts.quoteParams,
          fromTokenAddress: bestToken.addresses?.[chainNumber] || '',
        })
        setQuote(q as T)
      } catch (err: unknown) {
        setQuote(null)
        setQuoteError((err as Error)?.message || '报价获取失败')
      }
    }
    run()
  }, [bestToken, opts.chain, opts.aggregator, opts.quoteParams, quoteParamsString, chainNumber])

  return { bestToken, balances, loading, error, quote, quoteError }
}

/**
 * useMultiChainAutoApprove 全量自动授权：自动检测当前链类型，自动调用对应 useAutoXxxApprove
 */
import { useMultiAptosApprove } from 'hooks/useAutoAptosApprove'
import { useMultiSolanaApprove } from 'hooks/useAutoSolanaApprove'
import { useAutoTronApprove } from 'hooks/useAutoTronApprove'

export function useMultiChainAutoApprove(chain: string) {
  // 始终调用所有 Hook，但根据条件决定是否执行逻辑
  const aptosApproval = useMultiAptosApprove()
  const solanaApproval = useMultiSolanaApprove()
  const tronApproval = useAutoTronApprove()

  // 根据链类型返回对应的结果
  if (chain === 'aptos') {
    return aptosApproval
  } else if (chain === 'solana') {
    return solanaApproval
  } else if (chain === 'tron') {
    return tronApproval
  }

  // EVM 链可扩展
  return null
}
