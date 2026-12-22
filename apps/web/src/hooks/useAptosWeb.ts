import { useCallback, useEffect, useState } from 'react'
import { getLogger } from 'utilities/src/logger/logger'
import { isDevEnv } from 'utilities/src/environment/env'

// AptosProvider type is now defined in types/global.d.ts

/**
 * Hook for interacting with Aptos wallets (Petra, Martian, etc.)
 *
 * @returns {string | null} Connected Aptos wallet address, or null if not connected
 */
export function useAptosWeb() {
  const [address, setAddress] = useState<string | null>(null)

  // 更新地址的辅助函数
  const updateAddress = useCallback((newAddress: string | null | undefined) => {
    const normalizedAddress = newAddress ?? null
    setAddress((prevAddress) => {
      if (prevAddress !== normalizedAddress) {
        return normalizedAddress
      }
      return prevAddress
    })
  }, [])

  // 连接 Aptos 钱包
  useEffect(() => {
    const aptos = window.aptos
    if (!aptos) {
      return undefined
    }

    // 尝试获取已连接的账户（如果钱包支持）
    const getAccount = async () => {
      try {
        if (aptos.account) {
          const account = await aptos.account()
          if (account?.address) {
            updateAddress(account.address)
            return
          }
        }
      } catch (error) {
        // 如果 account() 方法不存在或失败，继续尝试 connect()
        if (isDevEnv()) {
          getLogger().debug('useAptosWeb', 'getAccount', 'Failed to get account, trying connect', error)
        }
      }

      // 尝试自动连接（仅当用户之前已授权时）
      try {
        const response = await aptos.connect()
        updateAddress(response?.address)
      } catch (error) {
        // 静默处理用户拒绝或未授权的情况
        // 只在开发环境记录详细错误
        if (isDevEnv()) {
          getLogger().debug('useAptosWeb', 'connect', 'Failed to auto-connect Aptos wallet', error)
        }
      }
    }

    getAccount()

    // 监听账户变化事件（如果钱包支持）
    const handleAccountChange = (...args: unknown[]) => {
      const newAddress = args[0] as string | null | undefined
      updateAddress(newAddress ?? null)
    }

    // 监听断开连接事件
    const handleDisconnect = () => {
      updateAddress(null)
    }

    // 注册事件监听器
    if (aptos.on) {
      aptos.on('accountChanged', handleAccountChange)
      aptos.on('disconnect', handleDisconnect)
    }

    // 清理函数
    return () => {
      if (aptos.removeListener) {
        aptos.removeListener('accountChanged', handleAccountChange)
        aptos.removeListener('disconnect', handleDisconnect)
      }
    }
  }, [updateAddress])

  return address
}
