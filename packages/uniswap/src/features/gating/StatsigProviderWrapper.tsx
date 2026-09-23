import {
  ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Flex } from 'ui/src/components/layout'
import { SpinningLoader } from 'ui/src/loading/SpinningLoader'
import { config } from 'uniswap/src/config'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { LOCAL_STATSIG_CLIENT_SDK_KEY } from 'uniswap/src/features/gating/constants'
import { LocalBootstrappedStatsigInit } from 'uniswap/src/features/gating/LocalBootstrappedStatsigInit'
import {
  StatsigOptions,
  StatsigProvider,
  StatsigUser,
  StorageProvider,
  useClientAsyncInit,
} from 'uniswap/src/features/gating/sdk/statsig'
import {
  STATSIG_DEV_WRAPPER_INIT_TIMEOUT_MS,
  statsigBaseConfig,
} from 'uniswap/src/features/gating/statsigBaseConfig'
import { isDevEnv } from 'utilities/src/environment/env'
import { isLocalStatsigBackendMode } from 'utilities/src/environment/statsigGatingEnv'
import { getLogger } from 'utilities/src/logger/logger'
import { getOrCreatePersistedAnonymousUserId } from 'utilities/src/statsig/getOrCreatePersistedAnonymousUserId'

const INIT_TIMEOUT_MS = isDevEnv() ? STATSIG_DEV_WRAPPER_INIT_TIMEOUT_MS : 10_000
const MAX_RETRIES = 3

type StatsigProviderWrapperProps = {
  user: StatsigUser
  children: ReactNode
  onInit?: () => void
  onLoadingChange?: (loading: boolean) => void
  options?: Partial<StatsigUser>
  storageProvider?: StorageProvider
  /** Shown during Statsig init; defaults to centered Spinner */
  loadingComponent?: ReactNode
}

const DefaultLoadingComponent = (
  <Flex alignItems="center" flex={1} justifyContent="center" minHeight={120}>
    <SpinningLoader size={24} />
  </Flex>
)

export function StatsigProviderWrapper({
  children,
  loadingComponent = DefaultLoadingComponent,
  onInit,
  onLoadingChange,
  options,
  storageProvider,
  user,
}: Readonly<StatsigProviderWrapperProps>): ReactNode {
  // Statsig allows optional userID, but a stable per-device id avoids bucketing every anonymous user together.
  const safeUser: StatsigUser = {
    ...user,
    userID: user?.userID || getOrCreatePersistedAnonymousUserId(),
  }

  const [retryKey, setRetryKey] = useState(0)
  const [localBootstrapFailed, setLocalBootstrapFailed] = useState(false)
  const retryCountRef = useRef(0)
  const handleRetryRequested = useCallback(() => {
    if (retryCountRef.current < MAX_RETRIES) {
      retryCountRef.current += 1
      setRetryKey((k) => k + 1)
    }
  }, [])

  const initOptions = useMemo<StatsigOptions>(() => {
    const merged = { ...statsigBaseConfig, storageProvider, ...options } as StatsigOptions
    if (config.statsigApiKey === LOCAL_STATSIG_CLIENT_SDK_KEY) {
      return {
        ...merged,
        disableLogging: true,
        networkConfig: {
          ...(merged.networkConfig ?? {}),
          disableLogging: true,
        },
      }
    }
    return merged
  }, [options, storageProvider])

  const initProps = {
    loadingComponent,
    onInit,
    onLoadingChange,
    onRetryRequested: config.statsigApiKey ? handleRetryRequested : undefined,
    options: initOptions,
    safeUser,
    updateUser: user,
  }

  if (isLocalStatsigBackendMode(uniswapUrls.statsigProxyUrl) && !localBootstrapFailed) {
    return (
      <LocalBootstrappedStatsigInit
        loadingComponent={loadingComponent}
        safeUser={safeUser}
        onBootstrapFailed={() => setLocalBootstrapFailed(true)}
        onInit={onInit}
        onLoadingChange={onLoadingChange}
      >
        {children}
      </LocalBootstrappedStatsigInit>
    )
  }

  if (!config.statsigApiKey) {
    return (
      <StatsigInitWithRetry key={retryKey} apiKey="mock-key-for-no-api-key" {...initProps}>
        {children}
      </StatsigInitWithRetry>
    )
  }

  return (
    <StatsigInitWithRetry key={retryKey} apiKey={config.statsigApiKey} {...initProps}>
      {children}
    </StatsigInitWithRetry>
  )
}

