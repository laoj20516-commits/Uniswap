import { forwardRef } from 'react'
import type { GetProps } from 'tamagui'
import { Input as TamaguiInput, styled } from 'tamagui'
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

export const Input = forwardRef<React.ComponentRef<typeof StyledInput>, InputProps>(
  function Input(props, ref) {
    return <StyledInput ref={ref} {...props} />
  },
)

/** Raw style objects for custom composition (e.g. focusStyle on other components). Prefer using <Input />. */
export const inputStyles = {
  noOutline: { outlineWidth: 0 },
  inputFocus: INPUT_FOCUS,
  inputHover: INPUT_HOVER,
} as const
