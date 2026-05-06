// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import { test as base, type Page, type Response, type Route } from '@playwright/test'
import path from 'path'
import { Mocks } from 'playwright/mocks/mocks'
import { getGraphqlHttpMountPath } from 'uniswap/src/utils/graphqlHttpPath'
import { getLogger } from 'utilities/src/logger/logger'

type GraphqlFixture = {
  graphql: {
    /**
     * Intercepts a GraphQL operation and responds with a mock response.
     *
     * @param {string} operationName - The name of the GraphQL operation to intercept.
     * @param {string} mockPath - The path to the mock response file.
     * @param {Record<string, unknown>} [variables] - Optional variables to match against the request.
     *
     * If no variables are provided, all operations with the specified operationName will match and return the mock response.
     * If variables are provided, the request will only match if all variables match (case insensitive).
     */
    intercept: (
      operationName: string,
      mockPath: string,
      variables?: Record<string, unknown>,
    ) => Promise<void>
    waitForResponse: (operationName: string) => Promise<void>
  }
  interceptLongRunning: void
}

type InterceptConfig = {
  mockPath: string
  variables?: Record<string, unknown>
}

const interceptConfigs = new Map<string, InterceptConfig>()

/** 与 setupProxy / `getGraphqlHttpMountPath` 一致：生产 gateway + 本地 localhost/127.0.0.1 同源 GraphQL 路径 */
export function isPlaywrightGraphqlRequestUrl(url: string | URL): boolean {
  try {
    const u = typeof url === 'string' ? new URL(url) : url
    const p = u.pathname.replace(/\/$/, '') || '/'
    const gqlPath = getGraphqlHttpMountPath().replace(/\/$/, '') || '/'
    if (!p.endsWith(gqlPath)) {
      return false
    }
    const h = u.hostname.toLowerCase()
    if (h === 'localhost' || h === '127.0.0.1') {
      return true
    }
    if (h.endsWith('uniswap.org')) {
      return true
    }
    return false
  } catch {
    return false
  }
}

export const test = base.extend<GraphqlFixture>({
  async graphql({ page }, use) {
    // Enables isPlaywrightEnv() in the app (DevFlags, test-only branches).
    await page.addInitScript(() => {
      ;(window as unknown as { __playwright__binding__?: boolean }).__playwright__binding__ = true
    })

    interceptConfigs.clear()

    const intercept = async (
      operationName: string,
      mockPath: string,
      variables?: Record<string, unknown>,
    ) => {
      interceptConfigs.set(operationName, { mockPath, variables })
    }

    const waitForResponse = async (operationName: string) => {
      await page.waitForResponse((response) => {
        if (!isPlaywrightGraphqlRequestUrl(response.request().url())) {
          return false
        }

        const postDataBuffer = response.request().postDataBuffer?.()
        if (!postDataBuffer) {
          return false
        }
        const postData = postDataBuffer.toString('utf-8')
        const data = JSON.parse(postData)
        return data.operationName === operationName
      })
    }

    const graphqlRouteHandler = async (route: Route) => {
      const request = route.request()
      const postData = request.postData()
      if (!postData) {
        return route.continue()
      }

      try {
        const { operationName, variables } = JSON.parse(postData)
        const config = interceptConfigs.get(operationName)

        if (config?.variables) {
          const matches = Object.keys(config.variables).every(
            (key) =>
              variables[key]?.toString().toLowerCase() ===
              config.variables?.[key]?.toString().toLowerCase(),
          )
          if (matches) {
            return route.fulfill({ path: path.resolve(__dirname, config.mockPath) })
          }
        } else if (config) {
          return route.fulfill({ path: path.resolve(__dirname, config.mockPath) })
        }

        return route.continue()
      } catch (error) {
        // eslint-disable-next-line no-console
        getLogger().debug('graphql', 'intercept', 'GraphQL intercept error:', error)
        return route.continue()
      }
    }

    await page.route((url) => isPlaywrightGraphqlRequestUrl(url), graphqlRouteHandler)

    await use({ intercept, waitForResponse })
  },
  // Intercept long running graphql requests here:
  interceptLongRunning: [
    // eslint-disable-next-line no-empty-pattern
    async ({ graphql }, use) => {
      graphql.intercept('PortfolioBalances', Mocks.PortfolioBalances.test_wallet)
      await use(undefined)
    },
    { auto: true },
  ],
})

function postDataHasOperationName(postData: string | null | undefined, name: string): boolean {
  if (!postData) {
    return false
  }
  try {
    const { operationName } = JSON.parse(postData) as { operationName?: string }
    return operationName === name
  } catch {
    return false
  }
}

/**
 * Same stub as `interceptLongRunning` → `PortfolioBalances` in this file’s fixture. Specs that use
 * `test` from `@playwright/test` only (avoiding `playwright/fixtures/index` → Anvil/sdk-core) must
 * call this or the account header stays in Apollo loading (no `TestID.PortfolioBalance`).
 *
 * **DevTools Network:** POST to GraphQL path (`getGraphqlHttpMountPath()`); Payload
 * `"operationName":"PortfolioBalances"`; Response 200 + `data.portfolios`. Pending/failed → loading UI.
 */
export async function stubPortfolioBalancesGraphql(page: Page): Promise<void> {
  await page.addInitScript(() => {
    ;(window as unknown as { __playwright__binding__?: boolean }).__playwright__binding__ = true
  })

  await page.route(
    (url) => isPlaywrightGraphqlRequestUrl(url),
    async (route: Route) => {
      const postData = route.request().postData()
      if (!postData) {
        await route.continue()
        return
      }
      try {
        const { operationName } = JSON.parse(postData) as { operationName?: string }
        if (operationName === 'PortfolioBalances') {
          await route.fulfill({ path: Mocks.PortfolioBalances.test_wallet })
          return
        }
      } catch {
        // continue
      }
      await route.continue()
    },
  )
}

/** Waits for `PortfolioBalances` GraphQL to finish with HTTP 200 (pair with `stubPortfolioBalancesGraphql`). */
export async function waitForPortfolioBalancesResponse(page: Page): Promise<Response> {
  return page.waitForResponse((response) => {
    if (!isPlaywrightGraphqlRequestUrl(response.url())) {
      return false
    }
    if (!postDataHasOperationName(response.request().postData(), 'PortfolioBalances')) {
      return false
    }
    return response.status() === 200
  })
}
