import { ProtocolVersion as RestProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { Currency, CurrencyAmount, Token } from '@uniswap/sdk-core'
import { FeeAmount } from '@laotl5342/v3-sdk'
import { ChartHeader } from 'components/Charts/ChartHeader'
import { Chart, refitChartContentAtom } from 'components/Charts/ChartModel'
import { LiquidityBarChartModel, useLiquidityBarData } from 'features/Liquidity/charts/LiquidityChart'
import { LiquidityBarData } from 'features/Liquidity/charts/LiquidityChart/renderer'
import { PositionField } from 'types/position'
import { ChartSkeleton } from 'components/Charts/LoadingState'
import { PriceChartData, PriceChartDelta, PriceChartModel } from 'components/Charts/PriceChart'
import { VolumeChart } from 'components/Charts/VolumeChart'
import { ChartType, PriceChartType } from 'components/Charts/utils'
import { parseProtocolVersion } from 'components/Liquidity/utils'
import {
  PDP_CHART_SELECTOR_OPTIONS,
  type PDPActiveQuery,
  type PoolsDetailsChartType,
} from 'components/Pools/PoolDetails/ChartData'
import {
  usePDPPriceChartData,
  usePDPVolumeChartData,
} from 'components/Pools/PoolDetails/ChartSection/hooks'
import {
  ChartActionsContainer,
  DEFAULT_PILL_TIME_SELECTOR_OPTIONS,
} from 'components/Tokens/TokenDetails/ChartSection'
import { ChartTypeDropdown } from 'components/Tokens/TokenDetails/ChartSection/ChartTypeSelector'
import { DataQuality } from 'components/Tokens/TokenDetails/ChartSection/util'
import { LoadingChart } from 'components/Tokens/TokenDetails/Skeleton'
import {
  DISPLAYS,
  TimePeriodDisplay,
  getTimePeriodFromDisplay,
} from 'components/Tokens/TokenTable/VolumeTimeFrameSelector'
import { PoolData } from 'graphql/data/pools/usePoolData'
import {
  type PDPSharedPoolsQueryResult,
  usePDPSharedPoolsQuery,
} from 'hooks/usePDPSharedPoolsQuery'
import { gqlTokenToCurrencyInfo } from 'graphql/data/types'
import { TimePeriod, toHistoryDuration } from 'graphql/data/util'
import { useAtomValue } from 'jotai'
import styled, { useTheme } from 'lib/styled-components'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { ThemedText } from 'theme/components'
import { EllipsisStyle } from 'theme/components/styles'
import { textFadeIn } from 'theme/styles'
import { Flex, SegmentedControl, useMedia } from 'ui/src'
import { exploreDetailChartHeightPx } from 'ui/src/theme'
import {
  Chain,
  ProtocolVersion,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { fromGraphQLChain } from 'uniswap/src/features/chains/utils'
import { useUSDCPrice } from 'uniswap/src/features/transactions/hooks/useUSDCPrice'
import { NumberType, useFormatter } from 'utils/formatNumbers'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import {
  GRAPHQL_POOL_CHART_DUMMY_ETHEREUM_ADDRESS,
  GRAPHQL_POOL_CHART_DUMMY_POOL_ID,
} from 'graphql/poolChartQueryConstants'
import { PDP_IN_VIEW_THRESHOLD } from 'components/Pools/PoolDetails/pdpInViewConstants'

export type { PoolsDetailsChartType } from 'components/Pools/PoolDetails/ChartData'

const ChartTypeSelectorContainer = styled.div`
  display: flex;
  gap: 8px;

  @media only screen and (max-width: ${({ theme }) => theme.breakpoint.md}px) {
    width: 100%;
  }
`

const PDPChartTypeSelector = ({
  chartType,
  onChartTypeChange,
  disabledOption,
}: {
  chartType: PoolsDetailsChartType
  onChartTypeChange: (c: PoolsDetailsChartType) => void
  disabledOption?: PoolsDetailsChartType
}) => (
  <ChartTypeSelectorContainer>
    <ChartTypeDropdown
      options={PDP_CHART_SELECTOR_OPTIONS}
      currentChartType={chartType}
      onSelectOption={onChartTypeChange}
      disabledOption={disabledOption}
    />
  </ChartTypeSelectorContainer>
)

interface ChartSectionProps {
  poolData?: PoolData
  loading: boolean
  isReversed: boolean
  chain?: Chain
}

/** Represents a variety of query result shapes, discriminated via additional `chartType` field. */
type ActiveQuery = PDPActiveQuery

type TDPChartState = {
  timePeriod: TimePeriod
  setTimePeriod: (timePeriod: TimePeriod) => void
  setChartType: (chartType: PoolsDetailsChartType) => void
  activeQuery: ActiveQuery
  dataQuality?: DataQuality
}

function usePDPChartState(
  poolData: PoolData | undefined,
  tokenA: Token | undefined,
  tokenB: Token | undefined,
  isReversed: boolean,
  chain: Chain,
  protocolVersion: RestProtocolVersion,
  sharedPoolsQuery: PDPSharedPoolsQueryResult,
  queriesEnabled: boolean,
): TDPChartState {
  const [timePeriod, setTimePeriod] = useState<TimePeriod>(TimePeriod.DAY)
  const [chartType, setChartType] = useState<PoolsDetailsChartType>(ChartType.VOLUME)

  const isV2 = protocolVersion === RestProtocolVersion.V2
  const isV3 = protocolVersion === RestProtocolVersion.V3
  const isV4 = protocolVersion === RestProtocolVersion.V4
  const idOrAddr = poolData?.idOrAddress ?? ''
  const variables = {
    poolId: isV4 ? idOrAddr : GRAPHQL_POOL_CHART_DUMMY_POOL_ID,
    poolAddress: isV4 ? GRAPHQL_POOL_CHART_DUMMY_ETHEREUM_ADDRESS : idOrAddr,
    chain,
    duration: toHistoryDuration(timePeriod),
    isV4,
    isV3,
    isV2,
  }

  const priceQuery = usePDPPriceChartData(
    variables,
    poolData,
    isReversed ? tokenB : tokenA,
    protocolVersion,
    sharedPoolsQuery,
  )
  const volumeQuery = usePDPVolumeChartData(variables, !queriesEnabled || chartType !== ChartType.VOLUME)

  return useMemo(() => {
    // eslint-disable-next-line consistent-return
    const activeQuery = (() => {
      switch (chartType) {
        case ChartType.PRICE:
          return priceQuery
        case ChartType.VOLUME:
          return volumeQuery
        case ChartType.LIQUIDITY:
          return {
            chartType: ChartType.LIQUIDITY as const,
            entries: [],
            loading: false,
            dataQuality: DataQuality.VALID,
          }
      }
    })()

    return {
      timePeriod,
      setTimePeriod,
      setChartType,
      activeQuery,
    }
  }, [chartType, volumeQuery, priceQuery, timePeriod])
}

export default function ChartSection(props: ChartSectionProps) {
  const chartContainerRef = useRef<HTMLDivElement>(null)
  const [isChartInView, setIsChartInView] = useState(false)

  useEffect(() => {
    const node = chartContainerRef.current
    if (!node) {
      return () => undefined
    }
    if (typeof IntersectionObserver === 'undefined') {
      setIsChartInView(true)
      return () => undefined
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setIsChartInView(true)
          observer.disconnect()
        }
      },
      { threshold: PDP_IN_VIEW_THRESHOLD },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const { defaultChainId } = useEnabledChains()
  const media = useMedia()

  const currencyInfoA = props.poolData?.token0 ? gqlTokenToCurrencyInfo(props.poolData.token0) : undefined
  const currencyInfoB = props.poolData?.token1 ? gqlTokenToCurrencyInfo(props.poolData.token1) : undefined
  const currencyA = currencyInfoA?.currency
  const currencyB = currencyInfoB?.currency

  const protocolVersion =
    parseProtocolVersion(props.poolData?.protocolVersion) ?? RestProtocolVersion.V3
  const isV2 = protocolVersion === RestProtocolVersion.V2
  const chainId = fromGraphQLChain(props.chain ?? Chain.Ethereum) ?? defaultChainId
  const liquiditySkip = !currencyA || !currencyB || !props.poolData || !props.chain || isV2

  const sharedPoolsQuery = usePDPSharedPoolsQuery({
    currencyA,
    currencyB,
    feeAmount: props.poolData?.feeTier,
    chainId,
    version: protocolVersion,
    hooks: props.poolData?.hookAddress,
    skip: liquiditySkip,
  })

  const { setChartType, timePeriod, setTimePeriod, activeQuery } = usePDPChartState(
    props.poolData,
    currencyA?.wrapped,
    currencyB?.wrapped,
    props.isReversed,
    props.chain ?? Chain.Ethereum,
    protocolVersion,
    sharedPoolsQuery,
    isChartInView,
  )

  const liquidityResult = useLiquidityBarData({
    sdkCurrencies:
      currencyA && currencyB
        ? { [PositionField.TOKEN0]: currencyA, [PositionField.TOKEN1]: currencyB }
        : undefined,
    feeTier: props.poolData ? Number(props.poolData.feeTier) : FeeAmount.MEDIUM,
    isReversed: props.isReversed,
    chainId,
    version: protocolVersion,
    poolId: props.poolData?.idOrAddress,
    tickSpacing: props.poolData?.tickSpacing,
    hooks: props.poolData?.hookAddress,
    skip: liquiditySkip,
    sharedPoolsQuery,
  })

  const refitChartContent = useAtomValue(refitChartContentAtom)

  // Unified loading: include liquidity chart tick query (BE) same as price/volume
  const loading =
    props.loading ||
    (activeQuery.chartType === ChartType.LIQUIDITY ? liquidityResult.loading : activeQuery?.loading)

  // eslint-disable-next-line consistent-return
  const ChartBody = (() => {
    if (!currencyA || !currencyB || !props.poolData || !props.chain) {
      return <ChartSkeleton type={activeQuery.chartType} height={exploreDetailChartHeightPx} />
    }

    const selectedChartProps = {
      ...props,
      feeTier: Number(props.poolData.feeTier),
      height: exploreDetailChartHeightPx,
      timePeriod,
      tokenA: currencyA.wrapped,
      tokenB: currencyB.wrapped,
      chainId: fromGraphQLChain(props.chain) ?? defaultChainId,
      poolId: props.poolData.idOrAddress,
      hooks: props.poolData.hookAddress,
      version: parseProtocolVersion(props.poolData.protocolVersion) ?? RestProtocolVersion.V3,
      tickSpacing: props.poolData.tickSpacing,
    }

    // Liquidity chart uses BE tick query (GraphQL V3Pool.ticks / V4Pool.ticks); pass currencyA/B to avoid wrapping native for v4
    if (activeQuery.chartType === ChartType.LIQUIDITY) {
      return (
        <LiquidityChart
          {...selectedChartProps}
          currencyA={currencyA}
          currencyB={currencyB}
          tickData={liquidityResult.tickData}
          loading={liquidityResult.loading}
          activeTick={liquidityResult.activeTick}
        />
      )
    }
    if (activeQuery.dataQuality === DataQuality.INVALID || !currencyA || !currencyB) {
      const errorText = loading ? undefined : <Trans i18nKey="chart.error.pools" />
      return (
        <ChartSkeleton
          type={activeQuery.chartType}
          height={exploreDetailChartHeightPx}
          errorText={errorText}
        />
      )
    }

    const stale = activeQuery.dataQuality === DataQuality.STALE

    switch (activeQuery.chartType) {
      case ChartType.PRICE:
        return <PriceChart {...selectedChartProps} data={activeQuery.entries} stale={stale} />
      case ChartType.VOLUME:
        return <VolumeChart {...selectedChartProps} data={activeQuery.entries} stale={stale} />
    }
  })()

  // BE does not support hourly price data for pools
  const filteredTimeOptions = useMemo(() => {
    if (activeQuery.chartType === ChartType.PRICE) {
      const filtered = DEFAULT_PILL_TIME_SELECTOR_OPTIONS.filter(
        (option) => option.value !== TimePeriodDisplay.HOUR,
      )
      if (timePeriod === TimePeriod.HOUR) {
        setTimePeriod(TimePeriod.DAY)
      }
      return {
        options: filtered,
        selected: DISPLAYS[timePeriod],
      }
    }
    return {
      options: DEFAULT_PILL_TIME_SELECTOR_OPTIONS,
      selected: DISPLAYS[timePeriod],
    }
  }, [activeQuery.chartType, timePeriod, setTimePeriod])

  const disabledChartOption =
    props.poolData?.protocolVersion === ProtocolVersion.V2 ? ChartType.LIQUIDITY : undefined

  return (
    <Flex ref={chartContainerRef}>
      <Flex data-testid={TestID.PdpChartContainer}>
        {ChartBody}
        <ChartActionsContainer>
          <PDPChartTypeSelector
            chartType={activeQuery.chartType}
            onChartTypeChange={setChartType}
            disabledOption={disabledChartOption}
          />
          {activeQuery.chartType !== ChartType.LIQUIDITY && (
            <Flex $md={{ width: '100%' }}>
              <SegmentedControl
                fullWidth={media.md}
                options={filteredTimeOptions.options}
                selectedOption={filteredTimeOptions.selected}
                onSelectOption={(option) => {
                  const time = getTimePeriodFromDisplay(option as TimePeriodDisplay)
                  if (time === timePeriod) {
                    refitChartContent?.()
                  } else {
                    setTimePeriod(time)
                  }
                }}
              />
            </Flex>
          )}
        </ChartActionsContainer>
      </Flex>
    </Flex>
  )
}

const PriceDisplayContainer = styled.div`
  display: flex;
  flex-wrap: wrap;
  column-gap: 4px;
`

const ChartPriceText = styled(ThemedText.HeadlineMedium)`
  ${EllipsisStyle}
  @media screen and (max-width: ${({ theme }) => theme.breakpoint.md}px) {
    font-size: 24px !important;
    line-height: 32px !important;
  }
`

function PriceChart({
  tokenA,
  tokenB,
  isReversed,
  data,
  stale,
}: {
  tokenA: Token
  tokenB: Token
  isReversed: boolean
  data: PriceChartData[]
  stale: boolean
}) {
  const { formatCurrencyAmount, formatPrice } = useFormatter()
  const [primaryToken, referenceToken] = isReversed ? [tokenB, tokenA] : [tokenA, tokenB]

  const params = useMemo(() => ({ data, stale, type: PriceChartType.LINE }), [data, stale])

  const { price } = useUSDCPrice(referenceToken)

  const lastPrice = data[data.length - 1]
  return (
    <Chart height={exploreDetailChartHeightPx} Model={PriceChartModel} params={params}>
      {(crosshairData) => {
        const displayValue = crosshairData ?? lastPrice
        const currencyBAmountRaw = Math.floor(
          (displayValue.value ?? displayValue.close) * 10 ** referenceToken.decimals,
        )
        const priceDisplay = (
          <PriceDisplayContainer>
            <ChartPriceText>
              {`1 ${referenceToken.symbol} = ${formatCurrencyAmount({
                amount: CurrencyAmount.fromRawAmount(referenceToken, currencyBAmountRaw),
              })} 
            ${primaryToken.symbol}`}
            </ChartPriceText>
            <ChartPriceText color="neutral2">
              {price ? '(' + formatPrice({ price }) + ')' : ''}
            </ChartPriceText>
          </PriceDisplayContainer>
        )
        return (
          <ChartHeader
            value={priceDisplay}
            additionalFields={
              <PriceChartDelta startingPrice={data[0]} endingPrice={displayValue} />
            }
            valueFormatterType={NumberType.FiatTokenPrice}
            time={crosshairData?.time}
          />
        )
      }}
    </Chart>
  )
}

const FadeInHeading = styled(ThemedText.H1Medium)`
  ${textFadeIn};
  line-height: 32px;
`
const FadeInSubheader = styled(ThemedText.SubHeader)`
  ${textFadeIn}
`

function LiquidityTooltipDisplay({
  data,
  tokenADescriptor,
  tokenBDescriptor,
  currentTick,
}: {
  data: LiquidityBarData
  tokenADescriptor: string
  tokenBDescriptor: string
  currentTick?: number
}) {
  const { t } = useTranslation()
  const { formatNumber } = useFormatter()
  if (!currentTick) {
    return null
  }

  const displayValue0 =
    data.tick >= currentTick
      ? formatNumber({
          input: data.amount0Locked,
          type: NumberType.TokenQuantityStats,
        })
      : 0
  const displayValue1 =
    data.tick <= currentTick
      ? formatNumber({
          input: data.amount1Locked,
          type: NumberType.TokenQuantityStats,
        })
      : 0

  return (
    <>
      <ThemedText.BodySmall>
        {t('liquidityPool.chart.tooltip.amount', {
          token: tokenADescriptor,
          amount: displayValue0,
        })}
      </ThemedText.BodySmall>
      <ThemedText.BodySmall>
        {t('liquidityPool.chart.tooltip.amount', {
          token: tokenBDescriptor,
          amount: displayValue1,
        })}
      </ThemedText.BodySmall>
    </>
  )
}

function LiquidityChart({
  currencyA,
  currencyB,
  feeTier,
  isReversed,
  chainId,
  version,
  tickSpacing,
  hooks,
  poolId,
  tickData: tickDataProp,
  loading: loadingProp,
  activeTick: activeTickProp,
}: {
  currencyA: Currency
  currencyB: Currency
  feeTier: FeeAmount
  isReversed: boolean
  chainId: UniverseChainId
  version: RestProtocolVersion
  tickSpacing?: number
  hooks?: string
  poolId?: string
  /** When provided (e.g. from PDP ChartSection), use instead of fetching to avoid duplicate BE tick query */
  tickData?: { barData: LiquidityBarData[]; activeRangeData?: LiquidityBarData; activeRangePercentage?: number }
  loading?: boolean
  activeTick?: number
}) {
  const { t } = useTranslation()
  const tokenADescriptor = currencyA.symbol ?? currencyA.name ?? t('common.tokenA')
  const tokenBDescriptor = currencyB.symbol ?? currencyB.name ?? t('common.tokenB')

  const fetched = useLiquidityBarData({
    sdkCurrencies:
      currencyA && currencyB
        ? { [PositionField.TOKEN0]: currencyA, [PositionField.TOKEN1]: currencyB }
        : undefined,
    feeTier,
    isReversed,
    chainId,
    version,
    tickSpacing,
    hooks,
    poolId,
    skip: tickDataProp !== undefined,
  })

  const tickData = tickDataProp ?? fetched.tickData
  const activeTick = activeTickProp ?? fetched.activeTick
  const loading = loadingProp !== undefined ? loadingProp : fetched.loading

  const theme = useTheme()
  const params = useMemo(() => {
    return {
      data: tickData?.barData ?? [],
      tokenAColor: isReversed ? theme.token1 : theme.token0,
      tokenBColor: isReversed ? theme.token0 : theme.token1,
      highlightColor: theme.surface3,
      activeTick,
      activeTickProgress: tickData?.activeRangePercentage,
    }
  }, [activeTick, isReversed, theme, tickData])

  if (loading) {
    return <LoadingChart />
  }

  return (
    <Chart
      height={exploreDetailChartHeightPx}
      Model={LiquidityBarChartModel}
      params={params}
      TooltipBody={({ data }: { data: LiquidityBarData }) => (
        <LiquidityTooltipDisplay
          data={data}
          tokenADescriptor={tokenADescriptor}
          tokenBDescriptor={tokenBDescriptor}
          currentTick={tickData?.activeRangeData?.tick}
        />
      )}
    >
      {(crosshair) => {
        const displayPoint = crosshair ?? tickData?.activeRangeData
        // Avoid template-string "undefined" when activeRangeData was filtered out (WEB-3672) or ticks empty.
        const hasPrices =
          displayPoint != null &&
          displayPoint.price0 != null &&
          displayPoint.price0 !== '' &&
          displayPoint.price1 != null &&
          displayPoint.price1 !== ''
        const display = (
          <>
            <FadeInHeading>
              {hasPrices
                ? `1 ${tokenADescriptor} = ${displayPoint.price0} ${tokenBDescriptor}`
                : `1 ${tokenADescriptor} = — ${tokenBDescriptor}`}
            </FadeInHeading>
            <FadeInHeading>
              {hasPrices
                ? `1 ${tokenBDescriptor} = ${displayPoint.price1} ${tokenADescriptor}`
                : `1 ${tokenBDescriptor} = — ${tokenADescriptor}`}
            </FadeInHeading>
            {hasPrices && displayPoint.tick === activeTick && (
              <FadeInSubheader color="neutral2" paddingTop="4px">
                <Trans i18nKey="pool.activeRange" />
              </FadeInSubheader>
            )}
          </>
        )
        return <ChartHeader value={display} />
      }}
    </Chart>
  )
}
