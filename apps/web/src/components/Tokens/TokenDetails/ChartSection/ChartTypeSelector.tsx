import { CHART_TYPE_LABELS, ChartType, PriceChartType } from 'components/Charts/utils'
import { DropdownSelector, InternalMenuItem } from 'components/DropdownSelector'
import { MouseoverTooltip } from 'components/Tooltip'
import { useTheme } from 'lib/styled-components'
import { useState } from 'react'
import { Check, Info } from 'react-feather'
import { Trans } from 'react-i18next'
import { FlexProps, Text } from 'ui/src'
import { isMobileWeb } from 'utilities/src/platform'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

const StyledDropdownButton = {
  borderRadius: 20,
  width: '100%',
  height: 36,
} satisfies FlexProps

interface ChartTypeSelectorOption<T extends ChartType | PriceChartType> {
  value: T // Value to be selected/stored, used as default display value
  display?: JSX.Element // Optional custom display element
}

function getChartTypeSelectorOption<T extends ChartType | PriceChartType>(
  option: ChartTypeSelectorOption<T> | T,
): ChartTypeSelectorOption<T> {
  if (typeof option === 'string') {
    return { value: option }
  }
  return option
}

export function ChartTypeDropdown<T extends ChartType | PriceChartType>({
  options,
  disabledOption,
  menuLabel,
  currentChartType,
  onSelectOption,
  tooltipText,
}: {
  options: readonly (ChartTypeSelectorOption<T> | T)[]
  disabledOption?: T
  menuLabel?: JSX.Element
  currentChartType: T
  onSelectOption: (option: T) => void
  tooltipText?: string
}) {
  const theme = useTheme()
  const [isMenuOpen, toggleMenu] = useState(false)

  return (
    <DropdownSelector
      isOpen={isMenuOpen}
      toggleOpen={toggleMenu}
      menuLabel={menuLabel ?? CHART_TYPE_LABELS[currentChartType]}
      tooltipText={tooltipText}
      buttonStyle={StyledDropdownButton}
      dropdownStyle={{ minWidth: 130 }}
      alignRight
      dataTestId={TestID.ChartTypeSelector}
    >
      {options.map((option) => {
        const { value: chartType, display } = getChartTypeSelectorOption(option)
        const disabled = chartType === disabledOption
        return (
          <MouseoverTooltip
            key={chartType}
            text={disabled && <Trans i18nKey="chart.settings.unavailable.label" />}
            placement={!isMobileWeb ? 'right' : undefined}
            // disable tooltip if option is not disabled, therefore tooltip is not shown
            disabled={!disabled}
          >
            <InternalMenuItem
              data-testid={`${TestID.ChartTypeOption}-${chartType}`}
              onPress={() => {
                if (disabled) {
                  return
                }
                onSelectOption(chartType)
                toggleMenu(false)
              }}
              disabled={disabled}
            >
              {display ?? (
                <Text variant="body2" color="$neutral1">
                  {CHART_TYPE_LABELS[chartType]}
                </Text>
              )}
              {chartType === currentChartType && <Check size={20} color={theme.accent1} />}
              {disabled && <Info size={20} color={theme.neutral2} />}
            </InternalMenuItem>
          </MouseoverTooltip>
        )
      })}
    </DropdownSelector>
  )
}
