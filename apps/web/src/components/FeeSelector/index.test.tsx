import 'test-utils/tokens/mocks'

import { FeeAmount } from '@laotl5342/v3-sdk'
import type { ComponentProps } from 'react'
import userEvent from '@testing-library/user-event'
import FeeSelector from 'components/FeeSelector/index'
import { FEE_SELECTOR_FEE_TIERS } from 'components/FeeSelector/shared'
import { useAccount } from 'hooks/useAccount'
import { useFeeTierDistribution, type FeeTierDistribution } from 'hooks/useFeeTierDistribution'
import { PoolState } from 'hooks/usePools'
import { screen, waitFor } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import {
  createMockAppAccountConnected,
  createMockAppAccountDisconnected,
} from 'test-utils/appAccountTestDoubles'
import {
  FeePoolSelectAction,
  LiquidityEventName,
} from 'uniswap/src/features/telemetry/events'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { DAI, WETH } from 'uniswap/src/test/fixtures'

jest.mock('hooks/useAccount', () => ({
  useAccount: jest.fn(),
}))

jest.mock('hooks/useFeeTierDistribution', () => ({
  ...jest.requireActual<typeof import('hooks/useFeeTierDistribution')>('hooks/useFeeTierDistribution'),
  useFeeTierDistribution: jest.fn(),
}))

jest.mock('uniswap/src/features/telemetry/send', () => ({
  sendAnalyticsEvent: jest.fn(),
}))

jest.mock('components/Tooltip', () => ({
  MouseoverTooltip: ({ children }: { children: ComponentProps<'div'>['children'] }) => children,
  TooltipSize: { Max: 'max' },
}))

const useAccountMock = jest.mocked(useAccount)
const useFeeTierDistributionMock = jest.mocked(useFeeTierDistribution)
const sendAnalyticsEventMock = jest.mocked(sendAnalyticsEvent)

function mockPoolsByFeeTier(poolStates: Partial<Record<FeeAmount, PoolState>> = {}) {
  return FEE_SELECTOR_FEE_TIERS.reduce(
    (acc, fee) => {
      acc[fee] = poolStates[fee] ?? PoolState.NOT_EXISTS
      return acc
    },
    {
      [FeeAmount.LOWEST]: PoolState.NOT_EXISTS,
      [FeeAmount.LOW_200]: PoolState.NOT_EXISTS,
      [FeeAmount.LOW_300]: PoolState.NOT_EXISTS,
      [FeeAmount.LOW_400]: PoolState.NOT_EXISTS,
      [FeeAmount.LOW]: PoolState.NOT_EXISTS,
      [FeeAmount.MEDIUM]: PoolState.NOT_EXISTS,
      [FeeAmount.HIGH]: PoolState.NOT_EXISTS,
    },
  )
}

function mockPoolByFeeTier(overrides: Partial<Record<FeeAmount, null>> = {}) {
  return {
    [FeeAmount.LOWEST]: null,
    [FeeAmount.LOW_200]: null,
    [FeeAmount.LOW_300]: null,
    [FeeAmount.LOW_400]: null,
    [FeeAmount.LOW]: null,
    [FeeAmount.MEDIUM]: null,
    [FeeAmount.HIGH]: null,
    ...overrides,
  } satisfies FeeTierDistribution['poolByFeeTier']
}

function mockDistributions(
  overrides: Partial<Record<FeeAmount, number | undefined>> = {},
): Record<FeeAmount, number | undefined> {
  return {
    [FeeAmount.LOWEST]: undefined,
    [FeeAmount.LOW_200]: undefined,
    [FeeAmount.LOW_300]: undefined,
    [FeeAmount.LOW_400]: undefined,
    [FeeAmount.LOW]: undefined,
    [FeeAmount.MEDIUM]: undefined,
    [FeeAmount.HIGH]: undefined,
    ...overrides,
  }
}

function mockFeeDistribution(
  overrides: Partial<FeeTierDistribution> = {},
): FeeTierDistribution {
  return {
    isLoading: false,
    isError: false,
    largestUsageFeeTier: undefined,
    distributions: undefined,
    poolsByFeeTier: mockPoolsByFeeTier({ [FeeAmount.MEDIUM]: PoolState.EXISTS }),
    poolByFeeTier: mockPoolByFeeTier(),
    ...overrides,
  }
}

const defaultFeeTierDistribution = mockFeeDistribution({
  largestUsageFeeTier: FeeAmount.MEDIUM,
  distributions: mockDistributions({
    [FeeAmount.MEDIUM]: 80,
  }),
})

