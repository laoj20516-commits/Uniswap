import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { FeeAmount, TICK_SPACINGS, Pool as V3Pool } from '@uniswap/v3-sdk'
import userEvent from '@testing-library/user-event'
import { GRAPHQL_POOL_CHART_DUMMY_ETHEREUM_ADDRESS } from 'graphql/poolChartQueryConstants'
import {
  CreatePositionContext,
  DEFAULT_PRICE_RANGE_STATE,
  PriceRangeContext,
} from 'pages/Pool/Positions/create/CreatePositionContext'
import { DisplayCurrentPrice, SelectPriceRangeStep } from 'pages/Pool/Positions/create/RangeSelectionStep'
import {
  CreateV3PositionInfo,
  PositionFlowStep,
  PositionState,
  PriceRangeState,
} from 'pages/Pool/Positions/create/types'
import { getV3PriceRangeInfo } from 'pages/Pool/Positions/create/utils'
import { useMemo, useState } from 'react'
import { PositionField } from 'types/position'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { DAI, WETH } from 'uniswap/src/test/fixtures'

const noop = () => undefined

const v3Pool = new V3Pool(
  WETH,
  DAI,
  FeeAmount.MEDIUM,
  '1414156315058840454248304742',
  '140124537305748886800195',
  -80521,
)

const basePositionState: PositionState = {
  protocolVersion: ProtocolVersion.V3,
  currencyInputs: {
    [PositionField.TOKEN0]: WETH,
    [PositionField.TOKEN1]: DAI,
  },
  fee: {
    feeAmount: FeeAmount.MEDIUM,
    tickSpacing: TICK_SPACINGS[FeeAmount.MEDIUM],
  },
}

const baseDerivedPositionInfo: CreateV3PositionInfo = {
  protocolVersion: ProtocolVersion.V3,
  currencies: [WETH, DAI],
  creatingPoolOrPair: false,
  pool: v3Pool,
  poolId: GRAPHQL_POOL_CHART_DUMMY_ETHEREUM_ADDRESS,
  isPoolOutOfSync: false,
  refetchPoolData: noop,
}

const defaultCreatePositionContextValue = {
  reset: noop,
  step: PositionFlowStep.PRICE_RANGE,
  setStep: noop,
  positionState: basePositionState,
  setPositionState: noop,
  feeTierSearchModalOpen: false,
  setFeeTierSearchModalOpen: noop,
  derivedPositionInfo: baseDerivedPositionInfo,
  dynamicFeeTierSpeedbumpData: {
    open: false,
    wishFeeData: basePositionState.fee,
  },
  setDynamicFeeTierSpeedbumpData: noop,
  currentTransactionStep: undefined,
  setCurrentTransactionStep: noop,
}

function SelectPriceRangeStepHarness({
  initialPriceRangeState,
}: {
  initialPriceRangeState: PriceRangeState
}) {
  const [priceRangeState, setPriceRangeState] = useState<PriceRangeState>(initialPriceRangeState)

  const derivedPriceRangeInfo = useMemo(
    () =>
      getV3PriceRangeInfo({
        state: priceRangeState,
        positionState: basePositionState,
        derivedPositionInfo: baseDerivedPositionInfo,
      }),
    [priceRangeState],
  )

  const priceRangeContextValue = useMemo(
    () => ({
      reset: noop,
      priceRangeState,
      setPriceRangeState,
      derivedPriceRangeInfo,
    }),
    [priceRangeState, derivedPriceRangeInfo],
  )

  return (
    <CreatePositionContext.Provider value={defaultCreatePositionContextValue}>
      <PriceRangeContext.Provider value={priceRangeContextValue}>
        <SelectPriceRangeStep />
      </PriceRangeContext.Provider>
    </CreatePositionContext.Provider>
  )
}

