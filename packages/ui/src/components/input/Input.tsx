import { forwardRef, useCallback } from 'react'
import type { GetProps } from 'tamagui'
import { Input as TamaguiInput, styled } from 'tamagui'
import { readInputChangeText } from 'ui/src/components/input/readInputChangeText'
import { fonts } from 'ui/src/theme/fonts'

const INPUT_FOCUS = {
  backgroundColor: '$surface1',
  borderWidth: 1,
  borderColor: '$surface3',
  outlineWidth: 0,
} as const

const INPUT_HOVER = {
  borderWidth: 1,
  borderColor: '$surface3',
  outlineWidth: 0,
} as const

const StyledInput = styled(TamaguiInput, {
  name: 'Input',
  focusStyle: INPUT_FOCUS,
  hoverStyle: INPUT_HOVER,
  outlineWidth: 0,
  borderWidth: 1,
  borderColor: '$surface3',
  borderRadius: '$rounded16',
  backgroundColor: '$surface2',
  placeholderTextColor: '$neutral3',
  fontSize: fonts.subheading2.fontSize,
  px: '$spacing24',
  py: '$spacing16',
})

export type InputProps = GetProps<typeof StyledInput>

export const Input = forwardRef<React.ComponentRef<typeof StyledInput>, InputProps>(function Input(
  { onChangeText, onChange, ...rest },
  ref,
) {
  // Production web closed loop: unitag claim / amounts need every keystroke in React state so
  // debounced GET /unitags/username (and similar) can run. RN-web/Tamagui `onChangeText` alone
  // can miss DOM `input`/`change` from real browsers and Playwright — bridge both.
  const emitChangeText = useCallback(
    (event: unknown) => {
      const text = readInputChangeText(event)
      if (typeof text === 'string') {
        onChangeText?.(text)
      }
    },
    [onChangeText],
  )

  const handleChange = useCallback(
    (event: Parameters<NonNullable<InputProps['onChange']>>[0]) => {
      onChange?.(event)
      emitChangeText(event)
    },
    [onChange, emitChangeText],
  )

  return (
    <StyledInput
      ref={ref}
      {...rest}
      onChange={handleChange}
      // DOM `input` (key-by-key) — React/RN-web `onChange` is not always enough on web.
      {...({ onInput: emitChangeText } as object)}
      onChangeText={onChangeText}
    />
  )
})

/** Raw style objects for custom composition (e.g. focusStyle on other components). Prefer using <Input />. */
export const inputStyles = {
  noOutline: { outlineWidth: 0 },
  inputFocus: INPUT_FOCUS,
  inputHover: INPUT_HOVER,
} as const
