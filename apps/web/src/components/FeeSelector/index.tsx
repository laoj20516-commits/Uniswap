import { FeePoolSelectAction, LiquidityEventName } from 'uniswap/src/features/telemetry/events'
import { Currency } from '@uniswap/sdk-core'
import { FeeAmount } from '@laotl5342/v3-sdk'
import { OutlineCard } from 'components/Card/cards'
import { FeeOption } from 'components/FeeSelector/FeeOption'
import { FeeTierPercentageBadge } from 'components/FeeSelector/FeeTierPercentageBadge'
import { FEE_AMOUNT_DETAIL } from 'components/FeeSelector/shared'
import { AutoColumn } from 'components/deprecated/Column'
import { useAccount } from 'hooks/useAccount'
import { useFeeTierDistribution } from 'hooks/useFeeTierDistribution'
import { FEE_SELECTOR_FEE_TIERS, isFeeTierSupportedOnChain } from 'components/FeeSelector/shared'
import styled from 'lib/styled-components'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Trans } from 'react-i18next'
import { Button, Flex, RadioButtonGroup, Text } from 'ui/src'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { useTrace } from 'utilities/src/telemetry/trace/TraceContext'
import { useFormatter } from 'utils/formatNumbers'

const Select = styled.div`
  align-items: flex-start;
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  grid-gap: 8px;
  width: 100%;
`

const DynamicSection = styled(AutoColumn)<{ disabled?: boolean }>`
  opacity: ${({ disabled }) => (disabled ? '0.2' : '1')};
  pointer-events: ${({ disabled }) => (disabled ? 'none' : 'initial')};
`

export default function FeeSelector({
  disabled = false,
  feeAmount,
  handleFeePoolSelect,
  currencyA,
  currencyB,
}: {
  disabled?: boolean
  feeAmount?: FeeAmount
  handleFeePoolSelect: (feeAmount: FeeAmount) => void
  currencyA?: Currency
  currencyB?: Currency
}) {
  const { chainId } = useAccount()
  const trace = useTrace()
  const { formatDelta } = useFormatter()

  const { isLoading, isError, largestUsageFeeTier, distributions, poolsByFeeTier } =
    useFeeTierDistribution(currencyA, currencyB, chainId)

  const [showOptions, setShowOptions] = useState(false)

  const recommended = useRef(false)

  const handleFeePoolSelectWithEvent = useCallback(
    (fee: FeeAmount) => {
      sendAnalyticsEvent(LiquidityEventName.SELECT_LIQUIDITY_POOL_FEE_TIER, {
        action: FeePoolSelectAction.MANUAL,
        fee_tier: fee,
        ...trace,
      })
      handleFeePoolSelect(fee)
    },
    [handleFeePoolSelect, trace],
  )

  useEffect(() => {
    if (feeAmount || isLoading || isError) {
      return
    }

    if (
      !largestUsageFeeTier ||
      (chainId != null && !isFeeTierSupportedOnChain(largestUsageFeeTier, chainId))
    ) {
      // cannot recommend, open options
      setShowOptions(true)
    } else {
      setShowOptions(false)

      recommended.current = true
      sendAnalyticsEvent(LiquidityEventName.SELECT_LIQUIDITY_POOL_FEE_TIER, {
        action: FeePoolSelectAction.RECOMMENDED,
        fee_tier: largestUsageFeeTier,
        ...trace,
      })

      handleFeePoolSelect(largestUsageFeeTier)
    }
  }, [feeAmount, isLoading, isError, largestUsageFeeTier, chainId, handleFeePoolSelect, trace])

  useEffect(() => {
    if (isError) {
      setShowOptions(true)
    }
  }, [isError])

  return (
    <Flex gap="$gap16">
      <DynamicSection gap="md" disabled={disabled}>
        <OutlineCard
          $platform-web={{
            alignSelf: 'center',
          }}
        >
          <Flex row justifyContent="space-between" alignItems="center">
            <Flex id="add-liquidity-selected-fee">
              {!feeAmount ? (
                <>
                  <Text>
                    <Trans i18nKey="fee.tier" />
                  </Text>
                  <Text variant="body3" color="$neutral2">
                    <Trans i18nKey="fee.percentEarned" />
                  </Text>
                </>
              ) : (
                <>
                  <Text className="selected-fee-label">
                    <Trans
                      i18nKey="fee.tierExact"
                      values={{ fee: formatDelta(parseFloat(FEE_AMOUNT_DETAIL[feeAmount].label)) }}
                    />
                  </Text>
                  {distributions && (
                    <Flex row className="selected-fee-percentage">
                      <FeeTierPercentageBadge
                        distributions={distributions}
                        feeAmount={feeAmount}
                        poolState={poolsByFeeTier[feeAmount]}
                      />
                    </Flex>
                  )}
                </>
              )}
            </Flex>

            <Button
              onPress={() => setShowOptions(!showOptions)}
              variant="default"
              emphasis="secondary"
              size="small"
              fill={false}
            >
              {showOptions ? (
                <Trans i18nKey="common.hide.button" />
              ) : (
                <Trans i18nKey="common.edit.button" />
              )}
            </Button>
          </Flex>
        </OutlineCard>

        {chainId && showOptions && (
          <RadioButtonGroup
            value={feeAmount?.toString()}
            orientation="horizontal"
            justifyContent="flex-start"
            flexWrap="wrap"
          >
            <Select>
              {FEE_SELECTOR_FEE_TIERS.map((_feeAmount, i) => {
                if (isFeeTierSupportedOnChain(_feeAmount, chainId)) {
                  return (
                    <FeeOption
                      feeAmount={_feeAmount}
                      selected={_feeAmount === feeAmount}
                      onClick={() => handleFeePoolSelectWithEvent(_feeAmount)}
                      distributions={distributions}
                      poolState={poolsByFeeTier[_feeAmount]}
                      key={i}
                    />
                  )
                }
                return null
              })}
            </Select>
          </RadioButtonGroup>
        )}
      </DynamicSection>
    </Flex>
  )
}
