import { fireEvent, render } from '@testing-library/react-native'
import type { ReactElement } from 'react'
import { Text as RNText } from 'react-native'
import { markUniswapUiIcon } from 'ui/src/components/factories/uniswapUiIconMarker'
import { TouchableArea } from 'ui/src/components/touchable/TouchableArea/TouchableArea'
import { SharedUIUniswapProvider } from 'ui/src/test/render'

type IconProbeProps = {
  color?: string
  backgroundColor?: string
  '$group-hover'?: unknown
}

function renderWithTamagui(ui: ReactElement) {
  return render(<SharedUIUniswapProvider>{ui}</SharedUIUniswapProvider>)
}

describe('TouchableArea', () => {
  it('renders children inside the frame', () => {
    const { getByText } = renderWithTamagui(
      <TouchableArea>
        <RNText>child-label</RNText>
      </TouchableArea>,
    )
    expect(getByText('child-label')).toBeTruthy()
  })

  it('invokes onPress when the touchable is pressed', () => {
    const onPress = jest.fn()
    const { getByTestId } = renderWithTamagui(
      <TouchableArea testID="touchable-root" onPress={onPress}>
        <RNText>hit</RNText>
      </TouchableArea>,
    )

    fireEvent.press(getByTestId('touchable-root'))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('exposes Text and Icon static helpers via withStaticProperties', () => {
    expect(TouchableArea.Text).toBeDefined()
    expect(TouchableArea.Icon).toBeDefined()
  })

  it('does not invoke onPress when onPress is omitted', () => {
    const { getByTestId } = renderWithTamagui(
      <TouchableArea testID="touchable-no-op">
        <RNText>static</RNText>
      </TouchableArea>,
    )

    fireEvent.press(getByTestId('touchable-no-op'))
    // Should not throw; no assertion callback.
  })

  it('invokes onPressIn and onPressOut when provided', () => {
    const onPressIn = jest.fn()
    const onPressOut = jest.fn()
    const { getByTestId } = renderWithTamagui(
      <TouchableArea
        testID="touchable-handlers"
        onPress={() => {}}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
      >
        <RNText>x</RNText>
      </TouchableArea>,
    )

    const node = getByTestId('touchable-handlers')
    fireEvent(node, 'pressIn')
    fireEvent(node, 'pressOut')
    expect(onPressIn).toHaveBeenCalledTimes(1)
    expect(onPressOut).toHaveBeenCalledTimes(1)
  })

  it('renders outlined variant without error', () => {
    const { getByTestId, toJSON } = renderWithTamagui(
      <TouchableArea variant="outlined" testID="touchable-outlined">
        <RNText>bordered</RNText>
      </TouchableArea>,
    )
    expect(getByTestId('touchable-outlined')).toBeTruthy()
    expect(toJSON()).toBeTruthy()
  })

  it('does not inject Tamagui-only props into non-UI icon children', () => {
    let domLikeProps: IconProbeProps | undefined
    function DomLikeIcon(props: IconProbeProps) {
      domLikeProps = props
      return null
    }

    renderWithTamagui(
      <TouchableArea onPress={() => {}}>
        <DomLikeIcon color="#111111" />
      </TouchableArea>,
    )

    expect(domLikeProps).toMatchObject({ color: '#111111' })
    expect(domLikeProps).not.toHaveProperty('backgroundColor')
    expect(domLikeProps).not.toHaveProperty('$group-hover')
  })

  it('injects Tamagui hover props into marked Uniswap UI icon children', () => {
    let uiIconProps: IconProbeProps | undefined
    function MockUiIcon(props: IconProbeProps) {
      uiIconProps = props
      return null
    }
    markUniswapUiIcon(MockUiIcon)

    renderWithTamagui(
      <TouchableArea onPress={() => {}}>
        <MockUiIcon color="#111111" />
      </TouchableArea>,
    )

    expect(uiIconProps).toMatchObject({ color: '#111111' })
    expect(uiIconProps).toHaveProperty('$group-hover')
  })
})
