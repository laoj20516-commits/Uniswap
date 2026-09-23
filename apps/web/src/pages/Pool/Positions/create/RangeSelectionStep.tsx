import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { Currency, Price } from '@uniswap/sdk-core'
import { PositionInfo } from 'components/Liquidity/types'
import { D3LiquidityRangeInput } from 'features/Liquidity/charts/D3LiquidityRangeInput/D3LiquidityRangeInput'
import { RangeAmountInputPriceMode } from 'features/Liquidity/Create/types'
import { BaseQuoteFiatAmount } from 'pages/Pool/Positions/create/BaseQuoteFiatAmount'
import {
  useCreatePositionContext,
  usePriceRangeContext,
} from 'pages/Pool/Positions/create/CreatePositionContext'
import { PoolOutOfSyncError } from 'pages/Pool/Positions/create/PoolOutOfSyncError'
import { PositionOutOfRangeError } from 'pages/Pool/Positions/create/PositionOutOfRangeError'
import { useTokenControlOptions } from 'pages/Pool/Positions/create/hooks/useTokenControlOptions'
import { CreatePositionInfo, PriceRangeState } from 'pages/Pool/Positions/create/types'
import { getInvertedTuple, getCurrencyWithWrap } from 'pages/Pool/Positions/create/utils'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { useRangeHopCallbacks } from 'state/mint/v3/hooks'
import { tryParsePrice } from 'state/mint/v3/utils'
import { PositionField } from 'types/position'
import {
  AnimatePresence,
  Button,
  Flex,
  SegmentedControl,
  Text,
  TouchableArea,
  useMedia,
  useSporeColors,
} from 'ui/src'
import { AlertTriangleFilled } from 'ui/src/components/icons/AlertTriangleFilled'
import { Minus } from 'ui/src/components/icons/Minus'
import { Plus } from 'ui/src/components/icons/Plus'
import { fonts, zIndexes } from 'ui/src/theme'
import {
  AmountInput,
  numericInputRegex,
} from 'uniswap/src/components/CurrencyInputPanel/AmountInput'
import { WarningSeverity } from 'uniswap/src/components/modals/WarningModal/types'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

enum RangeSelectionInput {
  MIN = 0,
  MAX = 1,
}

enum RangeSelection {
  FULL = 'FULL',
  CUSTOM = 'CUSTOM',
}

export function DisplayCurrentPrice({
  price,
  isLoading,
}: {
  price?: Price<Currency, Currency>
  isLoading?: boolean
}) {
  return (
    <Flex gap="$gap4" row alignItems="center" $md={{ row: false, alignItems: 'flex-start' }}>
      {isLoading ? (
        <Text variant="body3" color="$neutral2">
          <Trans i18nKey="common.marketPrice.fetching" />
        </Text>
      ) : price ? (
        <>
          <Text variant="body3" color="$neutral2">
            <Trans i18nKey="common.marketPrice.label" />
          </Text>
          <BaseQuoteFiatAmount
            price={price}
            base={price?.baseCurrency}
            quote={price?.quoteCurrency}
          />
        </>
      ) : (
        <Flex row alignItems="center" gap="$spacing4">
          <AlertTriangleFilled size={16} color="$neutral2" />
          <Text variant="body3" color="$neutral2">
            <Trans i18nKey="common.marketPrice.unavailable" />
          </Text>
        </Flex>
      )}
    </Flex>
  )
}

