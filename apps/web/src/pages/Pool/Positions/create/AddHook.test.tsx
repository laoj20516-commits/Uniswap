import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { HookEntry } from '@uniswap/client-liquidity/dist/uniswap/liquidity/v2/types_pb'
import { AddHook } from 'features/Liquidity/Create/AddHook'
import { CreatePositionContext } from 'pages/Pool/Positions/create/CreatePositionContext'
import {
  DEFAULT_POSITION_STATE,
  type CreatePositionContextType,
  type PositionState,
} from 'pages/Pool/Positions/create/types'
import { useMemo, useState } from 'react'
import { screen, waitFor } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import userEvent from '@testing-library/user-event'
import { createMockCreatePositionContext } from 'test-utils/createPositionContextTestDoubles'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { DAI, USDC } from 'uniswap/src/test/fixtures'
import { PositionField } from 'types/position'

const VALID_HOOK = '0x1234567890123456789012345678901234567890'
const REGISTERED_ENTRY = new HookEntry({
  address: VALID_HOOK,
  chain: 'Ethereum',
  chainId: 1,
  name: 'TestHook',
  verifiedSource: true,
})

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

jest.mock('uniswap/src/features/telemetry/Trace', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}))

jest.mock('features/Liquidity/Create/hooks/useLiquidityUrlState', () => ({
  useLiquidityUrlState: () => ({ hook: mockInitialHook, priceRangeState: {} }),
}))

jest.mock('hooks/useHookRegistryMap', () => ({
  getHookRegistryKey: ({ chainId, hookAddress }: { chainId: number; hookAddress: string }) =>
    `${chainId}-${hookAddress.toLowerCase()}`,
  useHookRegistryMap: () => mockRegistryMap,
}))

let mockInitialHook: string | undefined
let mockRegistryMap: Map<string, HookEntry> | undefined

function AddHookHarness({
  initialPositionState = {
    ...DEFAULT_POSITION_STATE,
    protocolVersion: ProtocolVersion.V4,
    currencyInputs: {
      [PositionField.TOKEN0]: USDC,
      [PositionField.TOKEN1]: DAI,
    },
  },
}: {
  initialPositionState?: PositionState
}) {
  const [positionState, setPositionState] = useState(initialPositionState)
  const [hookSearchModalOpen, setHookSearchModalOpen] = useState(false)
  const [selectedHookEntry, setSelectedHookEntry] = useState<HookEntry | undefined>(undefined)

  const contextValue = useMemo<CreatePositionContextType>(
    () =>
      createMockCreatePositionContext({
        positionState,
        setPositionState,
        hookSearchModalOpen,
        setHookSearchModalOpen,
        selectedHookEntry,
        setSelectedHookEntry,
      }),
    [positionState, hookSearchModalOpen, selectedHookEntry],
  )

  return (
    <CreatePositionContext.Provider value={contextValue}>
      {hookSearchModalOpen ? <div data-testid="hook-search-open" /> : null}
      <AddHook />
    </CreatePositionContext.Provider>
  )
}

async function renderAddHook(initialPositionState?: PositionState) {
  return renderAndFlush(<AddHookHarness initialPositionState={initialPositionState} />)
}

describe('AddHook', () => {
  jest.setTimeout(30_000)

  beforeEach(() => {
    mockInitialHook = undefined
    mockRegistryMap = undefined
  })

  it('should show the search button when no hook is set', async () => {
    await renderAddHook()

    expect(screen.getByTestId(TestID.HookSelectButton)).toBeInTheDocument()
    expect(screen.getByText('common.button.search')).toBeInTheDocument()
  })

  it('should open the hook search modal from the search button', async () => {
    const user = userEvent.setup()
    await renderAddHook()

    await user.click(screen.getByTestId(TestID.HookSelectButton))
    expect(screen.getByTestId('hook-search-open')).toBeInTheDocument()
  })

  it('should show a filled HookCard and clear the hook', async () => {
    const user = userEvent.setup()
    await renderAddHook({
      ...DEFAULT_POSITION_STATE,
      protocolVersion: ProtocolVersion.V4,
      hook: VALID_HOOK,
      userApprovedHook: VALID_HOOK,
      currencyInputs: {
        [PositionField.TOKEN0]: USDC,
        [PositionField.TOKEN1]: DAI,
      },
    })

    expect(screen.queryByTestId(TestID.HookSelectButton)).not.toBeInTheDocument()
    expect(screen.getByTestId(TestID.HookClearButton)).toBeInTheDocument()

    await user.click(screen.getByTestId(TestID.HookClearButton))

    await waitFor(() => {
      expect(screen.getByTestId(TestID.HookSelectButton)).toBeInTheDocument()
    })
  })

  it('should display the registry name when the hook is registered', async () => {
    mockRegistryMap = new Map([[`1-${VALID_HOOK.toLowerCase()}`, REGISTERED_ENTRY]])
    await renderAddHook({
      ...DEFAULT_POSITION_STATE,
      protocolVersion: ProtocolVersion.V4,
      hook: VALID_HOOK,
      currencyInputs: {
        [PositionField.TOKEN0]: USDC,
        [PositionField.TOKEN1]: DAI,
      },
    })

    expect(screen.getByText('TestHook')).toBeInTheDocument()
  })
})
