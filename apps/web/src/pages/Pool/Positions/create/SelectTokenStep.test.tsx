import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { CreatePositionContext } from 'pages/Pool/Positions/create/CreatePositionContext'
import { SelectTokensStep } from 'pages/Pool/Positions/create/SelectTokenStep'
import {
  type CreatePositionContextType,
  type CreatePositionInfo,
  type CreateV3PositionInfo,
  type PositionState,
} from 'pages/Pool/Positions/create/types'
import {
  createV4CreatePoolDerivedInfo,
  createV4CreatePoolDerivedInfoFromListPoolsWire,
  createV4CreatePoolPositionState,
  createV4WrappedNativePositionState,
  V4_CREATE_POOL_CHAIN_ID,
  V4_WRAPPED_NATIVE_CURRENCIES,
} from 'pages/Pool/Positions/create/testing/createPositionTestFixtures'
import { hasLPFoTTransferError } from 'components/Liquidity/utils'
import {
  getLastMockHookModalProps,
  mockRecordHookModal,
} from 'pages/Pool/Positions/create/testing/mockHookModal'
import userEvent from '@testing-library/user-event'
import { renderInterfaceUI, screen, waitFor } from 'test-utils/renderInterfaceUI'
import { createMockCreatePositionContext } from 'test-utils/createPositionContextTestDoubles'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { getValidAddress } from 'uniswap/src/utils/addresses'
import { useMemo, useState } from 'react'

const HOOK_ADDRESS = '0x1234567890123456789012345678901234567890'
const NORMALIZED_HOOK = getValidAddress(HOOK_ADDRESS)!

const mockOnContinue = jest.fn()

jest.mock('react-i18next', () => {
  const actual = jest.requireActual<typeof import('react-i18next')>('react-i18next')
  return {
    ...actual,
    useTranslation: () => ({ t: (key: string) => key }),
  }
})

jest.mock('react-router-dom', () => ({
  ...jest.requireActual<typeof import('react-router-dom')>('react-router-dom'),
  useNavigate: () => jest.fn(),
  useLocation: () => ({
    pathname: '/positions/create',
    search: '',
    hash: '',
    state: undefined,
    key: 'default',
  }),
}))

jest.mock('uniswap/src/features/telemetry/send', () => ({
  sendAnalyticsEvent: jest.fn(),
}))

jest.mock('uniswap/src/features/telemetry/Trace', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}))

jest.mock('utilities/src/telemetry/trace/TraceContext', () => ({
  useTrace: () => ({}),
}))

jest.mock('utilities/src/react/hooks', () => ({
  ...jest.requireActual<typeof import('utilities/src/react/hooks')>('utilities/src/react/hooks'),
  useOnClickOutside: jest.fn(),
}))

jest.mock('state/multichain/useMultichainContext', () => ({
  useMultichainContext: () => ({
    setSelectedChainId: jest.fn(),
  }),
}))

jest.mock('uniswap/src/features/gating/hooks', () => ({
  useFeatureFlag: () => false,
}))

jest.mock('uniswap/src/features/chains/hooks/useEnabledChains', () => ({
  useEnabledChains: () => ({
    chains: [V4_CREATE_POOL_CHAIN_ID],
    defaultChainId: V4_CREATE_POOL_CHAIN_ID,
  }),
}))

jest.mock('uniswap/src/features/tokens/useCurrencyInfo', () => ({
  useCurrencyInfo: jest.fn(() => undefined),
}))


jest.mock('pages/Pool/Positions/create/hooks', () => ({
  useInitialPoolInputs: () => ({ hook: undefined }),
}))

jest.mock('features/Liquidity/Create/hooks/useLiquidityUrlState', () => ({
  useLiquidityUrlState: () => ({ hook: undefined, priceRangeState: {} }),
}))

jest.mock('hooks/useHookRegistryMap', () => ({
  getHookRegistryKey: ({ chainId, hookAddress }: { chainId: number; hookAddress: string }) =>
    `${chainId}-${hookAddress.toLowerCase()}`,
  useHookRegistryMap: () => undefined,
}))

