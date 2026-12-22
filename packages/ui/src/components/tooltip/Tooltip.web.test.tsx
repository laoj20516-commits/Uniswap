/**
 * jsdom + react-native-web — `packages/ui/jest.config.web.cjs`.
 * Uses real `TamaguiProvider` + Tamagui `Tooltip` subtree (no module mocks).
 */
import { render, screen, waitFor } from '@testing-library/react'
import type { ReactElement } from 'react'
import { Tooltip } from 'ui/src/components/tooltip/Tooltip.web'
import { SharedUIUniswapProvider } from 'ui/src/test/render'

function renderWithTamagui(ui: ReactElement) {
  return render(<SharedUIUniswapProvider>{ui}</SharedUIUniswapProvider>)
}

function expectAnimationDirectionNotInDom(root: ParentNode = document.body): void {
  const leaked = Array.from(root.querySelectorAll('*')).filter((el) =>
    el.getAttributeNames().some((name) => name.toLowerCase() === 'animationdirection'),
  )
  expect(leaked).toEqual([])
}

describe('Tooltip.web', () => {
  it('exposes Trigger, Content, and Arrow on the composed Tooltip', () => {
    expect(Tooltip.Trigger).toBeDefined()
    expect(Tooltip.Content).toBeDefined()
    expect(Tooltip.Arrow).toBeDefined()
  })

  it('shows tooltip body when open (controlled)', async () => {
    renderWithTamagui(
      <Tooltip open>
        <Tooltip.Trigger asChild>
          <button type="button">focus-me</button>
        </Tooltip.Trigger>
        <Tooltip.Content>
          <span>tooltip-body-text</span>
        </Tooltip.Content>
      </Tooltip>,
    )

    await waitFor(() => {
      expect(screen.getByText('tooltip-body-text')).toBeTruthy()
    })
    expect(screen.getByRole('tooltip')).toBeTruthy()
  })

  it('does not leak animationDirection onto the DOM host', async () => {
    renderWithTamagui(
      <Tooltip open>
        <Tooltip.Trigger asChild>
          <button type="button">t</button>
        </Tooltip.Trigger>
        <Tooltip.Content animationDirection="left">no-attr-leak</Tooltip.Content>
      </Tooltip>,
    )

    await waitFor(() => {
      expect(screen.getByText('no-attr-leak')).toBeTruthy()
    })

    expectAnimationDirectionNotInDom()
  })

  it('applies horizontal motion for animationDirection left (RN web paint)', async () => {
    renderWithTamagui(
      <Tooltip open>
        <Tooltip.Trigger asChild>
          <button type="button">t</button>
        </Tooltip.Trigger>
        <Tooltip.Content animationDirection="left">offset-check</Tooltip.Content>
      </Tooltip>,
    )

    await waitFor(() => {
      expect(screen.getByText('offset-check')).toBeTruthy()
    })

    const tooltip = screen.getByRole('tooltip')
    expectAnimationDirectionNotInDom(tooltip)
    await waitFor(() => {
      // Tamagui CSS animations emit enter transform as a class, not inline `style="translateX(...)"`.
      expect(tooltip.querySelector('[class*="enter-translateX"]')).toBeTruthy()
    })
    expectAnimationDirectionNotInDom()
  })

  it('applies vertical motion for animationDirection bottom (RN web paint)', async () => {
    renderWithTamagui(
      <Tooltip open>
        <Tooltip.Trigger asChild>
          <button type="button">t</button>
        </Tooltip.Trigger>
        <Tooltip.Content animationDirection="bottom">bottom-copy</Tooltip.Content>
      </Tooltip>,
    )

    await waitFor(() => {
      expect(screen.getByText('bottom-copy')).toBeTruthy()
    })

    const tooltip = screen.getByRole('tooltip')
    expectAnimationDirectionNotInDom(tooltip)
    await waitFor(() => {
      expect(tooltip.querySelector('[class*="enter-translateY"]')).toBeTruthy()
    })
    expectAnimationDirectionNotInDom()
  })
})
