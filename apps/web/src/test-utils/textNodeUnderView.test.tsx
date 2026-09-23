/**
 * RN Web / Tamagui: `Flex` must not have bare string children (including `''`).
 * Wrap with `SharedUIUniswapProvider` (`ui/src/test/render`) so Jest has a Tamagui tree —
 * same config surface as `packages/ui/src/test/createTestTamaguiConfig.ts` / `tamagui.config.ts`.
 */
import { render } from '@testing-library/react'
import { Text } from 'ui/src'
import { InlineCard } from 'ui/src/components/InlineCard/InlineCard'
import { SharedUIUniswapProvider } from 'ui/src/test/render'
import { OptionItem } from 'uniswap/src/components/lists/items/OptionItem'
import { InlineWarningCard } from 'uniswap/src/components/InlineWarningCard/InlineWarningCard'
import { WarningSeverity } from 'uniswap/src/components/modals/WarningModal/types'

function MockInlineCardIcon(): JSX.Element {
  return <Text testID="inline-card-icon">!</Text>
}

function renderWithTamagui(ui: JSX.Element) {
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

describe('Tamagui View text node guard (dev)', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('OptionItem renders empty subtitle without View text node warning', () => {
    const errors = collectTextNodeErrors()
    renderWithTamagui(
      <OptionItem
        image={<Text>img</Text>}
        title="Title"
        subtitle={'' as unknown as JSX.Element}
        onPress={jest.fn()}
      />,
    )
    expect(errors).toEqual([])
  })

  it('InlineWarningCard renders without heading using empty-string guard', () => {
    const errors = collectTextNodeErrors()
    renderWithTamagui(
      <InlineWarningCard
        severity={WarningSeverity.Medium}
        description="Token warning description"
        heading=""
      />,
    )
    expect(errors).toEqual([])
  })

  it('InlineCard omits blank heading at the UI layer', () => {
    const errors = collectTextNodeErrors()
    renderWithTamagui(
      <InlineCard
        Icon={MockInlineCardIcon}
        color="$neutral1"
        heading=""
        description="Inline card body"
      />,
    )
    expect(errors).toEqual([])
  })
})