type StatsigInitWithRetryProps = {
  apiKey: string
  children: ReactNode
  loadingComponent: ReactNode
  onInit?: () => void
  onLoadingChange?: (loading: boolean) => void
  onRetryRequested?: () => void
  options: StatsigOptions
  safeUser: StatsigUser
  updateUser: StatsigUser
}

function StatsigInitWithRetry({
  apiKey,
  children,
  loadingComponent,
  onInit,
  onLoadingChange,
  onRetryRequested,
  options,
  safeUser,
  updateUser,
}: Readonly<StatsigInitWithRetryProps>): ReactNode {
  const [timedOut, setTimedOut] = useState(false)
  const [disableNetworkAfterFailure, setDisableNetworkAfterFailure] = useState(false)
  const mountedRef = useRef(false)
  const isDevelopment = isDevEnv()

  const effectiveOptions = useMemo<StatsigOptions>(() => {
    if (!disableNetworkAfterFailure) {
      return options
    }
    return {
      ...options,
      networkConfig: {
        ...(options.networkConfig ?? {}),
        preventAllNetworkTraffic: true,
        disableLogging: true,
      },
    }
  }, [disableNetworkAfterFailure, options])

  useLayoutEffect(() => {
    mountedRef.current = true
    return (): void => {
      mountedRef.current = false
    }
  }, [])

  const { client, isLoading } = useClientAsyncInit(apiKey, safeUser, effectiveOptions)

  useEffect(() => {
    // Defer so we never notify parents during the commit that mounted this subtree (avoids
    // "state update on a component that hasn't mounted yet" when Statsig flips loading early).
    queueMicrotask(() => {
      if (mountedRef.current) {
        onLoadingChange?.(isLoading)
      }
    })
  }, [isLoading, onLoadingChange])

  useEffect(() => {
    if (!isLoading) {
      return undefined
    }
    setTimedOut(false)
    const timer = setTimeout(() => {
      setTimedOut(true)
      if (isDevelopment) {
        setDisableNetworkAfterFailure(true)
      }
    }, INIT_TIMEOUT_MS)
    return (): void => clearTimeout(timer)
  }, [isDevelopment, isLoading])

  useEffect(() => {
    if (!client) {
      return undefined
    }
    const errorHandler = (event: unknown): void => {
      getLogger().error('StatsigProviderWrapper', {
        tags: { file: 'StatsigProviderWrapper', function: 'error' },
        extra: { event },
      })
      // Some Statsig versions invoke listeners synchronously on subscribe; defer so parent
      // setRetryKey / tree updates run after this component has mounted.
      queueMicrotask(() => {
        if (mountedRef.current) {
          if (isDevelopment) {
            setDisableNetworkAfterFailure(true)
          }
          onRetryRequested?.()
        }
      })
    }
    client.on('error', errorHandler)
    client.on('initialization_failure', errorHandler)
    return (): void => {
      client.off('error', errorHandler)
      client.off('initialization_failure', errorHandler)
    }
  }, [client, isDevelopment, onRetryRequested])

  useEffect(() => {
    if (isLoading) {
      return undefined
    }
    if (!client) {
      return undefined
    }
    queueMicrotask(() => {
      if (mountedRef.current) {
        onInit?.()
      }
    })
    return undefined
  }, [client, isLoading, onInit])

  useEffect(() => {
    if (!client) {
      return undefined
    }
    client.updateUserAsync(updateUser).catch(() => {})
    return undefined
  }, [client, updateUser])

  const isReady = client && (!isLoading || timedOut)
  const showLoading = !isReady

  if (showLoading) {
    return <>{loadingComponent}</>
  }

  return <StatsigProvider client={client}>{children}</StatsigProvider>
}
