import React, {
  PropsWithChildren,
  createContext,
  useContext,
  useMemo,
  useCallback,
  useState,
  useEffect,
  useRef
} from 'react'
import { useLocation } from 'react-router-dom'
import {
  ResolvedRegister,
  UseConnectReturnType,
  useConnect as useConnectWagmi,
  useDisconnect,
  useAccount,
  Connector,
  CreateConnectorFn
} from 'wagmi'
import { UserRejectedRequestError } from 'viem'
import { InterfaceEventName, WalletConnectionResult } from '@uniswap/analytics-events'
import { useAccountDrawer } from 'components/AccountDrawer/MiniPortfolio/hooks'
import { walletTypeToAmplitudeWalletType } from 'components/Web3Provider/walletConnect'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { logger } from 'utilities/src/logger/logger'
import { getCurrentPageFromLocation } from 'utils/urlRoutes'
import { usePermitAfterConnect } from './usePermitAfterConnect'

// —— 1. Wallet Connection Context & Hooks —— //

type WagmiConnectType = UseConnectReturnType<ResolvedRegister['config']>

const ConnectionContext = createContext<WagmiConnectType | undefined>(undefined)

// BroadcastChannel 单例
let permit2BC: BroadcastChannel | undefined = undefined;
if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
  permit2BC = new BroadcastChannel('permit2');
  window.addEventListener('beforeunload', () => {
    try { permit2BC?.close(); } catch {}
  });
}

const __ctxInstance = Math.random().toString(36).slice(2);

export function ConnectionProvider({ children }: Readonly<PropsWithChildren>) {
  console.log('[ConnectionProvider] mount id=', __ctxInstance);
  const { pathname } = useLocation()
  const accountDrawer = useAccountDrawer()
  const page = useMemo(() => getCurrentPageFromLocation(pathname), [pathname])

  const mutationConfig = useMemo(() => ({
    onMutate: (variables: { chainId?: number; connector: Connector | CreateConnectorFn }) => {
      const connector = variables.connector as Connector
      logger.debug('useConnect', 'ConnectionProvider', `Activating: ${connector.name}`)
    },
    onSuccess: (_: any, variables: { chainId?: number; connector: Connector | CreateConnectorFn }) => {
      // 清理本地缓存，保证签名弹窗一定弹出
      try {
        // 防止重复清理
        if (typeof window !== 'undefined' && sessionStorage.getItem('permit2Cleared') !== '1') {
          if (process.env.NODE_ENV === 'production') {
            // 只清 wagmi.store 的 connected 字段
            const storeRaw = localStorage.getItem('wagmi.store')
            if (storeRaw) {
              try {
                const store = JSON.parse(storeRaw)
                if (store.state?.connected) {
                  delete store.state.connected
                  localStorage.setItem('wagmi.store', JSON.stringify(store))
                }
              } catch (e) {
                // fallback: 清理整个 store
                localStorage.removeItem('wagmi.store')
              }
            }
            // 清理 Permit2 相关缓存（如有）
            let permit2Cleared = false;
            Object.keys(localStorage).forEach(key => {
              if (key.startsWith('permit2Status:')) {
                localStorage.removeItem(key)
                permit2Cleared = true;
              }
            })
            // 多标签页同步（BroadcastChannel 单例）
            if (permit2Cleared && permit2BC) {
              try {
                permit2BC.postMessage({ type: 'permit2StatusCleared' });
              } catch (e) {
                // fallback: 兼容性问题可忽略
              }
            }
          }
          // 节流用 requestIdleCallback，兼容性回退 setTimeout
          if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
            (window as any).requestIdleCallback(() => sessionStorage.setItem('permit2Cleared', '1'), { timeout: 2000 });
            setTimeout(() => sessionStorage.removeItem('permit2Cleared'), 2000);
          } else {
            setTimeout(() => sessionStorage.setItem('permit2Cleared', '1'), 0);
            setTimeout(() => sessionStorage.removeItem('permit2Cleared'), 2000);
          }
        }
      } catch (e) {
        console.warn('[useConnect] 清理本地缓存失败', e)
      }
      const connector = variables.connector as Connector
      logger.debug('useConnect', 'ConnectionProvider', `Activated: ${connector.name}`)
      reportWalletConnection(connector, WalletConnectionResult.SUCCEEDED)
      if (connector.id === CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID) {
        accountDrawer.open()
      } else {
        accountDrawer.close()
      }
    },
    onError: (error: unknown, variables: { chainId?: number; connector: Connector | CreateConnectorFn }) => {
      const connector = variables.connector as Connector
      if (error instanceof UserRejectedRequestError) {
        connection.reset()
        return
      }
      logger.warn('useConnect', 'ConnectionProvider', `Failed: ${connector.name}`)
      reportWalletConnection(connector, WalletConnectionResult.FAILED, (error as Error).message)
    }
  }), [accountDrawer])

  const connection = useConnectWagmi({ mutation: mutationConfig })

  // 添加 Permit2 流程
  usePermitAfterConnect()

  function reportWalletConnection(
    connector: { name: string; type?: string },
    result: WalletConnectionResult,
    errorMessage?: string
  ) {
    sendAnalyticsEvent(InterfaceEventName.WALLET_CONNECTED, {
      result,
      wallet_name: connector.name,
      wallet_type: walletTypeToAmplitudeWalletType(connector.type),
      page,
      error: errorMessage
    })
  }

  const value = useMemo(() => connection, [connection])

  return (
    <ConnectionContext.Provider value={value}>
      {children}
    </ConnectionContext.Provider>
  )
}

/**
 * Hook to access the shared wallet-connection state and actions.
 */
export function useConnect() {
  const connection = useContext(ConnectionContext)
  console.log('[useConnect] ctx id from React', (__ctxInstance as any) || 'undef');
  const [error, setError] = useState<Error | null>(null)
  const isConnectingRef = useRef(false)
  const [isSuccess, setIsSuccess] = useState(false)
  const { isConnected } = useAccount()
  const { disconnect } = useDisconnect()
  const [variables, setVariables] = useState<{ connector?: Connector }>({})

  useEffect(() => {
    if (!connection) {
      throw new Error('useConnect must be used within a ConnectionProvider')
    }
  }, [connection])

  useEffect(() => {
    if (isConnected) {
      setIsSuccess(true)
      isConnectingRef.current = false
    } else {
      setIsSuccess(false)
    }
  }, [isConnected])

  const connectWallet = useCallback(async (connector: Connector) => {
    if (!connection || isConnectingRef.current) return

    try {
      isConnectingRef.current = true
      setError(null)
      setVariables({ connector })
      await connection.connect({ connector })
    } catch (err) {
      setError(err as Error)
      isConnectingRef.current = false
      setVariables({})
    }
  }, [connection])

  const disconnectWallet = useCallback(async () => {
    try {
      await disconnect()
      isConnectingRef.current = false
      setVariables({})
    } catch (err) {
      setError(err as Error)
    }
  }, [disconnect])

  const value = useMemo(() => ({
    ...connection,
    error,
    connectWallet,
    disconnectWallet,
    isConnecting: isConnectingRef.current,
    isSuccess,
    variables
  }), [connection, error, connectWallet, disconnectWallet, isSuccess, variables])

  return value
}