jest.mock('uniswap/src/components/input/TextInput', () => ({
  TextInput: ({
    value,
    onChangeText,
    onFocus,
    placeholder,
  }: {
    value?: string
    onChangeText?: (value: string) => void
    onFocus?: () => void
    placeholder?: string
  }) => (
    <input
      data-testid="hook-address-input"
      value={value ?? ''}
      placeholder={placeholder}
      onChange={(event) => onChangeText?.(event.target.value)}
      onFocus={() => onFocus?.()}
    />
  ),
}))

jest.mock('components/Liquidity/hooks', () => ({
  useAllFeeTierPoolData: () => ({
    feeTierData: {},
    hasExistingFeeTiers: false,
  }),
}))

jest.mock('components/Liquidity/utils', () => {
  const actual = jest.requireActual<typeof import('components/Liquidity/utils')>(
    'components/Liquidity/utils',
  )
  return {
    ...actual,
    hasLPFoTTransferError: jest.fn(() => undefined),
  }
})

jest.mock('components/Logo/DoubleLogo', () => ({
  DoubleCurrencyLogo: () => null,
}))

jest.mock('uniswap/src/components/CurrencyLogo/TokenLogo', () => ({
  TokenLogo: () => null,
}))

jest.mock('components/LpIncentives/LpIncentivesAprDisplay', () => ({
  LpIncentivesAprDisplay: () => null,
}))

jest.mock('graphql/data/apollo/AdaptiveTokenBalancesProvider', () => ({
  PrefetchBalancesWrapper: ({ children }: { children: React.ReactNode }) => children,
}))

jest.mock('components/CreatingPoolInfo/CreatingPoolInfo', () => ({
  __esModule: true,
  default: () => null,
}))

jest.mock('components/SearchModal/CurrencySearchModal', () => ({
  __esModule: true,
  default: () => null,
}))

jest.mock('components/Liquidity/HookModal', () => {
  const { MockHookModal } = jest.requireActual<
    typeof import('pages/Pool/Positions/create/testing/mockHookModal')
  >('pages/Pool/Positions/create/testing/mockHookModal')
  return { HookModal: MockHookModal }
})

jest.mock('pages/Pool/Positions/create/shared', () => ({
  Container: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  AdvancedButton: ({ title, onPress }: { title: string; onPress: () => void }) => (
    <button
      type="button"
      data-testid={title === 'position.addHook' ? 'add-hook-advanced-button' : `advanced-button-${title.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')}`}
      onClick={onPress}
    >
      {title}
    </button>
  ),
}))

const basePositionState = createV4CreatePoolPositionState()
const baseDerivedV4Info = createV4CreatePoolDerivedInfo()

function SelectTokensStepHarness({
  initialPositionState = basePositionState,
  derivedPositionInfo = baseDerivedV4Info,
}: {
  initialPositionState?: PositionState
  derivedPositionInfo?: CreatePositionInfo
}) {
  const [positionState, setPositionState] = useState(initialPositionState)

  const contextValue = useMemo<CreatePositionContextType>(
    () =>
      createMockCreatePositionContext({
        positionState,
        setPositionState,
        derivedPositionInfo,
      }),
    [positionState, derivedPositionInfo],
  )

  return (
    <CreatePositionContext.Provider value={contextValue}>
      <SelectTokensStep onContinue={mockOnContinue} />
    </CreatePositionContext.Provider>
  )
}

async function renderSelectTokensStep(
  overrides: {
    initialPositionState?: PositionState
    derivedPositionInfo?: CreatePositionInfo
  } = {},
) {
  return renderInterfaceUI(
    <SelectTokensStepHarness
      initialPositionState={overrides.initialPositionState}
      derivedPositionInfo={overrides.derivedPositionInfo}
    />,
  )
}