function renderFeeSelector(
  props: Partial<ComponentProps<typeof FeeSelector>> & {
    feeTierDistribution?: FeeTierDistribution
  } = {},
) {
  const handleFeePoolSelect = props.handleFeePoolSelect ?? jest.fn()
  const { feeTierDistribution, ...feeSelectorProps } = props
  useFeeTierDistributionMock.mockReturnValue(feeTierDistribution ?? defaultFeeTierDistribution)
  return renderAndFlush(
    <FeeSelector
      currencyA={WETH}
      currencyB={DAI}
      handleFeePoolSelect={handleFeePoolSelect}
      {...feeSelectorProps}
    />,
  ).then((result) => ({ ...result, handleFeePoolSelect }))
}

function expectFeeTierOptionVisible(fee: FeeAmount): void {
  expect(document.getElementById(`radiogroup-${fee}`)).toBeInTheDocument()
}

function expectFeeTierOptionHidden(fee: FeeAmount): void {
  expect(document.getElementById(`radiogroup-${fee}`)).toBeNull()
}

function expectMainnetFeeTiersVisible(): void {
  expectFeeTierOptionVisible(FeeAmount.LOWEST)
  expectFeeTierOptionVisible(FeeAmount.LOW)
  expectFeeTierOptionVisible(FeeAmount.MEDIUM)
  expectFeeTierOptionVisible(FeeAmount.HIGH)
}

