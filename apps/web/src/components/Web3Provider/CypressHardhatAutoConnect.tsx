import { wagmiConfig } from 'components/Web3Provider/wagmiConfig'
import { ConnectionLoggerTag } from 'hooks/connectionProvider'
import { useEffect } from 'react'
import { getLogger } from 'utilities/src/logger/logger'
import { useAccount } from 'wagmi'
import { connect } from 'wagmi/actions'

function isCypressEagerlyConnectEnabled(): boolean {
  if (typeof window === 'undefined') {
    return false
  }
  if (window.location.search.includes('eagerlyConnect=false')) {
    return false
  }
  const eagerlyConnect =
    window.__UNISWAP_E2E_EAGERLY_CONNECT__ ?? window.Cypress?.eagerlyConnect
  return Boolean(eagerlyConnect)
}

/**
 * Cypress E2E: connect Hardhat injected wallet after WagmiProvider mounts.
 * Module-level `connect(injected())` in wagmiConfig races hydration and uses a
 * different connector instance than `injectedWithFallback()` in the config.
 */
export function CypressHardhatAutoConnect(): null {
  const { isConnected } = useAccount()

  useEffect(() => {
    if (!isCypressEagerlyConnectEnabled() || isConnected) {
      return undefined
    }

    let cancelled = false
    // Browser timer id (`number`); avoid Node `Timeout` from ambient `@types/node`.
    let retryTimer: number | undefined

    const attemptConnect = (): void => {
      if (cancelled || isConnected) {
        return
      }

      const connector =
        wagmiConfig.connectors.find((c) => c.id === 'injected') ??
        wagmiConfig.connectors.find((c) => c.type === 'injected')
      if (!connector || !window.ethereum) {
        getLogger().debug(
          ConnectionLoggerTag.Connect,
          'CypressHardhatAutoConnect',
          '[attemptConnect] waiting for injected connector / window.ethereum',
          { hasConnector: Boolean(connector), hasEthereum: Boolean(window.ethereum) },
        )
        retryTimer = window.setTimeout(attemptConnect, 500)
        return
      }

      void connect(wagmiConfig, { connector }).catch((error) => {
        getLogger().debug(
          ConnectionLoggerTag.Connect,
          'CypressHardhatAutoConnect',
          '[attemptConnect] connect failed',
          error,
        )
        if (!cancelled) {
          retryTimer = window.setTimeout(attemptConnect, 500)
        }
      })
    }

    attemptConnect()

    return () => {
      cancelled = true
      if (retryTimer !== undefined) {
        window.clearTimeout(retryTimer)
      }
    }
  }, [isConnected])

  return null
}
