import { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Flex, Text, TouchableArea, styled } from 'ui/src'
import { zIndexes } from 'ui/src/theme'

const Container = styled(Flex, {
  position: 'relative',
  centered: true,
  backgroundColor: '$transparent',
  borderWidth: '$none',
  borderRadius: '$roundedFull',
  zIndex: zIndexes.default,
  hoverStyle: { backgroundColor: '$surface1Hovered' },
  variants: {
    active: {
      true: { backgroundColor: '$surface1Hovered' },
    },
  },
})

interface NavIconProps {
  children: ReactNode
  size?: number
  isActive?: boolean
  label?: string
  onClick?: () => void
  /** Parent `Popover.Trigger` owns press/focus — avoid nested `role="button"` touchables. */
  asPopoverTrigger?: boolean
}

export const NavIcon = ({
  children,
  isActive = false,
  size = 40,
  label,
  onClick,
  asPopoverTrigger = false,
}: NavIconProps) => {
  const { t } = useTranslation()
  const labelWithDefault = label ?? t('common.navigationButton')

  const icon = (
    <Container
      width={size}
      height={size}
      active={isActive}
      style={{ transition: 'background-color 0.1s' }}
    >
      <Text color="$neutral2" textAlign="center" lineHeight={12}>
        {children}
      </Text>
    </Container>
  )

  if (asPopoverTrigger) {
    return icon
  }

  return (
    <TouchableArea onPress={onClick} aria-label={labelWithDefault}>
      {icon}
    </TouchableArea>
  )
}