const InitialPriceInput = () => {
  const [otherCurrencyPrice, setOtherCurrencyPrice] = useState<string | undefined>()

  const media = useMedia()
  const colors = useSporeColors()

  const { derivedPositionInfo } = useCreatePositionContext()
  const { derivedPriceRangeInfo } = usePriceRangeContext()
  const {
    priceRangeState: { initialPrice, priceInverted, isInitialPriceDirty },
    setPriceRangeState,
  } = usePriceRangeContext()

  const { defaultInitialPrice, isDefaultInitialPriceLoading } = derivedPositionInfo
  const { priceDifference } = derivedPriceRangeInfo
  const formattedDefaultInitialPrice = useMemo(() => {
    if (!defaultInitialPrice) {
      return ''
    }

    return priceInverted
      ? defaultInitialPrice?.invert().toSignificant(8)
      : defaultInitialPrice?.toSignificant(8)
  }, [defaultInitialPrice, priceInverted])

  useEffect(() => {
    if (formattedDefaultInitialPrice && !isInitialPriceDirty) {
      setPriceRangeState((prevState) => ({
        ...prevState,
        initialPrice: formattedDefaultInitialPrice,
      }))
    }
  }, [formattedDefaultInitialPrice, isInitialPriceDirty, setPriceRangeState])

  useEffect(() => {
    try {
      const base = priceInverted
        ? derivedPositionInfo.currencies[1]
        : derivedPositionInfo.currencies[0]
      const quote = priceInverted
        ? derivedPositionInfo.currencies[0]
        : derivedPositionInfo.currencies[1]

      if (initialPrice && base && quote) {
        const parsedPrice = tryParsePrice(base, quote, initialPrice)
        setOtherCurrencyPrice(parsedPrice?.invert().toSignificant(8))
      }
    } catch (error) {
      setOtherCurrencyPrice(undefined)
    }
  }, [derivedPositionInfo.currencies, initialPrice, priceInverted])

  const [token0, token1] = derivedPositionInfo.currencies
  const [initialPriceBaseToken, initialPriceQuoteToken] = getInvertedTuple(
    derivedPositionInfo.currencies,
    priceInverted,
  )

  const controlOptions = useTokenControlOptions([token0, token1], 'large')

  const handleSelectInitialPriceBaseToken = useCallback(
    (option: string) => {
      if (option === token0?.symbol) {
        setPriceRangeState((prevState) => ({
          ...prevState,
          priceInverted: false,
          initialPrice: otherCurrencyPrice ?? '',
        }))
      } else {
        setPriceRangeState((prevState) => ({
          ...prevState,
          priceInverted: true,
          initialPrice: otherCurrencyPrice ?? '',
        }))
      }
    },
    [token0?.symbol, otherCurrencyPrice, setPriceRangeState],
  )

  const handleUseMarketPrice = useCallback(() => {
    setPriceRangeState((prevState) => ({
      ...prevState,
      initialPrice: formattedDefaultInitialPrice,
    }))
  }, [formattedDefaultInitialPrice, setPriceRangeState])

  return (
    <Flex gap="$spacing12">
      <Flex row justifyContent="space-between">
        <Flex shrink gap="$spacing4">
          <Text flex={1} variant="subheading1">
            <Trans i18nKey="position.initialPrice.set" />
          </Text>
          <Text variant="body3" color="$neutral2">
            <Trans i18nKey="position.initialPrice.info" />
          </Text>
        </Flex>
      </Flex>
      <Flex gap="$spacing4">
        <Flex
          backgroundColor="$surface2"
          p="$spacing16"
          gap="$spacing6"
          borderTopLeftRadius="$rounded16"
          borderTopRightRadius="$rounded16"
        >
          <Flex row alignItems="center" justifyContent="space-between">
            <Text variant="body3" color="$neutral2">
              <Trans i18nKey="position.initialPrice" />
            </Text>
            {media.sm && (
              <SegmentedControl
                options={controlOptions}
                selectedOption={initialPriceBaseToken?.symbol ?? ''}
                onSelectOption={handleSelectInitialPriceBaseToken}
                size="smallThumbnail"
              />
            )}
          </Flex>
          <Flex row alignItems="center" justifyContent="space-between">
            <AmountInput
              backgroundColor="$transparent"
              borderWidth="$none"
              borderRadius="$none"
              fontFamily="$heading"
              color={
                priceDifference?.warning === WarningSeverity.Medium
                  ? '$statusWarning'
                  : priceDifference?.warning === WarningSeverity.High
                  ? '$statusCritical'
                  : '$neutral1'
              }
              fontSize={fonts.heading2.fontSize}
              fontWeight={fonts.heading2.fontWeight}
              lineHeight={fonts.heading2.lineHeight}
              overflow="visible"
              placeholder="0"
              placeholderTextColor={colors.neutral3.val}
              px="$none"
              py="$none"
              value={initialPrice}
              onChangeText={(text) =>
                setPriceRangeState((prev) => ({
                  ...prev,
                  initialPrice: text,
                  isInitialPriceDirty: true,
                }))
              }
            />
            {!media.sm && (
              <SegmentedControl
                options={controlOptions}
                selectedOption={initialPriceBaseToken?.symbol ?? ''}
                onSelectOption={handleSelectInitialPriceBaseToken}
                size="largeThumbnail"
              />
            )}
          </Flex>
          <Flex
            row
            $sm={{ row: false, alignItems: 'flex-start' }}
            alignItems="center"
            justifyContent="space-between"
          >
            <Text variant="body2" color="$neutral2" $md={{ variant: 'body3' }} flexShrink={0}>
              {initialPriceQuoteToken?.symbol} = 1 {initialPriceBaseToken?.symbol}
            </Text>
            <AnimatePresence>
              {priceDifference?.warning && (
                <Flex
                  row
                  alignItems="center"
                  gap="$spacing4"
                  animation="fast"
                  exitStyle={{ opacity: 0 }}
                  enterStyle={{ opacity: 0 }}
                >
                  <AlertTriangleFilled
                    size={16}
                    color={
                      priceDifference.warning === WarningSeverity.Medium
                        ? '$statusWarning'
                        : '$statusCritical'
                    }
                  />

                  <Text
                    variant="body3"
                    color={
                      priceDifference.warning === WarningSeverity.Medium
                        ? '$statusWarning'
                        : '$statusCritical'
                    }
                  >
                    {priceDifference.value < 0 ? (
                      <Trans
                        i18nKey="position.initialPrice.difference.negative"
                        values={{ value: priceDifference.absoluteValue }}
                      />
                    ) : (
                      <Trans
                        i18nKey="position.initialPrice.difference.positive"
                        values={{ value: priceDifference.absoluteValue }}
                      />
                    )}
                  </Text>
                </Flex>
              )}
            </AnimatePresence>
          </Flex>
        </Flex>
        <Flex
          row
          backgroundColor="$surface2"
          py="$spacing12"
          px="$spacing16"
          borderBottomLeftRadius="$rounded16"
          borderBottomRightRadius="$rounded16"
          justifyContent="space-between"
          alignItems="center"
        >
          <DisplayCurrentPrice
            isLoading={isDefaultInitialPriceLoading}
            price={priceInverted ? defaultInitialPrice?.invert() : defaultInitialPrice}
          />
          {defaultInitialPrice && (
            <Flex>
              <Button
                isDisabled={
                  priceDifference?.absoluteValue
                    ? priceDifference.absoluteValue === 0
                    : !!initialPrice
                }
                variant="default"
                emphasis="secondary"
                size="xxsmall"
                py="$spacing12"
                px="$spacing8"
                onPress={handleUseMarketPrice}
              >
                <Trans i18nKey="position.initialPrice.useMarketPrice" />
              </Button>
            </Flex>
          )}
        </Flex>
      </Flex>
    </Flex>
  )
}

