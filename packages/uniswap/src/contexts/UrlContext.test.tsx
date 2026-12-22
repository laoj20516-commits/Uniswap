/**
 * @jest-environment jsdom
 */
import { act, renderHook, type RenderHookResult } from '@testing-library/react-native'
import type { PropsWithChildren, ReactElement } from 'react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import {
  BlankUrlProvider,
  ReactRouterUrlProvider,
  useUrlContext,
} from 'uniswap/src/contexts/UrlContext'

type TestUrlContextResult = {
  parsedQs: ReturnType<ReturnType<typeof useUrlContext>['useParsedQueryString']>
  pathname: string
}

type TestUrlContextWithNavigateResult = TestUrlContextResult & {
  navigate: ReturnType<typeof useNavigate>
}

function useTestUrlContext(): TestUrlContextResult {
  const { useParsedQueryString, usePathname } = useUrlContext()

  return {
    parsedQs: useParsedQueryString(),
    pathname: usePathname(),
  }
}

function useTestUrlContextWithNavigate(): TestUrlContextWithNavigateResult {
  const navigate = useNavigate()
  const values = useTestUrlContext()

  return {
    ...values,
    navigate,
  }
}

function createRouterWrapper(initialEntries: string[]) {
  return function RouterWrapper({ children }: PropsWithChildren): ReactElement {
    return (
      <MemoryRouter initialEntries={initialEntries}>
        <ReactRouterUrlProvider>{children}</ReactRouterUrlProvider>
      </MemoryRouter>
    )
  }
}

function renderTestUrlContextAt(
  initialEntries: string[],
): RenderHookResult<TestUrlContextResult, unknown> {
  return renderHook(useTestUrlContext, {
    wrapper: createRouterWrapper(initialEntries),
  })
}

function renderTestUrlContextWithNavigateAt(
  initialEntries: string[],
): RenderHookResult<TestUrlContextWithNavigateResult, unknown> {
  return renderHook(useTestUrlContextWithNavigate, {
    wrapper: createRouterWrapper(initialEntries),
  })
}

function renderUseUrlContextOutsideProvider(): void {
  renderHook(useUrlContext)
}

function expectUseUrlContextThrowsOutsideProvider(): void {
  const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)

  try {
    expect(renderUseUrlContextOutsideProvider).toThrow(
      'useUrlContext must be used within a UrlProvider',
    )
  } finally {
    consoleError.mockRestore()
  }
}

function BlankUrlProviderWrapper({ children }: PropsWithChildren): ReactElement {
  return <BlankUrlProvider>{children}</BlankUrlProvider>
}

function renderBlankUrlContext(): RenderHookResult<TestUrlContextResult, unknown> {
  return renderHook(useTestUrlContext, {
    wrapper: BlankUrlProviderWrapper,
  })
}

async function navigateInAct(
  navigate: ReturnType<typeof useNavigate>,
  path: string,
): Promise<void> {
  await act(async () => {
    navigate(path)
  })
}

let capturedContextValue: ReturnType<typeof useUrlContext> | undefined

function ContextProbe(): null {
  capturedContextValue = useUrlContext()
  return null
}

function ProviderShell({ children }: PropsWithChildren): ReactElement {
  return (
    <MemoryRouter initialEntries={['/swap']}>
      <ReactRouterUrlProvider>
        <ContextProbe />
        {children}
      </ReactRouterUrlProvider>
    </MemoryRouter>
  )
}

function renderNullInProviderShell(): RenderHookResult<null, unknown> {
  return renderHook(() => null, {
    wrapper: ProviderShell,
  })
}

function expectStableContextValueAcrossProviderRerenders(): void {
  capturedContextValue = undefined
  const { rerender } = renderNullInProviderShell()

  const firstValue = capturedContextValue
  rerender({})
  expect(capturedContextValue).toBe(firstValue)
}

describe('UrlContext', () => {
  it('should throw when useUrlContext is used outside a UrlProvider', () => {
    expectUseUrlContextThrowsOutsideProvider()
  })

  it('should return an empty query object and empty pathname from BlankUrlProvider', () => {
    const { result } = renderBlankUrlContext()

    expect(result.current.parsedQs).toEqual({})
    expect(result.current.pathname).toBe('')
  })

  it('should parse query params from the router search string', () => {
    const { result } = renderTestUrlContextAt(['/swap?chain=mainnet&inputCurrency=ETH'])

    expect(result.current.parsedQs).toEqual({
      chain: 'mainnet',
      inputCurrency: 'ETH',
    })
  })

  it('should return an empty object when the URL has no query segment', () => {
    const { result } = renderTestUrlContextAt(['/swap'])

    expect(result.current.parsedQs).toEqual({})
  })

  it('should prefer router search over router hash', () => {
    const { result } = renderTestUrlContextAt(['/swap?fromSearch=1#?fromHash=1'])

    expect(result.current.parsedQs).toEqual({ fromSearch: '1' })
  })

  it('should fall back to router hash when search is empty', () => {
    const { result } = renderTestUrlContextAt(['/swap#?currencyA=ETH&currencyB=0xabc'])

    expect(result.current.parsedQs).toEqual({
      currencyA: 'ETH',
      currencyB: '0xabc',
    })
  })

  it('should ignore hash fragments that do not contain a query segment', () => {
    const { result } = renderTestUrlContextAt(['/swap#/swap'])

    expect(result.current.parsedQs).toEqual({})
  })

  it('should recompute parsed query when router hash changes without search', async () => {
    const { result } = renderTestUrlContextWithNavigateAt(['/swap#?currencyA=ETH'])

    expect(result.current.parsedQs).toEqual({ currencyA: 'ETH' })

    await navigateInAct(result.current.navigate, '/swap#?currencyA=DAI')

    expect(result.current.parsedQs).toEqual({ currencyA: 'DAI' })
  })

  it('should memoize parsed query when search and hash are unchanged', () => {
    const { result, rerender } = renderTestUrlContextAt(['/swap?chain=mainnet'])

    const firstReference = result.current.parsedQs
    rerender({})
    expect(result.current.parsedQs).toBe(firstReference)
  })

  it('should keep a stable context value reference across provider rerenders', () => {
    expectStableContextValueAcrossProviderRerenders()
  })

  it('should return pathname from react-router only', () => {
    const { result } = renderTestUrlContextAt(['/positions/create'])

    expect(result.current.pathname).toBe('/positions/create')
  })
})
