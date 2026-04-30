import { MatchType, PageType, useIsPage } from 'hooks/useIsPage'
import { BrowserRouter } from 'react-router-dom'
import { flushProviderAsyncState } from 'test-utils/flushProviderAsyncState'
import { renderHook as renderHookBase } from '@testing-library/react'

async function renderHookWithFlush<Result, Props>(
  hook: (initialProps: Props) => Result,
  options?: Parameters<typeof renderHookBase<Result, Props>>[1],
) {
  const result = renderHookBase(hook, options)
  await flushProviderAsyncState()
  return result
}

describe('useIsPage', () => {
  it.each([
    [PageType.BUY, '/buy'],
    [PageType.EXPLORE, '/explore/details'],
    [PageType.LANDING, '/'],
    [PageType.LIMIT, '/limit'],
    [PageType.MIGRATE_V3, '/migrate/v3/info'],
    [PageType.SEND, '/path/to/send'],
  ])('matches default behavior for %s based on path %s', async (pageType, path) => {
    window.history.pushState({}, '', path)
    const { result } = await renderHookWithFlush(() => useIsPage(pageType), {
      wrapper: BrowserRouter,
    })
    expect(result.current).toBe(true)
  })

  it.each([
    [PageType.SWAP, '/swap/details', MatchType.STARTS_WITH],
    [PageType.POSITIONS, '/view/positions', MatchType.INCLUDES],
    [PageType.SEND, '/send', MatchType.EXACT],
  ])(
    'overrides default MatchType for %s when custom MatchType %s is provided',
    async (pageType, path, matchType) => {
      window.history.pushState({}, '', path)
      const { result } = await renderHookWithFlush(() => useIsPage(pageType, matchType), {
        wrapper: BrowserRouter,
      })
      expect(result.current).toBe(true)
    },
  )

  it.each([
    [PageType.SWAP, '/different/swap/location'],
    [PageType.POSITIONS, '/incorrect/position'],
  ])('does not match default behavior for %s with path %s', async (pageType, path) => {
    window.history.pushState({}, '', path)
    const { result } = await renderHookWithFlush(() => useIsPage(pageType), {
      wrapper: BrowserRouter,
    })
    expect(result.current).toBe(false)
  })
})
