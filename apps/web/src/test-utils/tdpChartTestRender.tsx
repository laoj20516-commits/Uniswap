/**
 * TDP 图表集成测试用轻量渲染（对齐 `jestNockCompatibleFetch`：不经过完整 App 树，只桥接必要依赖）。
 * 避免 `renderAndFlush` → `AppTestProviders` → `router-sdk` 等可选包解析失败。
 */
import { MockedProvider, type MockedResponse } from '@apollo/client/testing'
import { render, renderHook, type RenderHookResult, type RenderResult } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'
import { flushMockedApolloMacrotasks } from 'test-utils/apolloMockFlush'
import { SharedUIUniswapProvider } from 'ui/src/test/render'

function TdpChartApolloWrapper({
  children,
  apolloMocks,
}: {
  children: ReactNode
  apolloMocks: MockedResponse[]
}) {
  return (
    <SharedUIUniswapProvider>
      <MockedProvider mocks={apolloMocks}>{children}</MockedProvider>
    </SharedUIUniswapProvider>
  )
}

export async function renderTdpChartSectionAndFlush(
  ui: ReactElement,
  apolloMocks: MockedResponse[],
): Promise<RenderResult> {
  const result = render(<TdpChartApolloWrapper apolloMocks={apolloMocks}>{ui}</TdpChartApolloWrapper>)
  await flushMockedApolloMacrotasks()
  return result
}

export async function renderTdpChartHookAndFlush<Result, Props>(
  hook: (initialProps: Props) => Result,
  apolloMocks: MockedResponse[],
  initialProps?: Props,
): Promise<RenderHookResult<Result, Props>> {
  const result = renderHook(hook, {
    initialProps,
    wrapper: ({ children }) => (
      <TdpChartApolloWrapper apolloMocks={apolloMocks}>{children}</TdpChartApolloWrapper>
    ),
  })
  await flushMockedApolloMacrotasks()
  return result
}
