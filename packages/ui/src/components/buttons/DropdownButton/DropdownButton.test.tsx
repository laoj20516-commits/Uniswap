import { fireEvent, render } from '@testing-library/react-native'
import type { ReactElement } from 'react'
import { createRef } from 'react'
import { Text, View } from 'react-native'
import { DropdownButton } from 'ui/src/components/buttons/DropdownButton/DropdownButton'
import { SharedUIUniswapProvider } from 'ui/src/test/render'

function renderWithTamagui(ui: ReactElement) {
  return render(<SharedUIUniswapProvider>{ui}</SharedUIUniswapProvider>)
}

describe('DropdownButton', () => {
  it('should expose Text, Icon, and Chevron static helpers via withStaticProperties', () => {
    expect(DropdownButton.Text).toBeDefined()
    expect(DropdownButton.Icon).toBeDefined()
    expect(DropdownButton.Chevron).toBeDefined()
  })

  it('should render string label text', () => {
    const { getByText } = renderWithTamagui(
      <DropdownButton testID="ddb-label" isExpanded={false} onPress={() => {}}>
        Select network
      </DropdownButton>,
    )
    expect(getByText('Select network')).toBeTruthy()
  })

  it('should be discoverable via getByRole("button") with accessible name from string children', () => {
    const { getByRole, getByTestId } = renderWithTamagui(
      <DropdownButton testID="ddb-role" isExpanded={false} onPress={() => {}}>
        Networks
      </DropdownButton>,
    )
    expect(getByRole('button', { name: 'Networks' })).toBeTruthy()
    expect(getByTestId('ddb-role').props.accessible).toBe(true)
  })

  it('should invoke onPress when pressed', () => {
    const onPress = jest.fn()
    const { getByTestId } = renderWithTamagui(
      <DropdownButton testID="ddb-press" isExpanded={false} onPress={onPress}>
        Open
      </DropdownButton>,
    )
    fireEvent.press(getByTestId('ddb-press'))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('should mark the control as disabled for accessibility when disabled and no onPress handler', () => {
    const { getByTestId } = renderWithTamagui(
      <DropdownButton testID="ddb-disabled" isExpanded={false} disabled>
        Closed
      </DropdownButton>,
    )
    expect(getByTestId('ddb-disabled').props['aria-disabled']).toBe(true)
  })

  it('should invoke onPressIn when disabled but onPressIn is provided', () => {
    const onPress = jest.fn()
    const onPressIn = jest.fn()
    const { getByTestId } = renderWithTamagui(
      <DropdownButton
        testID="ddb-disabled-pressin"
        isExpanded={false}
        disabled
        onPress={onPress}
        onPressIn={onPressIn}
      >
        Locked
      </DropdownButton>,
    )
    fireEvent.press(getByTestId('ddb-disabled-pressin'))
    expect(onPress).not.toHaveBeenCalled()
    expect(onPressIn).toHaveBeenCalledTimes(1)
  })

  it('should mark the control as disabled for accessibility when legacy isDisabled and no onPress', () => {
    const { getByTestId } = renderWithTamagui(
      <DropdownButton testID="ddb-legacy" isExpanded={false} isDisabled>
        Legacy
      </DropdownButton>,
    )
    expect(getByTestId('ddb-legacy').props['aria-disabled']).toBe(true)
  })

  it('should forward ref to the underlying Tamagui frame', () => {
    const ref = createRef<View>()
    renderWithTamagui(
      <DropdownButton ref={ref} testID="ddb-ref" isExpanded={false} onPress={() => {}}>
        Ref
      </DropdownButton>,
    )
    expect(ref.current).toBeTruthy()
  })

  it('should render a leading icon with string label', () => {
    const { getByText, getByTestId } = renderWithTamagui(
      <DropdownButton
        testID="ddb-icon"
        isExpanded={false}
        onPress={() => {}}
        icon={<Text testID="ddb-icon-glyph">◇</Text>}
      >
        Filter
      </DropdownButton>,
    )
    expect(getByTestId('ddb-icon-glyph')).toBeTruthy()
    expect(getByText('Filter')).toBeTruthy()
  })

  it('should apply coalesced host test id from data-testid', () => {
    const { getByTestId } = renderWithTamagui(
      <DropdownButton data-testid="selector-trigger" isExpanded={false} onPress={() => {}}>
        Token
      </DropdownButton>,
    )
    expect(getByTestId('selector-trigger')).toBeTruthy()
  })

  it('should survive rerender when data-testid is toggled (animation prop stays defined)', () => {
    const onPress = jest.fn()
    const { rerender, getByText, getByTestId } = renderWithTamagui(
      <DropdownButton
        testID="ddb-rerender"
        data-testid="with-host-id"
        isExpanded={false}
        onPress={onPress}
      >
        State
      </DropdownButton>,
    )

    expect(getByText('State')).toBeTruthy()
    expect(getByTestId('ddb-rerender')).toBeTruthy()

    rerender(
      <SharedUIUniswapProvider>
        <DropdownButton testID="ddb-rerender" isExpanded={false} onPress={onPress}>
          State
        </DropdownButton>
      </SharedUIUniswapProvider>,
    )

    expect(getByText('State')).toBeTruthy()
    expect(getByTestId('ddb-rerender')).toBeTruthy()
    fireEvent.press(getByTestId('ddb-rerender'))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('should respect explicit animation prop from caller', () => {
    const { getByTestId, toJSON } = renderWithTamagui(
      <DropdownButton testID="ddb-anim" animation="lazy" isExpanded={false} onPress={() => {}}>
        Lazy
      </DropdownButton>,
    )
    expect(getByTestId('ddb-anim')).toBeTruthy()
    expect(toJSON()).toBeTruthy()
  })

  it.each([false, true] as const)('should render isExpanded=%s without error', (isExpanded) => {
    const { getByTestId, toJSON } = renderWithTamagui(
      <DropdownButton
        testID={`ddb-expanded-${isExpanded}`}
        isExpanded={isExpanded}
        onPress={() => {}}
      >
        Menu
      </DropdownButton>,
    )
    expect(getByTestId(`ddb-expanded-${isExpanded}`)).toBeTruthy()
    expect(toJSON()).toBeTruthy()
  })

  it.each(['small', 'medium', 'large'] as const)('should render size %s without error', (size) => {
    const { getByTestId, toJSON } = renderWithTamagui(
      <DropdownButton testID={`ddb-size-${size}`} size={size} isExpanded={false} onPress={() => {}}>
        Size
      </DropdownButton>,
    )
    expect(getByTestId(`ddb-size-${size}`)).toBeTruthy()
    expect(toJSON()).toBeTruthy()
  })

  it.each(['equal', 'grouped'] as const)(
    'should render elementPositioning=%s with icon and label without error',
    (elementPositioning) => {
      const { getByTestId, toJSON } = renderWithTamagui(
        <DropdownButton
          testID={`ddb-pos-${elementPositioning}`}
          elementPositioning={elementPositioning}
          isExpanded={false}
          onPress={() => {}}
          icon={<Text>◆</Text>}
        >
          Label
        </DropdownButton>,
      )
      expect(getByTestId(`ddb-pos-${elementPositioning}`)).toBeTruthy()
      expect(toJSON()).toBeTruthy()
    },
  )

  it.each([
    ['secondary', false],
    ['secondary', true],
    ['tertiary', true],
    ['text-only', true],
  ] as const)('should render emphasis %s isExpanded=%s without error', (emphasis, isExpanded) => {
    const { getByTestId, toJSON } = renderWithTamagui(
      <DropdownButton
        testID={`ddb-em-${emphasis}-${isExpanded}`}
        emphasis={emphasis}
        isExpanded={isExpanded}
        onPress={() => {}}
      >
        Emphasis
      </DropdownButton>,
    )
    expect(getByTestId(`ddb-em-${emphasis}-${isExpanded}`)).toBeTruthy()
    expect(toJSON()).toBeTruthy()
  })

  it('should render custom non-string children without throwing', () => {
    const { getByText } = renderWithTamagui(
      <DropdownButton testID="ddb-custom-children" isExpanded={false} onPress={() => {}}>
        <Text>left</Text>
        <Text>right</Text>
      </DropdownButton>,
    )
    expect(getByText('left')).toBeTruthy()
    expect(getByText('right')).toBeTruthy()
  })
})
