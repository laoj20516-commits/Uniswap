import { CurrencyAmount } from '@uniswap/sdk-core'
import { MouseoverTooltip, TooltipSize } from 'components/Tooltip'
import { FeeRow, SwapFeeTooltipContent } from 'components/swap/SwapLineItem'
import Row from 'components/deprecated/Row'
import { useIsMobile } from 'hooks/screenSize/useIsMobile'
import styled from 'lib/styled-components'
import { Trans } from 'react-i18next'
import { useLimitContext } from 'state/limit/LimitContext'
import { useSwapAndLimitContext } from 'state/swap/useSwapContext'
import { ThemedText } from 'theme/components'
import { useFormatter } from 'utils/formatNumbers'

const FeeSection = styled(Row)`
  width: 100%;
  padding: 12px 16px;
  justify-content: space-between;
  align-items: center;
`

const LabelWithHelp = styled(ThemedText.SubHeaderSmall)`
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
    <FeeSection data-testid="limit-form-fee-section">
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