describe('SelectTokensStep', () => {
  beforeEach(() => {
    mockOnContinue.mockClear()
    mockRecordHookModal.mockClear()
  })

  it('should render the step continue button when pool creation is allowed', async () => {
    await renderSelectTokensStep()

    expect(screen.getByRole('button', { name: 'common.button.continue' })).toBeInTheDocument()
    expect(screen.getByTestId(TestID.HookSelectButton)).toBeInTheDocument()
  })

  it('should call onContinue when no hook is set', async () => {
    const user = userEvent.setup()
    await renderSelectTokensStep()

    await user.click(screen.getByRole('button', { name: 'common.button.continue' }))

    expect(mockOnContinue).toHaveBeenCalledTimes(1)
    expect(getLastMockHookModalProps()?.isOpen).toBeFalsy()
  })

  it('should call onContinue when hook is already user-approved', async () => {
    const user = userEvent.setup()
    await renderSelectTokensStep({
      initialPositionState: createV4CreatePoolPositionState({
        hook: HOOK_ADDRESS,
        userApprovedHook: HOOK_ADDRESS,
      }),
    })

    await user.click(screen.getByRole('button', { name: 'common.button.continue' }))

    expect(mockOnContinue).toHaveBeenCalledTimes(1)
    expect(getLastMockHookModalProps()?.isOpen).toBe(false)
  })

  it('should open hook modal instead of advancing when hook is pending on step continue', async () => {
    const user = userEvent.setup()
    await renderSelectTokensStep({
      initialPositionState: createV4CreatePoolPositionState({
        hook: HOOK_ADDRESS,
        userApprovedHook: undefined,
      }),
    })

    await user.click(screen.getByRole('button', { name: 'common.button.continue' }))

    await waitFor(() => {
      expect(getLastMockHookModalProps()?.isOpen).toBe(true)
    })
    expect(mockOnContinue).not.toHaveBeenCalled()
  })

  it('should advance step after hook modal continue when opened from step continue', async () => {
    const user = userEvent.setup()
    await renderSelectTokensStep({
      initialPositionState: createV4CreatePoolPositionState({
        hook: HOOK_ADDRESS,
        userApprovedHook: undefined,
      }),
    })

    await user.click(screen.getByRole('button', { name: 'common.button.continue' }))
    await user.click(screen.getByTestId('hook-modal-continue'))

    expect(mockOnContinue).toHaveBeenCalledTimes(1)
    await waitFor(() => {
      expect(getLastMockHookModalProps()?.isOpen).toBe(false)
    })
  })

  it('should not open hook modal from the filled hook card; Continue still gates approval', async () => {
    const user = userEvent.setup()
    await renderSelectTokensStep({
      initialPositionState: createV4CreatePoolPositionState({
        hook: HOOK_ADDRESS,
        userApprovedHook: undefined,
      }),
    })

    expect(screen.getByTestId(TestID.HookClearButton)).toBeInTheDocument()
    expect(getLastMockHookModalProps()?.isOpen).toBe(false)

    await user.click(screen.getByRole('button', { name: 'common.button.continue' }))
    await waitFor(() => {
      expect(getLastMockHookModalProps()?.isOpen).toBe(true)
    })
    expect(mockOnContinue).not.toHaveBeenCalled()
  })

  it('should normalize hook and userApprovedHook when hook modal continue is pressed', async () => {
    const user = userEvent.setup()
    let positionState: PositionState = createV4CreatePoolPositionState({
      hook: HOOK_ADDRESS,
      userApprovedHook: undefined,
    })

    function Harness() {
      const [state, setState] = useState(positionState)
      const contextValue = useMemo(
        () =>
          createMockCreatePositionContext({
            positionState: state,
            setPositionState: (action) => {
              setState((prev) => {
                const next = typeof action === 'function' ? action(prev) : action
                positionState = next
                return next
              })
            },
            derivedPositionInfo: baseDerivedV4Info,
          }),
        [state],
      )

      return (
        <CreatePositionContext.Provider value={contextValue}>
          <SelectTokensStep onContinue={mockOnContinue} />
        </CreatePositionContext.Provider>
      )
    }

    renderInterfaceUI(<Harness />)

    await user.click(screen.getByRole('button', { name: 'common.button.continue' }))
    await user.click(screen.getByTestId('hook-modal-continue'))

    await waitFor(() => {
      expect(positionState.hook).toBe(NORMALIZED_HOOK)
      expect(positionState.userApprovedHook).toBe(NORMALIZED_HOOK)
    })
  })

  it('should clear hook from position state when hook modal remove is pressed', async () => {
    const user = userEvent.setup()
    let positionState: PositionState = createV4CreatePoolPositionState({
      hook: HOOK_ADDRESS,
      userApprovedHook: HOOK_ADDRESS,
    })

    function Harness() {
      const [state, setState] = useState(positionState)
      const contextValue = useMemo(
        () =>
          createMockCreatePositionContext({
            positionState: state,
            setPositionState: (action) => {
              setState((prev) => {
                const next = typeof action === 'function' ? action(prev) : action
                positionState = next
                return next
              })
            },
            derivedPositionInfo: baseDerivedV4Info,
          }),
        [state],
      )

      return (
        <CreatePositionContext.Provider value={contextValue}>
          <SelectTokensStep onContinue={mockOnContinue} />
        </CreatePositionContext.Provider>
      )
    }

    renderInterfaceUI(<Harness />)

    await user.click(screen.getByTestId('hook-modal-clear'))

    await waitFor(() => {
      expect(positionState.hook).toBeUndefined()
      expect(positionState.userApprovedHook).toBeUndefined()
    })
    expect(screen.queryByTestId('hook-modal-stub')).not.toBeInTheDocument()
  })

  it('should mount HookModal with normalized address when hook is set', async () => {
    await renderSelectTokensStep({
      initialPositionState: createV4CreatePoolPositionState({
        hook: HOOK_ADDRESS,
      }),
    })

    expect(mockRecordHookModal).toHaveBeenCalledWith(
      expect.objectContaining({
        address: NORMALIZED_HOOK,
        isOpen: false,
      }),
    )
  })

  it('should disable step continue when pool is not ready', async () => {
    await renderSelectTokensStep({
      derivedPositionInfo: createV4CreatePoolDerivedInfo({
        creatingPoolOrPair: false,
        pool: undefined,
      }),
    })

    expect(screen.getByRole('button', { name: /common\.button\.continue/ })).toBeDisabled()
  })

  it('should not render AddHook when protocol is not V4', async () => {
    const v3DerivedInfo: CreateV3PositionInfo = {
      protocolVersion: ProtocolVersion.V3,
      currencies: baseDerivedV4Info.currencies,
      isPoolOutOfSync: false,
      refetchPoolData: jest.fn(),
      creatingPoolOrPair: true,
    }

    await renderSelectTokensStep({
      initialPositionState: createV4CreatePoolPositionState({
        protocolVersion: ProtocolVersion.V3,
      }),
      derivedPositionInfo: v3DerivedInfo,
    })

    expect(screen.queryByTestId(TestID.HookSelectButton)).not.toBeInTheDocument()
  })

  it('should block AddHook and continue when V4 pair uses wrapped native', async () => {
    await renderSelectTokensStep({
      initialPositionState: createV4WrappedNativePositionState(),
      derivedPositionInfo: createV4CreatePoolDerivedInfo({
        currencies: [...V4_WRAPPED_NATIVE_CURRENCIES],
      }),
    })

    expect(screen.getByText('position.wrapped.warning')).toBeInTheDocument()
    expect(screen.queryByTestId(TestID.HookSelectButton)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'common.button.continue' })).toBeDisabled()
  })
})

