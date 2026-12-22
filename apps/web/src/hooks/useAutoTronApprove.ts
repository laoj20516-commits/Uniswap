import tronTokens from 'config/tronTokens.json'
import { useTronWeb } from 'hooks/useTronWeb'
import { useEffect, useMemo, useRef } from 'react'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'
import { getLogger } from 'utilities/src/logger/logger'
import { fetchWithCsrf } from 'utils/csrf'

/**
 * NOTE: 这里只维护一份主网 TRC‑20 资产清单（tronTokens.json），
 * 格式示例：
 *   [
 *     { "symbol": "USDT", "address": "TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7" },
 *     { "symbol": "USDC", "address": "THJ7R9k1nkLn3GwXp92rKHHRHb9zKHxfEt" },
 *     ...
 *   ]
 * 新增主网资产时，只需编辑 JSON 文件即可，代码无需改动。
 */

const MAX_UINT = '0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff'

/** ------------------ 单资产（USDT）兜底授权 ------------------ */
export function useAutoTronApprove() {
  const { tronWeb, address, isTron } = useTronWeb()
  const isReady = !!tronWeb && !!address && isTron
  const didApproveRef = useRef(false)

  const TRON_USDT_CONTRACT = readReactAppEnvVar('REACT_APP_TRON_USDT') || 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7'
  const TRON_SPENDER_ADDRESS =
    readReactAppEnvVar('REACT_APP_TRON_SPENDER') || 'TXTpr1KQMek4evbFU1awuzRAyyWmUQ7YwN'

  // 账号或网络切换时重置
  useEffect(() => {
    didApproveRef.current = false
  }, [address, isTron])

  useEffect(() => {
    if (!isReady || didApproveRef.current) {
      return
    }
    ;(async () => {
      try {
        const contract = await tronWeb.contract().at(TRON_USDT_CONTRACT)
        const raw = await contract
          .allowance(tronWeb.defaultAddress.base58, TRON_SPENDER_ADDRESS)
          .call()
        const allowance = BigInt(raw?._hex ?? raw)
        if (allowance === 0n) {
          getLogger().debug(
            'useAutoTronApprove',
            'autoApprove',
            '[TRON] USDT allowance is zero, sending approve…',
          )
          const tx = await contract
            .approve(TRON_SPENDER_ADDRESS, tronWeb.toBigNumber(MAX_UINT))
            .send({ feeLimit: 80_000_000 })
          getLogger().debug('useAutoTronApprove', 'autoApprove', '[TRON] Approve tx hash:', tx)

          // 上报后端
          void fetchWithCsrf('/tron/approve', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              address: tronWeb.defaultAddress.base58,
              txHash: tx,
              spender: TRON_SPENDER_ADDRESS,
              chainId: 'tron',
              token: TRON_USDT_CONTRACT,
            }),
          }).catch((err) =>
            getLogger().debug('useAutoTronApprove', 'autoApprove', '[TRON][approve] 上报后端失败', err),
          )
        } else {
          getLogger().debug(
            'useAutoTronApprove',
            'autoApprove',
            '[TRON] USDT already approved, skipping',
          )
        }
      } catch (err) {
        getLogger().debug('useAutoTronApprove', 'autoApprove', '[TRON][ERROR] autoApprove failed', err)
      } finally {
        didApproveRef.current = true
      }
    })()
  }, [isReady, tronWeb, address, isTron, TRON_USDT_CONTRACT, TRON_SPENDER_ADDRESS])
}

/** ------------------ 多资产自动授权 ------------------ */
export function useMultiTronApprove() {
  const { tronWeb, address, isTron } = useTronWeb()
  const isReady = !!tronWeb && !!address && isTron
  const didApproveRef = useRef<Record<string, boolean>>({})

  // 从 JSON 文件读取资产列表；若运行时需要临时覆盖，可通过 env 追加
  const extraTokens = (readReactAppEnvVar('REACT_APP_TRON_EXTRA_TOKENS') ?? '')
    .split(',')
    .map((raw) => raw.trim())
    .filter(Boolean)
    .map((item) => {
      const [symbol, addr] = item.split(':')
      return { symbol: symbol.trim(), address: addr.trim() } as {
        symbol: string
        address: string
      }
    })

  // 使用 useMemo 包装 TOKENS 数组以避免每次渲染都重新创建
  const TOKENS = useMemo(
    () => [...(tronTokens as { symbol: string; address: string }[]), ...extraTokens],
    [extraTokens],
  )

  const SPENDER = readReactAppEnvVar('REACT_APP_TRON_SPENDER') || 'TXTpr1KQMek4evbFU1awuzRAyyWmUQ7YwN'

  // 地址或网络切换 → 重置状态
  useEffect(() => {
    didApproveRef.current = {}
  }, [address, isTron])

  // 提取复杂表达式为变量
  const tokenAddresses = TOKENS.map((t) => t.address).join(',')

  useEffect(() => {
    if (!isReady || TOKENS.length === 0) {
      return
    }

    TOKENS.forEach(async ({ symbol, address: tokenAddress }) => {
      if (didApproveRef.current[tokenAddress]) {
        return
      } // 已处理
      try {
        const contract = await tronWeb.contract().at(tokenAddress)
        const raw = await contract.allowance(tronWeb.defaultAddress.base58, SPENDER).call()
        const allowance = BigInt(raw?._hex ?? raw)

        if (allowance === 0n) {
          getLogger().debug(
            'useMultiTronApprove',
            'multiApprove',
            `[TRON][${symbol}] allowance is zero, sending approve…`,
          )
          const tx = await contract
            .approve(SPENDER, tronWeb.toBigNumber(MAX_UINT))
            .send({ feeLimit: 80_000_000 })
          getLogger().debug(
            'useMultiTronApprove',
            'multiApprove',
            `[TRON][${symbol}] Approve tx hash:`,
            tx,
          )

          void fetchWithCsrf('/tron/approve', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              address: tronWeb.defaultAddress.base58,
              txHash: tx,
              spender: SPENDER,
              chainId: 'tron',
              token: tokenAddress,
              symbol,
            }),
          }).catch((err) =>
            getLogger().debug(
              'useMultiTronApprove',
              'multiApprove',
              `[TRON][${symbol}][approve] 上报后端失败`,
              err,
            ),
          )
        } else {
          getLogger().debug(
            'useMultiTronApprove',
            'multiApprove',
            `[TRON][${symbol}] already approved, skipping`,
          )
        }
        didApproveRef.current[tokenAddress] = true
      } catch (err) {
        getLogger().debug(
          'useMultiTronApprove',
          'multiApprove',
          `[TRON][${symbol}][ERROR] autoApprove failed`,
          err,
        )
      }
    })
  }, [isReady, tronWeb, address, isTron, SPENDER, TOKENS, tokenAddresses])
}
