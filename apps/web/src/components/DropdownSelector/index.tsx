import { AdaptiveDropdown, SharedDropdownProps } from 'components/DropdownSelector/AdaptiveDropdown'
import FilterButton from 'components/DropdownSelector/FilterButton'
import { Children, Fragment, type PropsWithChildren, type ReactNode, useMemo } from 'react'
import { Flex, FlexProps, Text, styled } from 'ui/src'
import { RotatableChevron } from 'ui/src/components/icons/RotatableChevron'
import { iconSizes } from 'ui/src/theme/iconSizes'

const InternalMenuItemFrame = styled(Flex, {
  row: true,
  flex: 1,
  alignItems: 'center',
  justifyContent: 'space-between',
  px: '$spacing8',
  py: '$spacing12',
  gap: '$gap12',
  cursor: 'pointer',
  borderRadius: '$rounded8',
  hoverStyle: {
    backgroundColor: '$surface3',
  },
  variants: {
    disabled: {
      true: {
        opacity: 0.6,
        cursor: 'default',
      },
    },
  } as const,
})

/** Tamagui View/Flex cannot host raw strings; AdaptiveDropdown always mounts menu children for measurement. */
function normalizeMenuItemChild(child: ReactNode): ReactNode {
  if (typeof child === 'string' || typeof child === 'number') {
    return (
      <Text variant="body2" color="$neutral1">
        {child}
      </Text>
    )
  }
  return child
}

type InternalMenuItemProps = PropsWithChildren<React.ComponentProps<typeof InternalMenuItemFrame>>

export function InternalMenuItem({ children, ...props }: InternalMenuItemProps) {
  return (
    <InternalMenuItemFrame {...props}>
      {Children.map(children, (child, index) => (
        <Fragment key={index}>{normalizeMenuItemChild(child)}</Fragment>
      ))}
    </InternalMenuItemFrame>
  )
}

type DropdownSelectorProps = SharedDropdownProps & {
  menuLabel: JSX.Element | string
  dataTestId?: string
  hideChevron?: boolean
  buttonStyle?: FlexProps
}

export function DropdownSelector({
  menuLabel,
  dataTestId,
  hideChevron,
  buttonStyle,
  isOpen,
  toggleOpen,
  ...rest
}: DropdownSelectorProps) {
  const Trigger = useMemo(
    () => (
      <FilterButton
        onPress={() => toggleOpen(!isOpen)}
        active={isOpen}
        aria-label={dataTestId}
        data-testid={dataTestId}
        {...buttonStyle}
      >
        <Flex row justifyContent="space-between" alignItems="center" gap="$gap8" width="100%">
          {typeof menuLabel === 'string' ? (
            <Text whiteSpace="nowrap">{menuLabel}</Text>
          ) : (
            menuLabel
          )}
          {!hideChevron && (
            <RotatableChevron
              animation="200ms"
              color="$neutral2"
              direction={isOpen ? 'up' : 'down'}
              height={iconSizes.icon20}
              width={iconSizes.icon20}
            />
          )}
        </Flex>
      </FilterButton>
    ),
    [toggleOpen, isOpen, dataTestId, buttonStyle, menuLabel, hideChevron],
  )
  return <AdaptiveDropdown isOpen={isOpen} toggleOpen={toggleOpen} trigger={Trigger} {...rest} />
}
