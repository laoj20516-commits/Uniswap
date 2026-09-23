/**
 * jsdom + react-native-web — see `packages/ui/jest.config.web.cjs`.
 *
 * Always keep `"animation" in props` on the Button frame (Rules of Hooks). Host test ids are
 * mounted on a plain Flex shell so DOM `data-testid` is preserved (Web3StatusGeneric pattern).
 * Existing registry ids such as `TestID.Web3StatusConnected` live in
 * `packages/uniswap/src/test/fixtures/testIDs.ts` — no new TestID entries are required.
 */
import { render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { Button } from 'ui/src/components/buttons/Button/Button'
import { Flex } from 'ui/src/components/layout/Flex'
import { SharedUIUniswapProvider } from 'ui/src/test/render'
import {
  DEFAULT_BUTTON_ANIMATION,
  getButtonFrameAnimationProps,
  resolveHostTestableButtonFrameProps,
} from 'ui/src/utils/resolveHostTestableFrameAnimation'

function renderWithTamagui(ui: ReactElement) {
  return render(<SharedUIUniswapProvider>{ui}</SharedUIUniswapProvider>)
}

describe('Button (web / jsdom) — stable animation + DOM host test id', () => {
  it('should put data-testid on a Flex host while Button keeps default animation', () => {
    const { hostTestId, animationForFrame } = resolveHostTestableButtonFrameProps({
      testID: 'btn-web-host',
    })
    expect(hostTestId).toBe('btn-web-host')
    expect(getButtonFrameAnimationProps(animationForFrame)).toEqual({
      animation: DEFAULT_BUTTON_ANIMATION,
    })

    renderWithTamagui(
      <Button testID="btn-web-host" onPress={() => {}}>
        Pay
      </Button>,
    )

    const el = screen.getByTestId('btn-web-host') as HTMLElement
    expect(el.getAttribute('data-testid')).toBe('btn-web-host')
    expect(document.querySelector('[data-testid="btn-web-host"]')).toBe(el)
    expect(el.querySelector('button, [role="button"]')).toBeTruthy()
  })

  it('should keep data-testid on the DOM host after host id appears on a later render', () => {
    const { rerender } = renderWithTamagui(<Button onPress={() => {}}>State</Button>)

    expect(document.querySelector('[data-testid="btn-web-after-mount"]')).toBeNull()

    rerender(
      <SharedUIUniswapProvider>
        <Button testID="btn-web-after-mount" onPress={() => {}}>
          State
        </Button>
      </SharedUIUniswapProvider>,
    )

    const el = screen.getByTestId('btn-web-after-mount') as HTMLElement
    expect(el.getAttribute('data-testid')).toBe('btn-web-after-mount')
    expect(document.querySelectorAll('[data-testid="btn-web-after-mount"]')).toHaveLength(1)
  })

  it('should coalesce data-testid onto the Flex host with stable animation', () => {
    renderWithTamagui(
      <Button data-testid="btn-web-coalesced" onPress={() => {}}>
        Action
      </Button>,
    )
    const el = screen.getByTestId('btn-web-coalesced') as HTMLElement
    expect(el.getAttribute('data-testid')).toBe('btn-web-coalesced')
  })

  it('should leave Button without host id on default animation while Flex wrapper holds TestID', () => {
    // Production Web3StatusGeneric pattern — TestID on Flex, not on animated Button.
    const { animationForFrame } = resolveHostTestableButtonFrameProps({})
    expect(getButtonFrameAnimationProps(animationForFrame)).toEqual({
      animation: DEFAULT_BUTTON_ANIMATION,
    })

    renderWithTamagui(
      <Flex testID="web3-status-connected" width="fit-content">
        <Button onPress={() => {}}>Connected</Button>
      </Flex>,
    )

    const el = screen.getByTestId('web3-status-connected') as HTMLElement
    expect(el.getAttribute('data-testid')).toBe('web3-status-connected')
    expect(document.querySelectorAll('[data-testid="web3-status-connected"]')).toHaveLength(1)
  })
})
