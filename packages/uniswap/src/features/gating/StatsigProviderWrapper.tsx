import { ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { config } from 'uniswap/src/config'
import {
  StatsigOptions,
  StatsigProvider,
  StatsigUser,
  StorageProvider,
  useClientAsyncInit,
} from 'uniswap/src/features/gating/sdk/statsig'
import { statsigBaseConfig } from 'uniswap/src/features/gating/statsigBaseConfig'
import { getLogger } from 'utilities/src/logger/logger'
import { getOrCreatePersistedAnonymousUserId } from 'utilities/src/statsig/getOrCreatePersistedAnonymousUserId'
import { Flex } from 'ui/src/components/layout'
import { SpinningLoader } from 'ui/src/loading/SpinningLoader'

const INIT_TIMEOUT_MS = 10_000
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
  const retryCountRef = useRef(0)
  const handleRetryRequested = useCallback(() => {
    if (retryCountRef.current < MAX_RETRIES) {
      retryCountRef.current += 1
      setRetryKey((k) => k + 1)
    }
  }, [])

  const initProps = {
    loadingComponent,
    onInit,
    onLoadingChange,
    onRetryRequested: config.statsigApiKey ? handleRetryRequested : undefined,
    options: { ...statsigBaseConfig, storageProvider, ...options } as StatsigOptions,
    safeUser,
    updateUser: user,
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
  const mountedRef = useRef(false)

  useLayoutEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const { client, isLoading } = useClientAsyncInit(apiKey, safeUser, options)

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
    if (!isLoading) return
    setTimedOut(false)
    const timer = setTimeout(() => setTimedOut(true), INIT_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [isLoading])

  useEffect(() => {
    if (!client) return
    const errorHandler = (event: unknown): void => {
      getLogger().error('StatsigProviderWrapper', {
        tags: { file: 'StatsigProviderWrapper', function: 'error' },
        extra: { event },
      })
      // Some Statsig versions invoke listeners synchronously on subscribe; defer so parent
      // setRetryKey / tree updates run after this component has mounted.
      queueMicrotask(() => {
        if (mountedRef.current) {
          onRetryRequested?.()
        }
      })
    }
    client.on('error', errorHandler)
    client.on('initialization_failure', errorHandler)
    return () => {
      client.off('error', errorHandler)
      client.off('initialization_failure', errorHandler)
    }
  }, [client, onRetryRequested])

  useEffect(() => {
    if (isLoading) return
    if (!client) return
    queueMicrotask(() => {
      if (mountedRef.current) {
        onInit?.()
      }
    })
  }, [client, isLoading, onInit])

  useEffect(() => {
    if (!client) return
    client.updateUserAsync(updateUser)
  }, [client, updateUser])

  const isReady = client && (!isLoading || timedOut)
  const showLoading = !isReady

  if (showLoading) {
    return <>{loadingComponent}</>
  }

  return <StatsigProvider client={client}>{children}</StatsigProvider>
}
