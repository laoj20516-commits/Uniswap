import { Fragment, PropsWithChildren } from 'react'
import { Spacer } from 'tamagui'
import { Flex } from 'ui/src/components/layout'
import { Separator } from 'ui/src/components/layout/Separator'
import { Text } from 'ui/src/components/text/Text'
import type { TouchableTextLinkColorToken } from 'ui/src/components/touchable/TouchableTextLink/TouchableTextLink'
import { TouchableTextLink } from 'ui/src/components/touchable/TouchableTextLink/TouchableTextLink'

const storyMutedLinkColor: TouchableTextLinkColorToken = '$neutral2'

const SectionHeader = ({ title }: { title: string }): JSX.Element => (
  <>
    <Text variant="heading3">{title}</Text>
    <Spacer size="$spacing16" />
  </>
)

const SectionSubHeader = ({ title }: { title: string }): JSX.Element => (
  <>
    <Spacer size="$spacing20" />
    <Text variant="subheading1">{title}</Text>
    <Spacer size="$spacing16" />
  </>
)

const SectionSeparator = (): JSX.Element => (
  <>
    <Spacer size="$spacing16" />
    <Separator />
    <Spacer size="$spacing16" />
  </>
)

const PageTitle = ({
  description,
  figmaUrl,
  componentName,
  componentUrl,
}: {
  description: string
  figmaUrl: string
  componentName: string
  componentUrl: string
}): JSX.Element => (
  <>
    <SectionHeader title="Overview" />
    <Text variant="body1">
      <TouchableTextLink
        onlyUseText
        color={storyMutedLinkColor}
        disabled={false}
        link={componentUrl}
        target="_blank"
        onPress={() => undefined}
      >
        {componentName}
      </TouchableTextLink>
      {description}
    </Text>
    <Spacer size="$spacing8" />
    <Flex row>
      <TouchableTextLink
        color={storyMutedLinkColor}
        disabled={false}
        link={figmaUrl}
        target="_blank"
        onPress={() => undefined}
      >
        Go to Figma
      </TouchableTextLink>
    </Flex>
    <SectionSeparator />
  </>
)

const VariantHeaderContainer = ({ children }: PropsWithChildren): JSX.Element => {
  return (
    <Flex px="$padding8" py="$padding6" backgroundColor="$surface3" borderRadius="$rounded12">
      {children}
    </Flex>
  )
}

const EmphasizedText = ({ children }: { children: string }): JSX.Element => (
  <Text variant="body4" fontWeight="bold" fontStyle="italic" color="$statusCritical">
    {children}
  </Text>
)

/**
 * Renders text, wrapping any text between curly braces ({}) with `EmphasizedText`.
 * Example: <EmphasizableText>Normal {emphasized} normal</EmphasizableText>
 */
export const EmphasizableText = ({ children }: { children: string }): JSX.Element => {
  // Split on curly braces, keeping the delimiters
  const parts = children.split(/(\{[^}]+\})/g)

  return (
    <Text variant="body3">
      {parts.map((part, idx) => {
        // If part starts and ends with curly braces, emphasize it
        if (part.startsWith('{') && part.endsWith('}')) {
          const content = part.slice(1, -1)
          return <EmphasizedText key={idx}>{content}</EmphasizedText>
        }
        // Otherwise, render as normal text
        return <Fragment key={idx}>{part}</Fragment>
      })}
    </Text>
  )
}

export const StorybookComponents = {
  SectionHeader,
  SectionSubHeader,
  SectionSeparator,
  PageTitle,
  VariantHeaderContainer,
  EmphasizableText,
}
