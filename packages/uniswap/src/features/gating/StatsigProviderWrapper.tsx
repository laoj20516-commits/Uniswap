import { ReactNode, useEffect } from 'react'
import { config } from 'uniswap/src/config'
import {
  StatsigOptions,
  StatsigProvider,
  StatsigUser,
  StorageProvider,
  useClientAsyncInit,
} from 'uniswap/src/features/gating/sdk/statsig'
import { statsigBaseConfig } from 'uniswap/src/features/gating/statsigBaseConfig'
import { logger } from 'utilities/src/logger/logger'

type StatsigProviderWrapperProps = {
  user: StatsigUser
  children: ReactNode
  onInit?: () => void
  options?: Partial<StatsigUser>
  storageProvider?: StorageProvider
}

export function StatsigProviderWrapper({
  children,
  options,
  user,
  storageProvider,
  onInit,
}: Readonly<StatsigProviderWrapperProps>): ReactNode {
  // userID 兜底，防止为空
  const safeUser: StatsigUser = {
    ...user,
    userID: user?.userID || 'mock-user-id',
  }

  // 检查 statsigApiKey 是否存在
  if (!config.statsigApiKey) {
    // 完全禁用警告，所有环境都静默处理

    // 在缺少 API key 的情况下，创建一个模拟的 StatsigProvider 来避免 context 错误
    const mockStatsigOptions: StatsigOptions = {
      ...statsigBaseConfig,
      storageProvider,
      ...options,
    }

    // 使用模拟的 client 初始化，避免 useGateValue 错误
    const { client: mockClient, isLoading: isMockLoading } = useClientAsyncInit(
      'mock-key-for-no-api-key',
      safeUser,
      mockStatsigOptions
    )

    useEffect(() => {
      if (!isMockLoading) {
        onInit?.()
      }
    }, [isMockLoading, onInit])

    // 即使没有 API key，也要提供 StatsigProvider 来避免 context 错误
    if (isMockLoading || !mockClient) {
      return null
    }

    return <StatsigProvider client={mockClient}>{children}</StatsigProvider>
  }

  const statsigOptions: StatsigOptions = {
    ...statsigBaseConfig,
    storageProvider,
    ...options,
  }

  const { client, isLoading: isStatsigLoading } = useClientAsyncInit(config.statsigApiKey, safeUser, statsigOptions)

  useEffect(() => {
    if (isStatsigLoading) {
      return
    }
    if (!client) {
      // 完全禁用警告，所有环境都静默处理
    }
    onInit?.()
  }, [isStatsigLoading, onInit, client])

  useEffect(() => {
    const errorHandler = (event: unknown): void => {
      logger.error('StatsigProviderWrapper', {
        tags: { file: 'StatsigProviderWrapper', function: 'error' },
        extra: {
          event,
        },
      })
    }
    client?.on('error', errorHandler)
    client?.on('initialization_failure', errorHandler)
    return () => {
      client?.off('error', errorHandler)
      client?.off('initialization_failure', errorHandler)
    }
  }, [client])

  // 只有 client 初始化完成后才渲染 children，未完成时渲染 null
  if (isStatsigLoading || !client) {
    return null
  }
  return <StatsigProvider client={client}>{children}</StatsigProvider>
}
