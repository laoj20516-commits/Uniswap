import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Flex, Input, Text } from 'ui/src'
import { fonts } from 'ui/src/theme'
import { SlippageControlProps } from 'uniswap/src/features/transactions/swap/form/header/SwapFormSettings/settingsConfigurations/slippage/SlippageControl/types'
import { useSlippageSettings } from 'uniswap/src/features/transactions/swap/form/header/SwapFormSettings/settingsConfigurations/slippage/useSlippageSettings'
import { getSlippageWarningColor } from 'uniswap/src/features/transactions/swap/utils/styleHelpers'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/**
 * Stable width (parity with SlippageScreenNative: `fonts.subheading1.fontSize * 4`).
 * Do not bind Input `width` to a measureText onLayout of `inputValue` — that remounts /
 * detaches the DOM node on every keystroke and breaks focus, Playwright actionability,
 * and real browser typing inside the settings popover.
 */
const INPUT_WIDTH = fonts.subheading2.fontSize * 4

export function SlippageControl({ saveOnBlur }: SlippageControlProps): JSX.Element {
  const { t } = useTranslation()

  const {
    isEditingSlippage,
    autoSlippageEnabled,
    inputSlippageTolerance,
    autoSlippageTolerance,
    inputAnimatedStyle,
    onPressAutoSlippage,
    onChangeSlippageInput,
    onFocusSlippageInput,
    onBlurSlippageInput,
    showSlippageWarning,
    showSlippageCritical,
  } = useSlippageSettings({ saveOnBlur })

  const backgroundColor = isEditingSlippage ? '$surface2' : '$surface1'
  const inputValue = autoSlippageEnabled
    ? autoSlippageTolerance.toFixed(2).toString()
    : inputSlippageTolerance
  const parsedInputValue = parseFloat(inputValue)

  const inputValueTextColor = useMemo(
    () =>
      getSlippageWarningColor(
        parsedInputValue,
        autoSlippageTolerance,
        autoSlippageEnabled ? '$neutral2' : '$neutral1',
      ),
    [parsedInputValue, autoSlippageEnabled, autoSlippageTolerance],
  )

  const borderColor = useMemo(() => {
    if (isEditingSlippage) {
      if (showSlippageCritical) {
        return '$statusCritical'
      }
      if (showSlippageWarning) {
        return '$statusWarning'
      }
      return '$accent1'
    }
    if (showSlippageCritical) {
      return '$statusCritical'
    }
    if (showSlippageWarning) {
      return '$statusWarning'
    }
    return '$surface3'
  }, [showSlippageWarning, isEditingSlippage, showSlippageCritical])

  const hoverBorderColor = useMemo(() => {
    if (showSlippageCritical) {
      return '$statusCriticalHovered'
    }
    if (showSlippageWarning) {
      return '$statusWarningHovered'
    }
    return '$surface3Hovered'
  }, [showSlippageCritical, showSlippageWarning])

  return (
    <Flex
      row
      group
      alignItems="center"
      justifyContent="space-between"
      style={{
        containerType: 'normal',
      }}
    >
      <Flex
        row
        backgroundColor={backgroundColor}
        borderColor={borderColor}
        borderRadius="$rounded16"
        borderWidth="$spacing1"
        gap="$spacing8"
        p="$spacing4"
        pr="$spacing8"
        style={inputAnimatedStyle}
        $group-hover={{
          borderColor: hoverBorderColor,
          backgroundColor: '$surface1Hovered',
        }}
      >
        <Flex
          centered
          backgroundColor={autoSlippageEnabled ? '$accent2' : '$surface3'}
          borderRadius="$roundedFull"
          px="$spacing8"
          onPress={onPressAutoSlippage}
        >
          <Text color={autoSlippageEnabled ? '$accent1' : '$neutral2'} variant="buttonLabel3">
            {t('swap.settings.slippage.control.auto')}
          </Text>
        </Flex>
        <Flex row alignItems="center" paddingEnd="$spacing12" paddingStart="$spacing4">
          <Input
            id={TestID.SlippageInput}
            testID={TestID.SlippageInput}
            keyboardType="decimal-pad"
            backgroundColor={backgroundColor}
            $group-hover={{ backgroundColor: '$surface1Hovered' }}
            color={inputValueTextColor}
            editable={true}
            fontFamily="$subHeading"
            fontWeight="normal"
            fontSize="$small"
            height="100%"
            outlineColor="$transparent"
            p="$none"
            paddingEnd="$spacing4"
            textAlign="right"
            value={inputValue}
            width={INPUT_WIDTH}
            onBlur={onBlurSlippageInput}
            onChangeText={onChangeSlippageInput}
            // Web: keyboard / Playwright focus. Pointer: onPressIn (RN-web).
            // Native SlippageScreen uses onFocus only — keep both on web.
            onFocus={onFocusSlippageInput}
            onPressIn={onFocusSlippageInput}
          />
          <Text color={inputValueTextColor} variant="subheading2">
            %
          </Text>
        </Flex>
      </Flex>
    </Flex>
  )
}
