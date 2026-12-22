import { fireEvent, render } from '@testing-library/react-native'
import type { ReactElement } from 'react'
import { createRef } from 'react'
import { Text, View } from 'react-native'
import { IconButton } from 'ui/src/components/buttons/IconButton/IconButton'
import { SharedUIUniswapProvider } from 'ui/src/test/render'

function renderWithTamagui(ui: ReactElement) {
  return render(<SharedUIUniswapProvider>{ui}</SharedUIUniswapProvider>)
}

describe('IconButton', () => {
  it('should render the provided icon when not loading', () => {
    const { getByTestId } = renderWithTamagui(
      <IconButton testID="icon-btn" onPress={() => {}} icon={<Text testID="icon-glyph">★</Text>} />,
    )
    expect(getByTestId('icon-btn')).toBeTruthy()
    expect(getByTestId('icon-glyph')).toBeTruthy()
  })

  it('should hide the icon and show the loading spinner subtree when loading', () => {
    const { getByTestId, queryByTestId } = renderWithTamagui(
      <IconButton
        testID="icon-btn-loading"
        loading
        onPress={() => {}}
        icon={<Text testID="icon-glyph-loading">★</Text>}
      />,
    )
    expect(getByTestId('icon-btn-loading')).toBeTruthy()
    expect(queryByTestId('icon-glyph-loading')).toBeNull()
  })

  it('should invoke onPress when the control is pressed', () => {
    const onPress = jest.fn()
    const { getByTestId } = renderWithTamagui(
      <IconButton testID="icon-press" onPress={onPress} icon={<Text>★</Text>} />,
    )
    fireEvent.press(getByTestId('icon-press'))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('should mark the control as disabled for accessibility when disabled and no onPress handler', () => {
    const { getByTestId } = renderWithTamagui(
      <IconButton testID="icon-disabled" disabled icon={<Text>★</Text>} />,
    )
    expect(getByTestId('icon-disabled').props['aria-disabled']).toBe(true)
  })

  it('should invoke onPressIn when disabled but onPressIn is provided', () => {
    const onPress = jest.fn()
    const onPressIn = jest.fn()
    const { getByTestId } = renderWithTamagui(
      <IconButton
        testID="icon-disabled-pressin"
        disabled
        onPress={onPress}
        onPressIn={onPressIn}
        icon={<Text>★</Text>}
      />,
    )
    fireEvent.press(getByTestId('icon-disabled-pressin'))
    expect(onPress).not.toHaveBeenCalled()
    expect(onPressIn).toHaveBeenCalledTimes(1)
  })

  it('should mark the control as disabled for accessibility when legacy isDisabled and no onPress', () => {
    const { getByTestId } = renderWithTamagui(
      <IconButton testID="icon-legacy" isDisabled icon={<Text>★</Text>} />,
    )
    expect(getByTestId('icon-legacy').props['aria-disabled']).toBe(true)
  })

  it('should mark the control as disabled for accessibility while loading when no onPress is passed', () => {
    const { getByTestId } = renderWithTamagui(
      <IconButton testID="icon-loading-a11y" loading icon={<Text>★</Text>} />,
    )
    expect(getByTestId('icon-loading-a11y').props['aria-disabled']).toBe(true)
  })

  it('should forward ref to the underlying Tamagui frame', () => {
    const ref = createRef<View>()
    renderWithTamagui(
      <IconButton ref={ref} testID="icon-ref" onPress={() => {}} icon={<Text>★</Text>} />,
    )
    expect(ref.current).toBeTruthy()
  })

  it('should apply coalesced host test id from data-testid', () => {
    const { getByTestId } = renderWithTamagui(
      <IconButton data-testid="navbar-icon" onPress={() => {}} icon={<Text>★</Text>} />,
    )
    expect(getByTestId('navbar-icon')).toBeTruthy()
  })

  it('should survive rerender when data-testid is toggled (animation prop stays defined)', () => {
    const onPress = jest.fn()
    const { rerender, getByTestId, getByText } = renderWithTamagui(
      <IconButton
        testID="icon-rerender"
        data-testid="with-host-id"
        onPress={onPress}
        icon={<Text>★</Text>}
      />,
    )

    expect(getByText('★')).toBeTruthy()
    expect(getByTestId('icon-rerender')).toBeTruthy()

    rerender(
      <SharedUIUniswapProvider>
        <IconButton testID="icon-rerender" onPress={onPress} icon={<Text>★</Text>} />
      </SharedUIUniswapProvider>,
    )

    expect(getByText('★')).toBeTruthy()
    expect(getByTestId('icon-rerender')).toBeTruthy()
    fireEvent.press(getByTestId('icon-rerender'))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('should respect explicit animation prop from caller', () => {
    const { getByTestId, toJSON } = renderWithTamagui(
      <IconButton testID="icon-anim" animation="lazy" onPress={() => {}} icon={<Text>★</Text>} />,
    )
    expect(getByTestId('icon-anim')).toBeTruthy()
    expect(toJSON()).toBeTruthy()
  })

  it.each(['xxsmall', 'xsmall', 'small', 'medium', 'large'] as const)(
    'should render size %s without error',
    (size) => {
      const { getByTestId, toJSON } = renderWithTamagui(
        <IconButton
          testID={`icon-size-${size}`}
          size={size}
          onPress={() => {}}
          icon={<Text>★</Text>}
        />,
      )
      expect(getByTestId(`icon-size-${size}`)).toBeTruthy()
      expect(toJSON()).toBeTruthy()
    },
  )

  it('should render branded variant with emphasis primary without error', () => {
    const { getByTestId, toJSON } = renderWithTamagui(
      <IconButton
        testID="icon-branded"
        variant="branded"
        emphasis="primary"
        size="small"
        onPress={() => {}}
        icon={<Text>★</Text>}
      />,
    )
    expect(getByTestId('icon-branded')).toBeTruthy()
    expect(toJSON()).toBeTruthy()
  })

  it('should render text-only emphasis and xsmall size without error', () => {
    const { getByTestId, toJSON } = renderWithTamagui(
      <IconButton
        testID="icon-text-only"
        emphasis="text-only"
        size="xsmall"
        onPress={() => {}}
        icon={<Text>★</Text>}
      />,
    )
    expect(getByTestId('icon-text-only')).toBeTruthy()
    expect(toJSON()).toBeTruthy()
  })

  it('should render with alternate focusScaling variant without error', () => {
    const { getByTestId, toJSON } = renderWithTamagui(
      <IconButton
        testID="icon-focus"
        focusScaling="equal"
        onPress={() => {}}
        icon={<Text>★</Text>}
      />,
    )
    expect(getByTestId('icon-focus')).toBeTruthy()
    expect(toJSON()).toBeTruthy()
  })

  it('should accept shouldAnimateBetweenLoadingStates without throwing', () => {
    const { getByTestId, toJSON } = renderWithTamagui(
      <IconButton
        testID="icon-no-anim-between"
        shouldAnimateBetweenLoadingStates={false}
        loading
        onPress={() => {}}
        icon={<Text>★</Text>}
      />,
    )
    expect(getByTestId('icon-no-anim-between')).toBeTruthy()
    expect(toJSON()).toBeTruthy()
  })
})
