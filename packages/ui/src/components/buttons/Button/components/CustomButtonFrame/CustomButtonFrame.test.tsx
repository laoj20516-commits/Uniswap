import { fireEvent, render } from '@testing-library/react-native'
import type { ReactElement, ReactNode } from 'react'
import { Text } from 'react-native'
import { CustomButtonFrame } from 'ui/src/components/buttons/Button/components/CustomButtonFrame/CustomButtonFrame'
import type { ButtonEmphasis, ButtonVariant } from 'ui/src/components/buttons/Button/types'
import { SharedUIUniswapProvider } from 'ui/src/test/render'
import {
  getButtonFrameAnimationProps,
  HostTestableButtonShell,
  resolveHostTestableButtonFrameProps,
} from 'ui/src/utils/resolveHostTestableFrameAnimation'

function renderWithTamagui(ui: ReactElement) {
  return render(<SharedUIUniswapProvider>{ui}</SharedUIUniswapProvider>)
}

type FrameTestProps = Record<string, unknown> & { children: ReactNode }

/**
 * Mirrors {@link Button} / {@link IconButton}: coalesce host test ids (web Flex shell) and
 * always pass a stable `animation` on the animated frame.
 */
function CustomButtonFrameHarness(props: FrameTestProps): JSX.Element {
  const { children, ...incoming } = props
  const { frameProps, hostTestId, animationForFrame } = resolveHostTestableButtonFrameProps(incoming)
  return (
    <HostTestableButtonShell hostTestId={hostTestId} fill={false}>
      <CustomButtonFrame
        {...(frameProps as Record<string, unknown>)}
        {...getButtonFrameAnimationProps(animationForFrame)}
      >
        {children}
      </CustomButtonFrame>
    </HostTestableButtonShell>
  )
}

