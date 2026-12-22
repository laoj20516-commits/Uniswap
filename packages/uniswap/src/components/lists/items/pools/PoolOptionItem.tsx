import { memo } from 'react'
import { ColorTokens, Flex, Skeleton, Text } from 'ui/src'
import { iconSizes } from 'ui/src/theme'
import { SplitLogo } from 'uniswap/src/components/CurrencyLogo/SplitLogo'
import Badge from 'uniswap/src/components/badge/Badge'
import { FocusedRowControl, OptionItem } from 'uniswap/src/components/lists/items/OptionItem'
import { PoolOptionItemContextMenu } from 'uniswap/src/components/lists/items/pools/PoolOptionItemContextMenu'
import { BIPS_BASE } from 'uniswap/src/constants/misc'
import { ProtocolVersion } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { useLocalizationContext } from 'uniswap/src/features/language/LocalizationContext'
import { shortenAddress } from 'utilities/src/addresses'
import { NumberType } from 'utilities/src/format/types'

interface PoolOptionItemProps {
  token0CurrencyInfo: CurrencyInfo
  token1CurrencyInfo: CurrencyInfo
  poolId: string
  chainId: UniverseChainId
  onPress: () => void
  protocolVersion: ProtocolVersion
  hookAddress?: string
  feeTier: number
  token0Symbol?: string
  token1Symbol?: string
  tvlUSD?: number
  volume24hUSD?: number
  liquidityChange24hPercent?: number
  apr24hPercent?: number
  focusedRowControl?: FocusedRowControl
}

type MetricTone = {
  labelColor: ColorTokens
  valueColor: ColorTokens
  backgroundColor: ColorTokens
}

const TVL_TONE: MetricTone = {
  labelColor: '$neutral3',
  valueColor: '$neutral2',
  backgroundColor: '$surface3',
}

const APR_TONE: MetricTone = {
  labelColor: '$accent1',
  valueColor: '$accent1',
  backgroundColor: '$accent2',
}

const POSITIVE_24H_TONE: MetricTone = {
  labelColor: '$statusSuccess',
  valueColor: '$statusSuccess',
  backgroundColor: '$statusSuccess2',
}

const NEGATIVE_24H_TONE: MetricTone = {
  labelColor: '$statusCritical',
  valueColor: '$statusCritical',
  backgroundColor: '$statusCritical2',
}

const NEUTRAL_24H_TONE: MetricTone = {
  labelColor: '$neutral3',
  valueColor: '$neutral2',
  backgroundColor: '$surface3',
}

function MetricBadge({
  label,
  value,
  tone,
}: {
  label: string
  value: string | null
  tone: MetricTone
}): JSX.Element {
  if (value === null) {
    return (
      <Skeleton>
        <Flex
          row
          alignItems="center"
          gap="$spacing4"
          px="$spacing6"
          py="$spacing2"
          borderRadius="$rounded4"
          backgroundColor="$surface3"
        >
          <Text color="$neutral3" variant="body4">
            {label}
          </Text>
          <Text color="$neutral3" variant="body4">
            --
          </Text>
        </Flex>
      </Skeleton>
    )
  }

  return (
    <Flex
      row
      alignItems="center"
      gap="$spacing4"
      px="$spacing6"
      py="$spacing2"
      borderRadius="$rounded4"
      backgroundColor={tone.backgroundColor}
    >
      <Text color={tone.labelColor} variant="body4">
        {label}
      </Text>
      <Text color={tone.valueColor} variant="body4">
        {value}
      </Text>
    </Flex>
  )
}

function _PoolOptionItem({
  token0CurrencyInfo,
  token1CurrencyInfo,
  poolId,
  chainId,
  onPress,
  protocolVersion,
  hookAddress,
  feeTier,
  token0Symbol,
  token1Symbol,
  tvlUSD,
  volume24hUSD,
  liquidityChange24hPercent,
  apr24hPercent,
  focusedRowControl,
}: PoolOptionItemProps): JSX.Element {
  const { formatNumberOrString, formatPercent } = useLocalizationContext()
  const leftSymbol = token0Symbol ?? token0CurrencyInfo.currency.symbol
  const rightSymbol = token1Symbol ?? token1CurrencyInfo.currency.symbol
  const poolName = `${leftSymbol}/${rightSymbol}`
  const tvlText =
    tvlUSD !== undefined
      ? formatNumberOrString({
          value: tvlUSD,
          type: NumberType.FiatTokenStats,
          currencyCode: 'USD',
        })
      : null
  const volumeText =
    volume24hUSD !== undefined
      ? formatNumberOrString({
          value: volume24hUSD,
          type: NumberType.FiatTokenStats,
          currencyCode: 'USD',
        })
      : null
  const change24hText =
    liquidityChange24hPercent !== undefined ? formatPercent(liquidityChange24hPercent / 100) : null
  const aprText = apr24hPercent !== undefined ? formatPercent(apr24hPercent / 100) : null
  const change24hTone =
    liquidityChange24hPercent === undefined
      ? NEUTRAL_24H_TONE
      : liquidityChange24hPercent < 0
      ? NEGATIVE_24H_TONE
      : POSITIVE_24H_TONE

  const optionItem = (
    <OptionItem
      image={
        <SplitLogo
          size={iconSizes.icon40}
          inputCurrencyInfo={token0CurrencyInfo}
          outputCurrencyInfo={token1CurrencyInfo}
          chainId={chainId}
        />
      }
      title={poolName}
      subtitle={
        <Flex gap="$spacing4" mt="$spacing2">
          {protocolVersion !== ProtocolVersion.V4 && (
            <Text color="$neutral3" numberOfLines={1} variant="body3">
              {shortenAddress(poolId)}
            </Text>
          )}
          <Flex row flexWrap="wrap" gap="$spacing4">
            <MetricBadge label="TVL" value={tvlText} tone={TVL_TONE} />
            <MetricBadge label="VOL" value={volumeText} tone={TVL_TONE} />
            <MetricBadge label="24H" value={change24hText} tone={change24hTone} />
            <MetricBadge label="APR" value={aprText} tone={APR_TONE} />
          </Flex>
        </Flex>
      }
      badge={
        <Flex row gap="$spacing2" alignItems="center">
          <Badge size="small" placement="start">
            {protocolVersion.toLowerCase()}
          </Badge>
          {hookAddress && (
            <Badge size="small" placement="middle">
              {shortenAddress(hookAddress, 4)}
            </Badge>
          )}
          <Badge size="small" placement="end">
            {feeTier / BIPS_BASE}%
          </Badge>
        </Flex>
      }
      focusedRowControl={focusedRowControl}
      onPress={onPress}
    />
  )

  return (
    <PoolOptionItemContextMenu poolInfo={{ poolId, chain: chainId }}>
      {optionItem}
    </PoolOptionItemContextMenu>
  )
}

export const PoolOptionItem = memo(_PoolOptionItem)
