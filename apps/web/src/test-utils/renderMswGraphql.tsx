import type { queries } from '@testing-library/dom'
import type { RenderOptions } from '@testing-library/react'
import { render } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'
import { shouldMountWeb3Updater } from 'test-utils/appTestProviders'
import { flushProviderAsyncState } from 'test-utils/flushProviderAsyncState'
import { RealApolloHttpAppTestProviders } from 'test-utils/realApolloHttpAppTestProviders'

export type MswGraphqlRenderOptions = Omit<RenderOptions, 'wrapper'> & {
  web3Updater?: boolean
  statsigGateValues?: Record<string, boolean>
}

/**
 * `render` + `flushProviderAsyncState`，使用 {@link RealApolloHttpAppTestProviders}（MSW / 真实 GraphQL HTTP，无 Apollo `MockedProvider`）。
 * 调用方需在 `beforeAll` 启动 `currencyListGraphqlMswServer`（`test-utils/msw/currencyListGraphqlMswServer`），或配置 passthrough 环境变量。
 */
export async function renderAndFlushWithMswGraphql(
  ui: ReactElement,
  options?: MswGraphqlRenderOptions,
): Promise<ReturnType<typeof render>> {
  const { web3Updater: web3UpdaterOpt, statsigGateValues, ...renderOptions } = options ?? {}
  const mountUpdater = shouldMountWeb3Updater(web3UpdaterOpt)
  function Wrapper({ children }: { children?: ReactNode }) {
    return (
      <RealApolloHttpAppTestProviders web3Updater={mountUpdater} statsigGateValues={statsigGateValues}>
        {children}
      </RealApolloHttpAppTestProviders>
    )
  }
  const result = render<typeof queries>(ui, { ...renderOptions, wrapper: Wrapper })
  await flushProviderAsyncState()
  return result
}