function RangeControl({ value, active }: { value: string; active: boolean }) {
  return (
    <Text color={active ? '$neutral1' : '$neutral2'} userSelect="none" variant="buttonLabel3">
      {value}
    </Text>
  )
}

function numericInputEnforcerWithInfinity(value?: string): boolean {
  return !value || numericInputRegex.test(value) || value === '∞'
}

function RangeInput({
  value,
  input,
  decrement,
  increment,
  showIncrementButtons = true,
  isInvalid = false,
}: {
  value: string
  input: RangeSelectionInput
  decrement: () => string
  increment: () => string
  showIncrementButtons?: boolean
  isInvalid?: boolean
}) {
  const colors = useSporeColors()
  const { t } = useTranslation()

  const { derivedPositionInfo } = useCreatePositionContext()
  const {
    priceRangeState: { priceInverted },
    setPriceRangeState,
  } = usePriceRangeContext()

  const [typedValue, setTypedValue] = useState('')
  const [baseCurrency, quoteCurrency] = getInvertedTuple(
    derivedPositionInfo.currencies,
    priceInverted,
  )
  const [displayUserTypedValue, setDisplayUserTypedValue] = useState(false)

  const handlePriceRangeInput = useCallback(
    (input: RangeSelectionInput, value: string) => {
      if (input === RangeSelectionInput.MIN) {
        setPriceRangeState((prev) => ({
          ...prev,
          minPrice: value,
          minTick: undefined,
          fullRange: false,
        }))
      } else {
        setPriceRangeState((prev) => ({
          ...prev,
          maxPrice: value,
          maxTick: undefined,
          fullRange: false,
        }))
      }

      setTypedValue(value)
      setDisplayUserTypedValue(true)
    },
    [setPriceRangeState],
  )

  const handleDecrement = useCallback(() => {
    handlePriceRangeInput(input, decrement())
    setDisplayUserTypedValue(false)
  }, [decrement, handlePriceRangeInput, input])

  const handleIncrement = useCallback(() => {
    handlePriceRangeInput(input, increment())
    setDisplayUserTypedValue(false)
  }, [handlePriceRangeInput, increment, input])

  return (
    <Flex
      row
      flex={1}
      position="relative"
      backgroundColor="$surface2"
      borderTopLeftRadius={
        derivedPositionInfo.creatingPoolOrPair && input === RangeSelectionInput.MIN
          ? '$rounded20'
          : '$none'
      }
      borderTopRightRadius={
        derivedPositionInfo.creatingPoolOrPair && input === RangeSelectionInput.MAX
          ? '$rounded20'
          : '$none'
      }
      borderBottomRightRadius={input === RangeSelectionInput.MIN ? '$none' : '$rounded20'}
      borderBottomLeftRadius={input === RangeSelectionInput.MIN ? '$rounded20' : '$none'}
      $lg={{
        borderBottomRightRadius: input === RangeSelectionInput.MAX ? '$rounded20' : '$none',
        borderBottomLeftRadius: input === RangeSelectionInput.MAX ? '$rounded20' : '$none',
      }}
      p="$spacing16"
      justifyContent="space-between"
      overflow="hidden"
    >
      <Flex gap="$gap4" overflow="hidden" flex={1}>
        <Text variant="body3" color="$neutral2">
          {input === RangeSelectionInput.MIN ? t(`pool.minPrice`) : t(`pool.maxPrice`)}
        </Text>
        <AmountInput
          backgroundColor="$transparent"
          borderWidth="$none"
          borderRadius="$none"
          color={isInvalid ? '$statusCritical' : '$neutral1'}
          fontFamily="$heading"
          fontSize={fonts.heading3.fontSize}
          fontWeight={fonts.heading3.fontWeight}
          maxDecimals={quoteCurrency?.decimals ?? 18}
          overflow="visible"
          placeholder="0"
          placeholderTextColor={colors.neutral3.val}
          px="$none"
          py="$none"
          value={displayUserTypedValue ? typedValue : value}
          onChangeText={(text) => handlePriceRangeInput(input, text)}
          onBlur={() => setDisplayUserTypedValue(false)}
          inputEnforcer={numericInputEnforcerWithInfinity}
          $md={{
            fontSize: fonts.subheading2.fontSize,
            fontWeight: fonts.subheading2.fontWeight,
          }}
        />
        <Text variant="body3" color="$neutral2">
          {quoteCurrency?.symbol} = 1 {baseCurrency?.symbol}
        </Text>
      </Flex>
      {showIncrementButtons && (
        <Flex gap={10}>
          <TouchableArea
            testID={`${TestID.RangeInputIncrement}-${input}`}
            alignItems="center"
            justifyContent="center"
            onPress={handleIncrement}
            borderRadius="$roundedFull"
            p={8}
            backgroundColor="$surface3"
            hoverable
            hoverStyle={{ backgroundColor: '$surface3Hovered' }}
          >
            <Plus size={16} color={colors.neutral2.val} />
          </TouchableArea>
          <TouchableArea
            testID={`${TestID.RangeInputDecrement}-${input}`}
            alignItems="center"
            justifyContent="center"
            onPress={handleDecrement}
            borderRadius="$roundedFull"
            p={8}
            backgroundColor="$surface3"
            hoverable
            hoverStyle={{ backgroundColor: '$surface3Hovered' }}
          >
            <Minus size={16} color={colors.neutral2.val} />
          </TouchableArea>
        </Flex>
      )}
    </Flex>
  )
}

