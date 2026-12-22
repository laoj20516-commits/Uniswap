import 'test-utils/tokens/mocks'

import { fireEvent } from '@testing-library/react'
import { Scrim } from 'components/AccountDrawer/Scrim'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { screen } from 'test-utils/render'
import { mocked } from 'test-utils/mocked'
import { useDeviceDimensions } from 'ui/src/hooks/useDeviceDimensions'
import { breakpoints } from 'ui/src/theme'

jest.mock('ui/src/hooks/useDeviceDimensions', () => ({
  useDeviceDimensions: jest.fn(),
}))

describe('Scrim', () => {
  beforeEach(() => {
    document.body.style.overflow = 'visible'
    mocked(useDeviceDimensions).mockReturnValue({
      fullWidth: 500,
      fullHeight: 800,
    })
  })

  afterEach(() => {
    document.body.style.overflow = 'visible'
  })

  it('should show overlay when viewport width is within default threshold and $open is true', async () => {
    await renderAndFlush(<Scrim data-testid="account-scrim" $open />)
    expect(screen.getByTestId('account-scrim').getAttribute('aria-hidden')).not.toBe('true')
  })

  it('should hide overlay when viewport is wider than default threshold even if $open is true', async () => {
    mocked(useDeviceDimensions).mockReturnValue({
      fullWidth: breakpoints.md + 100,
      fullHeight: 800,
    })
    await renderAndFlush(<Scrim data-testid="account-scrim" $open />)
    expect(screen.getByTestId('account-scrim')).toHaveAttribute('aria-hidden', 'true')
  })

  it('should hide overlay when $open is false within threshold', async () => {
    await renderAndFlush(<Scrim data-testid="account-scrim" $open={false} />)
    expect(screen.getByTestId('account-scrim')).toHaveAttribute('aria-hidden', 'true')
  })

  it('should use $maxWidth as compact threshold when provided', async () => {
    mocked(useDeviceDimensions).mockReturnValue({
      fullWidth: 900,
      fullHeight: 800,
    })
    await renderAndFlush(
      <Scrim data-testid="account-scrim" $open $maxWidth={breakpoints.xl} />,
    )
    expect(screen.getByTestId('account-scrim').getAttribute('aria-hidden')).not.toBe('true')
  })

  it('should hide when viewport is above custom $maxWidth', async () => {
    mocked(useDeviceDimensions).mockReturnValue({
      fullWidth: breakpoints.xl + 50,
      fullHeight: 800,
    })
    await renderAndFlush(
      <Scrim data-testid="account-scrim" $open $maxWidth={breakpoints.xl} />,
    )
    expect(screen.getByTestId('account-scrim')).toHaveAttribute('aria-hidden', 'true')
  })

  it('should set body overflow hidden when below md and $open is true', async () => {
    mocked(useDeviceDimensions).mockReturnValue({
      fullWidth: breakpoints.md - 1,
      fullHeight: 800,
    })
    await renderAndFlush(<Scrim data-testid="account-scrim" $open />)
    expect(document.body.style.overflow).toBe('hidden')
  })

  it('should forward click when overlay is visible', async () => {
    const onClick = jest.fn()
    await renderAndFlush(<Scrim data-testid="account-scrim" $open onClick={onClick} />)
    fireEvent.click(screen.getByTestId('account-scrim'))
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
