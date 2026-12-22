import { ButtonProps, ButtonVariantProps } from 'ui/src/components/buttons/Button/types'

export type DropdownButtonVariantProps = ButtonVariantProps & {
  isExpanded: boolean
}

export type DropdownButtonElementPositioning = 'equal' | 'grouped'

export type DropdownButtonProps = Omit<
  ButtonProps,
  'size' | 'iconPosition' | 'buttonType' | 'variant' | 'justifyContent' | 'loading'
> & {
  size?: Extract<ButtonProps['size'], 'small' | 'medium' | 'large'>
  isExpanded: DropdownButtonVariantProps['isExpanded']
  elementPositioning?: DropdownButtonElementPositioning
}
