import Column from 'components/deprecated/Column'
import styled, { useTheme } from 'lib/styled-components'
import { ReactNode } from 'react'
import { ArrowRight } from 'react-feather'
import { ThemedText } from 'theme/components'
import { ClickableStyle } from 'theme/components/styles'
import { Flex, Text } from 'ui/src'

const Container = styled.button`
  border-radius: 16px;
  border: none;
  background: ${({ theme }) => theme.surface2};
  padding: 12px 16px;
  margin-top: 12px;
  ${ClickableStyle}
`

interface TabButtonProps {
  text: ReactNode
  icon: ReactNode
  extraWarning?: ReactNode
  onClick: () => void
  disabled?: boolean
  className?: string
}

export function TabButton({
  text,
  icon,
  extraWarning,
  onClick,
  disabled,
  className,
}: TabButtonProps) {
  const theme = useTheme()

  return (
    <Container onClick={onClick} disabled={disabled} className={className}>
      <Flex row width="100%" alignItems="center" justifyContent="space-between">
        <Flex row alignItems="center" gap="$gap12">
          {icon}
          <Column>
            <Text variant="buttonLabel3" color="$neutral2" lineHeight={20} fontWeight="$medium">
              {text}
            </Text>
            {extraWarning && <ThemedText.LabelMicro>{extraWarning}</ThemedText.LabelMicro>}
          </Column>
        </Flex>
        <ArrowRight color={theme.neutral2} size="20px" />
      </Flex>
    </Container>
  )
}
