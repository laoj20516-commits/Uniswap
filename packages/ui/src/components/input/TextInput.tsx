import type { ComponentRef } from 'react'
import { forwardRef } from 'react'
import type { InputProps } from 'ui/src/components/input/Input'
import { Input } from 'ui/src/components/input/Input'
import { useSporeColors } from 'ui/src/hooks/useSporeColors'

export type TextInputProps = InputProps

/**
 * Compact input variant: surface1 background, rounded12, smaller padding.
 * Use for forms and inline text (e.g. unitag, amount).
 */
export const TextInput = forwardRef<ComponentRef<typeof Input>, TextInputProps>(function TextInput(
  { onChangeText, onBlur, ...rest },
  ref,
) {
  const colors = useSporeColors()

  return (
    <Input
      ref={ref}
      autoComplete="off"
      backgroundColor="$surface1"
      borderRadius="$rounded12"
      color="$neutral1"
      height="auto"
      placeholderTextColor="$neutral3"
      px="$spacing16"
      py="$spacing12"
      selectionColor={colors.neutral3?.val}
      onBlur={onBlur}
      onChangeText={onChangeText}
      {...rest}
    />
  )
})
