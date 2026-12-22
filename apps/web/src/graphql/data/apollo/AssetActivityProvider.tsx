import { createAdaptiveRefetchContext } from 'graphql/data/apollo/AdaptiveRefetch'
import { useAccount } from 'hooks/useAccount'
import usePrevious from 'hooks/usePrevious'
import ms from 'ms'
import { PropsWithChildren, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFiatOnRampTransactions } from 'state/fiatOnRampTransactions/hooks'
import {
  ActivityWebQueryResult,
  useActivityWebLazyQuery,
  useOnAssetActivitySubscription,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { useEvent } from 'utilities/src/react/hooks'
import { getLogger } from 'utilities/src/logger/logger'
import { useInterval } from 'utilities/src/time/timing'
import { useApolloClient } from '@apollo/client'

const { Provider: AdaptiveAssetActivityProvider, useQuery: useAssetActivityQuery } =
  createAdaptiveRefetchContext<ActivityWebQueryResult>()

/**
 * 使用 WebSocket 订阅来实时获取资产活动更新
 * 如果订阅不可用（例如 API 密钥无效），则回退到轮询
 */
function useAssetActivitySubscription(account: string | null | undefined) {
  const [enableSubscription, setEnableSubscription] = useState(true)
  const subscriptionIdRef = useRef<string>(`subscription-${Date.now()}-${Math.random()}`)

  const subscription = useOnAssetActivitySubscription({
    variables: {
      subscriptionId: subscriptionIdRef.current,
      account: account ?? '',
    },
    skip: !account || !enableSubscription, // 如果没有账户或订阅被禁用，跳过订阅
    onError: (error) => {
      // 如果订阅失败（例如认证错误），禁用订阅并回退到轮询
      if (enableSubscription) {
        getLogger().warn('AssetActivityProvider.tsx', 'useAssetActivitySubscription', 'Asset activity subscription failed, falling back to polling', { error })
        setEnableSubscription(false)
      }
    },
    onData: ({ data }) => {
      // 订阅数据更新时的处理
      // Apollo Client 会自动更新缓存
      if (data?.data?.onAssetActivity) {
        getLogger().debug('AssetActivityProvider.tsx', 'useAssetActivitySubscription', 'Asset activity updated via subscription', { activity: data.data.onAssetActivity })
      }
    },
  })

  return { subscription, enableSubscription, setEnableSubscription }
}

function AssetActivityProviderInternal({ children }: PropsWithChildren) {
  const account = useAccount()
  const previousAccount = usePrevious(account.address)
  const { isTestnetModeEnabled, gqlChains } = useEnabledChains()
  const previousIsTestnetModeEnabled = usePrevious(isTestnetModeEnabled)
  const apolloClient = useApolloClient()

  const fiatOnRampTransactions = useFiatOnRampTransactions()

  const [lazyFetch, query] = useActivityWebLazyQuery()
  const transactionIds = useMemo(
    () => Object.values(fiatOnRampTransactions).map((tx) => tx.externalSessionId),
    [fiatOnRampTransactions],
  )

  const variables = useMemo(
    () => ({
      account: account.address ?? '',
      chains: gqlChains,
      // Backend will return off-chain activities even if gqlChains are all testnets.
      includeOffChain: !isTestnetModeEnabled,
      // Include the externalsessionIDs of all fiat on-ramp transactions in the local store,
      // so that the backend can find the transactions without signature authentication.
      onRampTransactionIDs: transactionIds,
    }),
    [account.address, gqlChains, isTestnetModeEnabled, transactionIds],
  )

  const fetch = useEvent(() => lazyFetch({ variables }))

  // 尝试使用 WebSocket 订阅获取实时更新
  const { subscription, enableSubscription } = useAssetActivitySubscription(account.address)

  // 使用订阅来实时更新 Apollo 缓存
  // 当订阅收到新数据时，触发查询刷新以同步数据
  const refetchActivities = useCallback(async () => {
    try {
      await apolloClient.refetchQueries({
        include: ['ActivityWeb'],
      })
    } catch (error) {
      // 静默处理错误，避免影响用户体验
      getLogger().debug('AssetActivityProvider.tsx', 'refetchActivities', 'Failed to refetch activities after subscription update', error)
    }
  }, [apolloClient])

  // 使用 id 作为依赖更精确，只在活动 ID 改变时触发刷新
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (subscription.data?.onAssetActivity && account.address && enableSubscription) {
      // 当订阅数据更新时，触发查询刷新
      // 这样可以将订阅数据与查询数据合并
      // 延迟一点再刷新，避免过于频繁的请求
      const timeoutId = setTimeout(() => {
        refetchActivities()
      }, 1000)

      return () => clearTimeout(timeoutId)
    }
    return undefined
  }, [
    subscription.data?.onAssetActivity,
    subscription.data?.onAssetActivity?.id,
    account.address,
    enableSubscription,
    refetchActivities,
  ])

  // 如果订阅不可用或失败，使用轮询作为后备方案
  useInterval(async () => {
    // 只有在订阅禁用时才使用轮询，或者当有未同步的 Fiat On-Ramp 交易时
    const hasUnsyncedTransactions = Object.values(fiatOnRampTransactions).some(
        (transaction) => !transaction.syncedWithBackend && transaction.forceFetched,
      )

    if (!enableSubscription || hasUnsyncedTransactions) {
      fetch()
    }
  }, enableSubscription ? ms('60s') : ms('15s')) // 如果使用订阅，减少轮询频率

  return (
    <AdaptiveAssetActivityProvider
      query={query}
      fetch={fetch}
      stale={
        account.address !== previousAccount || isTestnetModeEnabled !== previousIsTestnetModeEnabled
      }
    >
      {children}
    </AdaptiveAssetActivityProvider>
  )
}

export function AssetActivityProvider({ children }: PropsWithChildren) {
  const [initialized, setInitialized] = useState(false)

  useEffect(() => {
    setInitialized(true)
  }, [])

  if (!initialized) {
    return children // Immediately render children first without provider overhead.
  }
  return <AssetActivityProviderInternal>{children}</AssetActivityProviderInternal>
}

export function useAssetActivity() {
  const query = useAssetActivityQuery()
  const { loading, data } = query
  const fetchedActivities = data?.portfolios?.[0]?.assetActivities

  const activities = useMemo(() => {
    if (!fetchedActivities) {
      return []
    }
    return fetchedActivities
  }, [fetchedActivities])

  return { activities, loading }
}
