import { fireEvent, render } from '@testing-library/react-native'
import type { ReactElement } from 'react'
import { createRef } from 'react'
import { Text, View } from 'react-native'
import { Button } from 'ui/src/components/buttons/Button/Button'
import { SharedUIUniswapProvider } from 'ui/src/test/render'

function renderWithTamagui(ui: ReactElement) {
  return render(<SharedUIUniswapProvider>{ui}</SharedUIUniswapProvider>)
}

describe('Button', () => {
  it('should render string label text', () => {
    const { getByText } = renderWithTamagui(
      <Button testID="btn-string" onPress={() => {}}>
        Pay now
      </Button>,
    )
    expect(getByText('Pay now')).toBeTruthy()
  })

  it('should expose Text and Icon static helpers via withStaticProperties', () => {
    expect(Button.Text).toBeDefined()
    expect(Button.Icon).toBeDefined()
  })

  it('should invoke onPress when the button is pressed', () => {
    const onPress = jest.fn()
    const { getByTestId } = renderWithTamagui(
      <Button testID="btn-press" onPress={onPress}>
        Tap
      </Button>,
    )

    fireEvent.press(getByTestId('btn-press'))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('should mark the control as disabled for accessibility when disabled and no onPress handler', () => {
    const { getByTestId } = renderWithTamagui(
      <Button testID="btn-disabled" disabled>
        Off
      </Button>,
    )

    const node = getByTestId('btn-disabled')
    expect(node.props['aria-disabled']).toBe(true)
  })

  it('should invoke onPressIn as the frame handler when disabled but onPressIn is provided', () => {
    const onPress = jest.fn()
    const onPressIn = jest.fn()
    const { getByTestId } = renderWithTamagui(
      <Button testID="btn-disabled-pressin" disabled onPress={onPress} onPressIn={onPressIn}>
        Locked
      </Button>,
    )

    fireEvent.press(getByTestId('btn-disabled-pressin'))
    expect(onPress).not.toHaveBeenCalled()
    expect(onPressIn).toHaveBeenCalledTimes(1)
  })

  it('should mark the control as disabled for accessibility when legacy isDisabled and no onPress', () => {
    const { getByTestId } = renderWithTamagui(
      <Button testID="btn-legacy" isDisabled>
        Legacy
      </Button>,
    )

    expect(getByTestId('btn-legacy').props['aria-disabled']).toBe(true)
  })

  it('should mark the control as disabled for accessibility while loading when no onPress is passed', () => {
    const { getByTestId } = renderWithTamagui(
      <Button testID="btn-loading" loading>
        Wait
      </Button>,
    )

    expect(getByTestId('btn-loading').props['aria-disabled']).toBe(true)
  })

  it('should forward ref to the underlying Tamagui frame', () => {
    const ref = createRef<View>()
    renderWithTamagui(
      <Button ref={ref} testID="btn-ref" onPress={() => {}}>
        Ref
      </Button>,
    )
    expect(ref.current).toBeTruthy()
  })

  it('should render a custom icon before label text', () => {
    const { getByText, getByTestId } = renderWithTamagui(
      <Button testID="btn-icon" onPress={() => {}} icon={<Text testID="btn-icon-glyph">★</Text>}>
        Star
      </Button>,
    )
    expect(getByTestId('btn-icon-glyph')).toBeTruthy()
    expect(getByText('Star')).toBeTruthy()
  })

  it('should render multiple custom children without throwing', () => {
    const { getByText } = renderWithTamagui(
      <Button testID="btn-multi" onPress={() => {}}>
        <Text>left</Text>
        <Text>right</Text>
      </Button>,
    )
    expect(getByText('left')).toBeTruthy()
    expect(getByText('right')).toBeTruthy()
  })

  it('should apply coalesced host test id from data-testid', () => {
    const { getByTestId } = renderWithTamagui(
      <Button data-testid="navbar-action" onPress={() => {}}>
        Action
      </Button>,
    )
    expect(getByTestId('navbar-action')).toBeTruthy()
  })

  it('should survive rerender when host test id appears after mount (animation key stays present)', () => {
    const onPress = jest.fn()
    const { rerender, getByText, getByTestId } = renderWithTamagui(
      <Button onPress={onPress}>State</Button>,
    )

    expect(getByText('State')).toBeTruthy()

    rerender(
      <SharedUIUniswapProvider>
        <Button testID="btn-host-after-mount" onPress={onPress}>
          State
        </Button>
      </SharedUIUniswapProvider>,
    )

    expect(getByTestId('btn-host-after-mount')).toBeTruthy()
    fireEvent.press(getByTestId('btn-host-after-mount'))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('should survive rerender when data-testid is toggled (animation prop stays defined)', () => {
    const onPress = jest.fn()
    const { rerender, getByText } = renderWithTamagui(
      <Button testID="btn-rerender" data-testid="with-host-id" onPress={onPress}>
        State
      </Button>,
    )

    expect(getByText('State')).toBeTruthy()

    rerender(
      <SharedUIUniswapProvider>
        <Button testID="btn-rerender" onPress={onPress}>
          State
        </Button>
      </SharedUIUniswapProvider>,
    )

    expect(getByText('State')).toBeTruthy()
    fireEvent.press(getByText('State'))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('should respect explicit animation prop from caller', () => {
    const { getByTestId, toJSON } = renderWithTamagui(
      <Button testID="btn-anim" animation="lazy" onPress={() => {}}>
        Lazy
      </Button>,
    )
    expect(getByTestId('btn-anim')).toBeTruthy()
    expect(toJSON()).toBeTruthy()
  })

  it('should render branded variant and alternate sizes without error', () => {
    const { getByTestId, toJSON } = renderWithTamagui(
      <Button
        testID="btn-branded"
        variant="branded"
        emphasis="primary"
        size="small"
        onPress={() => {}}
      >
        Buy
      </Button>,
    )
    expect(getByTestId('btn-branded')).toBeTruthy()
    expect(toJSON()).toBeTruthy()
  })

  it('should render text-only emphasis and xsmall size without error', () => {
    const { getByTestId, toJSON } = renderWithTamagui(
      <Button testID="btn-text-only" emphasis="text-only" size="xsmall" onPress={() => {}}>
        More
      </Button>,
    )
    expect(getByTestId('btn-text-only')).toBeTruthy()
    expect(toJSON()).toBeTruthy()
  })

  it('should set dd-action-name from string children when not provided', () => {
    const { UNSAFE_getByProps } = renderWithTamagui(
      <Button testID="btn-dd" onPress={() => {}}>
        Swap
      </Button>,
    )
    const node = UNSAFE_getByProps({ 'dd-action-name': 'Swap' })
    expect(node).toBeTruthy()
  })

  it('should honor explicit dd-action-name over string children', () => {
    const { UNSAFE_getByProps } = renderWithTamagui(
      <Button testID="btn-dd-explicit" dd-action-name="custom_action" onPress={() => {}}>
        Swap
      </Button>,
    )
    const node = UNSAFE_getByProps({ 'dd-action-name': 'custom_action' })
    expect(node).toBeTruthy()
  })
})
