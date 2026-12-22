import type { ReactNode } from 'react'
import React from 'react'
import { DAI, USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { UNISWAP_DELEGATION_ADDRESS } from 'uniswap/src/constants/addresses'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { useSwapDelegationAddress } from 'uniswap/src/features/smartWallet/delegation/hooks/useSwapDelegationAddress'
import { updateDelegateImplementationState } from 'uniswap/src/features/smartWallet/delegation/slice'
import { useUniswapContext } from 'uniswap/src/contexts/UniswapContext'
import { useDerivedSwapInfo } from 'uniswap/src/features/transactions/swap/contexts/hooks/useDerivedSwapInfo'
import { createMockDerivedSwapInfo } from 'uniswap/src/test/fixtures/transactions/swap'
import store from 'state'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'

jest.mock('uniswap/src/features/transactions/swap/contexts/hooks/useDerivedSwapInfo', () => ({
  useDerivedSwapInfo: jest.fn(),
}))

jest.mock('uniswap/src/contexts/UniswapContext', () => {
  const actual = jest.requireActual<typeof import('uniswap/src/contexts/UniswapContext')>(
    'uniswap/src/contexts/UniswapContext',
  )
  const useUniswapContext = jest.fn()
  const PassThrough = ({ children }: { children: ReactNode }): JSX.Element => <>{children}</>
  return {
    ...actual,
    useUniswapContext,
    useAccountMeta: (): ReturnType<typeof actual.useAccountMeta> => useUniswapContext()?.account,
    useConnector: (): ReturnType<typeof actual.useConnector> => useUniswapContext()?.connector,
    useProvider: (chainId: number): ReturnType<typeof actual.useProvider> =>
      useUniswapContext()?.useProviderHook(chainId),
    useSigner: (): ReturnType<typeof actual.useSigner> => useUniswapContext()?.signer,
    UniswapProvider: PassThrough,
  }
})

jest.mock('uniswap/src/features/transactions/swap/contexts/SwapTxContext', () => {
  const React = jest.requireActual<typeof import('react')>('react')
  const { Routing } = jest.requireActual<typeof import('uniswap/src/data/tradingApi/__generated__/index')>(
    'uniswap/src/data/tradingApi/__generated__/index',
  )
  const actual = jest.requireActual<
    typeof import('uniswap/src/features/transactions/swap/contexts/SwapTxContext')
  >('uniswap/src/features/transactions/swap/contexts/SwapTxContext')

  const mockSwapTxAndGasInfo = {
    routing: Routing.CLASSIC,
    trade: undefined,
    approveTxRequest: undefined,
    revocationTxRequest: undefined,
    gasFee: { value: undefined, isLoading: false, error: null },
    gasFeeEstimation: {},
    permit: undefined,
    swapRequestArgs: undefined,
    unsigned: false,
    txRequests: undefined,
    atomicBatch: false,
  }

  function MockSwapTxContextProvider({
    children,
  }: React.PropsWithChildren): React.ReactElement {
    return React.createElement(actual.SwapTxContext.Provider, {
      value: mockSwapTxAndGasInfo as import('uniswap/src/features/transactions/swap/types/swapTxAndGasInfo').SwapTxAndGasInfo,
    }, children)
  }

  return {
    ...actual,
    SwapTxContextProvider: MockSwapTxContextProvider,
  }
})

const SMART_WALLET_GATE = getFeatureFlagName(FeatureFlags.SmartWallet)

const baseChainDerived = createMockDerivedSwapInfo(USDC_MAINNET, DAI, '1000000', '1000000000000000000', {
  chainId: UniverseChainId.Base,
})

describe('useSwapDelegationAddress (web)', () => {
  const mockedUseDerivedSwapInfo = jest.mocked(useDerivedSwapInfo)

  beforeEach(() => {
    mockedUseDerivedSwapInfo.mockReturnValue(baseChainDerived)
    jest.mocked(useUniswapContext).mockReturnValue({} as ReturnType<typeof useUniswapContext>)
  })

  it('should return undefined when SmartWallet gate is off', async () => {
    store.dispatch(
      updateDelegateImplementationState({
        chainId: String(UniverseChainId.Base),
        delegateImplementationAddress: UNISWAP_DELEGATION_ADDRESS,
      }),
    )
    const { result } = await renderHookAndFlush(() => useSwapDelegationAddress(), {
      withSwapFormProvider: true,
      statsigGateValues: {},
    })
    expect(result.current).toBeUndefined()
  })

  it('should return Redux delegate implementation when gate is on', async () => {
    store.dispatch(
      updateDelegateImplementationState({
        chainId: String(UniverseChainId.Base),
        delegateImplementationAddress: UNISWAP_DELEGATION_ADDRESS,
      }),
    )
    const { result } = await renderHookAndFlush(() => useSwapDelegationAddress(), {
      withSwapFormProvider: true,
      statsigGateValues: { [SMART_WALLET_GATE]: true },
    })
    expect(result.current).toBe(UNISWAP_DELEGATION_ADDRESS)
  })
})