export const SelectPriceRangeStep = ({
  positionInfo,
  onContinue,
  onDisableContinue,
}: {
  positionInfo?: PositionInfo
  onContinue?: () => void
  onDisableContinue?: boolean
}) => {
  const { t } = useTranslation()

  const {
    positionState: { fee, hook, initialPosition },
    derivedPositionInfo,
  } = useCreatePositionContext()
  const { priceRangeState, setPriceRangeState, derivedPriceRangeInfo } = usePriceRangeContext()

  const [token0, token1] = derivedPositionInfo.currencies
  const [baseCurrency, quoteCurrency] = getInvertedTuple(
    derivedPositionInfo.currencies,
    priceRangeState.priceInverted,
  )
  const creatingPoolOrPair = derivedPositionInfo.creatingPoolOrPair

  const controlOptions = useTokenControlOptions([token0, token1], 'small')

  const handleSelectToken = useCallback(
    (option: string) => {
      if (option === token0?.symbol) {
        setPriceRangeState((prevState) => ({
          ...prevState,
          priceInverted: false,
          minTick: undefined,
          maxTick: undefined,
        }))
      } else {
        setPriceRangeState((prevState) => ({
          ...prevState,
          priceInverted: true,
          minTick: undefined,
          maxTick: undefined,
        }))
      }
    },
    [token0?.symbol, setPriceRangeState],
  )

  const { price } = derivedPriceRangeInfo
  const { ticks, isSorted, prices, ticksAtLimit, invalidPrice, invalidRange, invertPrice } =
    useMemo(() => {
      if (derivedPriceRangeInfo.protocolVersion === ProtocolVersion.V2) {
        return {
          ticks: undefined,
          isSorted: false,
          prices: undefined,
          pricesAtTicks: undefined,
          ticksAtLimit: [false, false],
          invalidPrice: false,
          invalidRange: false,
          invertPrice: false,
        }
      }

      return derivedPriceRangeInfo
    }, [derivedPriceRangeInfo])
  const { getDecrementLower, getIncrementLower, getDecrementUpper, getIncrementUpper } =
    useRangeHopCallbacks(
      derivedPositionInfo.protocolVersion === ProtocolVersion.V3
        ? {
            baseCurrency,
            quoteCurrency,
            feeAmount: fee.feeAmount,
            tickLower: ticks?.[0],
            tickUpper: ticks?.[1],
            pool: derivedPositionInfo.pool,
          }
        : derivedPositionInfo.protocolVersion === ProtocolVersion.V4
        ? {
            baseCurrency,
            quoteCurrency,
            fee,
            tickLower: ticks?.[0],
            tickUpper: ticks?.[1],
            pool: derivedPositionInfo.pool,
          }
        : {
            baseCurrency: undefined,
            quoteCurrency: undefined,
            feeAmount: undefined,
            tickLower: undefined,
            tickUpper: undefined,
            pool: undefined,
          },
    )

  const handleSelectRange = useCallback(
    (option: RangeSelection) => {
      if (initialPosition?.isOutOfRange) {
        return
      }

      if (option === RangeSelection.FULL) {
        setPriceRangeState((prevState) => ({
          ...prevState,
          minPrice: '',
          maxPrice: '',
          minTick: undefined,
          maxTick: undefined,
          fullRange: true,
        }))
      } else {
        setPriceRangeState((prevState) => ({
          ...prevState,
          fullRange: false,
        }))
      }
    },
    [initialPosition?.isOutOfRange, setPriceRangeState],
  )

  const segmentedControlRangeOptions = [
    {
      display: <RangeControl value={t(`common.fullRange`)} active={priceRangeState.fullRange} />,
      value: RangeSelection.FULL,
    },
    {
      display: <RangeControl value={t(`common.customRange`)} active={!priceRangeState.fullRange} />,
      value: RangeSelection.CUSTOM,
    },
  ]

  const rangeSelectionInputValues = useMemo(() => {
    const leftPrice = isSorted ? prices?.[0] : prices?.[1]?.invert()
    const rightPrice = isSorted ? prices?.[1] : prices?.[0]?.invert()

    if (initialPosition?.isOutOfRange) {
      return [leftPrice?.toSignificant(8) ?? '', rightPrice?.toSignificant(8) ?? '']
    }

    return [
      ticksAtLimit[isSorted ? 0 : 1] ? '0' : leftPrice?.toSignificant(8) ?? '',
      ticksAtLimit[isSorted ? 1 : 0] ? '∞' : rightPrice?.toSignificant(8) ?? '',
    ]
  }, [isSorted, prices, ticksAtLimit, initialPosition])

  const sdkCurrencies = useMemo(
    () => ({
      [PositionField.TOKEN0]: getCurrencyWithWrap(token0, derivedPositionInfo.protocolVersion),
      [PositionField.TOKEN1]: getCurrencyWithWrap(token1, derivedPositionInfo.protocolVersion),
    }),
    [token0, token1, derivedPositionInfo.protocolVersion],
  )

  const pool =
    derivedPositionInfo.protocolVersion === ProtocolVersion.V3 ||
    derivedPositionInfo.protocolVersion === ProtocolVersion.V4
      ? derivedPositionInfo.pool
      : undefined
  const poolTickCurrent = pool && 'tickCurrent' in pool ? pool.tickCurrent : undefined
  const poolTickSpacing = pool?.tickSpacing ?? fee.tickSpacing

  const currentPriceNumber = useMemo(() => {
    if (!price) {
      return undefined
    }
    const display = invertPrice ? price.invert() : price
    return parseFloat(display.toSignificant(8))
  }, [price, invertPrice])

  const setMinTickFromChart = useCallback(
    (tick?: number) => {
      if (priceRangeState.fullRange || initialPosition?.isOutOfRange) {
        return
      }
      setPriceRangeState((prev) => {
        if (tick !== undefined && prev.maxTick !== undefined && tick >= prev.maxTick) {
          return { ...prev, minTick: prev.maxTick - poolTickSpacing, fullRange: false }
        }
        return { ...prev, minTick: tick, fullRange: false }
      })
    },
    [priceRangeState.fullRange, initialPosition?.isOutOfRange, poolTickSpacing, setPriceRangeState],
  )

  const setMaxTickFromChart = useCallback(
    (tick?: number) => {
      if (priceRangeState.fullRange || initialPosition?.isOutOfRange) {
        return
      }
      setPriceRangeState((prev) => {
        if (tick !== undefined && prev.minTick !== undefined && tick <= prev.minTick) {
          return { ...prev, maxTick: prev.minTick + poolTickSpacing, fullRange: false }
        }
        return { ...prev, maxTick: tick, fullRange: false }
      })
    },
    [priceRangeState.fullRange, initialPosition?.isOutOfRange, poolTickSpacing, setPriceRangeState],
  )

  const setInputMode = useCallback(
    (inputMode: RangeAmountInputPriceMode) => {
      setPriceRangeState((prev) => ({ ...prev, inputMode }))
    },
    [setPriceRangeState],
  )

  const invalidState =
    onDisableContinue ||
    invalidPrice ||
    invalidRange ||
    (derivedPositionInfo.creatingPoolOrPair &&
      (!priceRangeState.initialPrice || priceRangeState.initialPrice.length === 0))

  // Clear ticks so chart / derived info can apply defaults (0 / Infinity).
  const setFallbackRangePrices = useCallback(() => {
    if (initialPosition?.isOutOfRange) {
      return
    }

    setPriceRangeState((prev) => ({
      ...prev,
      minTick: undefined,
      maxTick: undefined,
      minPrice: '',
      maxPrice: '',
      fullRange: false,
    }))
  }, [initialPosition?.isOutOfRange, setPriceRangeState])

  // If no pool is found for custom range, reset so defaults apply (once: prices become '').
  useEffect(() => {
    if (
      !priceRangeState.fullRange &&
      !derivedPositionInfo.poolId &&
      priceRangeState.minTick === undefined &&
      priceRangeState.maxTick === undefined &&
      priceRangeState.minPrice === undefined &&
      priceRangeState.maxPrice === undefined
    ) {
      setFallbackRangePrices()
    }
  }, [
    priceRangeState.fullRange,
    priceRangeState.minTick,
    priceRangeState.maxTick,
    priceRangeState.minPrice,
    priceRangeState.maxPrice,
    derivedPositionInfo.poolId,
    setFallbackRangePrices,
  ])

  if (derivedPositionInfo.protocolVersion === ProtocolVersion.V2) {
    return <InitialPriceInput />
  }

  const isDisabled = initialPosition?.isOutOfRange
  const showIncrementButtons = !!pool && !priceRangeState.fullRange

  return (
    <>
      {creatingPoolOrPair && <InitialPriceInput />}
      <Flex gap="$gap20">
        <Flex row alignItems="center">
          <Text flex={1} variant="subheading1">
            <Trans i18nKey="position.setRange" />
          </Text>
        </Flex>
        {!initialPosition?.isOutOfRange && (
          <SegmentedControl
            options={segmentedControlRangeOptions}
            selectedOption={priceRangeState.fullRange ? RangeSelection.FULL : RangeSelection.CUSTOM}
            onSelectOption={handleSelectRange}
            fullWidth
            size="large"
          />
        )}
        {!initialPosition?.isOutOfRange && (
          <Text variant="body3" color="$neutral2">
            {priceRangeState.fullRange
              ? derivedPositionInfo.creatingPoolOrPair
                ? t('position.provide.liquidityDescription.creatingPool')
                : t('position.provide.liquidityDescription')
              : t('position.provide.liquidityDescription.custom')}
          </Text>
        )}
        <PositionOutOfRangeError positionInfo={positionInfo} />
        <PoolOutOfSyncError />
        <Flex gap="$gap4" opacity={isDisabled ? 0.6 : 1}>
          {isDisabled && (
            <Flex
              position="absolute"
              top={0}
              left={0}
              right={0}
              bottom={0}
              opacity={0}
              backgroundColor="$surface3"
              cursor={isDisabled ? 'not-allowed' : 'auto'}
              zIndex={zIndexes.overlay}
            />
          )}
          {baseCurrency &&
          quoteCurrency &&
          derivedPositionInfo.poolId &&
          poolTickCurrent !== undefined &&
          poolTickSpacing !== undefined ? (
            <D3LiquidityRangeInput
              key={buildRangeInputKey({ derivedPositionInfo, priceRangeState })}
              baseCurrency={baseCurrency}
              quoteCurrency={quoteCurrency}
              sdkCurrencies={sdkCurrencies}
              currencyControlOptions={controlOptions}
              priceInverted={priceRangeState.priceInverted}
              feeTier={fee.feeAmount}
              tickSpacing={poolTickSpacing}
              protocolVersion={derivedPositionInfo.protocolVersion}
              poolId={derivedPositionInfo.poolId}
              poolOrPairLoading={derivedPositionInfo.poolOrPairLoading}
              creatingPoolOrPair={creatingPoolOrPair}
              price={invertPrice ? price?.invert() : price}
              hook={hook}
              currentPrice={currentPriceNumber}
              isFullRange={priceRangeState.fullRange}
              currentTick={poolTickCurrent}
              minTick={priceRangeState.minTick}
              maxTick={priceRangeState.maxTick}
              inputMode={priceRangeState.inputMode ?? RangeAmountInputPriceMode.PRICE}
              setInputMode={setInputMode}
              setMinTick={setMinTickFromChart}
              setMaxTick={setMaxTickFromChart}
              setIsFullRange={(isFullRange: boolean) => {
                handleSelectRange(isFullRange ? RangeSelection.FULL : RangeSelection.CUSTOM)
              }}
              handleSelectToken={handleSelectToken}
            />
          ) : (
            <Flex row gap="$gap4" $lg={{ row: false }}>
              <RangeInput
                input={RangeSelectionInput.MIN}
                decrement={isSorted ? getDecrementLower : getIncrementUpper}
                increment={isSorted ? getIncrementLower : getDecrementUpper}
                value={rangeSelectionInputValues[0]}
                showIncrementButtons={showIncrementButtons}
                isInvalid={invalidRange}
              />
              <RangeInput
                input={RangeSelectionInput.MAX}
                decrement={isSorted ? getDecrementUpper : getIncrementLower}
                increment={isSorted ? getIncrementUpper : getDecrementLower}
                value={rangeSelectionInputValues[1]}
                showIncrementButtons={showIncrementButtons}
                isInvalid={invalidRange}
              />
            </Flex>
          )}
        </Flex>
        {(invalidPrice || invalidRange) && (
          <Flex row alignItems="center" px="$padding16" gap="$gap4">
            <AlertTriangleFilled size="$icon.16" color="$statusCritical" />
            <Text color="$statusCritical" variant="body3">
              {invalidRange ? t('position.create.invalidRange') : t('position.create.invalidPrice')}
            </Text>
          </Flex>
        )}
      </Flex>
      {onContinue && (
        <Flex row>
          <Button onPress={onContinue} isDisabled={invalidState}>
            {t(`common.button.continue`)}
          </Button>
        </Flex>
      )}
    </>
  )
}

function buildRangeInputKey({
  derivedPositionInfo,
  priceRangeState,
}: {
  derivedPositionInfo: CreatePositionInfo
  priceRangeState: PriceRangeState
}) {
  return `${derivedPositionInfo.poolId}-${priceRangeState.fullRange}-${priceRangeState.priceInverted}-${derivedPositionInfo.protocolVersion}`
}
