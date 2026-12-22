/**
 * jsdom + react-native-web — see `packages/ui/jest.config.web.cjs`.
 */
import { render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { TouchableAreaFrame } from 'ui/src/components/touchable/TouchableArea/TouchableAreaFrame'
import { SharedUIUniswapProvider } from 'ui/src/test/render'

function renderWithTamagui(ui: ReactElement) {
  return render(<SharedUIUniswapProvider>{ui}</SharedUIUniswapProvider>)
}

describe('TouchableAreaFrame (web / jsdom)', () => {
  it('exposes button semantics on a div host so the view stays nestable and keyboard reachable', () => {
    renderWithTamagui(
      <TouchableAreaFrame testID="taf-web">
        <span>web-label</span>
      </TouchableAreaFrame>,
    )
    expect(screen.getByText('web-label')).toBeTruthy()
    const el = screen.getByTestId('taf-web') as HTMLElement
    // `tag: 'div'` keeps react-native-web from rendering a literal `<button>` (which cannot nest)…
    expect(el.tagName).toBe('DIV')
    // …while assistive tech and keyboard users still get button semantics.
    expect(el.getAttribute('role')).toBe('button')
    expect(el.tabIndex).toBe(0)
  })

  it('uses pointerEvents none in styles when disabled (web platform branch)', () => {
    renderWithTamagui(
      <TouchableAreaFrame disabled testID="taf-web-disabled">
        <span>disabled</span>
      </TouchableAreaFrame>,
    )
    const el = screen.getByTestId('taf-web-disabled')
    // DOM host from react-native-web — assert painted CSS, not React fiber props.
    expect(window.getComputedStyle(el).pointerEvents).toBe('none')
  })

  it('outlined variant applies a visible border on web (variant pipeline)', () => {
    renderWithTamagui(
      <TouchableAreaFrame variant="outlined" testID="taf-outlined">
        <span>o</span>
      </TouchableAreaFrame>,
    )
    const el = screen.getByTestId('taf-outlined') as HTMLElement
    const borderTop = window.getComputedStyle(el).borderTopWidth
    expect(parseFloat(borderTop)).toBeGreaterThan(0)
  })
})
