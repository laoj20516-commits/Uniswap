import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { getStatsigEnvName } from 'uniswap/src/features/gating/getStatsigEnvName'
import { createBootstrappedStatsigClientFromInitializeResponse } from 'uniswap/src/features/gating/sdk/createBootstrappedStatsigClient'
import { fetchLocalStatsigInitialize } from 'uniswap/src/features/gating/sdk/fetchLocalStatsigInitialize'
import {
  getOverrideAdapter,
  StatsigProvider,
  type StatsigUser,
} from 'uniswap/src/features/gating/sdk/statsig'
import { setActiveRuntimeStatsigClient } from 'uniswap/src/features/gating/sdk/statsigActiveClientStore'
import { getLogger } from 'utilities/src/logger/logger'

const LOCAL_BOOTSTRAP_MAX_ATTEMPTS = 3
const LOCAL_BOOTSTRAP_RETRY_DELAY_MS = 1_000

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

type LocalBootstrappedStatsigInitProps = {
  children: ReactNode
  loadingComponent: ReactNode
  onBootstrapFailed?: () => void
  onInit?: () => void
  onLoadingChange?: (loading: boolean) => void
  safeUser: StatsigUser
}

/**
 * Runtime local fork: one `POST …/initialize` to the local backend, then synchronous bootstrap
 * (same stack as {@link StatsigTestProvider} / {@link createBootstrappedStatsigClient}).
 */
export function LocalBootstrappedStatsigInit({
  children,
  loadingComponent,
  onBootstrapFailed,
  onInit,
  onLoadingChange,
  safeUser,
}: Readonly<LocalBootstrappedStatsigInitProps>): ReactNode {
  const proxyUrl = uniswapUrls.statsigProxyUrl
  const [client, setClient] = useState<ReturnType<
    typeof createBootstrappedStatsigClientFromInitializeResponse
  > | null>(null)
  const [failed, setFailed] = useState(false)
  const mountedRef = useRef(false)

  useLayoutEffect(() => {
    mountedRef.current = true
    return (): void => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (!proxyUrl) {
      setFailed(true)
      onBootstrapFailed?.()
      return undefined
    }

    let cancelled = false
    setFailed(false)
    onLoadingChange?.(true)

    const userWithTier = {
      ...safeUser,
      statsigEnvironment: { tier: getStatsigEnvName() },
    } as StatsigUser

    const initialize = async (): Promise<void> => {
      let lastError: unknown
      for (let attempt = 1; attempt <= LOCAL_BOOTSTRAP_MAX_ATTEMPTS; attempt++) {
        try {
          const initializeResponse = await fetchLocalStatsigInitialize({
            proxyUrl,
            user: userWithTier,
          })
          if (cancelled || !mountedRef.current) {
            return
          }
          const bootstrapped = createBootstrappedStatsigClientFromInitializeResponse(
            userWithTier,
            initializeResponse,
            {
              // Local backend already served flags; never flush analytics to Statsig cloud in dev.
              enableStatsigEventLogging: false,
              overrideAdapter: getOverrideAdapter(),
            },
          )
          setActiveRuntimeStatsigClient(bootstrapped)
          setClient(bootstrapped)
          onLoadingChange?.(false)
          onInit?.()
          return
        } catch (error: unknown) {
          lastError = error
          if (cancelled || !mountedRef.current) {
            return
          }
          if (attempt < LOCAL_BOOTSTRAP_MAX_ATTEMPTS) {
            await delay(LOCAL_BOOTSTRAP_RETRY_DELAY_MS * attempt)
          }
        }
      }

      getLogger().error('LocalBootstrappedStatsigInit', {
        tags: { file: 'LocalBootstrappedStatsigInit', function: 'initialize' },
        extra: {
          error: lastError instanceof Error ? lastError.message : String(lastError),
          proxyUrl,
          attempts: LOCAL_BOOTSTRAP_MAX_ATTEMPTS,
        },
      })
      setFailed(true)
      onLoadingChange?.(false)
      onBootstrapFailed?.()
    }

    initialize().catch(() => {})

    return (): void => {
      cancelled = true
      setActiveRuntimeStatsigClient(undefined)
    }
  }, [onBootstrapFailed, onInit, onLoadingChange, proxyUrl, safeUser])

  if (failed) {
    return null
  }

  if (!client) {
    return <>{loadingComponent}</>
  }

  return <StatsigProvider client={client}>{children}</StatsigProvider>
}
