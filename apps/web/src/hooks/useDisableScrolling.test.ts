import useDisableScrolling from 'hooks/useDisableScrolling'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'

const UserAgentMock = jest.requireMock('utilities/src/platform')
jest.mock('utilities/src/platform', () => ({
  isMobileWeb: true,
}))

describe('useDisableScrolling', () => {
  it('should disable scrolling on mobile', async () => {
    UserAgentMock.isMobileWeb = true
    await renderHookAndFlush(() => useDisableScrolling(true))
    expect(document.body.style.overflow).toBe('hidden')
  })
  it('should enable scrolling on mobile', async () => {
    UserAgentMock.isMobileWeb = true
    await renderHookAndFlush(() => useDisableScrolling(false))
    expect(document.body.style.overflow).toBe('auto')
  })
  it('should not disable scrolling on desktop', async () => {
    UserAgentMock.isMobileWeb = false
    await renderHookAndFlush(() => useDisableScrolling(true))
    expect(document.body.style.overflow).toBe('auto')
  })
  it('should not enable scrolling on desktop', async () => {
    UserAgentMock.isMobileWeb = false
    await renderHookAndFlush(() => useDisableScrolling(false))
    expect(document.body.style.overflow).toBe('auto')
  })
})