describe('SelectTokensStep FoT from REST ListPools summaries', () => {
  const actualLiquidityUtils = jest.requireActual<typeof import('components/Liquidity/utils')>(
    'components/Liquidity/utils',
  )

  beforeEach(() => {
    jest.mocked(hasLPFoTTransferError).mockImplementation(actualLiquidityUtils.hasLPFoTTransferError)
  })

  afterEach(() => {
    jest.mocked(hasLPFoTTransferError).mockReturnValue(undefined)
  })

  it('should show FoT warning and disable continue when ListPools token0Summary has feeData', async () => {
    const derivedPositionInfo = createV4CreatePoolDerivedInfoFromListPoolsWire()
    expect(derivedPositionInfo.token0RestCurrencyInfo).toBeDefined()
    expect(
      actualLiquidityUtils.hasLPFoTTransferError(
        derivedPositionInfo.token0RestCurrencyInfo,
        ProtocolVersion.V4,
      ),
    ).toBe(derivedPositionInfo.token0RestCurrencyInfo)

    await renderSelectTokensStep({
      initialPositionState: createV4CreatePoolPositionState({ protocolVersion: ProtocolVersion.V4 }),
      derivedPositionInfo,
    })

    expect(screen.getByText('token.safety.warning.fotLow.title')).toBeInTheDocument()
    expect(screen.getByText('position.fot.warning')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'common.button.continue' })).toBeDisabled()
    expect(screen.queryByTestId(TestID.HookSelectButton)).not.toBeInTheDocument()
  })
})
