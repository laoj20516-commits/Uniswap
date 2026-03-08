import { forwardRef } from 'react'
import { Input as UiInput, InputProps as UiInputProps } from 'ui/src'

export type InputProps = {
  large?: boolean
  hideInput?: boolean
  centered?: boolean
} & UiInputProps

export type Input = typeof UiInput

export const Input = forwardRef<React.ComponentRef<typeof UiInput>, InputProps>(
  function _Input(
    { large = false, hideInput = false, centered = false, ...rest }: InputProps,
    ref,
  ): JSX.Element {
    return (
      <UiInput
        ref={ref}
        backgroundColor={large ? '$surface1' : undefined}
        px={centered ? '$spacing60' : undefined}
        py={large ? '$spacing20' : undefined}
        secureTextEntry={hideInput}
        textAlign={centered ? 'center' : undefined}
        width="100%"
        {...rest}
      />
    )
  },
)
