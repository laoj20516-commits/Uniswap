import { CurrencyAmount } from '@uniswap/sdk-core'
import { MouseoverTooltip, TooltipSize } from 'components/Tooltip'
import { FeeRow, SwapFeeTooltipContent } from 'components/swap/SwapLineItem'
import { useIsMobile } from 'hooks/screenSize/useIsMobile'
import { Trans } from 'react-i18next'
import { useLimitContext } from 'state/limit/LimitContext'
import { useSwapAndLimitContext } from 'state/swap/useSwapContext'
import styledLib from 'lib/styled-components'
import { ThemedText } from 'theme/components'
import { Flex, styled } from 'ui/src'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { useFormatter } from 'utils/formatNumbers'

const FeeSection = styled(Flex, {
  row: true,
  width: '100%',
  alignItems: 'center',
  justifyContent: 'space-between',
  py: '$spacing12',
  px: '$spacing16',
})

const LabelWithHelp = styledLib(ThemedText.SubHeaderSmall)`
  cursor: help;
`

/**
 * 限价主界面展示路由手续费。数据来自 `useLimitContext().derivedLimitInfo.fee`（`SwapFeeInfo`，与
 * URA/Trading API 的 `portionBips` / `portionAmount` / `portionRecipient` 一致，见 `SwapFeeInfo` 与
 * `getSwapFee` 注释）；展示逻辑与确认弹窗的 `FeeRow` + `SwapFeeTooltipContent` 相同。
 */
export function LimitFormFeeSection() {
  const {
    derivedLimitInfo: { fee },
  } = useLimitContext()
  const {
    currencyState: { outputCurrency },
  } = useSwapAndLimitContext()
  const { formatPercent } = useFormatter()
  const isMobile = useIsMobile()

  if (!fee || !outputCurrency) {
    return null
  }

  const outputAmountForFeeDenomination = CurrencyAmount.fromRawAmount(outputCurrency, '0')

  return (
    <FeeSection data-testid={TestID.LimitFormFeeSection}>
      <MouseoverTooltip
        placement={isMobile ? 'auto' : 'right'}
        size={TooltipSize.Small}
        text={
          <ThemedText.Caption color="neutral2">
            <SwapFeeTooltipContent hasFee />
          </ThemedText.Caption>
        }
      >
        <LabelWithHelp color="neutral2">
          <Trans i18nKey="common.fee" /> ({formatPercent(fee.percent)})
        </LabelWithHelp>
      </MouseoverTooltip>
      <ThemedText.BodySmall color="neutral1">
        <FeeRow swapFee={fee} outputAmount={outputAmountForFeeDenomination} />
      </ThemedText.BodySmall>
    </FeeSection>
  )
}
