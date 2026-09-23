import { render, screen } from '@testing-library/react'
import { RemoveScroll } from 'ui/src/components/RemoveScroll/RemoveScroll'

describe('RemoveScroll.web', () => {
  it('should render children when disabled', () => {
    render(
      <RemoveScroll enabled={false}>
        <span data-testid="child">content</span>
      </RemoveScroll>,
    )
    expect(screen.getByTestId('child').textContent).toBe('content')
  })

  it('should render children when enabled (Tamagui CSS path by default)', () => {
    render(
      <RemoveScroll enabled>
        <span data-testid="child">locked</span>
      </RemoveScroll>,
    )
    expect(screen.getByTestId('child').textContent).toBe('locked')
  })
})
