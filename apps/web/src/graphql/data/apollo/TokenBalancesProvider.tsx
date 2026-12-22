import { usePendingActivity } from 'components/AccountDrawer/MiniPortfolio/Activity/hooks'
import { AdaptiveTokenBalancesProvider } from 'graphql/data/apollo/AdaptiveTokenBalancesProvider'
import { apolloClient } from 'graphql/data/apollo/client'
import { useAccount } from 'hooks/useAccount'
import isEqual from 'lodash/isEqual'
import { PropsWithChildren, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useWatchTransactionsCallback } from 'state/sagas/transactions/watcherSaga'
import { usePendingTransactions } from 'state/transactions/hooks'
import {
  PortfolioValueModifier,
  usePortfolioBalancesLazyQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import { usePortfolioValueModifiers } from 'uniswap/src/features/dataApi/balances'
import { usePrevious } from 'utilities/src/react/hooks'
import { usePreviousWithLayoutEffect } from 'utilities/src/react/usePreviousWithLayoutEffect'

function useHasAccountUpdate() {
  // Used to detect account updates without relying on subscription data.
  const { pendingActivityCount } = usePendingActivity()
  const prevPendingActivityCount = usePrevious(pendingActivityCount)
  const hasLocalStateUpdate =
    !!prevPendingActivityCount && pendingActivityCount < prevPendingActivityCount

  const account = useAccount()
  const prevAccount = usePreviousWithLayoutEffect(account.address)
  const prevChainId = usePreviousWithLayoutEffect(account.chainId)

  const { isTestnetModeEnabled } = useEnabledChains()
  const prevIsTestnetModeEnabled = usePreviousWithLayoutEffect(isTestnetModeEnabled)

  return useMemo(() => {
    const hasPolledTxUpdate = hasLocalStateUpdate
    const accountChanged = Boolean(prevAccount !== account.address && account.address)
    const chainIdChanged = Boolean(
      account.address && prevChainId !== undefined && prevChainId !== account.chainId,
    )
    const hasTestnetModeChanged = prevIsTestnetModeEnabled !== isTestnetModeEnabled

    return hasPolledTxUpdate || accountChanged || chainIdChanged || hasTestnetModeChanged
  }, [
    account.address,
    account.chainId,
    hasLocalStateUpdate,
    prevAccount,
    prevChainId,
    prevIsTestnetModeEnabled,
    isTestnetModeEnabled,
  ])
}

function TokenBalancesProviderInternal({ children }: PropsWithChildren) {
  const [lazyFetch, query] = usePortfolioBalancesLazyQuery({ errorPolicy: 'all' })
  const account = useAccount()
  const hasAccountUpdate = useHasAccountUpdate()

  const valueModifiers = usePortfolioValueModifiers(account.address)
  // Compare against modifiers used in the last Adaptive fetch (not previous render).
  const lastFetchedValueModifiersRef = useRef<PortfolioValueModifier[] | undefined>(undefined)
  const lastFetchedOwnerRef = useRef<string | undefined>(undefined)

  const { gqlChains } = useEnabledChains()
  const pendingTransactions = usePendingTransactions()
  const prevPendingTransactions = usePrevious(pendingTransactions)
  const pendingDiff = useMemo(
    () => prevPendingTransactions?.filter((tx) => !pendingTransactions.includes(tx)),
    [pendingTransactions, prevPendingTransactions],
  )
  const watchTransactions = useWatchTransactionsCallback()

  useEffect(() => {
    if (!account.address || !account.chainId) {
      return
    }

    if (!pendingDiff?.length) {
      return
    }

    watchTransactions({
      address: account.address,
      chainId: account.chainId,
      pendingDiff,
      apolloClient,
    })
  }, [pendingDiff, account.address, account.chainId, watchTransactions])

  // Account switch invalidates the last-fetch modifiers baseline (new wallet → must prefetch).
  useLayoutEffect(() => {
    if (lastFetchedOwnerRef.current === account.address) {
      return
    }
    lastFetchedOwnerRef.current = account.address
    lastFetchedValueModifiersRef.current = undefined
  }, [account.address])

  const fetch = useCallback(() => {
    if (!account.address) {
      return
    }

    lastFetchedOwnerRef.current = account.address
    lastFetchedValueModifiersRef.current = valueModifiers
    lazyFetch({
      variables: {
        ownerAddress: account.address,
        chains: gqlChains,
        valueModifiers,
      },
    })
  }, [account.address, gqlChains, lazyFetch, valueModifiers])

  const valueModifiersChanged =
    lastFetchedValueModifiersRef.current !== undefined &&
    !isEqual(valueModifiers, lastFetchedValueModifiersRef.current)

  return (
    <AdaptiveTokenBalancesProvider
      query={query}
      fetch={fetch}
      stale={hasAccountUpdate || valueModifiersChanged}
    >
      {children}
    </AdaptiveTokenBalancesProvider>
  )
}

/** Always mount children — a first-paint `null` gate delays the swap shell and breaks E2E/hover prefetch. */
export function TokenBalancesProvider({ children }: PropsWithChildren) {
  return <TokenBalancesProviderInternal>{children}</TokenBalancesProviderInternal>
}
