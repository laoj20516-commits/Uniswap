import { cleanup, render } from '@testing-library/react-native'
import type { ReactElement } from 'react'
import { StyleSheet, Text } from 'react-native'
import { TouchableAreaFrame } from 'ui/src/components/touchable/TouchableArea/TouchableAreaFrame'
import { SharedUIUniswapProvider } from 'ui/src/test/render'

function renderWithTamagui(ui: ReactElement) {
  return render(<SharedUIUniswapProvider>{ui}</SharedUIUniswapProvider>)
}

describe('TouchableAreaFrame (native / jest-expo)', () => {
  afterEach(() => {
    cleanup()
  })

  it('renders children', () => {
    const { getByText } = renderWithTamagui(
      <TouchableAreaFrame>
        <Text>tap-me</Text>
      </TouchableAreaFrame>,
    )
    expect(getByText('tap-me')).toBeTruthy()
  })

  it('forwards testID to the host view', () => {
    const { getByTestId } = renderWithTamagui(
      <TouchableAreaFrame testID="touchable-area-frame-root">
        <Text>child</Text>
      </TouchableAreaFrame>,
    )
    expect(getByTestId('touchable-area-frame-root')).toBeTruthy()
  })

  it('sets disabled styling and aria-disabled when disabled', () => {
    const { getByTestId } = renderWithTamagui(
      <TouchableAreaFrame disabled testID="taf-disabled">
        <Text>off</Text>
      </TouchableAreaFrame>,
    )
    const host = getByTestId('taf-disabled')
    expect(host.props['aria-disabled']).toBe(true)
    const flat = StyleSheet.flatten(host.props.style) as Record<string, unknown>
    expect(flat.opacity).toBe(0.6)
  })

  it.each([
    ['unstyled', 'unstyled'],
    ['none', 'none'],
    ['outlined', 'outlined'],
    ['filled', 'filled'],
    ['raised', 'raised'],
    ['floating', 'floating'],
  ] as const)('renders variant %s without throwing', (_label, variant) => {
    const { toJSON } = renderWithTamagui(
      <TouchableAreaFrame variant={variant} testID={`variant-${variant}`}>
        <Text>{variant}</Text>
      </TouchableAreaFrame>,
    )
    expect(toJSON()).toBeTruthy()
  })

  it('applies row layout when row is true', () => {
    const { getByTestId } = renderWithTamagui(
      <TouchableAreaFrame row testID="taf-row">
        <Text>a</Text>
      </TouchableAreaFrame>,
    )
    const flat = StyleSheet.flatten(getByTestId('taf-row').props.style) as Record<string, unknown>
    expect(flat.flexDirection).toBe('row')
  })

  it('applies centered alignment when centered is true', () => {
    const { getByTestId } = renderWithTamagui(
      <TouchableAreaFrame centered testID="taf-centered">
        <Text>x</Text>
      </TouchableAreaFrame>,
    )
    const flat = StyleSheet.flatten(getByTestId('taf-centered').props.style) as Record<
      string,
      unknown
    >
    expect(flat.alignItems).toBe('center')
    expect(flat.justifyContent).toBe('center')
  })
})