describe('FeeSelector integration', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    useFeeTierDistributionMock.mockReturnValue(defaultFeeTierDistribution)
    useAccountMock.mockReturnValue(
      createMockAppAccountConnected({
        address: '0x0000000000000000000000000000000000000001',
        chainId: UniverseChainId.Mainnet,
      }),
    )
  })

  it('should render fee tier placeholder before a tier is selected', async () => {
    await renderFeeSelector()

    expect(screen.getByText(/Fee tier/i)).toBeInTheDocument()
    expect(screen.getByText(/The % you will earn in fees/i)).toBeInTheDocument()
  })

  it('should auto-select the recommended fee tier when distribution data is available', async () => {
    const handleFeePoolSelect = jest.fn()
    await renderFeeSelector({ handleFeePoolSelect, feeAmount: undefined })

    await waitFor(() => {
      expect(handleFeePoolSelect).toHaveBeenCalledWith(FeeAmount.MEDIUM)
    })
    expect(sendAnalyticsEventMock).toHaveBeenCalledWith(
      LiquidityEventName.SELECT_LIQUIDITY_POOL_FEE_TIER,
      expect.objectContaining({
        action: FeePoolSelectAction.RECOMMENDED,
        fee_tier: FeeAmount.MEDIUM,
      }),
    )
  })

  it('should not auto-select when feeAmount is already set', async () => {
    const handleFeePoolSelect = jest.fn()
    await renderFeeSelector({ handleFeePoolSelect, feeAmount: FeeAmount.LOW })

    expect(handleFeePoolSelect).not.toHaveBeenCalled()
  })

  it('should open fee options automatically when no recommended tier is available', async () => {
    await renderFeeSelector({
      feeAmount: undefined,
      feeTierDistribution: mockFeeDistribution(),
    })

    expect(screen.getByText(/^0\.01%/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Hide/i })).toBeInTheDocument()
  })

  it('should not auto-select a fee tier unsupported on the current chain', async () => {
    const handleFeePoolSelect = jest.fn()

    await renderFeeSelector({
      handleFeePoolSelect,
      feeAmount: undefined,
      feeTierDistribution: mockFeeDistribution({
        largestUsageFeeTier: FeeAmount.LOW_200,
        distributions: mockDistributions({
          [FeeAmount.LOW_200]: 90,
        }),
      }),
    })

    expect(handleFeePoolSelect).not.toHaveBeenCalled()
    expect(screen.getByText(/^0\.01%/)).toBeInTheDocument()
    expectFeeTierOptionHidden(FeeAmount.LOW_200)
  })

  it('should show fee options immediately when distribution query errors and no tier is selected', async () => {
    await renderFeeSelector({
      feeAmount: undefined,
      feeTierDistribution: mockFeeDistribution({
        isError: true,
      }),
    })

    expect(screen.getByRole('button', { name: /Hide/i })).toBeInTheDocument()
    expect(screen.getByText(/^0\.01%/)).toBeInTheDocument()
  })

  it('should render selected fee tier label and distribution badge', async () => {
    await renderFeeSelector({ feeAmount: FeeAmount.MEDIUM })

    expect(screen.getByText(/0\.30% fee tier/i)).toBeInTheDocument()
    expect(screen.getByText(/80% of liquidity selected this tier/i)).toBeInTheDocument()
  })

  it('should map on-chain pool existence to fee option labels in the grid', async () => {
    await renderFeeSelector({
      feeAmount: undefined,
      feeTierDistribution: mockFeeDistribution({
        isError: true,
        distributions: mockDistributions({
          [FeeAmount.MEDIUM]: 80,
        }),
        poolsByFeeTier: mockPoolsByFeeTier({
          [FeeAmount.MEDIUM]: PoolState.EXISTS,
          [FeeAmount.LOW]: PoolState.NOT_EXISTS,
        }),
      }),
    })

    expect(screen.getByText(/80% select/i)).toBeInTheDocument()
    expect(screen.getAllByText(/Not created/i).length).toBeGreaterThan(0)
  })

  it('should toggle fee options with Edit and Hide', async () => {
    const user = userEvent.setup()

    await renderFeeSelector({
      feeAmount: FeeAmount.LOW,
      feeTierDistribution: mockFeeDistribution(),
    })

    expect(screen.queryByText(/^0\.01%/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Edit/i }))
    expect(screen.getByText(/^0\.01%/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Hide/i }))
    expect(screen.queryByText(/^0\.01%/)).not.toBeInTheDocument()
  })

  it('should only render chain-supported fee tiers on Mainnet', async () => {
    expect.hasAssertions()
    await renderFeeSelector({
      feeAmount: undefined,
      feeTierDistribution: mockFeeDistribution({
        isError: true,
      }),
    })

    expectMainnetFeeTiersVisible()
    expectFeeTierOptionHidden(FeeAmount.LOW_200)
    expectFeeTierOptionHidden(FeeAmount.LOW_300)
    expectFeeTierOptionHidden(FeeAmount.LOW_400)
  })

  it('should render Base-only fee tiers on Base', async () => {
    expect.hasAssertions()
    useAccountMock.mockReturnValue(
      createMockAppAccountConnected({
        address: '0x0000000000000000000000000000000000000001',
        chainId: UniverseChainId.Base,
      }),
    )

    await renderFeeSelector({
      feeAmount: undefined,
      feeTierDistribution: mockFeeDistribution({
        isError: true,
      }),
    })

    expectMainnetFeeTiersVisible()
    expectFeeTierOptionVisible(FeeAmount.LOW_200)
    expectFeeTierOptionVisible(FeeAmount.LOW_300)
    expectFeeTierOptionVisible(FeeAmount.LOW_400)
  })

  it('should call handleFeePoolSelect and emit manual analytics when a tier is chosen', async () => {
    const handleFeePoolSelect = jest.fn()
    const user = userEvent.setup()

    await renderFeeSelector({
      handleFeePoolSelect,
      feeAmount: FeeAmount.LOW,
      feeTierDistribution: mockFeeDistribution({
        isError: true,
      }),
    })

    const editButton = screen.queryByRole('button', { name: /Edit/i })
    if (editButton) {
      await user.click(editButton)
    }

    sendAnalyticsEventMock.mockClear()
    handleFeePoolSelect.mockClear()

    const mediumTierRadio = document.getElementById(`radiogroup-${FeeAmount.MEDIUM}`)
    expect(mediumTierRadio).toBeTruthy()
    await user.click(mediumTierRadio!)

    expect(handleFeePoolSelect).toHaveBeenCalledWith(FeeAmount.MEDIUM)
    expect(sendAnalyticsEventMock).toHaveBeenCalledWith(
      LiquidityEventName.SELECT_LIQUIDITY_POOL_FEE_TIER,
      expect.objectContaining({
        action: FeePoolSelectAction.MANUAL,
        fee_tier: FeeAmount.MEDIUM,
      }),
    )
  })

  it('should hide fee options when wallet chain is unsupported', async () => {
    useAccountMock.mockReturnValue(createMockAppAccountDisconnected())

    await renderFeeSelector({
      feeAmount: undefined,
      feeTierDistribution: mockFeeDistribution({
        isError: true,
      }),
    })

    expect(screen.queryByText(/^0\.01%/)).not.toBeInTheDocument()
  })

  it('should pass disabled to the interactive section', async () => {
    const { container } = await renderFeeSelector({
      disabled: true,
      feeAmount: undefined,
      feeTierDistribution: mockFeeDistribution({
        isError: true,
      }),
    })

    expect(screen.getByText(/^0\.01%/)).toBeInTheDocument()
    expect(container.querySelector('[class*="_opacity-0"]')).toBeTruthy()
  })
})
