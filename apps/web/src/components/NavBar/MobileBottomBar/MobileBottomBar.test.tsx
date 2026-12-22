import { MobileBottomBar } from 'components/NavBar/MobileBottomBar'
import { Text } from 'ui/src'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'

describe('MobileBottomBar', () => {
  it('renders children from the real MobileBottomBar export path', async () => {
    await renderAndFlush(
      <MobileBottomBar>
        <Text testID="child-label">Bottom actions</Text>
      </MobileBottomBar>,
    )
    expect(screen.getByTestId('child-label')).toHaveTextContent('Bottom actions')
  })

  it('maps testID to data-testid on the frame for RTL / E2E', async () => {
    await renderAndFlush(
      <MobileBottomBar testID="mobile-bottom-bar">
        <span>Content</span>
      </MobileBottomBar>,
    )
    expect(screen.getByTestId('mobile-bottom-bar')).toBeInTheDocument()
    expect(screen.getByText('Content')).toBeInTheDocument()
  })

  it('marks the bar hidden for a11y and automation when hide is true (bottom offset still comes from Tamagui classes)', async () => {
    await renderAndFlush(
      <MobileBottomBar hide testID="mobile-bar-root">
        <span>Hidden bar</span>
      </MobileBottomBar>,
    )
    const root = screen.getByTestId('mobile-bar-root')
    expect(root).toHaveAttribute('data-hide', 'true')
    expect(root).toHaveAttribute('aria-hidden', 'true')
  })

  it('marks the bar visible when hide is false', async () => {
    await renderAndFlush(
      <MobileBottomBar hide={false} testID="mobile-bar-visible">
        <span>Visible bar</span>
      </MobileBottomBar>,
    )
    const root = screen.getByTestId('mobile-bar-visible')
    expect(root).toHaveAttribute('data-hide', 'false')
    expect(root).not.toHaveAttribute('aria-hidden')
  })
})
