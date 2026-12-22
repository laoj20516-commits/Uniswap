import { WebUniswapProvider } from 'components/Web3Provider/WebUniswapContext'
import { useAccount } from 'hooks/useAccount'
import { useModalState } from 'hooks/useModalState'
import { useShowSwapNetworkNotification } from 'hooks/useShowSwapNetworkNotification'
import { createMockAppAccountConnected } from 'test-utils/appAccountTestDoubles'
import { mocked } from 'test-utils/mocked'
import { PropsWithChildren } from 'react'
import { render } from '@testing-library/react'
import { useSelector } from 'react-redux'
import { useNavigate } from 'react-router-dom'
import { useIsAtomicBatchingSupportedByChainIdCallback } from 'state/walletCapabilities/hooks/useIsAtomicBatchingSupportedByChain'
import { useHasMismatchCallback } from 'state/walletCapabilities/hooks/useMismatchAccount'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { useSetActiveChainId } from 'uniswap/src/features/smartWallet/delegation/hooks/useSetActiveChainId'
import { ModalName } from 'uniswap/src/features/telemetry/events'

const mockOpenDrawer = jest.fn()
const mockCloseSearchModal = jest.fn()
const mockOpenMismatchModal = jest.fn()
const mockNavigate = jest.fn()
const mockSetReceiveModalState = jest.fn()
const mockShowSwapNetworkNotification = jest.fn()
const mockSetActiveChainId = jest.fn()
const mockGetHasMismatch = jest.fn()
const mockGetHasAccountMismatch = jest.fn()
const mockAtomicBatchingSupported = jest.fn()
const mockUseSelectorState = {
  delegation: { activeChainId: undefined as UniverseChainId | undefined },
  transactionSettings: {
    [FeatureFlags.BatchedSwaps]: {},
  },
}

let capturedUniswapProviderProps: Record<string, unknown> | undefined

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: jest.fn(),
}))

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}))

jest.mock('jotai', () => ({
  ...jest.requireActual('jotai'),
  useSetAtom: () => mockSetReceiveModalState,
}))

jest.mock('hooks/useAccount', () => ({
  useAccount: jest.fn(),
}))

jest.mock('hooks/useEthersSigner', () => ({
  useEthersSigner: () => undefined,
}))

jest.mock('hooks/useEthersProvider', () => ({
  useEthersProvider: () => undefined,
}))

jest.mock('hooks/useShowSwapNetworkNotification', () => ({
  useShowSwapNetworkNotification: jest.fn(),
}))

jest.mock('components/AccountDrawer/MiniPortfolio/hooks', () => ({
  useAccountDrawer: () => ({
    open: mockOpenDrawer,
    close: jest.fn(),
  }),
}))

jest.mock('hooks/useModalState', () => ({
  useModalState: jest.fn(),
}))

jest.mock('state/walletCapabilities/hooks/useMismatchAccount', () => ({
  useHasMismatchCallback: jest.fn(),
  useShowMismatchToast: () => jest.fn(),
}))

jest.mock('state/walletCapabilities/hooks/useIsAtomicBatchingSupportedByChain', () => ({
  useIsAtomicBatchingSupportedByChainIdCallback: jest.fn(),
}))

jest.mock('uniswap/src/features/chains/hooks/useEnabledChains', () => ({
  useEnabledChainsWithConnector: () => ({
    chains: [UniverseChainId.Mainnet],
    defaultChainId: UniverseChainId.Mainnet,
    isTestnetModeEnabled: false,
  }),
}))

jest.mock('uniswap/src/features/gating/hooks', () => ({
  useFeatureFlag: jest.fn(),
}))

jest.mock('uniswap/src/features/smartWallet/delegation/hooks/useSetActiveChainId', () => ({
  useSetActiveChainId: jest.fn(),
}))

jest.mock('uniswap/src/features/transactions/hooks/useGetGeneratePermitAsTransaction', () => ({
  useGetGeneratePermitAsTransaction: () => jest.fn(),
}))

jest.mock('uniswap/src/contexts/UniswapContext', () => ({
  UniswapProvider: (props: PropsWithChildren<Record<string, unknown>>) => {
    capturedUniswapProviderProps = props
    return <>{props.children}</>
  },
}))

jest.mock('uniswap/src/features/smartWallet/mismatch/MismatchContext', () => ({
  MismatchContextProvider: ({ children }: PropsWithChildren) => <>{children}</>,
}))

jest.mock('uniswap/src/features/smartWallet/mismatch/hooks', () => ({
  useHasAccountMismatchCallback: () => mockGetHasAccountMismatch,
}))

