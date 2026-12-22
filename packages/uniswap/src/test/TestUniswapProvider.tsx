import { PropsWithChildren } from 'react'
import { UniswapProvider } from 'uniswap/src/contexts/UniswapContext'

const noop = (): void => undefined

/**
 * Minimal `UniswapProvider` for unit/integration tests that need `useUniswapContext`
 * (e.g. swap gas execution config) without wiring full app navigation.
 */
export function TestUniswapProvider({ children }: PropsWithChildren): JSX.Element {
  return (
    <UniswapProvider
      getCanBatchTransactions={() => false}
      handleShareToken={noop}
      navigateToExternalProfile={noop}
      navigateToFiatOnRamp={noop}
      navigateToNftCollection={noop}
      navigateToReceive={noop}
      navigateToSendFlow={noop}
      navigateToSwapFlow={noop}
      navigateToTokenDetails={noop}
      navigateToPoolDetails={noop}
      signer={undefined}
      useProviderHook={() => undefined}
      onSwapChainsChanged={noop}
    >
      {children}
    </UniswapProvider>
  )
}
