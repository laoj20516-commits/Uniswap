import Column from 'components/deprecated/Column'
import styled from 'lib/styled-components'
import { PropsWithChildren, ReactElement } from 'react'
import { ChevronDown } from 'react-feather'
import { Flex, HeightAnimator, styled as tamaguiStyled } from 'ui/src'
import { iconSizes } from 'ui/src/theme'

const ButtonContainer = tamaguiStyled(Flex, {
  row: true,
  alignItems: 'center',
  cursor: 'pointer',
  justifyContent: 'flex-end',
  width: 'unset',
})

const ExpandIcon = styled(ChevronDown)<{ $isOpen: boolean }>`
  color: ${({ theme }) => theme.neutral2};
  transform: ${({ $isOpen }) => ($isOpen ? 'rotate(180deg)' : 'rotate(0deg)')};
  transition: transform ${({ theme }) => theme.transition.duration.medium};
`

const Content = styled(Column)`
  padding-top: ${({ theme }) => theme.grids.md};
`

const Wrapper = styled(Column)<{ $padding?: string }>`
  padding: ${({ $padding }) => $padding};
`

export default function Expand({
  header,
  button,
  children,
  testId,
  isOpen,
  padding,
  onToggle,
  iconSize = 'icon24',
}: PropsWithChildren<{
  header?: ReactElement
  button: ReactElement
  testId?: string
  isOpen: boolean
  padding?: string
  onToggle: () => void
  iconSize?: keyof typeof iconSizes
}>) {
  return (
    <Wrapper $padding={padding}>
      <Flex row width="100%" alignItems="center" justifyContent="space-between">
        {header}
        <ButtonContainer data-testid={testId} onPress={onToggle} aria-expanded={isOpen}>
          {button}
          <ExpandIcon $isOpen={isOpen} size={iconSizes[iconSize]} />
        </ButtonContainer>
      </Flex>
      <HeightAnimator open={isOpen}>
        <Content gap="md">{children}</Content>
      </HeightAnimator>
    </Wrapper>
  )
}
