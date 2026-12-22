import CurrencyLogo from 'components/Logo/CurrencyLogo'
import { useTheme } from 'lib/styled-components'
import { ArrowRight } from 'react-feather'
import { InterfaceTrade } from 'state/routing/types'
import { ThemedText } from 'theme/components'
import { Flex } from 'ui/src'
import { useFormatter } from 'utils/formatNumbers'

export function TradeSummary({
  trade,
}: {
  trade: Pick<InterfaceTrade, 'inputAmount' | 'outputAmount'>
}) {
  const theme = useTheme()
  const { formatReviewSwapCurrencyAmount } = useFormatter()

  return (
    <Flex row alignItems="center" justifyContent="center" gap="$gap8">
      <CurrencyLogo currency={trade.inputAmount.currency} size={16} />
      <ThemedText.LabelSmall color="neutral1">
        {formatReviewSwapCurrencyAmount(trade.inputAmount)} {trade.inputAmount.currency.symbol}
      </ThemedText.LabelSmall>
      <ArrowRight color={theme.neutral1} size="12px" />
      <CurrencyLogo currency={trade.outputAmount.currency} size={16} />
      <ThemedText.LabelSmall color="neutral1">
        {formatReviewSwapCurrencyAmount(trade.outputAmount)} {trade.outputAmount.currency.symbol}
      </ThemedText.LabelSmall>
    </Flex>
  )
}
