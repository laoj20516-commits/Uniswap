import { useCallback, useEffect, useRef, useState } from 'react'
import type { TronWeb as TronWebType } from 'tronweb'
import { isDevEnv } from 'utilities/src/environment/env'
import { getLogger } from 'utilities/src/logger/logger'

// 轮询间隔（毫秒）
const POLL_INTERVAL = 500

// Window.tronWeb type is now defined in types/global.d.ts

/**
 * 判断当前 tronWeb 是否主网
 *
 * @param tronWeb - TronWeb 实例
 * @returns {boolean} 是否为主网
 */
function isTronMainnet(tronWeb: TronWebType): boolean {
  return (
    !!tronWeb &&
    typeof tronWeb.fullNode?.host === 'string' &&
    tronWeb.fullNode.host.includes('trongrid.io')
  )
}

/**
 * Hook for interacting with Tron wallets (TronLink, etc.)
 *
 * Uses polling to detect wallet injection and account changes since TronWeb
 * doesn't provide event-based APIs for account changes.
 *
 * @returns {Object} TronWeb instance, connected address, and mainnet status
 */
export function useTronWeb() {
  const [tronWeb, setTronWeb] = useState<TronWebType | null>(null)
  const [address, setAddress] = useState<string | null>(null)
  const [isTron, setIsTron] = useState(false)

  // 使用 ref 存储上次的值，避免不必要的状态更新
  const lastStateRef = useRef<{
    tronWeb: TronWebType | null
    address: string | null
    isTron: boolean
  }>({
    tronWeb: null,
    address: null,
    isTron: false,
  })

  // 更新状态的辅助函数
  const updateState = useCallback(
    (newTronWeb: TronWebType | null, newAddress: string | null, newIsTron: boolean) => {
      const lastState = lastStateRef.current
      if (
        lastState.tronWeb !== newTronWeb ||
        lastState.address !== newAddress ||
        lastState.isTron !== newIsTron
      ) {
        setTronWeb(newTronWeb)
        setAddress(newAddress)
        setIsTron(newIsTron)
        lastStateRef.current = {
          tronWeb: newTronWeb,
          address: newAddress,
          isTron: newIsTron,
        }
      }
    },
    [],
  )

  useEffect(() => {
    const checkTronWeb = () => {
      try {
        const injected = window.tronWeb

        if (
          injected &&
          injected.fullNode?.host &&
          injected.defaultAddress?.base58 &&
          isTronMainnet(injected)
        ) {
          const base58 = injected.defaultAddress.base58
          const isMainnet = isTronMainnet(injected)
          updateState(injected, base58, isMainnet)
        } else {
          // 钱包未注入或不在主网
          updateState(null, null, false)
        }
      } catch (error) {
        // 处理检查过程中的错误
        if (isDevEnv()) {
          getLogger().debug('useTronWeb', 'checkTronWeb', 'Error checking TronWeb', error)
        }
        updateState(null, null, false)
      }
    }

    // 立即检查一次
    checkTronWeb()

    // 设置轮询定时器
    const timer = setInterval(checkTronWeb, POLL_INTERVAL)

    // 清理函数
    return () => {
      clearInterval(timer)
    }
  }, [updateState])

  return { tronWeb, address, isTron }
}
