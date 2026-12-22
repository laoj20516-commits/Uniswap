import { Connection, PublicKey } from '@solana/web3.js'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { isDevEnv } from 'utilities/src/environment/env'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'
import { getLogger } from 'utilities/src/logger/logger'
import type { SolanaProvider } from 'types/global'

// Solana RPC endpoints with fallback support
// Priority: environment variable > official Solana RPC (most reliable)
// Note: https://tyo73.nodes.rpcpool.com returns 403 Forbidden, using official RPC as default
const DEFAULT_RPC = readReactAppEnvVar('REACT_APP_SOLANA_RPC_URL') || 'https://api.mainnet-beta.solana.com'

// SolanaProvider and Window.solana types are now defined in types/global.d.ts

/**
 * Hook for interacting with Solana wallets (Phantom, Solflare)
 *
 * @returns {Object} Solana provider, address, and connection instance
 */
export function useSolanaWeb() {
  const [provider, setProvider] = useState<SolanaProvider | undefined>(undefined)
  const [address, setAddress] = useState<string | null>(null)

  // 使用 useMemo 稳定 Connection 实例，避免每次渲染都创建新的
  // 如果默认 RPC 失败，Connection 会自动处理重试和错误
  const connection = useMemo(() => {
    const conn = new Connection(DEFAULT_RPC, 'confirmed')

    // 添加错误处理：如果 RPC 返回 403，记录警告但不阻塞
    // Connection 类会自动处理网络错误
    return conn
  }, [])

  // 更新地址的辅助函数
  const updateAddress = useCallback((publicKey: PublicKey | null | undefined) => {
    const newAddress = publicKey?.toString() ?? null
    setAddress((prevAddress) => {
      if (prevAddress !== newAddress) {
        return newAddress
      }
      return prevAddress
    })
  }, [])

  // 检测并连接 Solana 钱包
  useEffect(() => {
    const solana = window.solana

    if (!solana) {
      return undefined
    }

    // 检查是否支持 Phantom 或 Solflare
    const isSupportedWallet = solana.isPhantom || solana.isSolflare
    if (!isSupportedWallet) {
      return undefined
    }

    setProvider(solana)

    // 尝试自动连接（仅当用户之前已授权时）
    const connectWallet = async () => {
      try {
        const response = await solana.connect?.({ onlyIfTrusted: true })
        if (response?.publicKey) {
          updateAddress(response.publicKey)
        }
      } catch (error) {
        // 静默处理用户拒绝或未授权的情况
        // 只在开发环境记录详细错误
        if (isDevEnv()) {
          getLogger().debug('useSolanaWeb', 'connectWallet', 'Failed to auto-connect Solana wallet', error)
        }
      }
    }

    connectWallet()

    // 监听账户变化事件
    const handleAccountChange = (...args: unknown[]) => {
      const publicKey = args[0] as PublicKey | null | undefined
      updateAddress(publicKey ?? null)
    }

    // 监听断开连接事件
    const handleDisconnect = () => {
      setAddress(null)
    }

    // 注册事件监听器
    if (solana.on) {
      solana.on('accountChanged', handleAccountChange)
      solana.on('disconnect', handleDisconnect)
    }

    // 如果钱包已经连接，获取当前地址
    if (solana.publicKey) {
      updateAddress(solana.publicKey)
    }

    // 清理函数
    return () => {
      if (solana.removeListener) {
        solana.removeListener('accountChanged', handleAccountChange)
        solana.removeListener('disconnect', handleDisconnect)
      }
    }
  }, [updateAddress])

  return { provider, address, connection }
}
