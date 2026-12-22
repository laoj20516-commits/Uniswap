import { ReactComponent as CandlestickChartIcon } from 'assets/svg/candlestick-chart-icon.svg'
import { ReactComponent as LineChartIcon } from 'assets/svg/line-chart-icon.svg'
import { PriceChartType } from 'components/Charts/utils'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Flex, SegmentedControl, useMedia, useSporeColors } from 'ui/src'

export const AdvancedPriceChartToggle = ({
  currentChartType,
  onChartTypeChange,
  disableCandlestickUI,
}: {
  currentChartType: PriceChartType
  onChartTypeChange: (c: PriceChartType) => void
  disableCandlestickUI?: boolean
}) => {
  const { t } = useTranslation()
  const media = useMedia()
  const colors = useSporeColors()
  const iconColor = colors.neutral1.val

  const options = useMemo(
    () => [
      {
        value: PriceChartType.LINE,
        display: <LineChartIcon color={iconColor} width={20} height={20} />,
      },
      {
        value: PriceChartType.CANDLESTICK,
        disabled: disableCandlestickUI,
        disabledTooltip: t('token.chart.candlestick.unavailable'),
        display: (
          <Flex row centered width={20}>
            <CandlestickChartIcon color={iconColor} width={16} height={16} />
          </Flex>
        ),
      },
    ],
    [disableCandlestickUI, iconColor, t],
  )

  return (
    <SegmentedControl
      fullWidth={media.md}
      options={options}
      selectedOption={currentChartType}
      onSelectOption={(selectedValue) => {
        onChartTypeChange(selectedValue as PriceChartType)
      }}
      size="default"
    />
  )
}
