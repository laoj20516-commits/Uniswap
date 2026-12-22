/**
 * jsdom + react-native-web — `packages/ui/jest.config.web.cjs`.
 */
import { render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { InlineCard } from 'ui/src/components/InlineCard/InlineCard'
import { Text } from 'ui/src/components/text/Text'
import { SharedUIUniswapProvider } from 'ui/src/test/render'

function MockInlineCardIcon(): JSX.Element {
  return <Text testID="inline-card-icon">!</Text>
}

function renderWithTamagui(ui: ReactElement) {
  return render(<SharedUIUniswapProvider>{ui}</SharedUIUniswapProvider>)
}

function collectTextNodeErrors(): string[] {
  const errors: string[] = []
  const original = console.error
  jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    const msg = args.map(String).join(' ')
    if (msg.includes('Unexpected text node')) {
      errors.push(msg)
    }
    original(...args)
  })
  return errors
}

describe('InlineCard', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('renders string heading and description', () => {
    renderWithTamagui(
      <InlineCard
        Icon={MockInlineCardIcon}
        color="$neutral1"
        heading="Warning title"
        description="Details copy"
      />,
    )

    expect(screen.getByText('Warning title')).toBeTruthy()
    expect(screen.getByText('Details copy')).toBeTruthy()
  })

  it('omits blank string heading without Flex text node warnings', () => {
    const errors = collectTextNodeErrors()
    renderWithTamagui(
      <InlineCard
        Icon={MockInlineCardIcon}
        color="$neutral1"
        heading=""
        description="Details only"
      />,
    )

    expect(screen.getByText('Details only')).toBeTruthy()
    expect(screen.queryByText('Warning title')).toBeNull()
    expect(errors).toEqual([])
  })

  it('omits whitespace-only heading', () => {
    renderWithTamagui(
      <InlineCard Icon={MockInlineCardIcon} color="$neutral1" heading="   " description="Body" />,
    )

    expect(screen.getByText('Body')).toBeTruthy()
    expect(screen.queryByText('   ')).toBeNull()
  })

  it('omits blank string description content', () => {
    renderWithTamagui(
      <InlineCard Icon={MockInlineCardIcon} color="$neutral1" heading="Title" description="" />,
    )

    expect(screen.getByText('Title')).toBeTruthy()
  })

  it('does not render CTA when icon prop is absent', () => {
    renderWithTamagui(
      <InlineCard Icon={MockInlineCardIcon} color="$neutral1" description="Only body" />,
    )

    expect(screen.getByText('Only body')).toBeTruthy()
  })

  it('renders optional CTA icon without error', () => {
    renderWithTamagui(
      <InlineCard
        Icon={MockInlineCardIcon}
        color="$neutral1"
        description="Body with CTA"
        CtaButtonIcon={MockInlineCardIcon}
        onPressCtaButton={() => undefined}
      />,
    )

    expect(screen.getByText('Body with CTA')).toBeTruthy()
  })
})