describe('WebUniswapProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    capturedUniswapProviderProps = undefined
    mockUseSelectorState.delegation.activeChainId = undefined

    mocked(useNavigate).mockReturnValue(mockNavigate)
    mocked(useShowSwapNetworkNotification).mockReturnValue(mockShowSwapNetworkNotification)
    mocked(useModalState).mockImplementation((name) => {
      if (name === ModalName.Search) {
        return { closeModal: mockCloseSearchModal } as unknown as ReturnType<typeof useModalState>
      }
      return {
        openModal: mockOpenMismatchModal,
        closeModal: jest.fn(),
      } as unknown as ReturnType<typeof useModalState>
    })
    mocked(useAccount).mockReturnValue(
      createMockAppAccountConnected({
        address: '0x0000000000000000000000000000000000000123',
        chainId: UniverseChainId.Mainnet,
      }),
    )
    mocked(useFeatureFlag).mockImplementation((flag) => flag === FeatureFlags.BatchedSwaps)
    mocked(useSetActiveChainId).mockReturnValue(mockSetActiveChainId)
    mocked(useHasMismatchCallback).mockReturnValue(mockGetHasMismatch)
    mocked(useIsAtomicBatchingSupportedByChainIdCallback).mockReturnValue(mockAtomicBatchingSupported)
    mockGetHasAccountMismatch.mockReset()
    mockGetHasAccountMismatch.mockReturnValue(false)
    mocked(useSelector).mockImplementation((selector: (s: unknown) => unknown) =>
      selector({
        delegation: mockUseSelectorState.delegation,
        transactionSettings: {
          swap: {
            oneClickSwapEnabled: true,
            oneClickSwapOverrideDisabled: false,
          },
        },
      }),
    )
  })

  it('wires navigation and wallet callbacks into UniswapProvider props', async () => {
    render(
      <WebUniswapProvider>
        <div>child</div>
      </WebUniswapProvider>,
    )

    expect(capturedUniswapProviderProps).toBeDefined()

    ;(capturedUniswapProviderProps?.navigateToBuyOrReceiveWithEmptyWallet as () => void)?.()
    expect(mockOpenDrawer).toHaveBeenCalled()

    ;(capturedUniswapProviderProps?.navigateToSwapFlow as (args: {
      inputCurrencyId?: string
      outputCurrencyId?: string
    }) => void)?.({
      inputCurrencyId: '1-0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      outputCurrencyId: '1-0xC02aaA39b223FE8D0A0E5C4F27eAD9083C756Cc2',
    })
    expect(mockNavigate).toHaveBeenCalledWith(expect.stringContaining('/swap?'), { replace: true })
    expect(mockCloseSearchModal).toHaveBeenCalled()
  })

  it('computes getIsUniswapXSupported and getCanBatchTransactions from flags/callbacks', async () => {
    mockGetHasAccountMismatch.mockReturnValue(true)
    mockAtomicBatchingSupported.mockReturnValue(true)
    mocked(useFeatureFlag).mockImplementation(
      (flag) => flag === FeatureFlags.BatchedSwaps || flag === FeatureFlags.EnablePermitMismatchUX,
    )

    render(
      <WebUniswapProvider>
        <div>child</div>
      </WebUniswapProvider>,
    )

    const isUniswapXSupported = (
      capturedUniswapProviderProps?.getIsUniswapXSupported as (chainId?: UniverseChainId) => boolean
    )?.(UniverseChainId.Mainnet)
    expect(isUniswapXSupported).toBe(false)

    const canBatch = (
      capturedUniswapProviderProps?.getCanBatchTransactions as (
        chainId?: UniverseChainId,
      ) => boolean | undefined
    )?.(UniverseChainId.Mainnet)
    expect(canBatch).toBe(true)
  })

  it('preserves undefined getCanBatchTransactions while wallet capabilities are pending', async () => {
    mockAtomicBatchingSupported.mockReturnValue(undefined)
    mocked(useFeatureFlag).mockImplementation((flag) => flag === FeatureFlags.BatchedSwaps)

    render(
      <WebUniswapProvider>
        <div>child</div>
      </WebUniswapProvider>,
    )

    const canBatch = (
      capturedUniswapProviderProps?.getCanBatchTransactions as (
        chainId?: UniverseChainId,
      ) => boolean | undefined
    )?.(UniverseChainId.Mainnet)
    expect(canBatch).toBeUndefined()
  })

  it('invokes chain change side effects through onSwapChainsChanged and account-chain effect', async () => {
    mockUseSelectorState.delegation.activeChainId = undefined

    render(
      <WebUniswapProvider>
        <div>child</div>
      </WebUniswapProvider>,
    )

    expect(mockSetActiveChainId).toHaveBeenCalledWith(UniverseChainId.Mainnet)

    ;(capturedUniswapProviderProps?.onSwapChainsChanged as (args: {
      chainId: UniverseChainId
      prevChainId?: UniverseChainId
    }) => void)?.({ chainId: UniverseChainId.Base, prevChainId: UniverseChainId.Mainnet })

    expect(mockSetActiveChainId).toHaveBeenCalledWith(UniverseChainId.Base)
    expect(mockShowSwapNetworkNotification).toHaveBeenCalledWith({
      chainId: UniverseChainId.Base,
      prevChainId: UniverseChainId.Mainnet,
    })
  })
})

