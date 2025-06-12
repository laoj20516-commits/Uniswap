import { useCallback, useEffect, useState } from 'react'
import {
  useAccount,
  useChainId,
  usePublicClient,
} from 'wagmi'
import { erc20Abi as ERC20_ABI, getAddress, type Address } from 'viem'

import {
  getSupportedTokensForChain,
  type TokenInfo,
} from 'constants/tokens'
import { logger } from 'utils/logger'

/* ------------------------- 返回类型 ------------------------- */
interface UseBestTokenResult {
  bestToken:   TokenInfo | null
  balances:    Record<string, bigint>
  loading:     boolean
  error:       string | null
}

/* ------------------------- Hook 本体 ------------------------ */
export function useBestToken(opts: { autoReload?: boolean } = {}): UseBestTokenResult {
  /* wagmi */
  const { address, isConnected } = useAccount()
  const chainId                  = useChainId()
  const publicClient             = usePublicClient()

  /* local state */
  const [bestToken, setBestToken] = useState<TokenInfo | null>(null)
  const [balances,  setBalances]  = useState<Record<string, bigint>>({})
  const [loading,   setLoading]   = useState(false)
  const [error,     setError]     = useState<string | null>(null)

  /* 1️⃣ 拿到"当前链可用的已验证 Token" ----------------------- */
  const fetchTokens = useCallback((cid: number): TokenInfo[] | null => {
    const tokens = getSupportedTokensForChain(cid, {
      onlyVerified   : true,
      sortByPriority : true,
    })
    logger.debug('[BestToken] list on chain', { cid, tokens })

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
      if (!publicClient) return []

      const calls = tokens
        .map(t => {
          const raw = t.addresses[cid] // 可能 undefined
          return raw
            ? {
                address      : getAddress(raw), // getAddress ⇒ 保证是合法 Address
                abi          : ERC20_ABI,
                functionName : 'balanceOf',
                args         : [owner],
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
      return results.map(r => r.status === 'success' ? r.result : 0n)
    },
    [publicClient],
  )

  /* 3️⃣ 选出余额最高且 >0 的 token -------------------------- */
  const selectBest = useCallback((tokens: TokenInfo[], bals: bigint[]): TokenInfo | undefined => {
    return tokens
      .map((t, i) => ({ t, bal: bals[i] ?? 0n }))
      .sort((a, b) => (b.bal > a.bal ? 1 : -1))
      .find(x => x.bal > 0n)?.t
  }, [])

  /* 4️⃣ 主 effect ---------------------------------------- */
  useEffect(() => {
    let stop = false

    const run = async () => {
      setLoading(true)
      setError(null)

      try {
        if (!isConnected || !address) {
          setBestToken(null)
          setBalances({})
          return
        }

        const tokens = fetchTokens(chainId)
        if (!tokens) return

        const bals   = await fetchBalances(tokens, getAddress(address), chainId)
        if (stop) return

        /* balances 映射 */
        const map: Record<string, bigint> = {}
        tokens.forEach((t, i) => { map[t.symbol] = bals[i] ?? 0n })
        setBalances(map)

        /* best token */
        setBestToken(selectBest(tokens, bals) ?? null)
      } catch (err) {
        logger.error('[BestToken] error', err as Error)
        setError('加载代币或余额失败')
      } finally {
        if (!stop) setLoading(false)
      }
    }

    run()

    if (opts.autoReload) {
      const id = setInterval(run, 60_000)
      return () => { stop = true; clearInterval(id) }
    }
    return () => { stop = true }
  }, [isConnected, address, chainId, fetchTokens, fetchBalances, selectBest, opts.autoReload])

  return { bestToken, balances, loading, error }
}