describe('DisplayCurrentPrice', () => {
  it('should show fetching copy when loading', async () => {
    await renderAndFlush(<DisplayCurrentPrice price={v3Pool.priceOf(DAI)} isLoading />)
    expect(screen.getByText('Fetching market price...')).toBeInTheDocument()
  })

  it('should show market price row when price is available and not loading', async () => {
    const price = v3Pool.priceOf(DAI)
    await renderAndFlush(<DisplayCurrentPrice price={price} isLoading={false} />)
    expect(screen.getByText('Market price:')).toBeInTheDocument()
    // BaseQuoteFiatAmount formats as: "{quotePerBase} {quote} = 1 {base}" for this pool orientation.
    expect(screen.getByText(/=\s*1\s*DAI/i)).toBeInTheDocument()
    expect(screen.getByText(/WETH/i)).toBeInTheDocument()
  })

  it('should show unavailable state when price is missing', async () => {
    await renderAndFlush(<DisplayCurrentPrice price={undefined} isLoading={false} />)
    expect(
      screen.getByText('Market price not found. Please do your own research to avoid loss of funds.'),
    ).toBeInTheDocument()
  })
})

describe('SelectPriceRangeStep', () => {
  it('should render range step title and full-range copy for a real V3 pool', async () => {
    await renderAndFlush(
      <SelectPriceRangeStepHarness
        initialPriceRangeState={{
          ...DEFAULT_PRICE_RANGE_STATE,
          fullRange: true,
          minPrice: '',
          maxPrice: '',
        }}
      />,
    )
    expect(screen.getByText('Set price range')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Providing full range liquidity ensures continuous market participation across all possible prices, offering simplicity but with potential for higher impermanent loss.',
      ),
    ).toBeInTheDocument()
  })

  it('should switch to custom range and expose range hop controls without throwing', async () => {
    const user = userEvent.setup()
    await renderAndFlush(
      <SelectPriceRangeStepHarness
        initialPriceRangeState={{
          priceInverted: false,
          fullRange: true,
          minPrice: '',
          maxPrice: '',
          initialPrice: '',
        }}
      />,
    )

    await user.click(screen.getByText('Custom range'))

    const incMin = await screen.findByTestId(`${TestID.RangeInputIncrement}-0`)
    const decMin = screen.getByTestId(`${TestID.RangeInputDecrement}-0`)
    const incMax = screen.getByTestId(`${TestID.RangeInputIncrement}-1`)
    const decMax = screen.getByTestId(`${TestID.RangeInputDecrement}-1`)

    await user.click(incMin)
    await user.click(decMin)
    await user.click(incMax)
    await user.click(decMax)

    expect(incMin).toBeInTheDocument()
    expect(decMax).toBeInTheDocument()
  })

  it('should render min/max inputs for a bounded custom range from real ticks', async () => {
    await renderAndFlush(
      <SelectPriceRangeStepHarness
        initialPriceRangeState={{
          priceInverted: false,
          fullRange: false,
          initialPrice: '',
          minPrice: '2734',
          maxPrice: '2920',
        }}
      />,
    )
    expect(screen.getByText('Min price')).toBeInTheDocument()
    expect(screen.getByText('Max price')).toBeInTheDocument()
  })

  it('should invoke onContinue when continue is enabled', async () => {
    const user = userEvent.setup()
    const onContinue = jest.fn()
    const derivedPriceRangeInfo = getV3PriceRangeInfo({
      state: {
        priceInverted: false,
        fullRange: true,
        minPrice: '',
        maxPrice: '',
        initialPrice: '',
      },
      positionState: basePositionState,
      derivedPositionInfo: baseDerivedPositionInfo,
    })

    await renderAndFlush(
      <CreatePositionContext.Provider value={defaultCreatePositionContextValue}>
        <PriceRangeContext.Provider
          value={{
            reset: noop,
            priceRangeState: {
              ...DEFAULT_PRICE_RANGE_STATE,
              fullRange: true,
            },
            setPriceRangeState: noop,
            derivedPriceRangeInfo,
          }}
        >
          <SelectPriceRangeStep onContinue={onContinue} />
        </PriceRangeContext.Provider>
      </CreatePositionContext.Provider>,
    )

    await user.click(screen.getByText('Continue'))
    expect(onContinue).toHaveBeenCalledTimes(1)
  })
})