describe('CustomButtonFrame', () => {
  it('should render children', () => {
    const { getByText } = renderWithTamagui(
      <CustomButtonFrameHarness testID="cbf-children" onPress={() => {}}>
        <Text>Label</Text>
      </CustomButtonFrameHarness>,
    )
    expect(getByText('Label')).toBeTruthy()
  })

  it('should invoke onPress when pressed', () => {
    const onPress = jest.fn()
    const { getByTestId } = renderWithTamagui(
      <CustomButtonFrameHarness testID="cbf-press" onPress={onPress}>
        <Text>Go</Text>
      </CustomButtonFrameHarness>,
    )
    fireEvent.press(getByTestId('cbf-press'))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('should be discoverable via getByRole("button") with accessible name from children (RNTL 13)', () => {
    const { getByRole, getByTestId } = renderWithTamagui(
      <CustomButtonFrameHarness testID="cbf-role" onPress={() => {}}>
        <Text>Action</Text>
      </CustomButtonFrameHarness>,
    )
    expect(getByRole('button', { name: 'Action' })).toBeTruthy()
    const node = getByTestId('cbf-role')
    expect(node.props.accessible).toBe(true)
    expect(node.props.accessibilityRole).toBe('button')
    expect(node.props.role).toBe('button')
  })

  it('should set aria-disabled when disabled and no onPress handler', () => {
    const { getByTestId } = renderWithTamagui(
      <CustomButtonFrameHarness testID="cbf-disabled" disabled>
        <Text>Off</Text>
      </CustomButtonFrameHarness>,
    )
    expect(getByTestId('cbf-disabled').props['aria-disabled']).toBe(true)
  })

  it('should not set aria-disabled from the disabled variant when onPress is provided while disabled', () => {
    const { getByTestId } = renderWithTamagui(
      <CustomButtonFrameHarness testID="cbf-disabled-pressable" disabled onPress={() => {}}>
        <Text>Locked</Text>
      </CustomButtonFrameHarness>,
    )
    expect(getByTestId('cbf-disabled-pressable').props['aria-disabled']).not.toBe(true)
  })

  it('should apply coalesced host test id from data-testid via harness', () => {
    const { getByTestId } = renderWithTamagui(
      <CustomButtonFrameHarness data-testid="toolbar-btn" onPress={() => {}}>
        <Text>Tool</Text>
      </CustomButtonFrameHarness>,
    )
    expect(getByTestId('toolbar-btn')).toBeTruthy()
  })

  it('should prefer explicit testID over data-testid when both are provided', () => {
    const { getByTestId, queryByTestId } = renderWithTamagui(
      <CustomButtonFrameHarness
        testID="cbf-explicit"
        data-testid="toolbar-fallback"
        onPress={() => {}}
      >
        <Text>X</Text>
      </CustomButtonFrameHarness>,
    )
    expect(getByTestId('cbf-explicit')).toBeTruthy()
    expect(queryByTestId('toolbar-fallback')).toBeNull()
  })

  it('should render with fill={false} without error', () => {
    const { getByTestId, toJSON } = renderWithTamagui(
      <CustomButtonFrameHarness testID="cbf-fill-false" fill={false} onPress={() => {}}>
        <Text>Inline</Text>
      </CustomButtonFrameHarness>,
    )
    expect(getByTestId('cbf-fill-false')).toBeTruthy()
    expect(toJSON()).toBeTruthy()
  })

  it.each(['before', 'after'] as const)(
    'should render iconPosition=%s without error',
    (iconPosition) => {
      const { getByTestId, toJSON } = renderWithTamagui(
        <CustomButtonFrameHarness
          testID={`cbf-icon-${iconPosition}`}
          iconPosition={iconPosition}
          onPress={() => {}}
        >
          <Text>Icon row</Text>
        </CustomButtonFrameHarness>,
      )
      expect(getByTestId(`cbf-icon-${iconPosition}`)).toBeTruthy()
      expect(toJSON()).toBeTruthy()
    },
  )

  it.each(['xxsmall', 'xsmall', 'small', 'medium', 'large'] as const)(
    'should render size %s without error',
    (size) => {
      const { getByTestId, toJSON } = renderWithTamagui(
        <CustomButtonFrameHarness testID={`cbf-size-${size}`} size={size} onPress={() => {}}>
          <Text>Sz</Text>
        </CustomButtonFrameHarness>,
      )
      expect(getByTestId(`cbf-size-${size}`)).toBeTruthy()
      expect(toJSON()).toBeTruthy()
    },
  )

  it.each(['default', 'equal', 'equal:smaller-button', 'more-x'] as const)(
    'should render focusScaling %s without error',
    (focusScaling) => {
      const { getByTestId, toJSON } = renderWithTamagui(
        <CustomButtonFrameHarness
          testID={`cbf-focus-${focusScaling.replace(/:/g, '-')}`}
          focusScaling={focusScaling}
          onPress={() => {}}
        >
          <Text>F</Text>
        </CustomButtonFrameHarness>,
      )
      expect(getByTestId(`cbf-focus-${focusScaling.replace(/:/g, '-')}`)).toBeTruthy()
      expect(toJSON()).toBeTruthy()
    },
  )

  it.each([
    ['default', 'primary'],
    ['default', 'secondary'],
    ['default', 'tertiary'],
    ['default', 'text-only'],
    ['branded', 'primary'],
    ['critical', 'primary'],
    ['warning', 'primary'],
  ] as const satisfies ReadonlyArray<readonly [ButtonVariant, ButtonEmphasis]>)(
    'should render variant %s emphasis %s without error',
    (variant, emphasis) => {
      const { getByTestId, toJSON } = renderWithTamagui(
        <CustomButtonFrameHarness
          testID={`cbf-${variant}-${emphasis}`}
          variant={variant}
          emphasis={emphasis}
          onPress={() => {}}
        >
          <Text>Variant</Text>
        </CustomButtonFrameHarness>,
      )
      expect(getByTestId(`cbf-${variant}-${emphasis}`)).toBeTruthy()
      expect(toJSON()).toBeTruthy()
    },
  )

  it('should render with custom hex backgroundColor without error', () => {
    const { getByTestId, toJSON } = renderWithTamagui(
      <CustomButtonFrameHarness testID="cbf-custom-bg" backgroundColor="#3366cc" onPress={() => {}}>
        <Text>Custom</Text>
      </CustomButtonFrameHarness>,
    )
    expect(getByTestId('cbf-custom-bg')).toBeTruthy()
    expect(toJSON()).toBeTruthy()
  })

  it('should render with primary-color alongside custom background without error', () => {
    const { getByTestId, toJSON } = renderWithTamagui(
      <CustomButtonFrameHarness
        testID="cbf-primary-color"
        backgroundColor="#3366cc"
        primary-color="#112233"
        onPress={() => {}}
      >
        <Text>Primary</Text>
      </CustomButtonFrameHarness>,
    )
    expect(getByTestId('cbf-primary-color')).toBeTruthy()
    expect(toJSON()).toBeTruthy()
  })

  it('should stay pressable when disabled if onPress is still provided', () => {
    const onPress = jest.fn()
    const { getByTestId } = renderWithTamagui(
      <CustomButtonFrameHarness testID="cbf-still-press" disabled onPress={onPress}>
        <Text>Hold</Text>
      </CustomButtonFrameHarness>,
    )
    fireEvent.press(getByTestId('cbf-still-press'))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('should respect explicit animation prop from caller', () => {
    const { getByTestId, toJSON } = renderWithTamagui(
      <CustomButtonFrameHarness testID="cbf-anim" animation="lazy" onPress={() => {}}>
        <Text>Lazy</Text>
      </CustomButtonFrameHarness>,
    )
    expect(getByTestId('cbf-anim')).toBeTruthy()
    expect(toJSON()).toBeTruthy()
  })

  it('should survive rerender when host test id appears after mount without testID', () => {
    const onPress = jest.fn()
    const { rerender, getByText, getByTestId } = renderWithTamagui(
      <CustomButtonFrameHarness onPress={onPress}>
        <Text>State</Text>
      </CustomButtonFrameHarness>,
    )

    expect(getByText('State')).toBeTruthy()

    rerender(
      <SharedUIUniswapProvider>
        <CustomButtonFrameHarness testID="cbf-host-after-mount" onPress={onPress}>
          <Text>State</Text>
        </CustomButtonFrameHarness>
      </SharedUIUniswapProvider>,
    )

    expect(getByTestId('cbf-host-after-mount')).toBeTruthy()
    fireEvent.press(getByTestId('cbf-host-after-mount'))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('should survive rerender when data-testid is toggled on the harness', () => {
    const onPress = jest.fn()
    const { rerender, getByText, getByTestId } = renderWithTamagui(
      <CustomButtonFrameHarness testID="cbf-rerender" data-testid="with-host-id" onPress={onPress}>
        <Text>State</Text>
      </CustomButtonFrameHarness>,
    )

    expect(getByText('State')).toBeTruthy()
    expect(getByTestId('cbf-rerender')).toBeTruthy()

    rerender(
      <SharedUIUniswapProvider>
        <CustomButtonFrameHarness testID="cbf-rerender" onPress={onPress}>
          <Text>State</Text>
        </CustomButtonFrameHarness>
      </SharedUIUniswapProvider>,
    )

    expect(getByText('State')).toBeTruthy()
    expect(getByTestId('cbf-rerender')).toBeTruthy()
    fireEvent.press(getByTestId('cbf-rerender'))
    expect(onPress).toHaveBeenCalledTimes(1)
  })
})
